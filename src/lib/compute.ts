import { db } from "@/lib/db";

// ---------- current academic year (DB-driven, promotion-aware) ----------
let yearCache: { id: string; at: number } | null = null;
const YEAR_TTL = 30_000;

/** The current academic year id (e.g. "2026/27"). Falls back to "2026/27" if the DB has none flagged. */
export async function currentYearId(): Promise<string> {
  if (yearCache && Date.now() - yearCache.at < YEAR_TTL) return yearCache.id;
  const y = await db.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } });
  const id = y?.id ?? "2026/27";
  yearCache = { id, at: Date.now() };
  return id;
}

/** Invalidate the year cache (after promotion executes). */
export function resetYearCache() { yearCache = null; }

// ---------- current term ----------
let termCache: { id: string; at: number } | null = null;
const TERM_TTL = 30_000;

/** The current term id for the current academic year. */
export async function currentTermId(): Promise<string> {
  if (termCache && Date.now() - termCache.at < TERM_TTL) return termCache.id;
  const t = await db.term.findFirst({
    where: { academicYearId: await currentYearId(), isCurrent: true },
    select: { id: true },
    orderBy: { startDate: "asc" },
  });
  const id = t?.id ?? "";
  termCache = { id, at: Date.now() };
  return id;
}

/** Invalidate the term cache (after promotion executes). */
export function resetTermCache() { termCache = null; }

// ---------- score math ----------
export function pct(score: number, max: number): number {
  return max > 0 ? Math.round((score / max) * 1000) / 10 : 0;
}

export function gradeBand(p: number): { label: string; tone: "success" | "info" | "warning" | "danger" } {
  if (p >= 85) return { label: "Excellent", tone: "success" };
  if (p >= 70) return { label: "Very Good", tone: "success" };
  if (p >= 60) return { label: "Good", tone: "info" };
  if (p >= 50) return { label: "Satisfactory", tone: "warning" };
  return { label: "Needs Support", tone: "danger" };
}

// ---------- student academics ----------
export async function studentSubjectAverages(studentId: string) {
  const enrollment = await db.studentEnrollment.findFirst({
    where: { studentId, isCurrent: true },
    include: { section: { include: { grade: true } } },
  });
  if (!enrollment) return [];
  const assignments = await db.subjectAssignment.findMany({
    where: { sectionId: enrollment.sectionId, academicYearId: enrollment.academicYearId },
    include: { subject: true, teacher: true, assessments: { where: { status: "PUBLISHED" }, include: { results: { where: { studentId } } } } },
  });
  return assignments
    .map((a) => {
      const items = a.assessments.flatMap((asm) => asm.results.map((r) => ({ score: r.score, max: asm.maxScore, name: asm.name, date: asm.date, assessmentId: asm.id })));
      const totalScore = items.reduce((s, i) => s + i.score, 0);
      const totalMax = items.reduce((s, i) => s + i.max, 0);
      return {
        assignmentId: a.id,
        subject: { id: a.subject.id, name: a.subject.name, code: a.subject.code, color: a.subject.color, icon: a.subject.icon },
        teacher: a.teacher ? { id: a.teacher.id, fullName: a.teacher.fullName, title: a.teacher.title, email: a.teacher.email, phone: a.teacher.phone } : null,
        items,
        average: items.length ? pct(totalScore, totalMax) : null,
        latest: items.sort((x, y) => y.date.getTime() - x.date.getTime())[0] ?? null,
      };
    })
    .sort((a, b) => a.subject.name.localeCompare(b.subject.name));
}

export async function studentOverallAverage(studentId: string): Promise<number | null> {
  const subjects = await studentSubjectAverages(studentId);
  const vals = subjects.map((s) => s.average).filter((v): v is number => v !== null);
  if (!vals.length) return null;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
}

/** Privacy-safe ranking: returns position + cohort size only. */
export async function studentRank(studentId: string) {
  const enrollment = await db.studentEnrollment.findFirst({ where: { studentId, isCurrent: true } });
  if (!enrollment) return null;
  const peers = await db.studentEnrollment.findMany({ where: { sectionId: enrollment.sectionId, isCurrent: true } });
  const averages: { studentId: string; avg: number | null }[] = [];
  for (const p of peers) {
    averages.push({ studentId: p.studentId, avg: await studentOverallAverage(p.studentId) });
  }
  const myAvg = averages.find((a) => a.studentId === studentId)?.avg;
  if (myAvg === null || myAvg === undefined) return null;
  const sorted = averages.filter((a) => a.avg !== null).sort((a, b) => (b.avg as number) - (a.avg as number));
  const position = sorted.findIndex((a) => a.studentId === studentId) + 1;
  const total = sorted.length;
  const percentile = Math.max(1, Math.round((position / total) * 100));
  return { position, total, percentile: 100 - percentile + Math.round(percentile / total) };
}

// ---------- attendance ----------
// Attendance is a DAILY register: one record per student per school
// day, taken by the homeroom teacher. The percentage is a percentage
// of school DAYS, with the same counting rule the app has always
// used: (present + late×0.5 + excused) / total.
export type AttendanceSummary = { present: number; absent: number; late: number; excused: number; total: number; rate: number };

export function summarizeAttendance(rows: { status: string }[]): AttendanceSummary {
  const s: AttendanceSummary = { present: 0, absent: 0, late: 0, excused: 0, total: rows.length, rate: 100 };
  for (const r of rows) {
    if (r.status === "PRESENT") s.present++;
    else if (r.status === "ABSENT") s.absent++;
    else if (r.status === "LATE") s.late++;
    else if (r.status === "EXCUSED") s.excused++;
  }
  s.rate = s.total ? Math.round(((s.present + s.late * 0.5 + s.excused) / s.total) * 1000) / 10 : 100;
  return s;
}

export async function studentAttendanceSummary(studentId: string): Promise<AttendanceSummary> {
  const yearId = await currentYearId();
  const rows = await db.dailyAttendance.findMany({ where: { studentId, academicYearId: yearId }, select: { status: true } });
  return summarizeAttendance(rows);
}

// ---------- timetables ----------
export type LessonSlot = {
  slotId: string;
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
  room: string;
  subject: { id: string; name: string; color: string; icon: string };
  teacher: { id: string; fullName: string; title: string } | null;
  sectionId: string;
  sectionLabel: string;
};

function toLesson(slot: {
  id: string; dayOfWeek: number; startMinutes: number; endMinutes: number; room: string;
  subjectAssignment: { id: string; sectionId: string; subject: { id: string; name: string; color: string; icon: string }; teacher: { id: string; fullName: string; title: string } | null; section: { name: string; grade: { level: number } } };
}): LessonSlot {
  return {
    slotId: slot.id,
    dayOfWeek: slot.dayOfWeek,
    startMinutes: slot.startMinutes,
    endMinutes: slot.endMinutes,
    room: slot.room,
    subject: slot.subjectAssignment.subject,
    teacher: slot.subjectAssignment.teacher ? { id: slot.subjectAssignment.teacher.id, fullName: slot.subjectAssignment.teacher.fullName, title: slot.subjectAssignment.teacher.title } : null,
    sectionId: slot.subjectAssignment.sectionId,
    sectionLabel: `Grade ${slot.subjectAssignment.section.grade.level}${slot.subjectAssignment.section.name}`,
  };
}

export async function sectionTimetable(sectionId: string): Promise<LessonSlot[]> {
  const yearId = await currentYearId();
  const slots = await db.timetableSlot.findMany({
    where: { subjectAssignment: { sectionId, academicYearId: yearId } },
    include: { subjectAssignment: { include: { subject: true, teacher: true, section: { include: { grade: true } } } } },
    orderBy: [{ dayOfWeek: "asc" }, { startMinutes: "asc" }],
  });
  return slots.map(toLesson);
}

export async function teacherTimetable(teacherId: string): Promise<LessonSlot[]> {
  const yearId = await currentYearId();
  const slots = await db.timetableSlot.findMany({
    where: { subjectAssignment: { teacherId, academicYearId: yearId } },
    include: { subjectAssignment: { include: { subject: true, teacher: true, section: { include: { grade: true } } } } },
    orderBy: [{ dayOfWeek: "asc" }, { startMinutes: "asc" }],
  });
  return slots.map(toLesson);
}

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const BREAKS = [
  { start: 620, end: 650, label: "Break" },
  { start: 760, end: 840, label: "Lunch" },
];

export function fmtTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const ampm = h < 12 ? "AM" : "PM";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${String(hh).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

// ---------- notifications ----------
export async function notify(userId: string, type: string, title: string, body: string, link?: string) {
  await db.notification.create({ data: { userId, type, title, body, link } });
}

export async function notifyMany(userIds: string[], type: string, title: string, body: string, link?: string) {
  await db.notification.createMany({ data: userIds.map((userId) => ({ userId, type, title, body, link: link ?? null })) });
}

export async function audit(userId: string | null, action: string, entityType: string, entityId: string, detail: string) {
  await db.auditLog.create({ data: { userId, action, entityType, entityId, detail } });
}
