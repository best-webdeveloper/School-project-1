import { db } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { audit, notify, currentYearId } from "@/lib/compute";

/**
 * THE DAILY REGISTER — shared core for the homeroom teacher route and
 * the director/admin correction route. Attendance is ONE check per
 * student per school day, taken by the section's homeroom (class)
 * teacher. Subject teachers never write here.
 */

export const DAILY_STATUSES = ["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const;
export type DailyStatus = (typeof DAILY_STATUSES)[number];

export type DailyRecord = { studentId: string; status: DailyStatus; note?: string | null };

/** UTC date-only string → Date at 00:00Z (the register's key). */
export function dayKeyToDate(dateStr: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) throw new ApiError(400, "Date must be YYYY-MM-DD");
  return new Date(`${dateStr}T00:00:00Z`);
}

/** Future dates are never allowed — a register can only be taken or fixed for today or the past. */
export function assertNotFuture(date: Date) {
  const todayKey = new Date().toISOString().slice(0, 10);
  if (date.getTime() > new Date(`${todayKey}T23:59:59.999Z`).getTime()) {
    throw new ApiError(400, "Attendance cannot be recorded for a future date");
  }
}

/** The roster of a section in roll-number order, with any saved daily records for the date. */
export async function rosterForDate(sectionId: string, date: Date) {
  const section = await db.section.findUnique({
    where: { id: sectionId },
    include: { grade: true, classTeacher: { select: { id: true, fullName: true, title: true } } },
  });
  if (!section) throw new ApiError(404, "Section not found");

  const enrollments = await db.studentEnrollment.findMany({
    where: { sectionId, isCurrent: true, student: { status: "ACTIVE" } },
    include: {
      student: {
        select: { id: true, fullName: true, firstName: true, sex: true, photo: true, userId: true },
      },
    },
    orderBy: { rollNumber: "asc" },
  });

  const records = await db.dailyAttendance.findMany({
    where: { sectionId, date, studentId: { in: enrollments.map((e) => e.studentId) } },
  });
  const byStudent = new Map(records.map((r) => [r.studentId, r]));

  return {
    section: {
      id: section.id,
      label: `Grade ${section.grade.level}${section.name}`,
      room: section.room,
      classTeacher: section.classTeacher,
    },
    taken: records.length > 0,
    students: enrollments.map((e) => ({
      studentId: e.studentId,
      rollNumber: e.rollNumber,
      fullName: e.student.fullName,
      sex: e.student.sex,
      photo: e.student.photo,
      status: byStudent.get(e.studentId)?.status ?? null,
      note: byStudent.get(e.studentId)?.note ?? null,
    })),
  };
}

/**
 * Upsert the day's records (one per student per date, never duplicates).
 * Only students currently enrolled in the section are accepted. The
 * absence notification the old per-lesson handler sent to the STUDENT
 * is preserved verbatim in spirit: absent → one notice to the student.
 */
export async function saveDay(options: {
  sectionId: string;
  date: Date;
  dateStr: string;
  records: DailyRecord[];
  actorId: string;
  actorLabel: string;
  teacherId: string | null;
  action: string;
}) {
  const { sectionId, date, dateStr, records, actorId, actorLabel, teacherId, action } = options;
  assertNotFuture(date);

  const enrollments = await db.studentEnrollment.findMany({
    where: { sectionId, isCurrent: true, student: { status: "ACTIVE" } },
    select: { studentId: true },
  });
  const enrolled = new Set(enrollments.map((e) => e.studentId));

  for (const r of records) {
    if (!DAILY_STATUSES.includes(r.status)) throw new ApiError(400, `Invalid status ${r.status}`);
    if (!enrolled.has(r.studentId)) throw new ApiError(400, "Student is not enrolled in this section");
  }

  const yearId = await currentYearId();

  for (const r of records) {
    await db.dailyAttendance.upsert({
      where: { id: `AT-${dateStr}-${r.studentId}` },
      create: {
        id: `AT-${dateStr}-${r.studentId}`,
        studentId: r.studentId,
        sectionId,
        date,
        status: r.status,
        note: r.note?.trim() || null,
        recordedByTeacherId: teacherId,
        academicYearId: yearId,
      },
      update: { status: r.status, note: r.note?.trim() || null, recordedByTeacherId: teacherId, recordedAt: new Date() },
    });

    /* absence notice to the student — kept from the legacy handler */
    if (r.status === "ABSENT") {
      const student = await db.student.findUnique({ where: { id: r.studentId }, select: { userId: true } });
      if (student?.userId) {
        await notify(
          student.userId,
          "ATTENDANCE",
          `Absence recorded — ${dateStr}`,
          "You were marked absent for the school day. Submit an explanation if this was excused.",
          "attendance",
        );
      }
    }
  }

  await audit(actorId, action, "DailyAttendance", sectionId, `${actorLabel} saved ${records.length} daily attendance records for ${dateStr} (${sectionId})`);
  return { saved: true, count: records.length };
}
