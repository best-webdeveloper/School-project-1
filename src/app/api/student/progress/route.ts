import { db } from "@/lib/db";
import { requireUser, isStaff, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId, pct, studentAttendanceSummary } from "@/lib/compute";

/**
 * Student progress analytics — the personal data studio.
 * Builds the full picture from published results + attendance:
 *   • per-subject score trajectory (chronological %)
 *   • my average vs the class average (aggregate, privacy-safe)
 *   • day-level attendance calendar for the heatmap + monthly trend
 *   • highlights: best subject, most improved (2nd half vs 1st half), totals
 * Students fetch their own; staff may pass ?studentId=.
 */
export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const requestedId = url.searchParams.get("studentId");

  let studentId: string;
  if (requestedId && isStaff(user)) {
    studentId = requestedId;
  } else if (user.student) {
    studentId = user.student.id;
  } else {
    throw new ApiError(403, "Not permitted");
  }

  const [student] = await db.student.findMany({
    where: { id: studentId },
    include: {
      enrollments: { where: { isCurrent: true }, include: { section: { include: { grade: true } } } },
      user: { select: { avatarColor: true } },
    },
  });
  if (!student) throw new ApiError(404, "Student not found");
  const enrollment = student.enrollments[0];
  if (!enrollment) throw new ApiError(404, "No current enrollment");

  const yearId = await currentYearId();

  // ---- published assessments for the section, with ALL section results ----
  const assignments = await db.subjectAssignment.findMany({
    where: { sectionId: enrollment.sectionId, academicYearId: yearId },
    include: {
      subject: true,
      assessments: {
        where: { status: "PUBLISHED" },
        include: { results: true },
        orderBy: { date: "asc" },
      },
    },
  });

  const subjects = assignments
    .map((a) => {
      // my chronological points + class mean per assessment
      const points: { id: string; name: string; date: string; pct: number; score: number; max: number }[] = [];
      let classSum = 0, classMax = 0;
      for (const asm of a.assessments) {
        const mine = asm.results.find((r) => r.studentId === studentId);
        if (mine) points.push({ id: asm.id, name: asm.name, date: asm.date.toISOString(), pct: pct(mine.score, asm.maxScore), score: mine.score, max: asm.maxScore });
        for (const r of asm.results) { classSum += r.score; classMax += asm.maxScore; }
      }
      const mySum = points.reduce((s, p) => s + p.score, 0);
      const myMax = points.reduce((s, p) => s + p.max, 0);
      const myAvg = points.length ? pct(mySum, myMax) : null;
      const classAvg = classMax > 0 ? pct(classSum, classMax) : null;

      // improvement: second half vs first half of my chronology
      let delta: number | null = null;
      if (points.length >= 4) {
        const half = Math.floor(points.length / 2);
        const first = points.slice(0, half);
        const second = points.slice(half);
        const avg = (ps: typeof points) => pct(ps.reduce((s, p) => s + p.score, 0), ps.reduce((s, p) => s + p.max, 0));
        delta = Math.round((avg(second) - avg(first)) * 10) / 10;
      }

      return {
        subject: { id: a.subject.id, name: a.subject.name, code: a.subject.code, color: a.subject.color, icon: a.subject.icon },
        points,
        average: myAvg,
        classAverage: classAvg,
        delta,
      };
    })
    .filter((s) => s.points.length > 0)
    .sort((a, b) => a.subject.name.localeCompare(b.subject.name));

  // ---- overall trajectory ----
  const allPoints = subjects.flatMap((s) => s.points.map((p) => ({ ...p, subject: s.subject.name })));
  const totalAssessments = allPoints.length;
  const overallAvg = allPoints.length
    ? pct(allPoints.reduce((s, p) => s + p.score, 0), allPoints.reduce((s, p) => s + p.max, 0))
    : null;
  let trajectory: number | null = null;
  if (allPoints.length >= 4) {
    const sorted = [...allPoints].sort((x, y) => x.date.localeCompare(y.date));
    const half = Math.floor(sorted.length / 2);
    const avg = (ps: typeof sorted) => pct(ps.reduce((s, p) => s + p.score, 0), ps.reduce((s, p) => s + p.max, 0));
    trajectory = Math.round((avg(sorted.slice(half)) - avg(sorted.slice(0, half))) * 10) / 10;
  }

  // ---- attendance: day cells + monthly trend (one daily record per school day) ----
  const att = await db.dailyAttendance.findMany({
    where: { studentId, academicYearId: yearId },
    select: { date: true, status: true },
    orderBy: { date: "asc" },
  });
  const dayMap = new Map<string, { present: number; late: number; absent: number; excused: number }>();
  const monthMap = new Map<string, { p: number; total: number }>();
  for (const r of att) {
    const day = r.date.toISOString().slice(0, 10); // YYYY-MM-DD (dates are UTC wall-clock)
    const d = dayMap.get(day) ?? { present: 0, late: 0, absent: 0, excused: 0 };
    if (r.status === "PRESENT") d.present++;
    else if (r.status === "LATE") d.late++;
    else if (r.status === "ABSENT") d.absent++;
    else if (r.status === "EXCUSED") d.excused++;
    dayMap.set(day, d);
    const mk = day.slice(0, 7);
    const m = monthMap.get(mk) ?? { p: 0, total: 0 };
    m.total++;
    if (r.status === "PRESENT") m.p += 1;
    else if (r.status === "LATE" || r.status === "EXCUSED") m.p += 0.5;
    monthMap.set(mk, m);
  }
  const days = [...dayMap.entries()].map(([date, d]) => ({
    date,
    ...d,
    // worst status of the day drives the cell colour
    level: d.absent > 0 ? 3 : d.late > 0 ? 2 : d.excused > 0 && d.present === 0 ? 1 : 0,
  }));
  const monthly = [...monthMap.entries()].map(([key, m]) => ({
    key,
    label: new Date(key + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }),
    rate: m.total ? Math.round((m.p / m.total) * 1000) / 10 : 100,
    total: m.total,
  }));

  // ---- highlights ----
  const best = subjects.reduce<typeof subjects[number] | null>(
    (acc, s) => (s.average !== null && (acc?.average ?? -1) < s.average ? s : acc), null,
  );
  const improved = subjects.reduce<typeof subjects[number] | null>(
    (acc, s) => (s.delta !== null && (acc?.delta ?? -Infinity) < s.delta ? s : acc), null,
  );
  const [summary] = await Promise.all([studentAttendanceSummary(studentId)]);

  return ok({
    student: {
      id: student.id,
      fullName: student.fullName,
      avatarColor: student.user?.avatarColor ?? null,
      sectionLabel: `Grade ${enrollment.section.grade.level}${enrollment.section.name}`,
      year: yearId,
    },
    subjects,
    overall: {
      average: overallAvg,
      trajectory,
      totalAssessments,
      classAverage: subjects.length
        ? Math.round((subjects.reduce((s, x) => s + (x.classAverage ?? 0), 0) / subjects.filter((x) => x.classAverage !== null).length) * 10) / 10
        : null,
    },
    attendance: {
      days,
      monthly,
      summary,
    },
    highlights: best
      ? {
          best: { name: best.subject.name, average: best.average, color: best.subject.color },
          improved: improved && improved.delta !== null && improved.delta > 0
            ? { name: improved.subject.name, delta: improved.delta, color: improved.subject.color }
            : null,
        }
      : { best: null, improved: null },
  });
});
