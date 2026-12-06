import { z } from "zod";
import { db } from "@/lib/db";
import { audit, currentYearId, currentTermId, notify, notifyMany } from "@/lib/compute";

/* ============================================================
   MENTOR — TEACHER AI TOOL REGISTRY
   Every tool is hard-scoped to THIS teacher: their classes,
   their subjects, their marks, their homeroom. No tool can
   touch another teacher's data, school structure, or users.
   Every write is Zod-validated and audited.
   ============================================================ */

export type TeacherToolCtx = {
  userId: string;
  teacherId: string;
  displayName: string;
  teacherName: string;
  homeroomSectionId: string | null;
  canPostNews: boolean;
  canPostGallery: boolean;
};

export type ToolResult = {
  /** short action label for the timeline, e.g. "Entered 42 marks" */
  label: string;
  /** one-line plain summary for the agent */
  detail: string;
  /** structured payload for the UI (tables etc.) */
  data?: unknown;
};

export type AgentStep = {
  tool: string;
  label: string;
  detail: string;
  ok: boolean;
  ms: number;
  data?: unknown;
};

export type ToolDef = {
  name: string;
  description: string;
  /** compact human-readable arg spec shown to the model */
  spec: Record<string, string>;
  schema: z.ZodType<any, any>;
  run: (args: any, ctx: TeacherToolCtx) => Promise<ToolResult>;
};

/* ---------------- shared helpers ---------------- */

function normalizeName(v: string): string {
  return v.toLowerCase().replace(/[^a-z0-9\u1200-\u137f]+/g, " ").trim().replace(/\s+/g, " ");
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

/** "11A" | "Grade 11 A" | "grade 11 section A" → { gradeLevel, letter } */
function parseClassString(raw: string): { level: number | null; letter: string | null } {
  const m = /(\d{1,2})\s*(?:grade|section)?\s*([A-Fa-f])?\b/.exec(raw.replace(/grade/i, " "));
  const level = m ? Number(m[1]) : null;
  const letters = raw.match(/([A-Fa-f])(?![a-z])/g);
  return { level: level && level >= 9 && level <= 12 ? level : null, letter: letters?.length ? letters[0].toUpperCase() : null };
}

/** the teacher's SubjectAssignments for the current year, optionally filtered to one class */
async function myAssignments(ctx: TeacherToolCtx, classHint?: string) {
  const yearId = await currentYearId();
  let extra: Record<string, unknown> = {};
  if (classHint) {
    const { level, letter } = parseClassString(classHint);
    extra = level
      ? { section: { grade: { level }, ...(letter ? { name: letter } : {}) } }
      : { sectionId: classHint.toUpperCase() };
  }
  return db.subjectAssignment.findMany({
    where: { teacherId: ctx.teacherId, academicYearId: yearId, ...extra },
    include: { subject: true, section: { include: { grade: true } }, term: true },
    orderBy: [{ sectionId: "asc" }, { subject: { name: "asc" } }],
  });
}

/** resolve ONE of the teacher's assignments from a class hint like "11A" or "Physics 11A"; throw a helpful error otherwise */
async function myAssignment(ctx: TeacherToolCtx, classHint: string, subjectHint?: string) {
  const list = await myAssignments(ctx);
  if (!list.length) throw new Error("You have no class assignments for the current year.");
  const { level, letter } = parseClassString(classHint ?? "");
  const normSubject = subjectHint ? normalizeName(subjectHint) : null;
  let matches = list.filter((a) => {
    const secOk = level ? a.section.grade.level === level && (!letter || a.section.name === letter) : true;
    const secIdOk = !level ? a.sectionId.toUpperCase() === (classHint ?? "").toUpperCase() : false;
    const subjOk = !normSubject || normalizeName(a.subject.name).includes(normSubject) || a.subject.code.toLowerCase() === (subjectHint ?? "").toLowerCase();
    return (secOk || secIdOk) && subjOk;
  });
  if (matches.length > 1) {
    matches = list.filter((a) => {
      const secOk = level ? a.section.grade.level === level && (!letter || a.section.name === letter) : a.sectionId.toUpperCase() === (classHint ?? "").toUpperCase();
      return secOk;
    });
  }
  if (matches.length === 1) return matches[0];
  if (matches.length === 0) {
    throw new Error(`No matching class among YOUR assignments for "${classHint}". Your classes: ${list.map((a) => `Grade ${a.section.grade.level}${a.section.name} · ${a.subject.name}`).join("; ")}.`);
  }
  throw new Error(`"${classHint}" matches several of your classes: ${matches.map((a) => `Grade ${a.section.grade.level}${a.section.name} · ${a.subject.name}`).join("; ")}. Mention the subject too.`);
}

/** section ids the teacher works with (taught sections + homeroom) */
async function mySectionIds(ctx: TeacherToolCtx): Promise<string[]> {
  const yearId = await currentYearId();
  const taught = await db.subjectAssignment.findMany({ where: { teacherId: ctx.teacherId, academicYearId: yearId }, select: { sectionId: true } });
  const ids = new Set(taught.map((t) => t.sectionId));
  if (ctx.homeroomSectionId) ids.add(ctx.homeroomSectionId);
  return [...ids];
}

/** find a student AMONG the teacher's own classes (ST-id, exact name, or unique partial) */
async function myStudent(ctx: TeacherToolCtx, query: string) {
  const yearId = await currentYearId();
  const sectionIds = await mySectionIds(ctx);
  if (!sectionIds.length) throw new Error("You have no classes this year.");
  const q = query.trim();
  const scope = { enrollments: { some: { isCurrent: true, academicYearId: yearId, sectionId: { in: sectionIds } } } };
  if (/^ST-/i.test(q)) {
    const byId = await db.student.findFirst({ where: { id: q.toUpperCase(), ...scope } });
    if (byId) return byId;
    throw new Error(`Student ${q} is not in any of your classes (or does not exist).`);
  }
  const exact = await db.student.findMany({ where: { fullName: q, ...scope } });
  if (exact.length === 1) return exact[0];
  const partial = await db.student.findMany({ where: { fullName: { contains: q }, ...scope }, take: 10 });
  const norm = normalizeName(q);
  const scored = partial.filter((s) => normalizeName(s.fullName).includes(norm));
  if (exact.length > 1 || scored.length > 1) {
    throw new Error(`"${query}" matches several students in your classes. Use the student ID (ST-…) or a more exact name.`);
  }
  if (scored.length === 1) return scored[0];
  if (exact.length === 1) return exact[0];
  return null;
}

/** resolve one of the teacher's assessments by id, name, or "name + class" */
async function myAssessment(ctx: TeacherToolCtx, query: string, classHint?: string) {
  const yearId = await currentYearId();
  const where = {
    subjectAssignment: { teacherId: ctx.teacherId, academicYearId: yearId },
    ...(classHint ? { subjectAssignment: { teacherId: ctx.teacherId, academicYearId: yearId, ...(parseClassString(classHint).level ? { section: { grade: { level: parseClassString(classHint).level } } } : {}) } } : {}),
  };
  const q = query.trim();
  const byId = /^AS-/i.test(q) ? await db.assessment.findFirst({ where: { id: q.toUpperCase(), ...where }, include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } } } }) : null;
  if (byId) return byId;
  const byName = await db.assessment.findMany({
    where: { name: { contains: q }, ...where },
    include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } } },
    orderBy: { date: "desc" },
    take: 12,
  });
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) {
    throw new Error(`Several of your assessments match "${query}": ${byName.map((a) => `${a.name} (AS-id ${a.id}, Grade ${a.subjectAssignment.section.grade.level}${a.subjectAssignment.section.name}, ${a.status})`).join("; ")}. Give the AS-id or add the class.`);
  }
  throw new Error(`No assessment of yours matches "${query}". Use list_assessments to see them.`);
}

/** roster of one of the teacher's sections (or homeroom) in roll order */
async function rosterOf(sectionId: string, yearId: string) {
  return db.studentEnrollment.findMany({
    where: { sectionId, isCurrent: true, academicYearId: yearId, student: { status: "ACTIVE" } },
    include: { student: { select: { id: true, fullName: true, sex: true, guardianName: true, guardianPhone: true, userId: true } } },
    orderBy: { rollNumber: "asc" },
  });
}

const ASSESSMENT_TYPES = ["TEST", "ASSIGNMENT", "MIDTERM", "FINAL", "PRACTICAL", "PROJECT", "QUIZ"] as const;
const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const;

/* ============================================================
   TOOLS
   ============================================================ */

const myDay: ToolDef = {
  name: "my_day",
  description: "Your teaching day: today's lessons (with times and rooms), pending marks, homeroom attendance status, unread alerts. Start here for 'what's happening today'.",
  spec: {},
  schema: z.object({}).passthrough(),
  run: async (_a, ctx) => {
    const yearId = await currentYearId();
    const termId = await currentTermId();
    const now = new Date();
    const day = now.getUTCDay();
    const minutesNow = now.getUTCHours() * 60 + now.getUTCMinutes();
    const slots = await db.timetableSlot.findMany({
      where: { subjectAssignment: { teacherId: ctx.teacherId, academicYearId: yearId }, dayOfWeek: day >= 1 && day <= 5 ? day : 1 },
      include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } } },
      orderBy: { startMinutes: "asc" },
    });
    const [pending, requests, unread, year, term] = await Promise.all([
      db.assessment.findMany({
        where: { subjectAssignment: { teacherId: ctx.teacherId, academicYearId: yearId }, status: { in: ["DRAFT", "REVIEW"] } },
        include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } }, _count: { select: { results: true } } },
        orderBy: { date: "asc" },
        take: 12,
      }),
      db.request.count({ where: { status: "PENDING", student: { enrollments: { some: { isCurrent: true, academicYearId: yearId, sectionId: { in: await mySectionIds(ctx) } } } } } }),
      db.notification.count({ where: { userId: ctx.userId, readAt: null } }),
      db.academicYear.findUnique({ where: { id: yearId }, select: { name: true } }),
      termId ? db.term.findUnique({ where: { id: termId }, select: { name: true } }) : null,
    ]);
    const lessons = slots.map((s) => {
      const label = `Grade ${s.subjectAssignment.section.grade.level}${s.subjectAssignment.section.name}`;
      const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      return {
        class: label,
        subject: s.subjectAssignment.subject.name,
        time: `${fmt(s.startMinutes)}–${fmt(s.endMinutes)}`,
        room: s.room ?? "—",
        state: minutesNow < s.startMinutes ? "upcoming" : minutesNow <= s.endMinutes ? "in progress" : "done",
      };
    });
    return {
      label: "My day",
      detail: `${lessons.length} lesson(s) listed · ${pending.length} assessments need marks · ${requests} pending student request(s).`,
      data: {
        teacher: ctx.teacherName,
        year: year?.name ?? yearId,
        term: term?.name ?? null,
        today: todayISO(),
        lessons,
        needsMarks: pending.map((a) => ({ id: a.id, name: a.name, class: `Grade ${a.subjectAssignment.section.grade.level}${a.subjectAssignment.section.name}`, subject: a.subjectAssignment.subject.name, status: a.status, entered: a._count.results })),
        pendingRequests: requests,
        unreadAlerts: unread,
        homeroom: ctx.homeroomSectionId ?? null,
      },
    };
  },
};

const myClasses: ToolDef = {
  name: "my_classes",
  description: "All classes you teach this year: subject, section, roster size, assessments and their statuses, term completion. Optional subject filter.",
  spec: { subject: "string? — subject name fragment" },
  schema: z.object({ subject: z.string().optional() }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const termId = await currentTermId();
    const list = await myAssignments(ctx);
    const filtered = args.subject ? list.filter((a) => normalizeName(a.subject.name).includes(normalizeName(args.subject ?? ""))) : list;
    const ids = filtered.map((a) => a.id);
    const counts = await db.studentEnrollment.groupBy({ by: ["sectionId"], where: { isCurrent: true, academicYearId: yearId, sectionId: { in: filtered.map((a) => a.sectionId) } }, _count: { _all: true } });
    const assessments = await db.assessment.findMany({ where: { subjectAssignmentId: { in: ids } }, select: { subjectAssignmentId: true, status: true } });
    const completions = termId ? await db.termCompletion.findMany({ where: { termId, subjectAssignmentId: { in: ids } }, select: { subjectAssignmentId: true } }) : [];
    const rows = filtered.map((a) => {
      const roster = counts.find((c) => c.sectionId === a.sectionId)?._count._all ?? 0;
      const mine = assessments.filter((x) => x.subjectAssignmentId === a.id);
      return {
        class: `Grade ${a.section.grade.level}${a.section.name}`,
        subject: a.subject.name,
        assignmentId: a.id,
        students: roster,
        assessments: mine.length,
        draft: mine.filter((m) => m.status === "DRAFT").length,
        review: mine.filter((m) => m.status === "REVIEW").length,
        published: mine.filter((m) => m.status === "PUBLISHED").length,
        semesterFinished: completions.some((c) => c.subjectAssignmentId === a.id),
      };
    });
    return {
      label: `My ${rows.length} classes`,
      detail: rows.map((r) => `${r.class} · ${r.subject} (${r.students} students)`).join("; ") || "No classes.",
      data: { rows },
    };
  },
};

const myStudents: ToolDef = {
  name: "my_students",
  description: "Roster of one of your classes (e.g. '11A') or your homeroom: roll number, name, sex, guardian, contact. Optional name search within it.",
  spec: { class: "string — class like '11A', or 'homeroom'", search: "string? — name fragment" },
  schema: z.object({ class: z.string().min(1), search: z.string().optional() }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    let sectionId: string | null = null;
    let label = "";
    if (/homeroom/i.test(args.class)) {
      if (!ctx.homeroomSectionId) throw new Error("You are not a homeroom (class) teacher this year.");
      sectionId = ctx.homeroomSectionId;
      const sec = await db.section.findUnique({ where: { id: sectionId }, include: { grade: true } });
      label = `Grade ${sec?.grade.level}${sec?.name} (homeroom)`;
    } else {
      const assignments = await myAssignments(ctx, args.class);
      const { level, letter } = parseClassString(args.class);
      const section = await db.section.findFirst({
        where: { ...(level ? { grade: { level }, ...(letter ? { name: letter } : {}) } : { id: args.class.toUpperCase() }) },
      });
      if (!section) throw new Error(`Could not find a section for "${args.class}". Use my_classes to list your class ids.`);
      const sectionIds = new Set(assignments.map((a) => a.sectionId));
      if (!sectionIds.has(section.id) && section.id !== ctx.homeroomSectionId) {
        throw new Error(`Grade ${section.grade.level}${section.name} is not one of your classes. Your sections: ${[...sectionIds].join(", ")}.`);
      }
      sectionId = section.id;
      label = `Grade ${section.grade.level}${section.name}`;
    }
    let roster = await rosterOf(sectionId, yearId);
    if (args.search) {
      const norm = normalizeName(args.search ?? "");
      roster = roster.filter((r) => normalizeName(r.student.fullName).includes(norm));
    }
    return {
      label: `Roster · ${label}`,
      detail: `${roster.length} students in ${label}.`,
      data: {
        class: label,
        rows: roster.map((r) => ({
          id: r.student.id,
          roll: r.rollNumber,
          name: r.student.fullName,
          sex: r.student.sex,
          guardian: r.student.guardianName ?? "—",
          guardianPhone: r.student.guardianPhone ?? "—",
          hasAccount: !!r.student.userId,
        })),
      },
    };
  },
};

const studentCard: ToolDef = {
  name: "student_card",
  description: "360° card of one student from YOUR classes: class & roll, guardian, their marks in YOUR subject, attendance summary, requests. Accepts ST-id or name.",
  spec: { query: "string — ST- id or full name (required)" },
  schema: z.object({ query: z.string().min(2) }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const student = await myStudent(ctx, args.query);
    if (!student) throw new Error(`No student named "${args.query}" in your classes. Use my_students with a class to see the roster.`);
    const [enrollment] = await db.studentEnrollment.findMany({
      where: { studentId: student.id, isCurrent: true, academicYearId: yearId },
      include: { section: { include: { grade: true } } },
      take: 1,
    });
    const myResults = await db.result.findMany({
      where: { studentId: student.id, assessment: { subjectAssignment: { teacherId: ctx.teacherId, academicYearId: yearId } } },
      include: { assessment: { include: { subjectAssignment: { include: { subject: true } } } } },
      orderBy: { updatedAt: "desc" },
      take: 20,
    });
    const attendance = await db.dailyAttendance.findMany({
      where: { studentId: student.id, sectionId: enrollment?.sectionId ?? ctx.homeroomSectionId ?? "___", academicYearId: yearId },
      select: { status: true },
    });
    const attSummary = attendance.length
      ? {
          recorded: attendance.length,
          present: attendance.filter((a) => a.status === "PRESENT").length,
          late: attendance.filter((a) => a.status === "LATE").length,
          absent: attendance.filter((a) => a.status === "ABSENT").length,
          excused: attendance.filter((a) => a.status === "EXCUSED").length,
        }
      : null;
    const subjectAvg = myResults.length
      ? Math.round((myResults.reduce((sum, r) => sum + (r.score / Math.max(r.assessment.maxScore, 1)) * 100, 0) / myResults.length) * 10) / 10
      : null;
    return {
      label: `Card · ${student.fullName}`,
      detail: `${student.fullName} (${student.id}) — ${enrollment ? `Grade ${enrollment.section.grade.level}${enrollment.section.name} roll ${enrollment.rollNumber}` : "no current class"} — your subject average ${subjectAvg ?? "n/a"}%.`,
      data: {
        identity: { id: student.id, name: student.fullName, sex: student.sex, guardian: student.guardianName, guardianPhone: student.guardianPhone, status: student.status },
        class: enrollment ? { label: `Grade ${enrollment.section.grade.level}${enrollment.section.name}`, roll: enrollment.rollNumber, room: enrollment.section.room } : null,
        yourSubject: {
          results: myResults.map((r) => ({ assessment: r.assessment.name, score: r.score, max: r.assessment.maxScore, status: r.assessment.status, corrected: !!r.correctedById })),
          average: subjectAvg,
        },
        attendance: attSummary,
      },
    };
  },
};

const listAssessments: ToolDef = {
  name: "list_assessments",
  description: "Your assessments (marks sheets): status DRAFT/REVIEW/PUBLISHED, entered count vs roster size, dates. Filter by class or status.",
  spec: { class: "string? — like '11A'", status: "string? — DRAFT|REVIEW|PUBLISHED", limit: "number? default 30" },
  schema: z.object({ class: z.string().optional(), status: z.string().optional(), limit: z.number().int().min(1).max(100).optional() }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const assignments = await myAssignments(ctx, args.class);
    const list = await db.assessment.findMany({
      where: {
        subjectAssignmentId: { in: assignments.map((a) => a.id) },
        ...(args.status ? { status: args.status } : {}),
      },
      include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } }, _count: { select: { results: true } } },
      orderBy: { date: "desc" },
      take: args.limit ?? 30,
    });
    const rosterSizes = new Map<string, number>();
    for (const a of assignments) {
      if (!rosterSizes.has(a.sectionId)) {
        rosterSizes.set(a.sectionId, await db.studentEnrollment.count({ where: { sectionId: a.sectionId, isCurrent: true, academicYearId: yearId } }));
      }
    }
    const rows = list.map((a) => {
      const roster = rosterSizes.get(a.subjectAssignment.sectionId) ?? 0;
      return {
        id: a.id,
        name: a.name,
        type: a.type,
        class: `Grade ${a.subjectAssignment.section.grade.level}${a.subjectAssignment.section.name}`,
        subject: a.subjectAssignment.subject.name,
        maxScore: a.maxScore,
        status: a.status,
        entered: a._count.results,
        roster,
        missing: Math.max(0, roster - a._count.results),
        date: a.date.toISOString().slice(0, 10),
      };
    });
    return {
      label: `${rows.length} assessments`,
      detail: rows.slice(0, 8).map((r) => `${r.name} · ${r.class} (${r.status}, ${r.entered}/${r.roster})`).join(" · ") || "No assessments yet.",
      data: { rows },
    };
  },
};

const createAssessment: ToolDef = {
  name: "create_assessment",
  description: "Create a new marks sheet (assessment) for one of YOUR classes: name, type, max score, date. Returns the AS-id ready for enter_marks.",
  spec: { class: "string — like '11A' (required)", name: "string — e.g. 'Unit 3 Quiz' (required)", type: "string — TEST|ASSIGNMENT|MIDTERM|FINAL|PRACTICAL|PROJECT|QUIZ (required)", maxScore: "number — e.g. 20 (required)", date: "string? — YYYY-MM-DD, default today", subject: "string? — when you teach two subjects in one class" },
  schema: z.object({
    class: z.string().min(1),
    name: z.string().min(2).max(80),
    type: z.enum(ASSESSMENT_TYPES),
    maxScore: z.number().min(1).max(500),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    subject: z.string().optional(),
  }),
  run: async (args, ctx) => {
    const termId = await currentTermId();
    const assignment = await myAssignment(ctx, args.class, args.subject);
    const exists = await db.assessment.findFirst({ where: { subjectAssignmentId: assignment.id, name: args.name } });
    if (exists) throw new Error(`An assessment named "${args.name}" already exists for that class (${exists.id}, ${exists.status}). Use enter_marks on it instead.`);
    const assessment = await db.assessment.create({
      data: {
        id: `AS-${Date.now().toString(36).toUpperCase()}`,
        subjectAssignmentId: assignment.id,
        name: args.name,
        type: args.type,
        maxScore: args.maxScore,
        date: new Date(`${args.date ?? todayISO()}T00:00:00.000Z`),
        termId: termId || null,
        status: "DRAFT",
        createdByTeacherId: ctx.teacherId,
      },
    });
    await audit(ctx.userId, "ASSESSMENT_CREATE", "Assessment", assessment.id, `${ctx.teacherName} created ${args.name} (${args.type}, max ${args.maxScore}) for Grade ${assignment.section.grade.level}${assignment.section.name} ${assignment.subject.name}`);
    return {
      label: `Created ${args.name}`,
      detail: `Assessment ${assessment.id} (${args.name}, ${args.type}, max ${args.maxScore}) created for Grade ${assignment.section.grade.level}${assignment.section.name} · ${assignment.subject.name}. Status DRAFT — enter marks next.`,
      data: { id: assessment.id, name: assessment.name, type: assessment.type, maxScore: assessment.maxScore, status: assessment.status, class: `Grade ${assignment.section.grade.level}${assignment.section.name}`, subject: assignment.subject.name },
    };
  },
};

const enterMarks: ToolDef = {
  name: "enter_marks",
  description: "Enter marks on one of your assessments: list of {student (ST-id or name), score}. Upserts — re-entering a score updates it. Only while DRAFT/REVIEW.",
  spec: { assessment: "string — AS-id or name (required)", scores: "array of {student: string, score: number} (required)", class: "string? — like '11A' to disambiguate" },
  schema: z.object({
    assessment: z.string().min(1),
    class: z.string().optional(),
    scores: z.array(z.object({ student: z.string().min(2), score: z.number().min(0).max(500) })).min(1).max(80),
  }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const assessment = await myAssessment(ctx, args.assessment, args.class);
    if (assessment.status === "PUBLISHED") throw new Error(`${assessment.name} is already PUBLISHED — use correct_mark for individual fixes.`);
    const sectionId = assessment.subjectAssignment.sectionId;
    const roster = await rosterOf(sectionId, yearId);
    const byId = new Map(roster.map((r) => [r.student.id, r.student]));
    const resolved: { studentId: string; score: number }[] = [];
    const skipped: string[] = [];
    for (const s of args.scores) {
      let student = /^ST-/i.test(s.student) ? byId.get(s.student.toUpperCase()) ?? null : null;
      if (!student) {
        const found = await myStudent(ctx, s.student);
        if (!found || !byId.has(found.id)) { skipped.push(`${s.student} (not in this class)`); continue; }
        student = found;
      }
      if (s.score > assessment.maxScore) { skipped.push(`${student.fullName} (score ${s.score} > max ${assessment.maxScore})`); continue; }
      resolved.push({ studentId: student.id, score: s.score });
    }
    if (!resolved.length) throw new Error(`No valid scores to enter. Skipped: ${skipped.join("; ")}`);
    await db.$transaction(
      resolved.map((r) =>
        db.result.upsert({
          where: { assessmentId_studentId: { assessmentId: assessment.id, studentId: r.studentId } },
          create: { assessmentId: assessment.id, studentId: r.studentId, score: r.score },
          update: { score: r.score, correctedById: null, correctionReason: null, updatedAt: new Date() },
        }),
      ),
    );
    const entered = await db.result.count({ where: { assessmentId: assessment.id } });
    const status = assessment.status === "REVIEW" ? "REVIEW" : entered >= roster.length ? "REVIEW" : assessment.status;
    if (status !== assessment.status) await db.assessment.update({ where: { id: assessment.id }, data: { status } });
    await audit(ctx.userId, "MARKS_ENTER", "Assessment", assessment.id, `${ctx.teacherName} entered/updated ${resolved.length} scores on ${assessment.name} (${entered}/${roster.length} total)`);
    return {
      label: `Entered ${resolved.length} marks`,
      detail: `${assessment.name}: ${entered}/${roster.length} scores recorded${skipped.length ? ` · skipped: ${skipped.join("; ")}` : ""}.`,
      data: { assessment: assessment.name, id: assessment.id, entered: entered, roster: roster.length, status, skipped },
    };
  },
};

const publishResults: ToolDef = {
  name: "publish_results",
  description: "Publish one of your assessments: results become visible to students, the homeroom teacher is notified, everything is audited. All students must have scores.",
  spec: { assessment: "string — AS-id or name (required)", class: "string? — like '11A' to disambiguate" },
  schema: z.object({ assessment: z.string().min(1), class: z.string().optional() }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    // resolve with scoping (AS-id or name), then load the full graph needed for publish
    const scoped = await myAssessment(ctx, args.assessment, args.class);
    const assessment = await db.assessment.findUnique({
      where: { id: scoped.id },
      include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true, classTeacher: { include: { user: true } } } }, teacher: true } }, results: true },
    });
    if (!assessment) throw new Error("Assessment not found.");
    if (assessment.status === "PUBLISHED") throw new Error(`${assessment.name} is already published.`);
    const roster = await rosterOf(assessment.subjectAssignment.sectionId, yearId);
    const have = new Set(assessment.results.map((r) => r.studentId));
    const missing = roster.filter((r) => !have.has(r.student.id));
    if (missing.length) throw new Error(`${missing.length} students still missing scores (${missing.slice(0, 5).map((m) => m.student.fullName).join(", ")}…). Enter them first with enter_marks.`);
    await db.assessment.update({ where: { id: assessment.id }, data: { status: "PUBLISHED", publishedAt: new Date() } });
    const subject = assessment.subjectAssignment.subject.name;
    const sectionLabel = `Grade ${assessment.subjectAssignment.section.grade.level}${assessment.subjectAssignment.section.name}`;
    await notifyMany(
      roster.filter((r) => r.student.userId).map((r) => r.student.userId as string),
      "RESULT_PUBLISHED",
      `New ${subject} result published`,
      `Your ${assessment.name} result is now available on your subject page.`,
      `subjects:${assessment.subjectAssignment.subjectId}`,
    );
    const ct = assessment.subjectAssignment.section.classTeacher?.user;
    if (ct && ct.id !== ctx.userId) {
      const average = assessment.results.length
        ? Math.round((assessment.results.reduce((sum, r) => sum + (r.score / Math.max(assessment.maxScore, 1)) * 100, 0) / assessment.results.length) * 10) / 10
        : null;
      await notify(ct.id, "RESULT_PUBLISHED", `${subject} · ${sectionLabel}`, `${assessment.name} published · class average ${average ?? "—"}%.`, `teacher-section-results:${assessment.subjectAssignment.sectionId}`);
    }
    await audit(ctx.userId, "RESULT_PUBLISH", "Assessment", assessment.id, `${ctx.teacherName} published ${subject} ${assessment.name} — ${roster.length} results to ${sectionLabel}`);
    return {
      label: `Published ${assessment.name}`,
      detail: `${assessment.name} published — ${roster.length} students can see their ${subject} result; homeroom teacher notified.`,
      data: { assessment: assessment.name, class: sectionLabel, subject, published: roster.length },
    };
  },
};

const correctMark: ToolDef = {
  name: "correct_mark",
  description: "Fix one student's score on one of your PUBLISHED assessments (records the correction trail + notifies the student). Also works on drafts.",
  spec: { assessment: "string — AS-id or name (required)", student: "string — ST-id or name (required)", newScore: "number (required)", reason: "string — why (required, at least 4 chars)" },
  schema: z.object({
    assessment: z.string().min(1),
    student: z.string().min(2),
    newScore: z.number().min(0).max(500),
    reason: z.string().min(4).max(300),
    class: z.string().optional(),
  }),
  run: async (args, ctx) => {
    const assessment = await myAssessment(ctx, args.assessment, args.class);
    const student = await myStudent(ctx, args.student);
    if (!student) throw new Error(`Student "${args.student}" not found in your classes.`);
    const current = await db.result.findUnique({ where: { assessmentId_studentId: { assessmentId: assessment.id, studentId: student.id } } });
    if (!current) throw new Error(`${student.fullName} has no score on ${assessment.name} yet — use enter_marks.`);
    if (args.newScore > assessment.maxScore) throw new Error(`Score ${args.newScore} exceeds the maximum (${assessment.maxScore}).`);
    const updated = await db.result.update({
      where: { id: current.id },
      data: {
        score: args.newScore,
        ...(assessment.status === "PUBLISHED" ? { originalScore: current.originalScore ?? current.score, correctedById: ctx.teacherId, correctedAt: new Date(), correctionReason: args.reason } : {}),
        updatedAt: new Date(),
      },
    });
    if (student.userId && assessment.status === "PUBLISHED") {
      await notify(student.userId, "RESULT_CORRECTED", `${assessment.subjectAssignment.subject.name} mark corrected`, `Your ${assessment.name} score was reviewed and updated.`, `subjects:${assessment.subjectAssignment.subjectId}`);
    }
    await audit(ctx.userId, "RESULT_CORRECT", "Result", updated.id, `${ctx.teacherName} corrected ${student.fullName} on ${assessment.name}: ${current.score} → ${args.newScore} (${args.reason})`);
    return {
      label: `Corrected ${student.fullName}`,
      detail: `${assessment.name}: ${current.score} → ${args.newScore} for ${student.fullName} (${args.reason}).`,
      data: { assessment: assessment.name, student: student.fullName, from: current.score, to: args.newScore, reason: args.reason },
    };
  },
};

const homeroomRegister: ToolDef = {
  name: "homeroom_register",
  description: "Your homeroom's daily attendance register for a date (default today): each student's saved status + who is absent. Homeroom teachers only.",
  spec: { date: "string? — YYYY-MM-DD, default today" },
  schema: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
  run: async (args, ctx) => {
    if (!ctx.homeroomSectionId) throw new Error("You are not a homeroom (class) teacher, so there is no daily register for you.");
    const yearId = await currentYearId();
    const dateStr = args.date ?? todayISO();
    const day = new Date(`${dateStr}T00:00:00.000Z`);
    const roster = await rosterOf(ctx.homeroomSectionId, yearId);
    const records = await db.dailyAttendance.findMany({ where: { date: day, sectionId: ctx.homeroomSectionId }, select: { studentId: true, status: true, note: true } });
    const byStudent = new Map(records.map((r) => [r.studentId, r]));
    const rows = roster.map((r) => {
      const rec = byStudent.get(r.student.id);
      return { id: r.student.id, roll: r.rollNumber, name: r.student.fullName, status: rec?.status ?? "NOT_RECORDED", note: rec?.note ?? null };
    });
    const summary = records.length
      ? {
          recorded: records.length,
          present: records.filter((r) => r.status === "PRESENT").length,
          late: records.filter((r) => r.status === "LATE").length,
          absent: records.filter((r) => r.status === "ABSENT").length,
          excused: records.filter((r) => r.status === "EXCUSED").length,
        }
      : null;
    return {
      label: `Register · ${dateStr}`,
      detail: summary ? `${summary.present} present · ${summary.late} late · ${summary.absent} absent · ${summary.excused} excused of ${roster.length}.` : `No attendance recorded yet for ${dateStr}.`,
      data: { date: dateStr, summary, rows },
    };
  },
};

const takeAttendance: ToolDef = {
  name: "take_attendance",
  description: "Save your homeroom's daily register for a date: marks like [{student, status: PRESENT|ABSENT|LATE|EXCUSED}]. Absentees are notified; re-saving updates safely. Homeroom teachers only.",
  spec: { date: "string? — YYYY-MM-DD default today", marks: "array of {student: string, status: string} (required)" },
  schema: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    marks: z.array(z.object({ student: z.string().min(2), status: z.enum(ATTENDANCE_STATUSES), note: z.string().max(140).optional() })).min(1).max(80),
  }),
  run: async (args, ctx) => {
    if (!ctx.homeroomSectionId) throw new Error("You are not a homeroom (class) teacher, so you cannot record the daily register.");
    const dateStr = args.date ?? todayISO();
    if (dateStr > todayISO()) throw new Error("Future dates cannot be recorded.");
    const day = new Date(`${dateStr}T00:00:00.000Z`);
    const yearId = await currentYearId();
    const roster = await rosterOf(ctx.homeroomSectionId, yearId);
    const byId = new Map(roster.map((r) => [r.student.id, r]));
    const records: { studentId: string; status: string; note?: string }[] = [];
    for (const m of args.marks) {
      const student = /^ST-/i.test(m.student) ? byId.get(m.student.toUpperCase()) ?? null : await myStudent(ctx, m.student);
      if (!student || !byId.has(student.id)) continue;
      records.push({ studentId: student.id, status: m.status, note: m.note });
    }
    if (!records.length) throw new Error("None of the given students belong to your homeroom.");
    const ops = records.map((r) =>
      db.dailyAttendance.upsert({
        where: { studentId_date: { studentId: r.studentId, date: day } },
        create: { id: `AT-${dateStr}-${r.studentId}`, studentId: r.studentId, sectionId: ctx.homeroomSectionId as string, date: day, status: r.status, note: r.note ?? null, recordedByTeacherId: ctx.teacherId, academicYearId: yearId },
        update: { status: r.status, note: r.note ?? null, recordedByTeacherId: ctx.teacherId, recordedAt: new Date() },
      }),
    );
    await db.$transaction(ops);
    // notify absent students
    const absentees = records.filter((r) => r.status === "ABSENT");
    if (absentees.length) {
      const users = await db.student.findMany({ where: { id: { in: absentees.map((a) => a.studentId) } }, select: { id: true, userId: true, fullName: true } });
      await notifyMany(
        users.filter((u) => u.userId).map((u) => u.userId as string),
        "ANNOUNCEMENT",
        "Absence recorded",
        `You were marked absent on ${dateStr}. Talk to your homeroom teacher if this is wrong.`,
        "attendance",
      );
    }
    await audit(ctx.userId, "DAILY_ATTENDANCE_SAVE", "DailyAttendance", `${ctx.homeroomSectionId}:${dateStr}`, `${ctx.teacherName} saved ${records.length} records (${absentees.length} absent) for ${dateStr}`);
    return {
      label: `Register saved · ${records.length}`,
      detail: `${dateStr}: ${records.filter((r) => r.status === "PRESENT").length} present, ${absentees.length} absent, ${records.filter((r) => r.status === "LATE").length} late.`,
      data: { date: dateStr, saved: records.length, absent: absentees.length },
    };
  },
};

const homeroomMatrix: ToolDef = {
  name: "homeroom_matrix",
  description: "Your homeroom's subject matrix: every student × every subject average + overall. The full class performance picture. Homeroom teachers only.",
  spec: { subject: "string? — limit to one subject column" },
  schema: z.object({ subject: z.string().optional() }),
  run: async (args, ctx) => {
    if (!ctx.homeroomSectionId) throw new Error("You are not a homeroom (class) teacher.");
    const yearId = await currentYearId();
    const section = await db.section.findUnique({ where: { id: ctx.homeroomSectionId }, include: { grade: true } });
    const assignments = await db.subjectAssignment.findMany({
      where: { sectionId: ctx.homeroomSectionId, academicYearId: yearId },
      include: { subject: true, teacher: { select: { fullName: true, title: true } } },
      orderBy: { subject: { name: "asc" } },
    });
    const filtered = args.subject ? assignments.filter((a) => normalizeName(a.subject.name).includes(normalizeName(args.subject ?? ""))) : assignments;
    const results = await db.result.findMany({
      where: { student: { enrollments: { some: { isCurrent: true, academicYearId: yearId, sectionId: ctx.homeroomSectionId } } }, assessment: { subjectAssignmentId: { in: filtered.map((a) => a.id) }, status: "PUBLISHED" } },
      include: { assessment: { include: { subjectAssignment: { include: { subject: true } } } } },
    });
    const roster = await rosterOf(ctx.homeroomSectionId, yearId);
    const perStudent = new Map<string, Record<string, { total: number; count: number }>>();
    for (const r of results) {
      const subj = r.assessment.subjectAssignment.subject.name;
      const acc = (perStudent.get(r.studentId) ?? {})[subj] ?? { total: 0, count: 0 };
      acc.total += (r.score / Math.max(r.assessment.maxScore, 1)) * 100;
      acc.count += 1;
      const row = perStudent.get(r.studentId) ?? {};
      row[subj] = acc;
      perStudent.set(r.studentId, row);
    }
    const rows = roster.map((e) => {
      const row = perStudent.get(e.student.id) ?? {};
      const cells = filtered.map((a) => {
        const c = row[a.subject.name];
        return c ? Math.round((c.total / c.count) * 10) / 10 : null;
      });
      const overall = cells.filter((c): c is number => c != null);
      return {
        id: e.student.id,
        roll: e.rollNumber,
        name: e.student.fullName,
        subjects: cells,
        overall: overall.length ? Math.round((overall.reduce((x, y) => x + y, 0) / overall.length) * 10) / 10 : null,
      };
    }).sort((a, b) => (b.overall ?? -1) - (a.overall ?? -1));
    return {
      label: `Matrix · Grade ${section?.grade.level}${section?.name}`,
      detail: `${roster.length} students × ${filtered.length} subjects${args.subject ? ` (${args.subject})` : ""}.`,
      data: {
        class: `Grade ${section?.grade.level}${section?.name}`,
        subjects: filtered.map((a) => ({ name: a.subject.name, teacher: a.teacher ? `${a.teacher.title} ${a.teacher.fullName}` : "—" })),
        rows,
      },
    };
  },
};

const messageStudent: ToolDef = {
  name: "message_student",
  description: "Send a direct chat message to a student in your classes (or their guardian's linked account). The message appears in the school chat.",
  spec: { student: "string — ST-id or name (required)", body: "string — the message (required)" },
  schema: z.object({ student: z.string().min(2), body: z.string().min(1).max(2000) }),
  run: async (args, ctx) => {
    const student = await myStudent(ctx, args.student);
    if (!student) throw new Error(`Student "${args.student}" not found in your classes.`);
    if (!student.userId) throw new Error(`${student.fullName} has no chat account yet (no login issued).`);
    const existing = await db.conversation.findFirst({
      where: { type: "DIRECT", AND: [{ participants: { some: { userId: ctx.userId } } }, { participants: { some: { userId: student.userId } } }] },
    });
    const conversation = existing ?? await db.conversation.create({ data: { type: "DIRECT", createdById: ctx.userId } });
    if (!existing) {
      await db.conversationParticipant.createMany({
        data: [
          { conversationId: conversation.id, userId: ctx.userId },
          { conversationId: conversation.id, userId: student.userId, studentId: student.id },
        ],
      });
    }
    await db.message.create({ data: { conversationId: conversation.id, senderId: ctx.userId, body: args.body } });
    await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
    await notify(student.userId, "MESSAGE", `${ctx.displayName} sent you a message`, args.body.slice(0, 100), `chat:${conversation.id}`);
    await audit(ctx.userId, "AI_MESSAGE_STUDENT", "Conversation", conversation.id, `${ctx.teacherName} messaged ${student.fullName} via MENTOR`);
    return {
      label: `Messaged ${student.fullName}`,
      detail: `Direct message delivered to ${student.fullName} (${student.id}).`,
      data: { student: student.fullName, conversationId: conversation.id },
    };
  },
};

const messageClass: ToolDef = {
  name: "message_class",
  description: "Send a message to one of your CLASS GROUP chats (every student in that class sees it). Finds or creates the group automatically.",
  spec: { class: "string — like '11A' (required)", body: "string — the message (required)" },
  schema: z.object({ class: z.string().min(1), body: z.string().min(1).max(2000) }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const assignment = await myAssignment(ctx, args.class);
    const sectionLabel = `Grade ${assignment.section.grade.level}${assignment.section.name}`;
    let conversation = await db.conversation.findUnique({ where: { subjectAssignmentId: assignment.id } });
    if (!conversation) {
      conversation = await db.conversation.create({
        data: { type: "SUBJECT_GROUP", title: `${sectionLabel} · ${assignment.subject.name}`, subjectAssignmentId: assignment.id, sectionId: assignment.sectionId, createdById: ctx.userId },
      });
      const roster = await rosterOf(assignment.sectionId, yearId);
      const participants = [
        { conversationId: conversation.id, userId: ctx.userId },
        ...roster.filter((r) => r.student.userId).map((r) => ({ conversationId: conversation.id, userId: r.student.userId as string, studentId: r.student.id })),
      ];
      await db.conversationParticipant.createMany({ data: participants, skipDuplicates: true });
    } else {
      await db.conversationParticipant.upsert({ where: { conversationId_userId: { conversationId: conversation.id, userId: ctx.userId } }, create: { conversationId: conversation.id, userId: ctx.userId }, update: {} });
    }
    await db.message.create({ data: { conversationId: conversation.id, senderId: ctx.userId, body: args.body } });
    await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
    const others = await db.conversationParticipant.findMany({ where: { conversationId: conversation.id, userId: { not: ctx.userId } }, select: { userId: true } });
    await notifyMany(others.map((o) => o.userId), "MESSAGE", `${ctx.displayName} · ${assignment.subject.name}`, args.body.slice(0, 100), `chat:${conversation.id}`);
    await audit(ctx.userId, "AI_MESSAGE_CLASS", "Conversation", conversation.id, `${ctx.teacherName} messaged ${sectionLabel} (${assignment.subject.name}) via MENTOR`);
    return {
      label: `Messaged ${sectionLabel}`,
      detail: `Class-group message delivered to ${sectionLabel} · ${assignment.subject.name} (${others.length} recipients).`,
      data: { class: sectionLabel, subject: assignment.subject.name, recipients: others.length },
    };
  },
};

const respondRequest: ToolDef = {
  name: "respond_request",
  description: "Respond to a pending student request from your classes (leave slips, document requests, mark corrections): set status + reply message. The student is notified.",
  spec: { request: "string — request id, or the student's name/ST-id (required)", status: "string — APPROVED|REJECTED|UNDER_REVIEW (required)", response: "string — your reply (required)" },
  schema: z.object({
    request: z.string().min(2),
    status: z.enum(["APPROVED", "REJECTED", "UNDER_REVIEW"]),
    response: z.string().min(3).max(1000),
  }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const sectionIds = await mySectionIds(ctx);
    let req: { id: string; studentId: string; type: string; status: string; student: { id: string; fullName: string; userId: string | null } } | null = null;
    // try exact request id first, then resolve the student's latest pending request
    const byId = await db.request.findFirst({
      where: { id: args.request },
      include: { student: { select: { id: true, fullName: true, userId: true } } },
    });
    if (byId) {
      const enrollment = await db.studentEnrollment.findFirst({ where: { studentId: byId.studentId, isCurrent: true, academicYearId: yearId, sectionId: { in: sectionIds } } });
      if (enrollment) req = byId;
    }
    if (!req) {
      const student = await myStudent(ctx, args.request);
      if (student) {
        const found = await db.request.findFirst({
          where: { studentId: student.id, status: "PENDING" },
          include: { student: { select: { id: true, fullName: true, userId: true } } },
          orderBy: { createdAt: "desc" },
        });
        if (found) req = found;
      }
    }
    if (!req) throw new Error(`No pending request found for "${args.request}" in your classes. Ask the student for details first.`);
    await db.request.update({
      where: { id: req.id },
      data: { status: args.status, response: args.response, handledById: ctx.teacherId, handledAt: new Date() },
    });
    if (req.student.userId) {
      await notify(req.student.userId, "REQUEST_UPDATE", `Request ${args.status.toLowerCase()}`, args.response.slice(0, 120), "requests");
    }
    await audit(ctx.userId, "REQUEST_UPDATE", "Request", req.id, `${ctx.teacherName} ${args.status.toLowerCase()} request of ${req.student.fullName} via MENTOR`);
    return {
      label: `Request ${args.status.toLowerCase()}`,
      detail: `${req.student.fullName}'s ${req.type.replace(/_/g, " ").toLowerCase()} request → ${args.status}. They were notified.`,
      data: { request: req.id, student: req.student.fullName, type: req.type, status: args.status },
    };
  },
};

const finishSemester: ToolDef = {
  name: "finish_semester",
  description: "Sign off the current term for one of your classes (marks complete, semester sealed). Reversible by the school office.",
  spec: { class: "string — like '11A' (required)", subject: "string? — when you teach two subjects in one class" },
  schema: z.object({ class: z.string().min(1), subject: z.string().optional() }),
  run: async (args, ctx) => {
    const termId = await currentTermId();
    if (!termId) throw new Error("No current term is set.");
    const assignment = await myAssignment(ctx, args.class, args.subject);
    const existing = await db.termCompletion.findUnique({ where: { subjectAssignmentId_termId: { subjectAssignmentId: assignment.id, termId } } });
    if (existing) throw new Error(`Already signed off for that class this term (completed at ${existing.completedAt.toISOString().slice(0, 10)}).`);
    await db.termCompletion.create({ data: { subjectAssignmentId: assignment.id, termId, teacherId: ctx.teacherId, completedAt: new Date() } });
    await audit(ctx.userId, "TERM_COMPLETION", "SubjectAssignment", assignment.id, `${ctx.teacherName} signed off the term for Grade ${assignment.section.grade.level}${assignment.section.name} ${assignment.subject.name}`);
    return {
      label: "Semester sealed",
      detail: `Term sign-off recorded for Grade ${assignment.section.grade.level}${assignment.section.name} · ${assignment.subject.name}.`,
      data: { class: `Grade ${assignment.section.grade.level}${assignment.section.name}`, subject: assignment.subject.name },
    };
  },
};

const readUpload: ToolDef = {
  name: "read_upload",
  description: "Page through the text of a file the teacher attached earlier: returns the requested slice of the parsed text.",
  spec: { uploadId: "string — the upload id from the FILE ATTACHED header (required)", offset: "number? — character offset, default 0", length: "number? — characters to read, default 6000, max 12000" },
  schema: z.object({ uploadId: z.string().min(4), offset: z.number().int().min(0).optional(), length: z.number().int().min(200).max(12000).optional() }),
  run: async (args, ctx) => {
    const upload = await db.teacherUpload.findFirst({ where: { id: args.uploadId, userId: ctx.userId } });
    if (!upload) throw new Error(`Upload ${args.uploadId} not found (or not yours).`);
    const offset = args.offset ?? 0;
    const length = args.length ?? 6000;
    const slice = upload.parsedText.slice(offset, offset + length);
    return {
      label: `Read ${upload.fileName}`,
      detail: `Characters ${offset}–${offset + slice.length} of ${upload.charCount}.`,
      data: { fileName: upload.fileName, kind: upload.kind, offset, total: upload.charCount, text: slice },
    };
  },
};

const TOOLS: ToolDef[] = [
  myDay,
  myClasses,
  myStudents,
  studentCard,
  listAssessments,
  createAssessment,
  enterMarks,
  publishResults,
  correctMark,
  homeroomRegister,
  takeAttendance,
  homeroomMatrix,
  messageStudent,
  messageClass,
  respondRequest,
  finishSemester,
  readUpload,
];

export const TEACHER_TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

/** compact catalog rendered into the system prompt */
export function teacherToolCatalogPrompt(): string {
  return TOOLS.map((t) => {
    const spec = Object.entries(t.spec).map(([k, v]) => `${k}: ${v}`).join("; ");
    return `- ${t.name} — ${t.description}${spec ? ` Args: ${spec}` : ""}`;
  }).join("\n");
}
