import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId, pct, studentAttendanceSummary, studentRank } from "@/lib/compute";

/**
 * Guardian child drill-down — "open the file at home".
 * One linked child, in depth (guardians only, link verified):
 *   • identity header: class, stream, roll, room, relation, class teacher
 *   • attendance: summary + day-level cells (calendar) + the 12 most
 *     recent daily register records
 *   • subjects: per-subject published average, result count, teacher, latest score
 *   • the last 10 published results and every commendation
 */
export const GET = route(async (req: Request) => {
  const user = await requireUser();
  if (user.role !== "GUARDIAN") throw new ApiError(403, "Not permitted");

  const url = new URL(req.url);
  const studentId = url.searchParams.get("studentId");
  if (!studentId) throw new ApiError(400, "studentId is required");

  const link = await db.guardianLink.findFirst({
    where: { guardianUserId: user.id, studentId },
    include: {
      student: {
        include: {
          user: { select: { avatarColor: true } },
          enrollments: { where: { isCurrent: true }, include: { section: { include: { grade: true, classTeacher: true } } } },
        },
      },
    },
  });
  if (!link) throw new ApiError(403, "Not your child");
  const s = link.student;
  const e = s.enrollments[0];
  if (!e) throw new ApiError(404, "This child has no current enrollment");

  const yearId = await currentYearId();

  // ---- subjects with published results (this year) ----
  const assignments = await db.subjectAssignment.findMany({
    where: { sectionId: e.sectionId, academicYearId: yearId },
    include: {
      subject: true,
      teacher: { select: { fullName: true, subjectTaught: true } },
      assessments: { where: { status: "PUBLISHED" }, include: { results: { where: { studentId: s.id } } }, orderBy: { date: "asc" } },
    },
  });
  let totalScore = 0;
  let totalMax = 0;
  const subjects = assignments
    .map((a) => {
      const mine = a.assessments.flatMap((asm) => asm.results.map((r) => ({ name: asm.name, type: asm.type, date: asm.date, score: r.score, max: asm.maxScore })));
      const sum = mine.reduce((x, r) => x + r.score, 0);
      const max = mine.reduce((x, r) => x + r.max, 0);
      totalScore += sum;
      totalMax += max;
      const last = mine[mine.length - 1] ?? null;
      return {
        subject: { id: a.subject.id, name: a.subject.name, color: a.subject.color, icon: a.subject.icon },
        teacher: a.teacher?.fullName ?? null,
        count: mine.length,
        average: max > 0 ? pct(sum, max) : null,
        latest: last ? { name: last.name, pct: pct(last.score, last.max) } : null,
      };
    })
    .filter((x) => x.count > 0)
    .sort((a, b) => a.subject.name.localeCompare(b.subject.name));

  // ---- attendance: summary, day cells, recent daily register records ----
  const [summary, rank, attRows] = await Promise.all([
    studentAttendanceSummary(s.id),
    studentRank(s.id),
    db.dailyAttendance.findMany({
      where: { studentId: s.id, academicYearId: yearId },
      include: { recordedByTeacher: { select: { fullName: true, title: true } } },
      orderBy: { date: "desc" },
      take: 400,
    }),
  ]);

  // one record per school day — the calendar cell carries that day's status
  const dayMap = new Map<string, { present: number; late: number; absent: number; excused: number }>();
  for (const r of attRows) {
    const day = r.date.toISOString().slice(0, 10);
    const d = dayMap.get(day) ?? { present: 0, late: 0, absent: 0, excused: 0 };
    if (r.status === "PRESENT") d.present++;
    else if (r.status === "LATE") d.late++;
    else if (r.status === "ABSENT") d.absent++;
    else if (r.status === "EXCUSED") d.excused++;
    dayMap.set(day, d);
  }
  const days = [...dayMap.entries()].map(([date, d]) => ({
    date,
    ...d,
    level: d.absent > 0 ? 3 : d.late > 0 ? 2 : d.excused > 0 && d.present === 0 ? 1 : 0,
  }));

  // ---- recent published results (10) + achievements ----
  const [recent, achievements] = await Promise.all([
    db.result.findMany({
      where: { studentId: s.id, assessment: { status: "PUBLISHED" } },
      include: { assessment: { include: { subjectAssignment: { include: { subject: true } } } } },
      orderBy: { assessment: { publishedAt: "desc" } },
      take: 10,
    }),
    db.achievement.findMany({ where: { studentId: s.id }, orderBy: { date: "desc" }, take: 6 }),
  ]);

  return ok({
    child: {
      id: s.id,
      fullName: s.fullName,
      sex: s.sex,
      relation: link.relation,
      avatarColor: s.user?.avatarColor ?? null,
      sectionLabel: `Grade ${e.section.grade.level}${e.section.name}`,
      stream: e.section.grade.stream,
      room: e.section.room,
      rollNumber: e.rollNumber,
      classTeacher: e.section.classTeacher ? { fullName: e.section.classTeacher.fullName, subjectTaught: e.section.classTeacher.subjectTaught } : null,
    },
    attendance: {
      summary,
      days,
      recentDays: attRows.slice(0, 12).map((r) => ({
        date: r.date,
        status: r.status,
        note: r.note,
        teacher: r.recordedByTeacher ? r.recordedByTeacher.fullName : null,
      })),
    },
    subjects,
    average: totalMax > 0 ? pct(totalScore, totalMax) : null,
    rank: rank && rank.total >= 2 ? rank : null,
    recentResults: recent.map((r) => ({
      subject: r.assessment.subjectAssignment.subject.name,
      color: r.assessment.subjectAssignment.subject.color,
      assessment: r.assessment.name,
      type: r.assessment.type,
      score: r.score,
      max: r.assessment.maxScore,
      pct: pct(r.score, r.assessment.maxScore),
      publishedAt: r.assessment.publishedAt,
    })),
    achievements: achievements.map((a) => ({ title: a.title, tier: a.tier, date: a.date })),
  });
});
