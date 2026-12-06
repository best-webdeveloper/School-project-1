import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";

/**
 * Class-teacher family desk — the guardian-outreach workspace for a homeroom.
 * Returns the FULL register with per-student attendance, risk flag, published
 * average and outreach history (the connection that makes outreach actionable),
 * the recent ledger (teacher home) + the longer family-register ledger, and
 * class-level stats. Teachers without a homeroom get an empty desk.
 */
export const GET = route(async () => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");

  const teacher = await db.teacher.findUnique({ where: { userId: user.id } });
  if (!teacher) throw new ApiError(404, "No teacher profile");

  const yearId = await currentYearId();
  const [section] = await db.section.findMany({
    where: { classTeacherId: teacher.id },
    include: { grade: true },
  });
  if (!section) {
    return ok({
      section: null, students: [], recent: [], ledger: [],
      stats: { atRisk: 0, followUps: 0, neverContacted: 0, classAttendance: null, classAverage: null },
    });
  }

  const enrollments = await db.studentEnrollment.findMany({
    where: { sectionId: section.id, isCurrent: true },
    include: { student: { select: { id: true, fullName: true, guardianName: true, guardianPhone: true, status: true } } },
    orderBy: { rollNumber: "asc" },
  });
  const studentIds = enrollments.map((e) => e.studentId);

  // attendance per student (bulk, current year) — PRESENT 1, LATE/EXCUSED 0.5
  const attendanceRows = await db.dailyAttendance.findMany({
    where: { studentId: { in: studentIds }, academicYearId: yearId },
    select: { studentId: true, status: true },
  });
  const att = new Map<string, { p: number; total: number }>();
  for (const r of attendanceRows) {
    const rec = att.get(r.studentId) ?? { p: 0, total: 0 };
    rec.total++;
    if (r.status === "PRESENT") rec.p += 1;
    else if (r.status === "LATE" || r.status === "EXCUSED") rec.p += 0.5;
    att.set(r.studentId, rec);
  }

  // published results per student (this year) — the pastoral × academic view
  const resultRows = await db.result.findMany({
    where: {
      studentId: { in: studentIds },
      assessment: { status: "PUBLISHED", subjectAssignment: { academicYearId: yearId } },
    },
    select: { studentId: true, score: true, assessment: { select: { maxScore: true } } },
  });
  const res = new Map<string, { sum: number; count: number }>();
  for (const r of resultRows) {
    const rec = res.get(r.studentId) ?? { sum: 0, count: 0 };
    rec.sum += (r.score / Math.max(r.assessment.maxScore, 1)) * 100;
    rec.count++;
    res.set(r.studentId, rec);
  }

  // all outreach for this class's students — counts + last touch + ledgers
  const outreach = await db.outreachLog.findMany({
    where: { studentId: { in: studentIds } },
    include: { user: { select: { displayName: true } } },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  const lastTouch = new Map<string, Date>();
  const touchCount = new Map<string, number>();
  for (const o of outreach) {
    if (!lastTouch.has(o.studentId)) lastTouch.set(o.studentId, o.createdAt);
    touchCount.set(o.studentId, (touchCount.get(o.studentId) ?? 0) + 1);
  }

  const students = enrollments
    .filter((e) => e.student.status === "ACTIVE")
    .map((e) => {
      const a = att.get(e.studentId);
      const rate = a && a.total > 0 ? Math.round((a.p / a.total) * 1000) / 10 : 100;
      const r = res.get(e.studentId);
      return {
        id: e.studentId,
        fullName: e.student.fullName,
        rollNumber: e.rollNumber,
        attendanceRate: rate,
        attendanceTotal: a?.total ?? 0,
        atRisk: rate < 85,
        guardianName: e.student.guardianName,
        guardianPhone: e.student.guardianPhone,
        lastOutreachAt: lastTouch.get(e.studentId)?.toISOString() ?? null,
        outreachCount: touchCount.get(e.studentId) ?? 0,
        average: r && r.count > 0 ? Math.round((r.sum / r.count) * 10) / 10 : null,
      };
    });

  // class-level pastoral stats
  const withRates = students.filter((s) => s.attendanceTotal > 0);
  const classAttendance = withRates.length
    ? Math.round((withRates.reduce((acc, s) => acc + s.attendanceRate, 0) / withRates.length) * 10) / 10
    : null;
  const withAverage = students.filter((s) => s.average !== null);
  const classAverage = withAverage.length
    ? Math.round((withAverage.reduce((acc, s) => acc + (s.average ?? 0), 0) / withAverage.length) * 10) / 10
    : null;

  const mapEntry = (o: (typeof outreach)[number]) => ({
    id: o.id,
    channel: o.channel,
    summary: o.summary,
    outcome: o.outcome,
    followUp: o.followUp,
    createdAt: o.createdAt.toISOString(),
    by: o.user ? { displayName: o.user.displayName } : null,
    studentId: o.studentId,
    studentName: enrollments.find((e) => e.studentId === o.studentId)?.student.fullName ?? "Student",
  });

  return ok({
    section: {
      id: section.id,
      label: `Grade ${section.grade.level}${section.name}`,
      room: section.room,
      studentCount: students.length,
    },
    students: students.sort((a, b) => Number(b.atRisk) - Number(a.atRisk) || a.rollNumber - b.rollNumber),
    recent: outreach.slice(0, 8).map(mapEntry),
    ledger: outreach.slice(0, 40).map(mapEntry),
    stats: {
      atRisk: students.filter((s) => s.atRisk).length,
      followUps: students.filter((s) => outreach.some((o) => o.studentId === s.id && o.followUp)).length,
      neverContacted: students.filter((s) => (touchCount.get(s.id) ?? 0) === 0).length,
      classAttendance,
      classAverage,
    },
  });
});
