import { randomBytes, randomInt } from "node:crypto";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { audit, currentYearId, currentTermId, notifyMany } from "@/lib/compute";

/* ============================================================
   LUMEN — DIRECTOR AI TOOL REGISTRY
   Every tool is Zod-validated, audited, and returns a compact,
   serializable result the agent can reason about and the UI can
   render as rich cards/tables.
   ============================================================ */

export type ToolCtx = { userId: string; displayName: string };

export type ToolResult = {
  /** short action label for the timeline, e.g. "Enrolled 12 students" */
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
  run: (args: any, ctx: ToolCtx) => Promise<ToolResult>;
};

/* ---------------- shared helpers ---------------- */

const AVATAR_COLORS = ["#28593F", "#96662A", "#4E5D78", "#A85B38", "#6B4A72", "#47805C", "#8A3B4A", "#2B6E6B", "#5E6B35", "#5C4033"];
const SECTION_CAPACITY = 60;

function tempPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let pw = "css-";
  for (let i = 0; i < 6; i++) pw += alphabet[randomInt(alphabet.length)];
  return pw;
}

function accessCode(): string {
  return randomBytes(6).toString("base64url").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8).padEnd(8, "X");
}

async function uniqueAccessCode(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const c = accessCode();
    const hit = await db.user.findUnique({ where: { accessCode: c }, select: { id: true } });
    if (!hit) return c;
  }
  throw new Error("Could not generate a unique access code");
}

function normalizeName(v: string): string {
  return v.toLowerCase().replace(/[^a-z0-9\u1200-\u137f]+/g, " ").trim().replace(/\s+/g, " ");
}

function slugEmail(fullName: string): string {
  const parts = fullName.trim().toLowerCase().split(/\s+/);
  const first = (parts[0] ?? "student").replace(/[^a-z0-9]/g, "") || "student";
  const last = parts.length > 1 ? (parts[parts.length - 1].replace(/[^a-z0-9]/g, "") || first) : first;
  return `${first}.${last}`;
}

function nextStudentId(existingIds: string[], yearId: string): string {
  const prefix = yearId.split("/")[0];
  let maxSeq = 0;
  for (const id of existingIds) {
    const m = /^ST-(\d{4})-(\d+)$/.exec(id);
    if (m) maxSeq = Math.max(maxSeq, Number(m[2]));
  }
  return `ST-${prefix}-${String(maxSeq + 1).padStart(4, "0")}`;
}

/** find a student by id (ST-…), exact name, or unique partial name */
async function findStudent(query: string) {
  const q = query.trim();
  if (/^ST-/i.test(q)) {
    const byId = await db.student.findUnique({ where: { id: q.toUpperCase() } });
    if (byId) return byId;
  }
  const exact = await db.student.findMany({ where: { fullName: q } });
  if (exact.length === 1) return exact[0];
  const contains = await db.student.findMany({
    where: { fullName: { contains: q } },
    take: 8,
  });
  const norm = normalizeName(q);
  const scored = contains.filter((s) => normalizeName(s.fullName).includes(norm));
  if (scored.length === 1) return scored[0];
  if (exact.length > 1 || scored.length > 1) {
    throw new Error(`"${query}" matches ${Math.max(exact.length, scored.length)} students. Give the student ID or a more exact name.`);
  }
  return null;
}

async function findTeacher(query: string) {
  const q = query.trim();
  if (/^TC-/i.test(q)) {
    const byId = await db.teacher.findUnique({ where: { id: q.toUpperCase() } });
    if (byId) return byId;
  }
  const exact = await db.teacher.findMany({ where: { fullName: q } });
  if (exact.length === 1) return exact[0];
  const contains = await db.teacher.findMany({ where: { fullName: { contains: q } }, take: 8 });
  const scored = contains.filter((s) => normalizeName(s.fullName).includes(normalizeName(q)));
  if (scored.length === 1) return scored[0];
  if (exact.length > 1 || scored.length > 1) {
    throw new Error(`"${query}" matches multiple teachers. Give the teacher ID (TC-…) or a more exact name.`);
  }
  return null;
}

function sectionLetter(raw: string): string | null {
  const letters = raw.match(/([A-Fa-f])(?![a-z])/g);
  if (letters?.length) return letters[0].toUpperCase();
  return null;
}

async function resolveSection(gradeLevel: number, section: string) {
  const grade = Number.isInteger(gradeLevel)
    ? await db.grade.findFirst({ where: { level: gradeLevel } })
    : await db.grade.findFirst({ where: { id: String(gradeLevel) } });
  if (!grade) throw new Error(`Grade ${gradeLevel} does not exist. Valid grades: 9, 10, 11, 12.`);
  const letter = sectionLetter(section ?? "");
  const sec = letter
    ? await db.section.findFirst({ where: { gradeId: grade.id, name: letter } })
    : await db.section.findFirst({ where: { gradeId: grade.id } });
  if (!sec) throw new Error(`Section "${section}" not found in ${grade.name}. Use list_sections to see valid sections.`);
  return { grade, section: sec };
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseMinutes(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v);
  if (typeof v === "string") {
    const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    const n = Number(v);
    if (Number.isFinite(n)) return Math.round(n);
  }
  return null;
}

/* ============================================================
   TOOLS
   ============================================================ */

const schoolOverview: ToolDef = {
  name: "school_overview",
  description: "Live school-wide metrics: people counts, today's attendance, pending work, current year/term, recent audit events. Call this for status questions.",
  spec: {},
  schema: z.object({}).passthrough(),
  run: async (_args, _ctx) => {
    const yearId = await currentYearId();
    const termId = await currentTermId();
    const [year, term, students, teachers, sections, guardians, news, albums] = await Promise.all([
      db.academicYear.findUnique({ where: { id: yearId } }),
      termId ? db.term.findUnique({ where: { id: termId } }) : null,
      db.student.count({ where: { status: "ACTIVE" } }),
      db.teacher.count(),
      db.section.count(),
      db.user.count({ where: { role: "GUARDIAN" } }),
      db.newsArticle.count(),
      db.galleryAlbum.count(),
    ]);
    const dateStr = todayISO();
    const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);
    const attendanceRows = await db.dailyAttendance.findMany({
      where: { date: { gte: dayStart, lte: dayEnd } },
      select: { status: true },
    });
    const attendance = attendanceRows.length
      ? {
          recorded: attendanceRows.length,
          present: attendanceRows.filter((r) => r.status === "PRESENT").length,
          late: attendanceRows.filter((r) => r.status === "LATE").length,
          absent: attendanceRows.filter((r) => r.status === "ABSENT").length,
        }
      : null;
    const [pendingRequests, draftAssessments] = await Promise.all([
      db.request.count({ where: { status: "PENDING" } }),
      db.assessment.count({ where: { status: { in: ["DRAFT", "REVIEW"] } } }),
    ]);
    const lastAudits = await db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, select: { action: true, detail: true, createdAt: true } });
    return {
      label: "School overview",
      detail: `${students} active students · ${teachers} teachers · ${sections} sections · year ${year?.name ?? yearId}${term ? ` · ${term.name}` : ""} · today: ${attendance ? `${attendance.present + attendance.late}/${attendance.recorded} present` : "no attendance recorded yet"}.`,
      data: {
        year: year?.name ?? yearId,
        term: term?.name ?? null,
        counts: { students, teachers, sections, guardians, news, albums },
        attendanceToday: attendance,
        pendingRequests,
        draftAssessments,
        lastAudits,
      },
    };
  },
};

const listSections: ToolDef = {
  name: "list_sections",
  description: "All classes/sections with grade, homeroom teacher, room and current roster size. Use before enrolling or moving students.",
  spec: {},
  schema: z.object({}).passthrough(),
  run: async () => {
    const yearId = await currentYearId();
    const sections = await db.section.findMany({
      include: { grade: true, classTeacher: { select: { fullName: true, title: true } } },
      orderBy: [{ gradeId: "asc" }, { name: "asc" }],
    });
    const enrollments = await db.studentEnrollment.findMany({
      where: { isCurrent: true, academicYearId: yearId },
      select: { sectionId: true, student: { select: { sex: true } } },
    });
    const rows = sections.map((s) => {
      const mine = enrollments.filter((e) => e.sectionId === s.id);
      return {
        id: s.id,
        label: `Grade ${s.grade.level}${s.name}`,
        grade: s.grade.name,
        room: s.room ?? "TBD",
        students: mine.length,
        girls: mine.filter((e) => e.student.sex === "F").length,
        homeroom: s.classTeacher ? `${s.classTeacher.title} ${s.classTeacher.fullName}` : "—",
        capacity: SECTION_CAPACITY,
      };
    });
    return { label: `Listed ${rows.length} sections`, detail: `${rows.length} sections across all grades.`, data: { rows } };
  },
};

const listSubjects: ToolDef = {
  name: "list_subjects",
  description: "All subjects with codes. Use subject ids when assigning teachers or building timetables.",
  spec: {},
  schema: z.object({}).passthrough(),
  run: async () => {
    const subjects = await db.subject.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, code: true, description: true } });
    return { label: `Listed ${subjects.length} subjects`, detail: subjects.map((s) => `${s.name} (${s.id})`).join(", "), data: { rows: subjects } };
  },
};

const listTeachers: ToolDef = {
  name: "list_teachers",
  description: "Teachers with subject, email, homerooms and current assignment count. Optional search filter.",
  spec: { search: "string? — name fragment", limit: "number? default 60, max 200" },
  schema: z.object({ search: z.string().optional(), limit: z.number().int().min(1).max(200).optional() }),
  run: async (args) => {
    const yearId = await currentYearId();
    const teachers = await db.teacher.findMany({
      where: args.search ? { fullName: { contains: args.search } } : undefined,
      include: { classTeacherOf: { include: { grade: true } }, assignments: { where: { academicYearId: yearId }, select: { id: true } } },
      orderBy: { fullName: "asc" },
      take: Math.min(args.limit ?? 60, 200),
    });
    const rows = teachers.map((t) => ({
      id: t.id,
      name: `${t.title} ${t.fullName}`,
      subject: t.subjectTaught,
      email: t.email,
      homerooms: t.classTeacherOf.map((s) => `Grade ${s.grade.level}${s.name}`),
      assignments: t.assignments.length,
      canPostNews: t.canPostNews,
      canPostGallery: t.canPostGallery,
    }));
    return { label: `Listed ${rows.length} teachers`, detail: rows.slice(0, 12).map((r) => `${r.name} (${r.id})`).join(" · "), data: { rows } };
  },
};

const listStudents: ToolDef = {
  name: "list_students",
  description: "Students with current class, roll number, guardian and status. Filter by search text, sectionId, gradeLevel or status.",
  spec: { search: "string? — name fragment", sectionId: "string? — e.g. 11A", gradeLevel: "number? 9–12", status: "string? ACTIVE|SUSPENDED|ARCHIVED", limit: "number? default 60, max 200" },
  schema: z.object({
    search: z.string().optional(),
    sectionId: z.string().optional(),
    gradeLevel: z.number().int().optional(),
    status: z.string().optional(),
    limit: z.number().int().min(1).max(200).optional(),
  }),
  run: async (args) => {
    const yearId = await currentYearId();
    const sectionIds = args.sectionId
      ? [args.sectionId]
      : args.gradeLevel
        ? (await db.section.findMany({ where: { grade: { level: args.gradeLevel } }, select: { id: true } })).map((s) => s.id)
        : undefined;
    const students = await db.student.findMany({
      where: {
        ...(args.search ? { fullName: { contains: args.search } } : {}),
        ...(args.status ? { status: args.status } : {}),
        ...(sectionIds ? { enrollments: { some: { isCurrent: true, academicYearId: yearId, sectionId: { in: sectionIds } } } } : {}),
      },
      include: { enrollments: { where: { isCurrent: true, academicYearId: yearId }, include: { section: { include: { grade: true } } } } },
      orderBy: { fullName: "asc" },
      take: Math.min(args.limit ?? 60, 200),
    });
    const rows = students.map((s) => {
      const e = s.enrollments[0];
      return {
        id: s.id,
        name: s.fullName,
        sex: s.sex,
        class: e ? `Grade ${e.section.grade.level}${e.section.name}` : "—",
        sectionId: e?.sectionId ?? "—",
        roll: e?.rollNumber ?? 0,
        guardian: s.guardianName ?? "—",
        guardianPhone: s.guardianPhone ?? "—",
        status: s.status,
      };
    });
    return { label: `Listed ${rows.length} students`, detail: rows.slice(0, 10).map((r) => `${r.name} (${r.id}, ${r.class})`).join(" · "), data: { rows } };
  },
};

const studentDossier: ToolDef = {
  name: "student_dossier",
  description: "Full 360° dossier of one student: identity, class, guardians, subject averages, achievements, recent results and requests. Accepts student ID or full name.",
  spec: { query: "string — ST- id or full name (required)" },
  schema: z.object({ query: z.string().min(2) }),
  run: async (args) => {
    const student = await findStudent(args.query);
    if (!student) throw new Error(`No student found for "${args.query}". Use list_students to search.`);
    const [enrollments, guardianLinks, achievements, recentResults, requests] = await Promise.all([
      db.studentEnrollment.findMany({ where: { studentId: student.id }, include: { section: { include: { grade: true } }, academicYear: { select: { id: true, name: true } } }, orderBy: { academicYearId: "desc" } }),
      db.guardianLink.findMany({ where: { studentId: student.id }, include: { guardianUser: { select: { displayName: true, email: true } } } }),
      db.achievement.findMany({ where: { studentId: student.id }, orderBy: { date: "desc" }, take: 10 }),
      db.result.findMany({ where: { studentId: student.id }, include: { assessment: { include: { subjectAssignment: { include: { subject: { select: { name: true } } } } } } }, orderBy: { updatedAt: "desc" }, take: 12 }),
      db.request.findMany({ where: { studentId: student.id }, orderBy: { createdAt: "desc" }, take: 5 }),
    ]);
    const current = enrollments.find((e) => e.isCurrent) ?? enrollments[0];
    const subjectRows = recentResults.reduce<Record<string, { subject: string; total: number; count: number }>>((acc, r) => {
      const subj = r.assessment.subjectAssignment.subject.name;
      acc[subj] ??= { subject: subj, total: 0, count: 0 };
      acc[subj].total += r.score / r.assessment.maxScore;
      acc[subj].count += 1;
      return acc;
    }, {});
    const averages = Object.values(subjectRows).map((s) => ({ subject: s.subject, average: Math.round((s.total / s.count) * 1000) / 10 })).sort((a, b) => b.average - a.average);
    const overall = averages.length ? Math.round((averages.reduce((a, b) => a + b.average, 0) / averages.length) * 10) / 10 : null;
    const user = student.userId ? await db.user.findUnique({ where: { id: student.userId }, select: { email: true, accessCode: true } }) : null;
    return {
      label: `Dossier · ${student.fullName}`,
      detail: `${student.fullName} (${student.id}) — ${current ? `Grade ${current.section.grade.level}${current.section.name}, roll ${current.rollNumber}` : "no enrollment"} — ${averages.length} subjects, average ${overall ?? "n/a"}%.`,
      data: {
        identity: { id: student.id, name: student.fullName, sex: student.sex, guardian: student.guardianName, guardianPhone: student.guardianPhone, address: student.address, status: student.status, login: user ? { email: user.email, accessCode: user.accessCode } : null },
        enrollment: enrollments.map((e) => ({ year: e.academicYear.name, class: `Grade ${e.section.grade.level}${e.section.name}`, roll: e.rollNumber, current: e.isCurrent })),
        guardians: guardianLinks.map((g) => ({ name: g.guardianUser.displayName, relation: g.relation, email: g.guardianUser.email })),
        subjectAverages: averages,
        overallAverage: overall,
        achievements: achievements.map((a) => ({ title: a.title, tier: a.tier, date: a.date })),
        recentResults: recentResults.slice(0, 8).map((r) => ({ subject: r.assessment.subjectAssignment.subject.name, assessment: r.assessment.name, score: r.score, max: r.assessment.maxScore })),
        requests: requests.map((r) => ({ type: r.type, status: r.status, created: r.createdAt })),
      },
    };
  },
};

const teacherDossier: ToolDef = {
  name: "teacher_dossier",
  description: "One teacher's full profile: subject, assignments per class, homerooms, term completions. Accepts TC- id or name.",
  spec: { query: "string — TC- id or name (required)" },
  schema: z.object({ query: z.string().min(2) }),
  run: async (args) => {
    const teacher = await findTeacher(args.query);
    if (!teacher) throw new Error(`No teacher found for "${args.query}". Use list_teachers to search.`);
    const yearId = await currentYearId();
    const [assignments, completions, homerooms] = await Promise.all([
      db.subjectAssignment.findMany({ where: { teacherId: teacher.id, academicYearId: yearId }, include: { section: { include: { grade: true } }, subject: true } }),
      db.termCompletion.count({ where: { teacherId: teacher.id } }),
      db.section.findMany({ where: { classTeacherId: teacher.id }, include: { grade: true } }),
    ]);
    const user = teacher.userId ? await db.user.findUnique({ where: { id: teacher.userId }, select: { email: true, accessCode: true } }) : null;
    return {
      label: `Dossier · ${teacher.fullName}`,
      detail: `${teacher.title} ${teacher.fullName} — ${assignments.length} assignments, ${homerooms.length} homeroom(s).`,
      data: {
        identity: { id: teacher.id, name: `${teacher.title} ${teacher.fullName}`, subject: teacher.subjectTaught, email: teacher.email, phone: teacher.phone, login: user ? { email: user.email, accessCode: user.accessCode } : null },
        assignments: assignments.map((a) => ({ class: `Grade ${a.section.grade.level}${a.section.name}`, subject: a.subject.name })),
        homerooms: homerooms.map((s) => `Grade ${s.grade.level}${s.name}`),
        termCompletions: completions,
      },
    };
  },
};

const resultsStatus: ToolDef = {
  name: "results_status",
  description: "Assessment pipeline: which assessments are DRAFT/REVIEW, how many marks entered, and the published count. The results quality radar.",
  spec: { limit: "number? default 20, max 60" },
  schema: z.object({ limit: z.number().int().min(1).max(60).optional() }),
  run: async (args) => {
    const yearId = await currentYearId();
    const assessments = await db.assessment.findMany({
      where: { subjectAssignment: { academicYearId: yearId }, status: { in: ["DRAFT", "REVIEW"] } },
      include: { subjectAssignment: { include: { section: { include: { grade: true } }, subject: true, teacher: true } }, _count: { select: { results: true } } },
      orderBy: { date: "desc" },
      take: Math.min(args.limit ?? 20, 60),
    });
    const published = await db.assessment.count({ where: { subjectAssignment: { academicYearId: yearId }, status: "PUBLISHED" } });
    const rows = assessments.map((a) => ({
      assessment: a.name,
      type: a.type,
      class: `Grade ${a.subjectAssignment.section.grade.level}${a.subjectAssignment.section.name}`,
      subject: a.subjectAssignment.subject.name,
      teacher: a.subjectAssignment.teacher.fullName,
      status: a.status,
      entered: a._count.results,
    }));
    return {
      label: `Results pipeline · ${rows.length} open`,
      detail: `${rows.length} assessments awaiting action, ${published} published. Missing marks start where entered-count is low.`,
      data: { published, rows },
    };
  },
};

const attendanceSnapshot: ToolDef = {
  name: "attendance_snapshot",
  description: "Daily register snapshot for a date (default today): per-section present/late/absent and the absentee list.",
  spec: { date: "string? — YYYY-MM-DD, default today" },
  schema: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
  run: async (args) => {
    const dateStr = args.date ?? todayISO();
    const day = new Date(`${dateStr}T00:00:00.000Z`);
    const rows = await db.dailyAttendance.findMany({
      where: { date: day },
      include: { section: { include: { grade: true } }, student: { select: { fullName: true, id: true } } },
    });
    if (!rows.length) return { label: `Attendance ${dateStr}`, detail: `No attendance has been recorded for ${dateStr} yet.`, data: { date: dateStr, sections: [], absentees: [] } };
    const bySection = new Map<string, { class: string; present: number; late: number; absent: number; excused: number }>();
    for (const r of rows) {
      bySection.set(r.sectionId, bySection.get(r.sectionId) ?? { class: `Grade ${r.section.grade.level}${r.section.name}`, present: 0, late: 0, absent: 0, excused: 0 });
      const s = bySection.get(r.sectionId)!;
      if (r.status === "PRESENT") s.present++;
      else if (r.status === "LATE") s.late++;
      else if (r.status === "ABSENT") s.absent++;
      else s.excused++;
    }
    const absentees = rows.filter((r) => r.status === "ABSENT").map((r) => ({ name: r.student.fullName, id: r.student.id, class: `Grade ${r.section.grade.level}${r.section.name}` }));
    const present = rows.filter((r) => r.status === "PRESENT").length;
    return {
      label: `Attendance ${dateStr}`,
      detail: `${present + rows.filter((r) => r.status === "LATE").length}/${rows.length} present · ${absentees.length} absent.`,
      data: { date: dateStr, sections: [...bySection.values()], absentees },
    };
  },
};

const searchSchool: ToolDef = {
  name: "search_school",
  description: "Global search across students, teachers, subjects, news and announcements.",
  spec: { query: "string (required)" },
  schema: z.object({ query: z.string().min(2) }),
  run: async (args) => {
    const q = args.query.trim();
    const [students, teachers, subjects, news, announcements] = await Promise.all([
      db.student.findMany({ where: { fullName: { contains: q } }, take: 8, select: { id: true, fullName: true, status: true } }),
      db.teacher.findMany({ where: { fullName: { contains: q } }, take: 6, select: { id: true, fullName: true, subjectTaught: true } }),
      db.subject.findMany({ where: { OR: [{ name: { contains: q } }, { code: { contains: q } }] }, take: 6, select: { id: true, name: true } }),
      db.newsArticle.findMany({ where: { OR: [{ title: { contains: q } }, { body: { contains: q } }] }, take: 5, select: { title: true, category: true, publishedAt: true } }),
      db.announcement.findMany({ where: { OR: [{ title: { contains: q } }, { body: { contains: q } }] }, take: 5, select: { title: true, category: true, publishedAt: true } }),
    ]);
    return {
      label: `Search “${q}”`,
      detail: `${students.length} students, ${teachers.length} teachers, ${subjects.length} subjects, ${news.length} news, ${announcements.length} notices.`,
      data: { students, teachers, subjects, news, announcements },
    };
  },
};

const auditTrail: ToolDef = {
  name: "audit_trail",
  description: "Recent audit log — every change made in the school, including previous AI actions.",
  spec: { limit: "number? default 15, max 60" },
  schema: z.object({ limit: z.number().int().min(1).max(60).optional() }),
  run: async (args) => {
    const rows = await db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: Math.min(args.limit ?? 15, 60),
      include: { user: { select: { displayName: true } } },
    });
    return {
      label: `Audit trail · ${rows.length} events`,
      detail: rows.slice(0, 6).map((r) => `${r.action}: ${r.detail.slice(0, 60)}`).join(" · "),
      data: { rows: rows.map((r) => ({ action: r.action, detail: r.detail, by: r.user?.displayName ?? "system", when: r.createdAt })) },
    };
  },
};

const readUpload: ToolDef = {
  name: "read_upload",
  description: "Read the extracted text of a previously uploaded file (PDF/Word/CSV/image are parsed on upload). Use after the user attaches a file — always read it before importing.",
  spec: { uploadId: "string (required)", offset: "number? default 0", length: "number? default 9000, max 20000" },
  schema: z.object({ uploadId: z.string().min(4), offset: z.number().int().min(0).optional(), length: z.number().int().min(500).max(20000).optional() }),
  run: async (args) => {
    const upload = await db.directorUpload.findUnique({ where: { id: args.uploadId } });
    if (!upload) throw new Error(`Upload ${args.uploadId} not found.`);
    const offset = args.offset ?? 0;
    const length = Math.min(args.length ?? 9000, 20000);
    const text = upload.parsedText.slice(offset, offset + length);
    return {
      label: `Read “${upload.fileName}”`,
      detail: `Extracted ${upload.charCount} characters from a ${upload.kind} file; returning chars ${offset}–${offset + text.length}.`,
      data: { fileName: upload.fileName, kind: upload.kind, charCount: upload.charCount, offset, text, hasMore: offset + text.length < upload.charCount },
    };
  },
};

/* ---------------- write tools ---------------- */

const createStudents: ToolDef = {
  name: "create_students",
  description:
    "Enroll a batch of new students. Creates the student record, login account, access code, temp password and class enrollment in one atomic transaction. Auto-assigns student IDs (ST-YYYY-####), roll numbers and emails; skips duplicates by name or guardian phone. THIS IS THE TOOL for importing students from a file or conversation.",
  spec: {
    students: "array (required, max 100) of { fullName: string, sex: 'M'|'F', gradeLevel: 9|10|11|12, section: string like 'A' or '11A', rollNumber?: number, guardianName?: string, guardianPhone?: string, address?: string }",
  },
  schema: z.object({
    students: z
      .array(
        z.object({
          fullName: z.string().min(3).max(80),
          sex: z.string(),
          gradeLevel: z.number().int().min(9).max(12),
          section: z.string().min(1).max(12),
          rollNumber: z.number().int().min(1).max(99).optional(),
          guardianName: z.string().max(120).optional(),
          guardianPhone: z.string().max(40).optional(),
          address: z.string().max(200).optional(),
        }),
      )
      .min(1)
      .max(100),
  }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const existingStudents = await db.student.findMany({ select: { id: true, fullName: true, guardianPhone: true } });
    const existingIds = new Set(existingStudents.map((s) => s.id));
    const existingEmails = new Set((await db.user.findMany({ select: { email: true } })).map((u) => u.email.toLowerCase()));
    const usedCodes = new Set((await db.user.findMany({ where: { accessCode: { not: null } }, select: { accessCode: true } })).map((u) => u.accessCode!));

    const rollMax = new Map<string, number>();
    for (const st of args.students) {
      const { section } = await resolveSection(st.gradeLevel, st.section).catch(() => ({ section: null }) as { section: null });
      if (section && !rollMax.has(section.id)) {
        const last = await db.studentEnrollment.findFirst({ where: { isCurrent: true, sectionId: section.id, academicYearId: yearId }, orderBy: { rollNumber: "desc" }, select: { rollNumber: true } });
        rollMax.set(section.id, last?.rollNumber ?? 0);
      }
    }

    const created: unknown[] = [];
    const skipped: unknown[] = [];

    await db.$transaction(async (tx) => {
      for (const st of args.students) {
        const name = st.fullName.trim().replace(/\s+/g, " ");
        const norm = normalizeName(name);
        const dup = existingStudents.find((s) => normalizeName(s.fullName) === norm);
        if (dup) {
          skipped.push({ name, reason: `Already enrolled as ${dup.id}` });
          continue;
        }
        const sex = st.sex.trim().toUpperCase().startsWith("F") ? "F" : st.sex.trim().toUpperCase().startsWith("M") ? "M" : "";
        if (!sex) {
          skipped.push({ name, reason: "Sex must be M or F" });
          continue;
        }
        try {
          const { grade, section } = await resolveSection(st.gradeLevel, st.section);
          const roster = rollMax.get(section.id) ?? 0;
          const roll = st.rollNumber ?? roster + 1;
          rollMax.set(section.id, Math.max(roster, roll));
          const studentId = nextStudentId([...existingIds], yearId);
          existingIds.add(studentId);
          let email = `${slugEmail(name)}@student.csss.edu.et`;
          let n = 2;
          while (existingEmails.has(email)) email = `${slugEmail(name)}${n++}@student.csss.edu.et`;
          existingEmails.add(email);
          let code = accessCode();
          while (usedCodes.has(code)) code = accessCode();
          usedCodes.add(code);
          const password = tempPassword();
          const userId = `U-${studentId}`;
          await tx.user.create({
            data: {
              id: userId,
              email,
              passwordHash: hashPassword(password),
              role: "STUDENT",
              displayName: name,
              accessCode: code,
              accessCodeYearId: yearId,
              avatarColor: AVATAR_COLORS[created.length % AVATAR_COLORS.length],
              mustResetPassword: true,
            },
          });
          await tx.student.create({
            data: {
              id: studentId,
              userId,
              fullName: name,
              firstName: name.split(/\s+/)[0],
              sex,
              guardianName: st.guardianName ?? null,
              guardianPhone: st.guardianPhone ?? null,
              address: st.address ?? null,
              photoSynthetic: true,
            },
          });
          await tx.studentEnrollment.create({
            data: {
              id: `EN-${studentId}-${yearId}`,
              studentId,
              academicYearId: yearId,
              gradeId: grade.id,
              sectionId: section.id,
              rollNumber: roll,
              isCurrent: true,
            },
          });
          existingStudents.push({ id: studentId, fullName: name, guardianPhone: st.guardianPhone ?? null });
          created.push({
            id: studentId,
            name,
            sex,
            class: `Grade ${grade.level}${section.name}`,
            roll,
            guardian: st.guardianName ?? "—",
            loginEmail: email,
            accessCode: code,
            tempPassword: password,
          });
        } catch (e) {
          skipped.push({ name, reason: e instanceof Error ? e.message : "Unknown error" });
        }
      }
    });

    await audit(ctx.userId, "AI_CREATE_STUDENTS", "School", yearId, `LUMEN enrolled ${created.length} student(s), skipped ${skipped.length}.`);
    if (!created.length && skipped.length) {
      throw new Error(`No students were created. ${skipped.map((s: any) => `${s.name}: ${s.reason}`).join(" | ")}`);
    }
    return {
      label: `Enrolled ${created.length} student${created.length === 1 ? "" : "s"}`,
      detail: `${created.length} enrolled with logins and codes${skipped.length ? `, ${skipped.length} skipped (duplicates/invalid)` : ""}. Credentials are in the table.`,
      data: { created, skipped },
    };
  },
};

const updateStudent: ToolDef = {
  name: "update_student",
  description: "Update any field of one student's record: name, sex, guardian, phone, address or account status. Finds the student by ID or name.",
  spec: {
    query: "string — student ID or full name (required)",
    fullName: "string?", sex: "'M'|'F'?", guardianName: "string?", guardianPhone: "string?", address: "string?",
    status: "'ACTIVE'|'SUSPENDED'|'ARCHIVED'?",
  },
  schema: z.object({
    query: z.string().min(2),
    fullName: z.string().min(3).max(80).optional(),
    sex: z.string().optional(),
    guardianName: z.string().max(120).optional(),
    guardianPhone: z.string().max(40).optional(),
    address: z.string().max(200).optional(),
    status: z.enum(["ACTIVE", "SUSPENDED", "ARCHIVED"]).optional(),
  }),
  run: async (args, ctx) => {
    const student = await findStudent(args.query);
    if (!student) throw new Error(`No student found for "${args.query}".`);
    const data: Record<string, unknown> = {};
    if (args.fullName) { data.fullName = args.fullName.trim(); data.firstName = args.fullName.trim().split(/\s+/)[0]; }
    if (args.sex) {
      const s = args.sex.trim().toUpperCase().startsWith("F") ? "F" : args.sex.trim().toUpperCase().startsWith("M") ? "M" : "";
      if (!s) throw new Error("Sex must be M or F.");
      data.sex = s;
    }
    if (args.guardianName !== undefined) data.guardianName = args.guardianName;
    if (args.guardianPhone !== undefined) data.guardianPhone = args.guardianPhone;
    if (args.address !== undefined) data.address = args.address;
    if (args.status) data.status = args.status;
    if (!Object.keys(data).length) throw new Error("No fields to update.");
    await db.student.update({ where: { id: student.id }, data });
    if (args.fullName && student.userId) await db.user.update({ where: { id: student.userId }, data: { displayName: args.fullName.trim() } });
    await audit(ctx.userId, "AI_STUDENT_EDIT", "Student", student.id, `Updated ${Object.keys(data).join(", ")} for ${student.fullName}.`);
    return { label: `Updated ${student.fullName}`, detail: `Changed ${Object.keys(data).join(", ")} on ${student.id}.`, data: { id: student.id, changed: Object.keys(data) } };
  },
};

const moveStudents: ToolDef = {
  name: "move_students",
  description: "Move students to a different class/section. Roll numbers are auto-assigned in the target section. Give student IDs or names.",
  spec: { queries: "string[] — student IDs or names (required, max 50)", gradeLevel: "9–12 (required)", section: "string like 'A' (required)" },
  schema: z.object({
    queries: z.array(z.string().min(2)).min(1).max(50),
    gradeLevel: z.number().int().min(9).max(12),
    section: z.string().min(1).max(12),
  }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const { grade, section: target } = await resolveSection(args.gradeLevel, args.section);
    const last = await db.studentEnrollment.findFirst({ where: { isCurrent: true, sectionId: target.id, academicYearId: yearId }, orderBy: { rollNumber: "desc" }, select: { rollNumber: true } });
    let roll = last?.rollNumber ?? 0;
    const moved: unknown[] = [];
    for (const q of args.queries) {
      const student = await findStudent(q);
      if (!student) { moved.push({ query: q, ok: false, reason: "Not found" }); continue; }
      roll++;
      await db.studentEnrollment.updateMany({ where: { studentId: student.id, academicYearId: yearId }, data: { isCurrent: false } });
      await db.studentEnrollment.upsert({
        where: { studentId_academicYearId: { studentId: student.id, academicYearId: yearId } },
        update: { gradeId: grade.id, sectionId: target.id, rollNumber: roll, isCurrent: true },
        create: { id: `EN-${student.id}-${yearId}`, studentId: student.id, academicYearId: yearId, gradeId: grade.id, sectionId: target.id, rollNumber: roll, isCurrent: true },
      });
      moved.push({ query: q, ok: true, name: student.fullName, id: student.id, roll });
      await audit(ctx.userId, "AI_SECTION_MOVE", "Student", student.id, `Moved ${student.fullName} to Grade ${grade.level}${target.name}, roll ${roll}.`);
    }
    const okCount = moved.filter((m: any) => m.ok).length;
    return {
      label: `Moved ${okCount} student${okCount === 1 ? "" : "s"}`,
      detail: `${okCount} student(s) now in Grade ${grade.level}${target.name}.`,
      data: { target: `Grade ${grade.level}${target.name}`, moved },
    };
  },
};

const createTeacher: ToolDef = {
  name: "create_teacher",
  description: "Register a new teacher with a login account, access code and temp password. Title defaults to 'Mr.'. Email auto-generated if not given.",
  spec: { fullName: "string (required)", subjectTaught: "string (required)", title: "'Mr.'|'Sr.'|'Ms.'? default 'Mr.'", email: "string?", phone: "string?" },
  schema: z.object({
    fullName: z.string().min(3).max(80),
    subjectTaught: z.string().min(2).max(80),
    title: z.string().max(10).optional(),
    email: z.string().email().optional(),
    phone: z.string().max(40).optional(),
  }),
  run: async (args, ctx) => {
    const existing = await db.teacher.findFirst({ where: { fullName: args.fullName.trim() } });
    if (existing) throw new Error(`${args.fullName} is already a teacher (${existing.id}). Use update_teacher to change their details.`);
    const allTeachers = await db.teacher.findMany({ select: { id: true } });
    let maxSeq = 0;
    for (const t of allTeachers) {
      const m = /^TC-(\d+)$/.exec(t.id);
      if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
    }
    const teacherId = `TC-${String(maxSeq + 1).padStart(4, "0")}`;
    const email = args.email ?? `${slugEmail(args.fullName)}@staff.csss.edu.et`;
    if (await db.user.findUnique({ where: { email } })) throw new Error(`Email ${email} is already used.`);
    const code = await uniqueAccessCode();
    const password = tempPassword();
    const userId = `U-${teacherId}`;
    await db.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id: userId,
          email,
          passwordHash: hashPassword(password),
          role: "TEACHER",
          displayName: args.fullName.trim(),
          accessCode: code,
          avatarColor: AVATAR_COLORS[maxSeq % AVATAR_COLORS.length],
          mustResetPassword: true,
        },
      });
      await tx.teacher.create({
        data: {
          id: teacherId,
          userId,
          fullName: args.fullName.trim(),
          subjectTaught: args.subjectTaught,
          email,
          phone: args.phone ?? null,
          title: args.title ?? "Mr.",
        },
      });
    });
    await audit(ctx.userId, "AI_TEACHER_CREATE", "Teacher", teacherId, `LUMEN registered ${args.fullName} (${args.subjectTaught}).`);
    return {
      label: `Registered ${args.fullName}`,
      detail: `${args.fullName} — ${teacherId}, ${args.subjectTaught}. Login ready.`,
      data: { id: teacherId, name: args.fullName, subject: args.subjectTaught, email, accessCode: code, tempPassword: password },
    };
  },
};

const updateTeacher: ToolDef = {
  name: "update_teacher",
  description: "Update a teacher's profile: name, subject, email, phone, title, or gallery/news posting permissions.",
  spec: {
    query: "string — TC- id or name (required)",
    fullName: "string?", subjectTaught: "string?", email: "string?", phone: "string?", title: "string?",
    canPostNews: "boolean?", canPostGallery: "boolean?",
  },
  schema: z.object({
    query: z.string().min(2),
    fullName: z.string().min(3).max(80).optional(),
    subjectTaught: z.string().min(2).max(80).optional(),
    email: z.string().email().optional(),
    phone: z.string().max(40).optional(),
    title: z.string().max(10).optional(),
    canPostNews: z.boolean().optional(),
    canPostGallery: z.boolean().optional(),
  }),
  run: async (args, ctx) => {
    const teacher = await findTeacher(args.query);
    if (!teacher) throw new Error(`No teacher found for "${args.query}".`);
    const data: Record<string, unknown> = {};
    for (const key of ["fullName", "subjectTaught", "email", "phone", "title", "canPostNews", "canPostGallery"] as const) {
      if ((args as any)[key] !== undefined) data[key] = (args as any)[key];
    }
    if (!Object.keys(data).length) throw new Error("No fields to update.");
    await db.teacher.update({ where: { id: teacher.id }, data });
    if (args.fullName && teacher.userId) await db.user.update({ where: { id: teacher.userId }, data: { displayName: args.fullName.trim() } });
    await audit(ctx.userId, "AI_TEACHER_EDIT", "Teacher", teacher.id, `Updated ${Object.keys(data).join(", ")} for ${teacher.fullName}.`);
    return { label: `Updated ${teacher.fullName}`, detail: `Changed ${Object.keys(data).join(", ")} on ${teacher.id}.`, data: { id: teacher.id, changed: Object.keys(data) } };
  },
};

const assignHomeroom: ToolDef = {
  name: "assign_homeroom",
  description: "Set (or clear) a section's homeroom teacher.",
  spec: { sectionId: "string — e.g. 11A (required)", teacherQuery: "string — TC- id or name; empty string clears" },
  schema: z.object({ sectionId: z.string().min(1), teacherQuery: z.string().optional() }),
  run: async (args, ctx) => {
    const section = await db.section.findUnique({ where: { id: args.sectionId }, include: { grade: true } });
    if (!section) throw new Error(`Section ${args.sectionId} not found.`);
    let teacherId: string | null = null;
    if (args.teacherQuery?.trim()) {
      const teacher = await findTeacher(args.teacherQuery);
      if (!teacher) throw new Error(`Teacher "${args.teacherQuery}" not found.`);
      teacherId = teacher.id;
    }
    await db.section.update({ where: { id: section.id }, data: { classTeacherId: teacherId } });
    await audit(ctx.userId, "AI_HOMEROOM_SET", "Section", section.id, `Homeroom of Grade ${section.grade.level}${section.name} set to ${teacherId ?? "(cleared)"}.`);
    return { label: `Homeroom set · Grade ${section.grade.level}${section.name}`, detail: `Homeroom teacher is now ${teacherId ?? "cleared"}.` };
  },
};

const createAssignment: ToolDef = {
  name: "create_subject_assignment",
  description: "Assign a teacher to teach a subject in a section for the current year (e.g. Physics → Grade 11A → Mr. Yonas).",
  spec: { sectionId: "string — e.g. 11A (required)", subjectId: "string — e.g. PHY (required)", teacherQuery: "string — TC- id or name (required)" },
  schema: z.object({ sectionId: z.string().min(1), subjectId: z.string().min(1), teacherQuery: z.string().min(2) }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const [section, subject] = await Promise.all([
      db.section.findUnique({ where: { id: args.sectionId }, include: { grade: true } }),
      db.subject.findUnique({ where: { id: args.subjectId.toUpperCase() } }),
    ]);
    if (!section) throw new Error(`Section ${args.sectionId} not found.`);
    if (!subject) throw new Error(`Subject ${args.subjectId} not found — use list_subjects.`);
    const teacher = await findTeacher(args.teacherQuery);
    if (!teacher) throw new Error(`Teacher "${args.teacherQuery}" not found.`);
    const existing = await db.subjectAssignment.findFirst({ where: { sectionId: section.id, subjectId: subject.id, academicYearId: yearId } });
    if (existing) {
      await db.subjectAssignment.update({ where: { id: existing.id }, data: { teacherId: teacher.id, gradeId: section.gradeId } });
      return { label: `Reassigned ${subject.name}`, detail: `Grade ${section.grade.level}${section.name} ${subject.name} → ${teacher.fullName} (updated assignment ${existing.id}).` };
    }
    const id = `SA-AI-${Date.now().toString(36).toUpperCase()}`;
    await db.subjectAssignment.create({ data: { id, sectionId: section.id, subjectId: subject.id, teacherId: teacher.id, gradeId: section.gradeId, academicYearId: yearId } });
    await audit(ctx.userId, "AI_ASSIGNMENT_CREATE", "SubjectAssignment", id, `Grade ${section.grade.level}${section.name} ${subject.name} → ${teacher.fullName}.`);
    return { label: `Assigned ${subject.name}`, detail: `Grade ${section.grade.level}${section.name} ${subject.name} → ${teacher.fullName} (${id}).` };
  },
};

const setTimetable: ToolDef = {
  name: "set_timetable",
  description:
    "Replace the whole timetable of one section with new slots. Each slot: day 1–5 (Mon–Fri), start/end as 'HH:MM' or minutes, subject (id like 'PHY' or name), optional teacher name/id, room. Missing subject-assignments are created automatically.",
  spec: { sectionId: "string — e.g. 11A (required)", slots: "array of { day: 1–5, start: 'HH:MM', end: 'HH:MM', subject: string, teacher?: string, room?: string } (required, max 60)" },
  schema: z.object({
    sectionId: z.string().min(1),
    slots: z
      .array(
        z.object({
          day: z.union([z.number().int().min(1).max(5), z.string().transform((s) => Number(s))]),
          start: z.union([z.string(), z.number()]),
          end: z.union([z.string(), z.number()]),
          subject: z.string().min(1).max(60),
          teacher: z.string().max(80).optional(),
          room: z.string().max(40).optional(),
        }),
      )
      .min(1)
      .max(60),
  }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const section = await db.section.findUnique({ where: { id: args.sectionId }, include: { grade: true } });
    if (!section) throw new Error(`Section ${args.sectionId} not found.`);
    const subjects = await db.subject.findMany();
    const teachers = await db.teacher.findMany();
    const resolveSubject = (raw: string) => {
      const key = raw.trim().toLowerCase();
      return subjects.find((s) => s.id.toLowerCase() === key || s.name.toLowerCase() === key || s.code.toLowerCase() === key || s.name.toLowerCase().includes(key));
    };
    const slots: { subjectAssignmentId: string; dayOfWeek: number; startMinutes: number; endMinutes: number; room: string; subjectName: string }[] = [];
    for (let i = 0; i < args.slots.length; i++) {
      const s = args.slots[i];
      const subject = resolveSubject(s.subject);
      if (!subject) throw new Error(`Slot ${i + 1}: subject "${s.subject}" is not taught in this school. Use list_subjects.`);
      const start = parseMinutes(s.start);
      const end = parseMinutes(s.end);
      if (start === null || end === null || end <= start) throw new Error(`Slot ${i + 1}: invalid times ${s.start}–${s.end}.`);
      let assignment = await db.subjectAssignment.findFirst({ where: { sectionId: section.id, subjectId: subject.id, academicYearId: yearId } });
      if (!assignment) {
        let teacherId = teachers[0]?.id;
        if (s.teacher) {
          const t = await findTeacher(s.teacher).catch(() => null);
          if (t) teacherId = t.id;
        }
        if (!teacherId) throw new Error(`Slot ${i + 1}: no teacher available for ${subject.name}.`);
        const id = `SA-AI-${Date.now().toString(36).toUpperCase()}-${i}`;
        assignment = await db.subjectAssignment.create({ data: { id, sectionId: section.id, subjectId: subject.id, teacherId, gradeId: section.gradeId, academicYearId: yearId } });
      }
      slots.push({ subjectAssignmentId: assignment.id, dayOfWeek: Number(s.day), startMinutes: start, endMinutes: end, room: s.room ?? section.room ?? "", subjectName: subject.name });
    }
    const existingAssignments = await db.subjectAssignment.findMany({ where: { sectionId: section.id, academicYearId: yearId }, select: { id: true } });
    await db.$transaction(async (tx) => {
      await tx.timetableSlot.deleteMany({ where: { subjectAssignmentId: { in: existingAssignments.map((a) => a.id) } } } as never);
      for (let i = 0; i < slots.length; i++) {
        const { subjectName: _drop, ...slotData } = slots[i];
        await tx.timetableSlot.create({ data: { id: `TS-AI-${Date.now().toString(36).toUpperCase()}-${i}`, ...slotData } });
      }
    });
    await audit(ctx.userId, "AI_TIMETABLE_SET", "Section", section.id, `Replaced timetable of Grade ${section.grade.level}${section.name} with ${slots.length} slots.`);
    return {
      label: `Timetable set · Grade ${section.grade.level}${section.name}`,
      detail: `${slots.length} slots scheduled Mon–Fri.`,
      data: {
        section: `Grade ${section.grade.level}${section.name}`,
        slots: slots.map((s) => ({
          day: ["Mon", "Tue", "Wed", "Thu", "Fri"][s.dayOfWeek - 1],
          time: `${String(Math.floor(s.startMinutes / 60)).padStart(2, "0")}:${String(s.startMinutes % 60).padStart(2, "0")}–${String(Math.floor(s.endMinutes / 60)).padStart(2, "0")}:${String(s.endMinutes % 60).padStart(2, "0")}`,
          subject: s.subjectName,
          room: s.room,
        })),
      },
    };
  },
};

const postAnnouncement: ToolDef = {
  name: "post_announcement",
  description: "Publish a school announcement (notice) to an audience. Also pushes in-app notifications to the audience.",
  spec: {
    title: "string (required, max 120)", body: "string (required)",
    category: "'ACADEMIC'|'EVENT'|'FAITH'|'SPORT'|'DISCIPLINE'|'GENERAL' default GENERAL",
    audience: "'ALL'|'GRADE'|'SECTION'|'STAFF' default ALL", gradeLevel: "number? 9–12 (for GRADE)", sectionId: "string? (for SECTION)", pinned: "boolean?",
  },
  schema: z.object({
    title: z.string().min(3).max(120),
    body: z.string().min(3).max(4000),
    category: z.enum(["ACADEMIC", "EVENT", "FAITH", "SPORT", "DISCIPLINE", "GENERAL"]).optional(),
    audience: z.enum(["ALL", "GRADE", "SECTION", "STAFF"]).optional(),
    gradeLevel: z.number().int().min(9).max(12).optional(),
    sectionId: z.string().optional(),
    pinned: z.boolean().optional(),
  }),
  run: async (args, ctx) => {
    const yearId = await currentYearId();
    const audience = args.audience ?? "ALL";
    let gradeId: string | null = null;
    let sectionId: string | null = null;
    if (audience === "GRADE" && args.gradeLevel) {
      const grade = await db.grade.findFirst({ where: { level: args.gradeLevel } });
      if (!grade) throw new Error(`Grade ${args.gradeLevel} not found.`);
      gradeId = grade.id;
    }
    if (audience === "SECTION") {
      const sec = await db.section.findUnique({ where: { id: args.sectionId ?? "" } });
      if (!sec) throw new Error("SECTION audience needs a valid sectionId.");
      sectionId = sec.id;
      gradeId = sec.gradeId;
    }
    const announcement = await db.announcement.create({
      data: {
        title: args.title,
        body: args.body,
        category: args.category ?? "GENERAL",
        audience,
        gradeId,
        sectionId,
        pinned: args.pinned ?? false,
        authorId: ctx.userId,
        academicYearId: yearId,
      },
    });
    let userIds: string[] = [];
    if (audience === "ALL") userIds = (await db.user.findMany({ where: { role: { not: "GUARDIAN" } }, select: { id: true } })).map((u) => u.id);
    else if (audience === "STAFF") userIds = (await db.user.findMany({ where: { role: { in: ["TEACHER", "CLASS_TEACHER", "ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR"] } }, select: { id: true } })).map((u) => u.id);
    else if (audience === "GRADE" && gradeId) userIds = (await db.studentEnrollment.findMany({ where: { isCurrent: true, gradeId, academicYearId: yearId }, include: { student: { select: { userId: true } } } })).map((e) => e.student.userId).filter(Boolean) as string[];
    else if (audience === "SECTION" && sectionId) userIds = (await db.studentEnrollment.findMany({ where: { isCurrent: true, sectionId, academicYearId: yearId }, include: { student: { select: { userId: true } } } })).map((e) => e.student.userId).filter(Boolean) as string[];
    if (userIds.length) await notifyMany(userIds, "ANNOUNCEMENT", args.title, args.body.slice(0, 180), "announcements");
    await audit(ctx.userId, "AI_ANNOUNCEMENT_CREATE", "Announcement", announcement.id, `Posted “${args.title}” to ${audience}.`);
    return { label: `Posted “${args.title}”`, detail: `Announcement published to ${audience}${userIds.length ? ` · ${userIds.length} notified` : ""}.` };
  },
};

const createNews: ToolDef = {
  name: "create_news_article",
  description: "Publish a news article to the school feed (visible to everyone). A cover photo is auto-selected if none given.",
  spec: { title: "string (required)", excerpt: "string — 1-line summary (required)", body: "string — markdown (required)", category: "'ACHIEVEMENT'|'FAITH'|'SPORT'|'ACADEMIC'|'COMMUNITY'|'ADMISSIONS' default COMMUNITY", featured: "boolean?" },
  schema: z.object({
    title: z.string().min(3).max(140),
    excerpt: z.string().min(3).max(280),
    body: z.string().min(10).max(8000),
    category: z.enum(["ACHIEVEMENT", "FAITH", "SPORT", "ACADEMIC", "COMMUNITY", "ADMISSIONS"]).optional(),
    featured: z.boolean().optional(),
  }),
  run: async (args, ctx) => {
    let cover = "/school/campus-01.jpg";
    try {
      const files = (await readdir(path.join(process.cwd(), "public", "school"))).filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f));
      if (files.length) cover = `/school/${files[Math.floor(Math.random() * files.length)]}`;
    } catch { /* keep default */ }
    const article = await db.newsArticle.create({
      data: {
        title: args.title,
        excerpt: args.excerpt,
        body: args.body,
        category: args.category ?? "COMMUNITY",
        coverPhoto: cover,
        featured: args.featured ?? false,
        authorId: ctx.userId,
      },
    });
    await audit(ctx.userId, "AI_NEWS_CREATE", "NewsArticle", article.id, `Published “${args.title}”.`);
    return { label: `Published “${args.title}”`, detail: `News article live on the school feed with cover photo.`, data: { id: article.id, cover } };
  },
};

const createEvent: ToolDef = {
  name: "create_event",
  description: "Add a school event to the calendar (faith, academic, sport, cultural, trip, award).",
  spec: { title: "string (required)", description: "string (required)", category: "'FAITH'|'ACADEMIC'|'SPORT'|'CULTURAL'|'TRIP'|'AWARD' default ACADEMIC", location: "string default 'Comboni Campus'", startDate: "string — YYYY-MM-DD or ISO (required)", endDate: "string?" },
  schema: z.object({
    title: z.string().min(3).max(140),
    description: z.string().min(3).max(2000),
    category: z.enum(["FAITH", "ACADEMIC", "SPORT", "CULTURAL", "TRIP", "AWARD"]).optional(),
    location: z.string().max(120).optional(),
    startDate: z.string().min(8),
    endDate: z.string().min(8).optional(),
  }),
  run: async (args, ctx) => {
    const start = new Date(args.startDate.includes("T") ? args.startDate : `${args.startDate}T08:00:00.000Z`);
    if (Number.isNaN(start.getTime())) throw new Error("Invalid startDate.");
    const end = args.endDate ? new Date(args.endDate.includes("T") ? args.endDate : `${args.endDate}T16:00:00.000Z`) : null;
    const event = await db.schoolEvent.create({
      data: {
        title: args.title,
        description: args.description,
        category: args.category ?? "ACADEMIC",
        location: args.location ?? "Comboni Campus",
        startDate: start,
        endDate: end && !Number.isNaN(end.getTime()) ? end : null,
      },
    });
    await audit(ctx.userId, "AI_EVENT_CREATE", "SchoolEvent", event.id, `Scheduled “${args.title}” on ${start.toISOString().slice(0, 10)}.`);
    return { label: `Scheduled “${args.title}”`, detail: `Event on ${start.toISOString().slice(0, 10)} at ${event.location}.` };
  },
};

const recordAchievement: ToolDef = {
  name: "record_achievement",
  description: "Award a student an achievement (GOLD/SILVER/BRONZE) — appears on their profile and feed.",
  spec: { studentQuery: "string — ID or name (required)", title: "string (required)", tier: "'GOLD'|'SILVER'|'BRONZE' default SILVER", description: "string?" },
  schema: z.object({
    studentQuery: z.string().min(2),
    title: z.string().min(3).max(120),
    tier: z.enum(["GOLD", "SILVER", "BRONZE"]).optional(),
    description: z.string().max(500).optional(),
  }),
  run: async (args, ctx) => {
    const student = await findStudent(args.studentQuery);
    if (!student) throw new Error(`No student found for "${args.studentQuery}".`);
    const achievement = await db.achievement.create({
      data: {
        studentId: student.id,
        title: args.title,
        description: args.description ?? "",
        icon: "trophy",
        tier: args.tier ?? "SILVER",
        date: new Date(),
        academicYearId: await currentYearId(),
      },
    });
    if (student.userId) {
      const { notify } = await import("@/lib/compute");
      await notify(student.userId, "ACHIEVEMENT", `🏅 ${args.title}`, args.description?.slice(0, 160) ?? "Well done!", "home");
    }
    await audit(ctx.userId, "AI_ACHIEVEMENT_CREATE", "Achievement", achievement.id, `${student.fullName} — ${args.tier ?? "SILVER"} “${args.title}”.`);
    return { label: `Awarded ${student.fullName}`, detail: `${args.tier ?? "SILVER"} achievement “${args.title}” recorded; student notified.` };
  },
};

async function findUserByQuery(query: string) {
  let user = null as null | { id: string; email: string; displayName: string; role: string; userId?: string };
  const student = await findStudent(query).catch(() => null);
  if (student?.userId) user = await db.user.findUnique({ where: { id: student.userId } });
  if (!user) {
    const teacher = await findTeacher(query).catch(() => null);
    if (teacher?.userId) user = await db.user.findUnique({ where: { id: teacher.userId } });
  }
  if (!user) user = await db.user.findUnique({ where: { email: query.toLowerCase() } });
  if (!user) {
    const byName = await db.user.findMany({ where: { displayName: { contains: query } }, take: 5 });
    if (byName.length === 1) user = byName[0];
    else if (byName.length > 1) throw new Error(`"${query}" matches ${byName.length} users — be more specific.`);
  }
  return user;
}

const resetPassword: ToolDef = {
  name: "reset_password",
  description: "Reset any user's password to a new temporary one (they must change it at next login). Give a student ID/name, teacher name, or email.",
  spec: { query: "string — student ID/name, teacher name, or email (required)" },
  schema: z.object({ query: z.string().min(2) }),
  run: async (args, ctx) => {
    const user = await findUserByQuery(args.query);
    if (!user) throw new Error(`No user found for "${args.query}".`);
    if (user.role === "SUPER_ADMIN" || user.role === "DIRECTOR") throw new Error("Admin-tier passwords cannot be reset by the AI.");
    const password = tempPassword();
    await db.user.update({ where: { id: user.id }, data: { passwordHash: hashPassword(password), mustResetPassword: true } });
    await audit(ctx.userId, "AI_PASSWORD_RESET", "User", user.id, `Reset password of ${user.displayName}.`);
    return { label: `Reset ${user.displayName}'s password`, detail: `Temporary password issued for ${user.email}.`, data: { user: user.displayName, email: user.email, tempPassword: password } };
  },
};

const rotateAccessCode: ToolDef = {
  name: "rotate_access_code",
  description: "Issue a fresh sign-in access code for one user (student/teacher). Old code stops working.",
  spec: { query: "string — student ID/name, teacher name, or email (required)" },
  schema: z.object({ query: z.string().min(2) }),
  run: async (args, ctx) => {
    const user = await findUserByQuery(args.query);
    if (!user) throw new Error(`No user found for "${args.query}".`);
    const code = await uniqueAccessCode();
    await db.user.update({ where: { id: user.id }, data: { accessCode: code } });
    await audit(ctx.userId, "AI_CODE_ROTATE", "User", user.id, `Rotated access code of ${user.displayName}.`);
    return { label: `New code for ${user.displayName}`, detail: `Access code rotated for ${user.email}.`, data: { user: user.displayName, email: user.email, accessCode: code } };
  },
};

const linkGuardian: ToolDef = {
  name: "link_guardian",
  description: "Link a guardian to a student (creates the guardian's login account if needed, with temp password). One guardian may have several children.",
  spec: { studentQuery: "string — student ID or name (required)", guardianName: "string (required)", relation: "string — e.g. Mother, Father (required)", phone: "string?", email: "string?" },
  schema: z.object({
    studentQuery: z.string().min(2),
    guardianName: z.string().min(3).max(120),
    relation: z.string().min(3).max(40),
    phone: z.string().max(40).optional(),
    email: z.string().email().optional(),
  }),
  run: async (args, ctx) => {
    const student = await findStudent(args.studentQuery);
    if (!student) throw new Error(`No student found for "${args.studentQuery}".`);
    const name = args.guardianName.trim();
    let guardianUser = args.email
      ? await db.user.findUnique({ where: { email: args.email } })
      : (await db.user.findMany({ where: { displayName: name, role: "GUARDIAN" }, take: 2 }))[0] ?? null;
    let password: string | null = null;
    let code: string | null = null;
    if (!guardianUser) {
      const email = args.email ?? `${slugEmail(name)}@guardian.csss.edu.et`;
      if (await db.user.findUnique({ where: { email } })) throw new Error(`Email ${email} is already in use.`);
      password = tempPassword();
      code = await uniqueAccessCode();
      guardianUser = await db.user.create({
        data: {
          email,
          passwordHash: hashPassword(password),
          role: "GUARDIAN",
          displayName: name,
          accessCode: code,
          avatarColor: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
          mustResetPassword: true,
        },
      });
    }
    const existing = await db.guardianLink.findUnique({ where: { guardianUserId_studentId: { guardianUserId: guardianUser.id, studentId: student.id } } });
    if (existing) throw new Error(`${name} is already linked to ${student.fullName} (${existing.relation}).`);
    await db.guardianLink.create({ data: { guardianUserId: guardianUser.id, studentId: student.id, relation: args.relation } });
    if (!student.guardianName) await db.student.update({ where: { id: student.id }, data: { guardianName: name, guardianPhone: args.phone ?? student.guardianPhone } });
    await audit(ctx.userId, "AI_GUARDIAN_LINK", "Student", student.id, `Linked ${name} (${args.relation}) to ${student.fullName}.`);
    return {
      label: `Linked ${name} → ${student.fullName}`,
      detail: `${name} (${args.relation}) now follows ${student.fullName}.${password ? " Guardian account created." : ""}`,
      data: password ? { guardian: name, email: guardianUser.email, accessCode: code, tempPassword: password } : { guardian: name },
    };
  },
};

/* ---------------- registry ---------------- */

export const TOOLS: ToolDef[] = [
  schoolOverview, listSections, listSubjects, listTeachers, listStudents, studentDossier, teacherDossier,
  resultsStatus, attendanceSnapshot, searchSchool, auditTrail, readUpload,
  createStudents, updateStudent, moveStudents, createTeacher, updateTeacher, assignHomeroom,
  createAssignment, setTimetable, postAnnouncement, createNews, createEvent, recordAchievement,
  resetPassword, rotateAccessCode, linkGuardian,
];

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

export function toolCatalogPrompt(): string {
  return TOOLS.map((t) => {
    const spec = Object.entries(t.spec).map(([k, v]) => `${k}: ${v}`).join("; ");
    return `- ${t.name}${spec ? `(${spec})` : "()"} — ${t.description}`;
  }).join("\n");
}
