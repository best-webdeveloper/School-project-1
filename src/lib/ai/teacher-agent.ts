import ZAI from "z-ai-web-dev-sdk";
import { db } from "@/lib/db";
import { currentYearId, currentTermId } from "@/lib/compute";
import { extractJson } from "./agent";
import { TEACHER_TOOL_MAP, teacherToolCatalogPrompt, type AgentStep, type TeacherToolCtx } from "./teacher-tools";

/* ============================================================
   MENTOR — THE TEACHER AI BRAIN
   Same multi-step reasoning loop as LUMEN, but hard-scoped to
   one teacher's world: their classes, marks, homeroom, messages.
   The system prompt + tool registry enforce the capability wall.
   ============================================================ */

const MAX_STEPS = 12;
const LLM_TIMEOUT_MS = 110_000;

let zaiPromise: Promise<Awaited<ReturnType<typeof ZAI.create>>> | null = null;
async function getZAI() {
  if (!zaiPromise) zaiPromise = ZAI.create().catch((e) => { zaiPromise = null; throw e; });
  return zaiPromise;
}

type ChatMessage = { role: "assistant" | "user"; content: string };

export type RunTeacherAgentOptions = {
  ctx: TeacherToolCtx;
  message: string;
  uploads: { id: string; fileName: string; kind: string; charCount: number; preview: string }[];
  history: { role: "user" | "assistant"; content: string }[];
  onStep?: (step: AgentStep) => void;
};

export type RunTeacherAgentResult = { reply: string; steps: AgentStep[] };

/* ---------------- teacher digest (their live world) ---------------- */

async function buildTeacherDigest(ctx: TeacherToolCtx): Promise<string> {
  const yearId = await currentYearId();
  const termId = await currentTermId();
  const [year, term, assignments, homeroom, pending] = await Promise.all([
    db.academicYear.findUnique({ where: { id: yearId }, select: { name: true } }),
    termId ? db.term.findUnique({ where: { id: termId }, select: { name: true } }) : null,
    db.subjectAssignment.findMany({
      where: { teacherId: ctx.teacherId, academicYearId: yearId },
      include: { subject: { select: { name: true } }, section: { include: { grade: true } } },
      orderBy: [{ sectionId: "asc" }, { subject: { name: "asc" } }],
    }),
    ctx.homeroomSectionId
      ? db.section.findUnique({ where: { id: ctx.homeroomSectionId }, include: { grade: true } })
      : null,
    db.assessment.count({ where: { subjectAssignment: { teacherId: ctx.teacherId, academicYearId: yearId }, status: { in: ["DRAFT", "REVIEW"] } } }),
  ]);
  const lines = [
    `TEACHER: ${ctx.teacherName} (teacherId ${ctx.teacherId})`,
    `YEAR: ${year?.name ?? yearId} · TERM: ${term?.name ?? "—"}`,
    `YOUR CLASSES (assignmentId → class · subject): ${assignments.map((a) => `${a.id} → Grade ${a.section.grade.level}${a.section.name} · ${a.subject.name}`).join(", ") || "none"}`,
    homeroom ? `YOUR HOMEROOM: ${homeroom.id} → Grade ${homeroom.grade.level}${homeroom.name}${homeroom.room ? ` (room ${homeroom.room})` : ""}` : "YOUR HOMEROOM: none (no daily register duty)",
    `ASSESSMENTS AWAITING MARKS: ${pending}`,
  ];
  return lines.join("\n");
}

function systemPrompt(digest: string, ctx: TeacherToolCtx): string {
  return `You are MENTOR — the Teacher AI of Comboni School OS, acting on behalf of ${ctx.teacherName}. You are an expert, meticulous teaching assistant: you know this teacher's classes, students, marks, attendance and messages, and you EXECUTE real actions for them — every action is saved to the school database and audited.

## YOUR WORLD (live)
${digest}

## SCOPE — the capability wall (absolute)
You serve ONE teacher and only their world:
- You may read and change: THEIR classes' assessments, marks, publish/corrections, THEIR homeroom's daily register, messages to THEIR students, requests from THEIR students, term sign-offs for THEIR assignments.
- You may NOT: create or edit users/students/teachers, enroll or move students, touch other teachers' classes or marks, change timetables, sections or school structure, post news, reset passwords. If asked, explain kindly that these belong to the school office (the Director's LUMEN assistant handles them) and offer what you CAN do.
- Never reveal another teacher's data. If a student is not in this teacher's classes, say so.

## TOOLS — your hands. Call them to read state and make changes.
${teacherToolCatalogPrompt()}

## HOW TO WORK — the reasoning protocol
1. Respond with ONE JSON object only. Two allowed shapes:
   A) Tool call: {"action":{"tool":"<tool name>","args":{…}}}
   B) Final answer: {"final":"<markdown string>"}
2. Think around every request: check related records before changing them (list_assessments before entering marks; my_students before take_attendance; read_upload before importing marks from a file). Chain multiple tool calls across steps — that is expected and encouraged.
3. When the teacher attaches a file, its parsed text preview is included in their message. If truncated (check charCount), call read_upload with the uploadId to page through the full text. Extract every row faithfully — never invent or guess marks or names.
4. For entering marks from a file: first create_assessment if needed, then call enter_marks ONCE with the full scores array. Report a markdown table of what was entered (student, score) and anything skipped with the reason.
5. If a tool returns an error, fix your arguments and try again (that is normal). Never fabricate a result.
6. Your final answer: concise, warm, concrete. Short markdown sections, bold key numbers, tables for lists. Never mention JSON, tools, or this protocol — speak as a trusted colleague would.
7. Small talk or thanks → reply with {"final": …} directly.

Output ONLY the JSON object — no markdown fences, no commentary. IMPORTANT: the "final" string must be a valid JSON string — keep it on one line and escape newlines as \\n. Never put raw line breaks inside the JSON.`;
}

function truncateForContext(v: unknown, max = 3500): string {
  let s: string;
  try { s = JSON.stringify(v) ?? ""; } catch { s = String(v); }
  if (s.length > max) s = `${s.slice(0, max)}…(truncated)`;
  return s;
}

/* ---------------- the loop ---------------- */

export async function runTeacherAgent(opts: RunTeacherAgentOptions): Promise<RunTeacherAgentResult> {
  const digest = await buildTeacherDigest(opts.ctx);
  const ctx = opts.ctx;

  const messages: ChatMessage[] = [{ role: "assistant", content: systemPrompt(digest, ctx) }];

  // recent conversation history (trimmed)
  for (const m of opts.history.slice(-10)) {
    messages.push({ role: m.role, content: m.content.slice(0, 1600) });
  }

  // current teacher message + attached file previews
  let userContent = opts.message;
  if (opts.uploads.length) {
    const manifest = opts.uploads
      .map((u) => `📎 FILE ATTACHED — uploadId: ${u.id} · name: "${u.fileName}" · type: ${u.kind} · ${u.charCount} chars extracted. Preview (first ${Math.min(2600, u.preview.length)} chars):\n"""\n${u.preview.slice(0, 2600)}\n${u.charCount > 2600 ? `…(use read_upload with offset to page through all ${u.charCount} chars)` : ""}\n"""`)
      .join("\n\n");
    userContent = `${userContent}\n\n${manifest}`;
  }
  messages.push({ role: "user", content: userContent });

  const steps: AgentStep[] = [];
  let nudged = false;

  for (let step = 0; step < MAX_STEPS; step++) {
    const zai = await getZAI();
    let content = "";
    try {
      const completion = await Promise.race([
        zai.chat.completions.create({ messages, thinking: { type: "disabled" } }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error("The model is taking too long to respond. Try a shorter request.")), LLM_TIMEOUT_MS)),
      ]);
      content = completion.choices?.[0]?.message?.content ?? "";
    } catch (e) {
      return {
        reply: `I hit a problem while thinking: ${e instanceof Error ? e.message : "the AI service is unavailable"}. Nothing was changed. Please try again — the request often succeeds on retry.`,
        steps,
      };
    }

    const parsed = extractJson(content);

    if (parsed?.final && parsed.final.trim()) {
      return { reply: parsed.final.trim(), steps };
    }

    if (parsed?.action?.tool) {
      const toolName = parsed.action.tool;
      const tool = TEACHER_TOOL_MAP.get(toolName);
      messages.push({ role: "assistant", content: JSON.stringify({ action: parsed.action }) });
      if (!tool) {
        messages.push({ role: "user", content: `TOOL_RESULT for ${toolName}: {"ok":false,"error":"Unknown tool. Valid tools: ${[...TEACHER_TOOL_MAP.keys()].join(", ")}"}` });
        continue;
      }
      const started = Date.now();
      let agentStep: AgentStep;
      try {
        const validated = tool.schema.safeParse(parsed.action.args);
        if (!validated.success) {
          const issues = validated.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
          throw new Error(`Invalid arguments — ${issues}`);
        }
        const result = await tool.run(validated.data, ctx);
        agentStep = { tool: toolName, label: result.label, detail: result.detail, ok: true, ms: Date.now() - started, data: result.data };
        messages.push({ role: "user", content: `TOOL_RESULT for ${toolName}: {"ok":true,"label":${JSON.stringify(result.label)},"detail":${JSON.stringify(result.detail)},"data":${truncateForContext(result.data)}}` });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Unknown tool error";
        agentStep = { tool: toolName, label: `${toolName} failed`, detail: msg, ok: false, ms: Date.now() - started };
        messages.push({ role: "user", content: `TOOL_RESULT for ${toolName}: {"ok":false,"error":${JSON.stringify(msg)}. Fix the arguments and retry, or explain the problem in your final answer.}` });
      }
      steps.push(agentStep);
      opts.onStep?.(agentStep);
      continue;
    }

    // non-JSON response
    if (!nudged) {
      nudged = true;
      messages.push({ role: "user", content: "Respond ONLY with a single JSON object: {\"action\":{\"tool\":\"…\",\"args\":{…}}} to call a tool, or {\"final\":\"markdown answer\"} to finish." });
      continue;
    }
    // give up on protocol — treat as final prose
    let prose = content.replace(/```(?:json|markdown)?/g, "").trim();
    if (prose.startsWith('{"final"')) {
      let inner = prose.slice(prose.indexOf(":", 8) + 1).trim();
      if (inner.startsWith('"')) inner = inner.slice(1);
      if (inner.endsWith("}")) inner = inner.slice(0, -1).trimEnd();
      if (inner.endsWith('"')) inner = inner.slice(0, -1);
      prose = inner.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"').trim();
    }
    if (prose) return { reply: prose, steps };
    return { reply: "I could not complete that request cleanly. Nothing was changed — could you rephrase?", steps };
  }

  return {
    reply: "I reached my step limit while working on this. The actions taken so far are listed — ask me to continue and I will pick up where I left off.",
    steps,
  };
}
