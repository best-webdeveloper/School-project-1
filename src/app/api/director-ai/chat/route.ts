import { db } from "@/lib/db";
import { requireRole, readJson, ApiError, ok, route } from "@/lib/api";
import { runDirectorAgent } from "@/lib/ai/agent";
import type { AgentStep } from "@/lib/ai/tools";

/**
 * LUMEN — Director AI chat.
 * POST   /api/director-ai/chat  { message, uploadIds?: string[] }
 *        → NDJSON stream: {"type":"saved"} · {"type":"step","step":{…}} ·
 *          {"type":"final","reply","steps","messageId"} · {"type":"error","message"}
 * GET    /api/director-ai/chat  → persisted conversation history
 * DELETE /api/director-ai/chat  → clear the conversation
 */

const MAX_UPLOADS_PER_MESSAGE = 3;

type ChatBody = { message?: string; uploadIds?: string[] };

export const POST = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const body = await readJson<ChatBody>(req);
  const message = (body.message ?? "").trim();
  const uploadIds = (body.uploadIds ?? []).filter((x) => typeof x === "string").slice(0, MAX_UPLOADS_PER_MESSAGE);
  if (!message && !uploadIds.length) throw new ApiError(400, "Type a message or attach a file");

  // conversation history before this turn (user + assistant, newest last)
  const prior = await db.directorChatMessage.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 12,
  });
  const history = prior
    .reverse()
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  // attached uploads (owned by this director)
  const uploads = uploadIds.length
    ? await db.directorUpload.findMany({ where: { id: { in: uploadIds }, userId: user.id }, orderBy: { createdAt: "asc" } })
    : [];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
        } catch { /* client gone */ }
      };
      try {
        // persist the director's message
        const userMsg = await db.directorChatMessage.create({
          data: {
            userId: user.id,
            role: "user",
            content: message || `(attached ${uploads.map((u) => u.fileName).join(", ")})`,
            uploadIds: JSON.stringify(uploads.map((u) => u.id)),
          },
        });
        send({ type: "saved", messageId: userMsg.id });

        const result = await runDirectorAgent({
          userId: user.id,
          displayName: user.displayName,
          message,
          uploads: uploads.map((u) => ({ id: u.id, fileName: u.fileName, kind: u.kind, charCount: u.charCount, preview: u.parsedText.slice(0, 3000) })),
          history,
          onStep: (step: AgentStep) => send({ type: "step", step }),
        });

        const assistantMsg = await db.directorChatMessage.create({
          data: {
            userId: user.id,
            role: "assistant",
            content: result.reply,
            stepsJson: result.steps.length ? JSON.stringify(result.steps) : null,
            toolCount: result.steps.length,
          },
        });
        send({ type: "final", reply: result.reply, steps: result.steps, messageId: assistantMsg.id });
      } catch (e) {
        send({ type: "error", message: e instanceof Error ? e.message : "The assistant hit an unexpected error. Nothing was changed." });
      } finally {
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
});

export const GET = route(async () => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const messages = await db.directorChatMessage.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    take: 120,
  });
  return ok({
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      steps: m.stepsJson ? safeSteps(m.stepsJson) : [],
      uploads: m.uploadIds ? (JSON.parse(m.uploadIds) as string[]) : [],
      createdAt: m.createdAt,
    })),
  });
});

export const DELETE = route(async () => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  await db.directorChatMessage.deleteMany({ where: { userId: user.id } });
  return ok({ cleared: true });
});

function safeSteps(json: string): AgentStep[] {
  try {
    const steps = JSON.parse(json);
    return Array.isArray(steps) ? steps : [];
  } catch {
    return [];
  }
}
