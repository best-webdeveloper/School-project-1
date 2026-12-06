import { db } from "@/lib/db";
import { requireUser, readJson, ApiError, ok, route } from "@/lib/api";
import { runTeacherAgent } from "@/lib/ai/teacher-agent";
import type { AgentStep } from "@/lib/ai/teacher-tools";
import type { TeacherToolCtx } from "@/lib/ai/teacher-tools";

/**
 * MENTOR — Teacher AI chat.
 * POST   /api/teacher-ai/chat  { message, uploadIds?: string[] }
 *        → NDJSON stream: {"type":"saved"} · {"type":"step","step":{…}} ·
 *          {"type":"final","reply","steps","messageId"} · {"type":"error","message"}
 * GET    /api/teacher-ai/chat  → persisted conversation history
 * DELETE /api/teacher-ai/chat  → clear the conversation
 *
 * Hard-scoped: the ctx carries the teacher's own identity, so every
 * tool runs inside THEIR classrooms only.
 */

const MAX_UPLOADS_PER_MESSAGE = 3;

type ChatBody = { message?: string; uploadIds?: string[] };

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  const body = await readJson<ChatBody>(req);
  const message = (body.message ?? "").trim();
  const uploadIds = (body.uploadIds ?? []).filter((x) => typeof x === "string").slice(0, MAX_UPLOADS_PER_MESSAGE);
  if (!message && !uploadIds.length) throw new ApiError(400, "Type a message or attach a file");

  const ctx: TeacherToolCtx = {
    userId: user.id,
    teacherId: user.teacher.id,
    displayName: user.displayName,
    teacherName: `${user.teacher.fullName}`,
    homeroomSectionId: user.teacher.homeroomSectionId,
    canPostNews: user.teacher.canPostNews,
    canPostGallery: user.teacher.canPostGallery,
  };

  // conversation history before this turn (user + assistant, newest last)
  const prior = await db.teacherChatMessage.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 12,
  });
  const history = prior
    .reverse()
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  // attached uploads (owned by this teacher)
  const uploads = uploadIds.length
    ? await db.teacherUpload.findMany({ where: { id: { in: uploadIds }, userId: user.id }, orderBy: { createdAt: "asc" } })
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
        // persist the teacher's message
        const userMsg = await db.teacherChatMessage.create({
          data: {
            userId: user.id,
            role: "user",
            content: message || `(attached ${uploads.map((u) => u.fileName).join(", ")})`,
            uploadIds: JSON.stringify(uploads.map((u) => u.id)),
          },
        });
        send({ type: "saved", messageId: userMsg.id });

        const result = await runTeacherAgent({
          ctx,
          message,
          uploads: uploads.map((u) => ({ id: u.id, fileName: u.fileName, kind: u.kind, charCount: u.charCount, preview: u.parsedText.slice(0, 3000) })),
          history,
          onStep: (step: AgentStep) => send({ type: "step", step }),
        });

        const assistantMsg = await db.teacherChatMessage.create({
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
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  const messages = await db.teacherChatMessage.findMany({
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
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  await db.teacherChatMessage.deleteMany({ where: { userId: user.id } });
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
