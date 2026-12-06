import { db } from "@/lib/db";
import { requireRole, ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";

/**
 * GET /api/admin/analytics — the school's vital signs, one payload:
 *  · grade × subject performance matrix (published results, current year)
 *  · grade averages + school average
 *  · daily attendance rate trend (last 30 recorded days)
 *  · results pipeline (draft → review → published) + the live in-review queue
 *  · honour roll (top 10 students by published average)
 *  · subject standing school-wide (strongest → weakest)
 * Admins only.
 */
export const GET = route(async () => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const yearId = await currentYearId();

  // ---- structure: grades, subjects, pipeline counts ----
  const [grades, subjects, draft, review, published, teachers, sections, enrollments] = await Promise.all([
    db.grade.findMany({ orderBy: { level: "asc" } }),
    db.subject.findMany({ orderBy: { name: "asc" } }),
    db.assessment.count({ where: { status: "DRAFT", subjectAssignment: { academicYearId: yearId } } }),
    db.assessment.count({ where: { status: "REVIEW", subjectAssignment: { academicYearId: yearId } } }),
    db.assessment.count({ where: { status: "PUBLISHED", subjectAssignment: { academicYearId: yearId } } }),
    db.teacher.count(),
    db.section.count(),
    db.studentEnrollment.count({ where: { isCurrent: true } }),
  ]);

  // subjects actually taught this year (keeps the matrix tight)
  const activeAssignments = await db.subjectAssignment.findMany({
    where: { academicYearId: yearId },
    select: { subjectId: true },
  });
  const activeSubjectIds = new Set(activeAssignments.map((a) => a.subjectId));
  const matrixSubjects = subjects.filter((s) => activeSubjectIds.has(s.id));
  const subjectById = new Map(matrixSubjects.map((s) => [s.id, s]));

  // ---- all published results for the year (one query, aggregated in memory) ----
  const resultRows = await db.result.findMany({
    where: { assessment: { status: "PUBLISHED", subjectAssignment: { academicYearId: yearId } } },
    select: {
      score: true,
      assessment: { select: { maxScore: true, subjectAssignment: { select: { subjectId: true, gradeId: true } } } },
      student: { select: { id: true, fullName: true, user: { select: { avatarColor: true } }, enrollments: { where: { isCurrent: true }, select: { section: { select: { name: true, grade: { select: { level: true } } } } } } } },
    },
  });

  // grade × subject accumulation
  const cellMap = new Map<string, { sum: number; count: number }>();
  const gradeSum = new Map<string, { sum: number; count: number }>();
  const subjectSum = new Map<string, { sum: number; count: number }>();
  const studentSum = new Map<string, { sum: number; count: number; name: string; avatarColor: string | null; section: string }>();
  let totalSum = 0, totalCount = 0;

  for (const r of resultRows) {
    const pctv = (r.score / Math.max(r.assessment.maxScore, 1)) * 100;
    const { subjectId, gradeId } = r.assessment.subjectAssignment;
    const cellKey = `${gradeId}:${subjectId}`;
    const cell = cellMap.get(cellKey) ?? { sum: 0, count: 0 };
    cell.sum += pctv; cell.count++; cellMap.set(cellKey, cell);
    const g = gradeSum.get(gradeId) ?? { sum: 0, count: 0 };
    g.sum += pctv; g.count++; gradeSum.set(gradeId, g);
    const s = subjectSum.get(subjectId) ?? { sum: 0, count: 0 };
    s.sum += pctv; s.count++; subjectSum.set(subjectId, s);
    totalSum += pctv; totalCount++;
    const enr = r.student.enrollments[0];
    const st = studentSum.get(r.student.id) ?? {
      sum: 0, count: 0, name: r.student.fullName, avatarColor: r.student.user?.avatarColor ?? null,
      section: enr ? `Grade ${enr.section.grade.level}${enr.section.name}` : "—",
    };
    st.sum += pctv; st.count++; studentSum.set(r.student.id, st);
  }

  const heatCells: Record<string, { avg: number; count: number }> = {};
  for (const [key, v] of cellMap) heatCells[key] = { avg: Math.round((v.sum / Math.max(v.count, 1)) * 10) / 10, count: v.count };

  // ---- attendance: per-day school-wide rate (last 30 recorded days) + at-risk ----
  // daily register rows — one per student per school day, so the per-day
  // rate is now a true share-of-roster figure
  const attendanceRows = await db.dailyAttendance.findMany({
    where: { academicYearId: yearId },
    select: { date: true, status: true, studentId: true },
  });
  const dayMap = new Map<string, { present: number; late: number; absent: number; excused: number }>();
  const studentAtt = new Map<string, { sum: number; total: number }>();
  for (const row of attendanceRows) {
    const key = row.date.toISOString().slice(0, 10);
    const day = dayMap.get(key) ?? { present: 0, late: 0, absent: 0, excused: 0 };
    const status = row.status.toLowerCase() as "present" | "late" | "absent" | "excused";
    if (status in day) day[status]++;
    dayMap.set(key, day);
    // same convention as the outreach desk + dashboard: late/excused count half
    const sa = studentAtt.get(row.studentId) ?? { sum: 0, total: 0 };
    if (status === "present") sa.sum += 1;
    else if (status === "late" || status === "excused") sa.sum += 0.5;
    sa.total++;
    studentAtt.set(row.studentId, sa);
  }
  const attendanceTrend = [...dayMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-30)
    .map(([date, d]) => {
      const total = d.present + d.late + d.absent + d.excused;
      const rate = total ? (d.present + d.late * 0.5 + d.excused * 0.5) / total * 100 : 0;
      return { date, rate: Math.round(rate * 10) / 10, present: d.present, absent: d.absent, total };
    });
  let atRisk = 0;
  for (const sa of studentAtt.values()) if (sa.total >= 10 && sa.sum / sa.total < 0.85) atRisk++;
  const yearAttTotal = attendanceRows.length;
  const yearPresentSum = attendanceRows.reduce((acc, r) => {
    const s = r.status.toLowerCase();
    return acc + (s === "present" ? 1 : s === "late" || s === "excused" ? 0.5 : 0);
  }, 0);
  const attendanceRate = yearAttTotal ? Math.round(yearPresentSum / yearAttTotal * 1000) / 10 : 0;

  // ---- in-review queue (the live bottleneck) ----
  const inReview = await db.assessment.findMany({
    where: { status: "REVIEW", subjectAssignment: { academicYearId: yearId } },
    orderBy: { createdAt: "asc" },
    take: 6,
    include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } } },
  });

  // ---- honour roll: top 10 by average (min 5 published results) ----
  const honourRoll = [...studentSum.entries()]
    .filter(([, v]) => v.count >= 5)
    .sort((a, b) => b[1].sum / b[1].count - a[1].sum / a[1].count)
    .slice(0, 10)
    .map(([id, v]) => ({ id, name: v.name, section: v.section, avatarColor: v.avatarColor, average: Math.round(v.sum / v.count * 10) / 10, results: v.count }));

  // ---- subject standing ----
  const subjectsRanked = [...subjectSum.entries()]
    .map(([id, v]) => {
      const subject = subjectById.get(id);
      return { id, name: subject?.name ?? id, code: subject?.code ?? "", color: subject?.color ?? "var(--brand-600)", average: Math.round(v.sum / v.count * 10) / 10, results: v.count };
    })
    .sort((a, b) => b.average - a.average);

  return ok({
    year: yearId,
    kpis: {
      students: enrollments, teachers, sections,
      attendanceRate, schoolAverage: totalCount ? Math.round(totalSum / totalCount * 10) / 10 : 0,
      publishedAssessments: published, atRisk,
    },
    heatmap: {
      subjects: matrixSubjects.map((s) => ({ id: s.id, name: s.name, code: s.code, color: s.color })),
      grades: grades.map((g) => ({ id: g.id, level: g.level, stream: g.stream })),
      cells: heatCells,
    },
    gradeAverages: grades.map((g) => {
      const v = gradeSum.get(g.id);
      return { id: g.id, level: g.level, label: `Grade ${g.level}`, average: v && v.count ? Math.round(v.sum / v.count * 10) / 10 : null };
    }),
    attendanceTrend,
    pipeline: {
      draft, review, published,
      inReview: inReview.map((a) => ({
        id: a.id, name: a.name, type: a.type,
        section: `Grade ${a.subjectAssignment.section.grade.level}${a.subjectAssignment.section.name}`,
        subject: a.subjectAssignment.subject.name, subjectColor: a.subjectAssignment.subject.color,
      })),
    },
    honourRoll,
    subjectsRanked,
  });
});
