import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit, currentYearId } from "@/lib/compute";
import { hashPassword } from "@/lib/auth";

type ImportPlan = {
  summary: string;
  conflicts?: string[];
  operations: unknown[];
};

/**
 * School AI gateway.
 *
 * The AI is deliberately provider-agnostic. A configured SCHOOL_AI_URL receives
 * the school task/file and may return a validated import plan. This server then
 * resolves people/classes against the real DB, applies only supported operations,
 * records an audit event, and refuses ambiguous matches.
 */
export const POST = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const body = await readJson<{ message?: string; action?: string; assetId?: string; fileName?: string; plan?: ImportPlan }>(req);
  const message = (body.message ?? "").trim();
  const normalized = message.toLowerCase();
  const yearId = await currentYearId();
  const allowedTargets = new Set(["admin-students", "admin-teachers", "admin-results", "admin-timetable", "admin-sections", "admin-attendance", "news-compose"]);

  if (body.action === "inspect-file" && body.assetId) {
    const asset = await db.fileAsset.findUnique({ where: { id: body.assetId } });
    if (!asset) throw new ApiError(404, "Uploaded file not found");
    const absolute = asset.path ? path.resolve(process.cwd(), asset.path) : "";
    let preview = "";
    let base64: string | undefined;
    if (absolute) {
      try {
        const buf = await readFile(absolute);
        base64 = buf.toString("base64");
        if (/text|csv|json/i.test(asset.mime) || /\.(txt|csv|json)$/i.test(asset.name)) preview = buf.toString("utf8").slice(0, 12000);
      } catch {}
    }
    const remote = await remoteAgent({
      userMessage: `Inspect this school file for academic year ${yearId}. File: ${asset.name}. Determine whether it is a student roster, teacher/staff list, class assignment list, or timetable. Extract structured changes and return a reviewable plan; do not guess ambiguous identities.`,
      system: importSystem(yearId),
      file: { name: asset.name, mime: asset.mime, base64, preview },
      context: await buildAIContext(yearId),
    });
    if (remote) return ok({ reply: remote.reply, plan: sanitizePlan(remote.plan), mode: "remote" });
    return ok({ mode: "local", reply: `I staged “${asset.name}” for import review. ${preview ? "Text content is available for matching." : "PDF binary is stored safely and is ready for an AI parser when SCHOOL_AI_URL is connected."} Nothing was changed.` });
  }

  if (body.action === "apply-plan" && body.plan) {
    const result = await applyPlan(user.id, yearId, body.plan);
    return ok({ mode: "local", reply: result.reply, applied: result.applied, conflicts: result.conflicts });
  }

  if (!message) throw new ApiError(400, "Enter a command");

  const remote = await remoteAgent({ userMessage: message, system: commandSystem(yearId), file: null, context: await buildAIContext(yearId) });
  if (remote) {
    const safeActions = remote.actions?.filter((a) => allowedTargets.has(a.command));
    return ok({ reply: remote.reply, actions: safeActions?.length ? safeActions : undefined, plan: sanitizePlan(remote.plan), mode: "remote" });
  }

  if (/generate|issue|create/.test(normalized) && /student/.test(normalized) && /code|codes/.test(normalized)) {
    return ok({ mode: "local", reply: "Student access codes are ready to issue in bulk from the People workflow. Existing codes stay unchanged unless rotation is requested.", actions: [{ label: "Open students", command: "admin-students" }] });
  }
  if (/timetable/.test(normalized)) {
    await audit(user.id, "AI_NAVIGATE", "School", yearId, `AI navigation request: ${message}`);
    return ok({ mode: "local", reply: "Opening the timetable workspace. The safest bulk path is PDF → match teachers/sections/subjects → preview conflicts → apply.", actions: [{ label: "Open timetable", command: "admin-timetable" }] });
  }
  if (/missing|unpublished|results|marks/.test(normalized)) {
    return ok({ mode: "local", reply: "The Results room is the live queue for unpublished assessments and incomplete marks.", actions: [{ label: "Open results", command: "admin-results" }] });
  }
  if (/teacher|teachers|assignment/.test(normalized)) {
    return ok({ mode: "local", reply: "The People/Classes workflows are connected through teacher assignments. I can open the teacher workspace or class matrix next.", actions: [{ label: "Open teachers", command: "admin-teachers" }] });
  }

  const rename = message.match(/(?:rename|change\s+the\s+name\s+of)\s+(.+?)\s+(?:to|into)\s+(.+)$/i);
  if (rename) {
    const before = rename[1].trim().replace(/^student\s+/i, "");
    const after = rename[2].trim();
    const matches = await db.student.findMany({ where: { fullName: { contains: before } }, take: 5, select: { id: true, fullName: true } });
    if (matches.length === 1) {
      const s = matches[0];
      await db.student.update({ where: { id: s.id }, data: { fullName: after, firstName: after.split(/\s+/)[0] ?? after } });
      await audit(user.id, "AI_STUDENT_RENAME", "Student", s.id, `${s.fullName} → ${after}`);
      return ok({ mode: "local", reply: `Updated ${s.fullName} to ${after}. The change is recorded in the audit log.`, actions: [{ label: "Open students", command: "admin-students" }] });
    }
    if (matches.length > 1) return ok({ mode: "local", reply: `I found ${matches.length} matching students. I did not change anything because the match is ambiguous.` });
    return ok({ mode: "local", reply: `I could not find a unique student matching “${before}”. Nothing changed.` });
  }

  return ok({ mode: "local", reply: "I understand school operations, but this command is not safe to execute without a more specific target. Try “open timetable”, “show missing results”, “generate student codes”, or “rename [student] to [new name]”." });
});

function importSystem(yearId: string) {
  return `You are the Comboni School OS import agent for academic year ${yearId}. You read school PDFs, CSVs and text. Extract names, grade/section, family/guardian details, phone numbers, teacher roles, subject assignments and timetables. Never guess. Use the supplied school reference IDs for sections, subjects, teachers and current-year assignments whenever a match is exact. Return JSON-shaped data with: {"reply": string, "plan": {"summary": string, "conflicts": string[], "operations": [...]}}. Operations may be student.upsert, teacher.upsert, assignment.upsert, sectionTeacher.set, timetable.replace. A student operation may match by studentId, exact normalized name and/or guardianPhone and may update grade/section/rollNumber. Preserve historical years: changing a student's current placement must create/update the new year's enrollment, not erase old enrollment history. timetable.replace only replaces slots for listed current-year assignments. Never delete people. Ambiguous rows must go to conflicts instead of being changed.`;
}

async function buildAIContext(yearId: string) {
  const [sections, subjects, teachers, assignments] = await Promise.all([
    db.section.findMany({ include: { grade: true }, orderBy: [{ gradeId: "asc" }, { name: "asc" }] }),
    db.subject.findMany({ select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    db.teacher.findMany({ select: { id: true, fullName: true, email: true }, orderBy: { fullName: "asc" } }),
    db.subjectAssignment.findMany({ where: { academicYearId: yearId }, include: { section: { include: { grade: true } }, subject: { select: { id: true, name: true } }, teacher: { select: { id: true, fullName: true } } }, orderBy: { id: "asc" } }),
  ]);
  return {
    sections: sections.map((s) => ({ id: s.id, label: `Grade ${s.grade.level}${s.name}`, gradeId: s.gradeId })),
    subjects,
    teachers,
    assignments: assignments.map((a) => ({ id: a.id, section: `Grade ${a.section.grade.level}${a.section.name}`, subjectId: a.subject.id, subject: a.subject.name, teacherId: a.teacher.id, teacher: a.teacher.fullName })),
  };
}

function commandSystem(yearId: string) {
  return `You are the Comboni School OS control agent for academic year ${yearId}. You understand people, grade/sections, homeroom teachers, subject assignments, assessments, results, attendance, timetable, news and gallery. You may suggest navigation or return a structured plan, but never invent records. For data changes return a reviewable plan and conflicts. Keep replies concise. Supported operation types: student.upsert, teacher.upsert, assignment.upsert, sectionTeacher.set, timetable.replace.`;
}

function sanitizePlan(raw: unknown): ImportPlan | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const p = raw as Record<string, unknown>;
  if (typeof p.summary !== "string" || !Array.isArray(p.operations)) return undefined;
  return { summary: p.summary.slice(0, 1000), conflicts: Array.isArray(p.conflicts) ? p.conflicts.filter((x): x is string => typeof x === "string").slice(0, 300) : [], operations: p.operations.slice(0, 5000) };
}

function text(v: unknown, max = 240): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}
function normalizeName(v: string) { return v.toLowerCase().replace(/[^a-z0-9\u1200-\u137f]+/g, " ").trim().replace(/\s+/g, " "); }
function code() { return randomBytes(5).toString("base64url").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8).padEnd(8, "X"); }

async function uniqueCode(tx: typeof db) {
  for (let i = 0; i < 8; i++) {
    const c = code();
    const hit = await tx.user.findUnique({ where: { accessCode: c }, select: { id: true } });
    if (!hit) return c;
  }
  throw new ApiError(500, "Could not generate a unique access code");
}

async function applyPlan(actorId: string, yearId: string, plan: ImportPlan) {
  const safe = sanitizePlan(plan);
  if (!safe) throw new ApiError(400, "Invalid import plan");
  if (safe.operations.length > 5000) throw new ApiError(400, "Import plan is too large");
  if (safe.conflicts?.length) throw new ApiError(409, "Resolve the listed import conflicts before applying this plan");

  const conflicts: string[] = [];
  let applied = 0;

  await db.$transaction(async (tx) => {
    for (const raw of safe.operations) {
      if (!raw || typeof raw !== "object") { conflicts.push("Invalid operation row."); continue; }
      const op = raw as Record<string, unknown>;
      const type = text(op.type, 80);
      if (!type) { conflicts.push("Operation has no type."); continue; }

      if (type === "student.upsert") {
        const match = op.match && typeof op.match === "object" ? op.match as Record<string, unknown> : {};
        const data = op.data && typeof op.data === "object" ? op.data as Record<string, unknown> : {};
        const name = text(data.name ?? match.name, 160);
        if (!name) { conflicts.push("Student row has no name."); continue; }
        const phone = text(data.guardianPhone ?? match.guardianPhone, 80);
        const explicitStudentId = text(match.studentId ?? data.studentId, 80);
        const sectionLabel = text(data.section, 40);
        const gradeLevel = Number(data.gradeLevel ?? String(sectionLabel ?? "").match(/\d+/)?.[0] ?? NaN);
        let student = null as { id: string; fullName: string; userId: string | null } | null;
        const candidates = explicitStudentId
          ? await tx.student.findMany({ where: { id: explicitStudentId }, select: { id: true, fullName: true, userId: true }, take: 2 })
          : await tx.student.findMany({ where: { OR: [{ fullName: { equals: name } }, ...(phone ? [{ guardianPhone: phone }] : [])] }, select: { id: true, fullName: true, userId: true }, take: 6 });
        if (candidates.length === 1) student = candidates[0];
        else if (candidates.length > 1) { conflicts.push(`Student “${name}” matched multiple records.`); continue; }
        if (!student) {
          if (!Number.isInteger(gradeLevel) || !sectionLabel || !Number.isFinite(Number(data.rollNumber))) { conflicts.push(`New student “${name}” needs grade, section and roll number.`); continue; }
          const sectionName = sectionLabel.replace(/^grade\s*\d+\s*/i, "").trim() || sectionLabel.replace(/^.*?(?=[A-Z])/, "");
          const grade = await tx.grade.findFirst({ where: { level: gradeLevel } });
          const section = grade ? await tx.section.findFirst({ where: { gradeId: grade.id, name: sectionName.replace(/^\d+/, "") } }) : null;
          if (!grade || !section) { conflicts.push(`Student “${name}” references unknown Grade ${gradeLevel} ${sectionLabel}.`); continue; }
          const studentId = `ST-AI-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;
          const userId = `U-${studentId}`;
          const accessCode = await uniqueCode(tx as unknown as typeof db);
          const studentEmail = `import-${studentId.toLowerCase()}@student.csss.edu.et`;
          await tx.user.create({ data: { id: userId, email: studentEmail, passwordHash: hashPassword(randomBytes(12).toString("hex")), role: "STUDENT", displayName: name, accessCode, accessCodeYearId: yearId, mustResetPassword: true } });
          await tx.student.create({ data: { id: studentId, userId, fullName: name, firstName: text(data.firstName, 100) ?? name.split(/\s+/)[0], sex: text(data.sex, 10) ?? "U", guardianName: text(data.guardianName, 160), guardianPhone: phone, address: text(data.address, 240), photoSynthetic: true } });
          await tx.studentEnrollment.create({ data: { id: `EN-${studentId}-${yearId}`, studentId, academicYearId: yearId, gradeId: grade.id, sectionId: section.id, rollNumber: Number(data.rollNumber), isCurrent: true } });
          applied++;
          continue;
        }
        const newName = text(data.name, 160);
        await tx.student.update({ where: { id: student.id }, data: {
          ...(newName ? { fullName: newName, firstName: text(data.firstName, 100) ?? newName.split(/\s+/)[0] } : {}),
          ...(text(data.sex, 10) ? { sex: text(data.sex, 10)! } : {}),
          ...(phone ? { guardianPhone: phone } : {}),
          ...(text(data.guardianName, 160) ? { guardianName: text(data.guardianName, 160)! } : {}),
          ...(text(data.address, 240) ? { address: text(data.address, 240)! } : {}),
        } });
        if (sectionLabel && Number.isInteger(gradeLevel) && Number.isFinite(Number(data.rollNumber))) {
          const grade = await tx.grade.findFirst({ where: { level: gradeLevel } });
          const sectionName = sectionLabel.replace(/^grade\s*\d+\s*/i, "").trim();
          const section = grade ? await tx.section.findFirst({ where: { gradeId: grade.id, name: sectionName.replace(/^\d+/, "") } }) : null;
          if (!grade || !section) { conflicts.push(`Student “${student.fullName}” references unknown Grade ${gradeLevel} ${sectionLabel}.`); continue; }
          await tx.studentEnrollment.updateMany({ where: { studentId: student.id, academicYearId: yearId }, data: { isCurrent: false } });
          await tx.studentEnrollment.upsert({ where: { studentId_academicYearId: { studentId: student.id, academicYearId: yearId } }, update: { gradeId: grade.id, sectionId: section.id, rollNumber: Number(data.rollNumber), isCurrent: true }, create: { id: `EN-${student.id}-${yearId}`, studentId: student.id, academicYearId: yearId, gradeId: grade.id, sectionId: section.id, rollNumber: Number(data.rollNumber), isCurrent: true } });
        }
        if (student.userId) {
          await tx.user.update({ where: { id: student.userId }, data: { displayName: newName ?? undefined } });
        }
        applied++;
        continue;
      }

      if (type === "teacher.upsert") {
        const match = op.match && typeof op.match === "object" ? op.match as Record<string, unknown> : {};
        const data = op.data && typeof op.data === "object" ? op.data as Record<string, unknown> : {};
        const name = text(data.name ?? match.name, 160);
        const email = text(data.email ?? match.email, 160);
        const explicitTeacherId = text(match.teacherId ?? data.teacherId, 80);
        if (!name && !email) { conflicts.push("Teacher row has no name or email."); continue; }
        const candidates = explicitTeacherId
          ? await tx.teacher.findMany({ where: { id: explicitTeacherId }, take: 2 })
          : await tx.teacher.findMany({ where: email ? { email } : { fullName: { equals: name! } }, take: 5 });
        if (candidates.length > 1) { conflicts.push(`Teacher “${name ?? email}” matched multiple records.`); continue; }
        const teacher = candidates[0];
        if (!teacher) { conflicts.push(`Teacher “${name ?? email}” was not found. Create teachers from the People workflow first.`); continue; }
        await tx.teacher.update({ where: { id: teacher.id }, data: { ...(name ? { fullName: name } : {}), ...(email ? { email } : {}), ...(text(data.phone, 80) ? { phone: text(data.phone, 80)! } : {}), ...(text(data.subjectTaught, 160) ? { subjectTaught: text(data.subjectTaught, 160)! } : {}) } });
        if (teacher.userId && name) await tx.user.update({ where: { id: teacher.userId }, data: { displayName: name } });
        applied++;
        continue;
      }

      if (type === "sectionTeacher.set") {
        const sectionId = text(op.sectionId, 80);
        const teacherId = text(op.teacherId, 80);
        if (!sectionId || !teacherId) { conflicts.push("Homeroom assignment needs sectionId and teacherId."); continue; }
        const [section, teacher] = await Promise.all([tx.section.findUnique({ where: { id: sectionId }, select: { id: true } }), tx.teacher.findUnique({ where: { id: teacherId }, select: { id: true } })]);
        if (!section || !teacher) { conflicts.push(`Unknown section or teacher for homeroom ${sectionId}.`); continue; }
        await tx.section.update({ where: { id: sectionId }, data: { classTeacherId: teacherId } });
        applied++;
        continue;
      }

      if (type === "assignment.upsert") {
        const sectionId = text(op.sectionId, 80); const subjectId = text(op.subjectId, 80); const teacherId = text(op.teacherId, 80); const gradeId = text(op.gradeId, 80);
        if (!sectionId || !subjectId || !teacherId || !gradeId) { conflicts.push("Assignment needs sectionId, subjectId, gradeId and teacherId."); continue; }
        const [section, subject, teacher, grade, year, term] = await Promise.all([
          tx.section.findUnique({ where: { id: sectionId }, select: { id: true, gradeId: true } }),
          tx.subject.findUnique({ where: { id: subjectId }, select: { id: true } }),
          tx.teacher.findUnique({ where: { id: teacherId }, select: { id: true } }),
          tx.grade.findUnique({ where: { id: gradeId }, select: { id: true } }),
          tx.academicYear.findUnique({ where: { id: yearId }, select: { id: true } }),
          tx.term.findFirst({ where: { academicYearId: yearId }, orderBy: { startsAt: "asc" }, select: { id: true } }),
        ]);
        if (!section || !subject || !teacher || !grade || !year || (section.gradeId !== gradeId)) { conflicts.push(`Invalid subject assignment ${sectionId}/${subjectId}/${teacherId}.`); continue; }
        const existing = await tx.subjectAssignment.findFirst({ where: { sectionId, subjectId, academicYearId: yearId } });
        if (existing) await tx.subjectAssignment.update({ where: { id: existing.id }, data: { teacherId, gradeId, termId: term?.id ?? null } });
        else await tx.subjectAssignment.create({ data: { id: `SA-AI-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`, sectionId, subjectId, teacherId, gradeId, academicYearId: year.id, termId: term?.id ?? null } });
        applied++;
        continue;
      }

      if (type === "timetable.replace") {
        const slots = Array.isArray(op.slots) ? op.slots : [];
        const assignmentIds = [...new Set(slots.map((s) => s && typeof s === "object" ? text((s as Record<string, unknown>).subjectAssignmentId, 80) : null).filter((x): x is string => !!x))];
        if (!assignmentIds.length || slots.length > 3000) { conflicts.push("Timetable plan needs supported current-year assignment IDs and fewer than 3000 slots."); continue; }
        const assignments = await tx.subjectAssignment.findMany({ where: { id: { in: assignmentIds }, academicYearId: yearId }, select: { id: true } });
        if (assignments.length !== assignmentIds.length) { conflicts.push("Timetable references an unknown or non-current-year assignment."); continue; }
        await tx.timetableSlot.deleteMany({ where: { subjectAssignmentId: { in: assignmentIds } } } as never);
        for (let i = 0; i < slots.length; i++) {
          const s = slots[i] as Record<string, unknown>;
          const dayOfWeek = Number(s.dayOfWeek), startMinutes = Number(s.startMinutes), endMinutes = Number(s.endMinutes);
          if (!assignmentIds.includes(text(s.subjectAssignmentId, 80) ?? "") || dayOfWeek < 1 || dayOfWeek > 5 || endMinutes <= startMinutes || startMinutes < 0 || endMinutes > 1440) { conflicts.push(`Invalid timetable row ${i + 1}.`); continue; }
          await tx.timetableSlot.create({ data: { id: `TS-AI-${Date.now().toString(36).toUpperCase()}-${i}-${randomBytes(2).toString("hex").toUpperCase()}`, subjectAssignmentId: text(s.subjectAssignmentId, 80)!, dayOfWeek, startMinutes, endMinutes, room: text(s.room, 80) ?? "" } });
        }
        applied++;
        continue;
      }

      conflicts.push(`Unsupported operation: ${type}`);
    }
    if (conflicts.length) throw new ApiError(409, `Import stopped: ${conflicts.slice(0, 6).join(" | ")}`);
  });

  await audit(actorId, "AI_IMPORT_APPLY", "School", yearId, `${safe.summary} · ${applied} operation(s) applied.`);
  return { reply: `${applied} change${applied === 1 ? "" : "s"} applied to ${yearId}. The import is recorded in the audit log.`, applied, conflicts };
}

async function remoteAgent(args: { userMessage: string; system?: string; file: { name: string; mime: string; base64?: string; preview?: string } | null; context?: unknown }) {
  const url = process.env.SCHOOL_AI_URL;
  if (!url) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...(process.env.SCHOOL_AI_KEY ? { Authorization: `Bearer ${process.env.SCHOOL_AI_KEY}` } : {}) },
      body: JSON.stringify({ model: process.env.SCHOOL_AI_MODEL ?? "school-control", system: args.system, message: args.userMessage, context: args.context, file: args.file }),
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data?.reply) return null;
    return { reply: String(data.reply), actions: Array.isArray(data.actions) ? data.actions.filter((a: unknown): a is { label: string; command: string } => !!a && typeof a === "object" && typeof (a as Record<string, unknown>).label === "string" && typeof (a as Record<string, unknown>).command === "string") : undefined, plan: sanitizePlan(data.plan) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
