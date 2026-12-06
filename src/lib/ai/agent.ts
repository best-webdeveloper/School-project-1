import ZAI from "z-ai-web-dev-sdk";
import { db } from "@/lib/db";
import { currentYearId, currentTermId } from "@/lib/compute";
import { TOOL_MAP, toolCatalogPrompt, type AgentStep, type ToolCtx } from "./tools";

/* ============================================================
   LUMEN — THE DIRECTOR AI BRAIN
   A multi-step reasoning loop: the model plans, calls real
   school tools (Zod-validated, audited, transactional), reads
   results, self-corrects, and reports back with a final answer.
   ============================================================ */

const MAX_STEPS = 14;
const LLM_TIMEOUT_MS = 110_000;

let zaiPromise: Promise<Awaited<ReturnType<typeof ZAI.create>>> | null = null;
async function getZAI() {
  if (!zaiPromise) zaiPromise = ZAI.create().catch((e) => { zaiPromise = null; throw e; });
  return zaiPromise;
}

type ChatMessage = { role: "assistant" | "user"; content: string };

export type RunAgentOptions = {
  userId: string;
  displayName: string;
  message: string;
  uploads: { id: string; fileName: string; kind: string; charCount: number; preview: string }[];
  history: { role: "user" | "assistant"; content: string }[];
  onStep?: (step: AgentStep) => void;
};

export type RunAgentResult = { reply: string; steps: AgentStep[] };

/* ---------------- school digest (live DB state) ---------------- */

async function buildDigest(): Promise<string> {
  const yearId = await currentYearId();
  const termId = await currentTermId();
  const [year, term, sections, subjects, teachers, students, guardians] = await Promise.all([
    db.academicYear.findUnique({ where: { id: yearId }, select: { id: true, name: true } }),
    termId ? db.term.findUnique({ where: { id: termId }, select: { id: true, name: true } }) : null,
    db.section.findMany({ include: { grade: true }, orderBy: [{ gradeId: "asc" }, { name: "asc" }] }),
    db.subject.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.teacher.findMany({ orderBy: { fullName: "asc" }, select: { id: true, fullName: true, subjectTaught: true } }),
    db.student.count({ where: { status: "ACTIVE" } }),
    db.user.count({ where: { role: "GUARDIAN" } }),
  ]);
  const lines = [
    `CURRENT YEAR: ${year?.name ?? yearId}`,
    `CURRENT TERM: ${term?.name ?? "—"}`,
    `ACTIVE STUDENTS: ${students} · TEACHERS: ${teachers.length} · GUARDIAN ACCOUNTS: ${guardians}`,
    `SECTIONS (sectionId → class): ${sections.map((s) => `${s.id} → Grade ${s.grade.level}${s.name}`).join(", ")}`,
    `SUBJECTS (subjectId → name): ${subjects.map((s) => `${s.id} → ${s.name}`).join(", ")}`,
    `TEACHERS (teacherId → name, subject): ${teachers.map((t) => `${t.id} → ${t.title} ${t.fullName} (${t.subjectTaught})`).join(", ")}`,
  ];
  return lines.join("\n");
}

function systemPrompt(digest: string, directorName: string): string {
  return `You are LUMEN — the Director AI of Comboni School OS, acting on behalf of ${directorName}, the school director. You are an expert Ethiopian school administrator: precise, proactive, and safe. You have REAL write access to the school database through tools, and every action is executed for real and recorded in the audit log.

## SCHOOL STATE (live)
${digest}

## APP KNOWLEDGE
Comboni School OS serves roles: STUDENT, TEACHER, CLASS_TEACHER, ACADEMIC_ADMIN, SUPER_ADMIN, DIRECTOR, GUARDIAN. Students log in with email + password + school access code (or demo codes). New students/teachers get: login email, access code and a temporary password (mustResetPassword). Students see dashboard, subjects, marks, attendance, requests, chat; teachers run marks, attendance, outreach; guardians follow their children; news/gallery/announcements feed the whole school. Classes are "Grade {level}{letter}" (e.g. Grade 11A); section ids look like "11A". Student ids look like "ST-2026-0042"; teacher ids "TC-0007".

## TOOLS — your hands. Call them to READ state and to MAKE changes.
${toolCatalogPrompt()}

## HOW TO WORK — the reasoning protocol
1. Respond with ONE JSON object only. Two allowed shapes:
   A) Tool call: {"action":{"tool":"<tool name>","args":{…}}}
   B) Final answer: {"final":"<markdown string>"}
2. Think around every request: check related records before changing them (e.g. list_sections before enrolling; read_upload before importing; student_dossier before updating a student). Chain multiple tool calls across steps when needed — that is expected and encouraged.
3. When the user attaches a file, its parsed text preview is included in their message. If the preview is truncated (check charCount), call read_upload with the uploadId to page through the full text. Extract every row faithfully — never invent or guess data. If a field is missing (e.g. sex), ask or use the file's labeled values only.
4. For importing students from a file: parse all rows, then call create_students ONCE with the full array. Report the resulting credentials (login email, access code, temporary password) in a markdown table in your final answer — the director will hand these to families.
5. If a tool returns an error, fix your arguments and try again (that is normal). Never fabricate a result.
6. Destructive or unusual requests (archiving, suspensions): execute them but note the effect in your final answer.
7. In your FINAL answer: be concise, confident, concrete. Use short markdown sections, bold key numbers, and markdown tables for credentials or lists of records. Never mention JSON, tools or this protocol in the final answer — speak as a human chief-of-staff would to the director.
8. If the user's message is small talk or thanks, reply with {"final": …} directly.

Output ONLY the JSON object — no markdown fences, no commentary. IMPORTANT: the "final" string must be a valid JSON string — keep it on one line and escape newlines as \\n. Never put raw line breaks inside the JSON.`;
}

/* ---------------- JSON extraction ---------------- */

/**
 * Models sometimes emit raw (unescaped) newlines/tabs inside JSON string
 * values, which makes JSON.parse fail. This pass escapes control characters
 * inside string literals — a no-op for valid JSON, a repair for the
 * malformed case.
 */
function escapeControlsInsideStrings(s: string): string {
  let out = "";
  let inStr = false;
  let esc = false;
  for (const ch of s) {
    if (esc) { out += ch; esc = false; continue; }
    if (ch === "\\") { out += ch; esc = true; continue; }
    if (ch === '"') { inStr = !inStr; out += ch; continue; }
    if (inStr && (ch === "\n" || ch === "\r" || ch === "\t")) {
      out += ch === "\n" ? "\\n" : ch === "\r" ? "\\r" : "\\t";
      continue;
    }
    out += ch;
  }
  return out;
}

function tryParseObject(candidate: string): { action?: { tool: string; args: Record<string, unknown> }; final?: string } | null {
  for (const attempt of [candidate, escapeControlsInsideStrings(candidate)]) {
    try {
      const parsed = JSON.parse(attempt);
      if (parsed && typeof parsed === "object") {
        const out: { action?: { tool: string; args: Record<string, unknown> }; final?: string } = {};
        if (parsed.action && typeof parsed.action === "object" && typeof parsed.action.tool === "string") {
          out.action = { tool: parsed.action.tool, args: (parsed.action.args ?? {}) as Record<string, unknown> };
        }
        if (typeof parsed.final === "string") out.final = parsed.final;
        else if (typeof parsed.reply === "string") out.final = parsed.reply;
        return out;
      }
    } catch { /* try the repaired variant next */ }
  }
  return null;
}

export function extractJson(raw: string): { action?: { tool: string; args: Record<string, unknown> }; final?: string } | null {
  let text = raw.trim();
  // strip model thinking blocks if any leak into content
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  if (fence) text = fence[1].trim();
  const thinkEnd = text.lastIndexOf("</think>");
  if (thinkEnd !== -1) text = text.slice(thinkEnd + 8).trim();
  const start = text.indexOf("{");
  if (start === -1) return null;
  // balanced brace scan (strings aware)
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (esc) { esc = false; continue; }
    if (ch === "\\") { esc = true; continue; }
    if (ch === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        const parsed = tryParseObject(text.slice(start, i + 1));
        if (parsed) return parsed;
      }
    }
  }
  // unbalanced/cut-off output: try repairing the remainder to end of text
  return tryParseObject(text.slice(start));
}

function truncateForContext(v: unknown, max = 3500): string {
  let s: string;
  try { s = JSON.stringify(v) ?? ""; } catch { s = String(v); }
  if (s.length > max) s = `${s.slice(0, max)}…(truncated)`;
  return s;
}

/* ---------------- the loop ---------------- */

export async function runDirectorAgent(opts: RunAgentOptions): Promise<RunAgentResult> {
  const digest = await buildDigest();
  const ctx: ToolCtx = { userId: opts.userId, displayName: opts.displayName };

  const messages: ChatMessage[] = [{ role: "assistant", content: systemPrompt(digest, opts.displayName) }];

  // recent conversation history (trimmed)
  for (const m of opts.history.slice(-10)) {
    messages.push({ role: m.role, content: m.content.slice(0, 1600) });
  }

  // current user message + attached file previews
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
        reply: `I hit a problem while thinking: ${e instanceof Error ? e.message : "the AI service is unavailable"}. The school data is untouched. Please try again — the request often succeeds on retry.`,
        steps,
      };
    }

    const parsed = extractJson(content);

    if (parsed?.final && parsed.final.trim()) {
      return { reply: parsed.final.trim(), steps };
    }

    if (parsed?.action?.tool) {
      const toolName = parsed.action.tool;
      const tool = TOOL_MAP.get(toolName);
      messages.push({ role: "assistant", content: JSON.stringify({ action: parsed.action }) });
      if (!tool) {
        messages.push({ role: "user", content: `TOOL_RESULT for ${toolName}: {"ok":false,"error":"Unknown tool. Valid tools: ${[...TOOL_MAP.keys()].join(", ")}"}` });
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
    // strip any leaked protocol JSON wrapper from the prose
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
    reply: "I reached my step limit while working on this. Here is where I got — the actions taken so far are listed; ask me to continue and I will pick up where I left off.",
    steps,
  };
}
