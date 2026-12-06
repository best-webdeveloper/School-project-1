import { db } from "@/lib/db";
import { requireRole } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";

export const GET = route(async () => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const now = new Date();
  const yearId = await currentYearId();

  const [totalStudents, totalTeachers, sections, reviewCount, draftCount, pendingRequests, publishedThisWeek, upcomingEvents, recentAudit] = await Promise.all([
    db.studentEnrollment.count({ where: { isCurrent: true } }),
    db.teacher.count(),
    db.section.findMany({ include: { grade: true, _count: { select: { enrollments: { where: { isCurrent: true } } } } }, orderBy: { id: "asc" } }),
    db.assessment.count({ where: { status: "REVIEW", subjectAssignment: { academicYearId: yearId } } }),
    db.assessment.count({ where: { status: "DRAFT", subjectAssignment: { academicYearId: yearId } } }),
    db.request.count({ where: { status: { in: ["PENDING", "UNDER_REVIEW"] } } }),
    db.assessment.count({ where: { status: "PUBLISHED", subjectAssignment: { academicYearId: yearId }, publishedAt: { gte: new Date(now.getTime() - 7 * 86400_000) } } }),
    db.schoolEvent.findMany({ where: { startDate: { gte: now } }, orderBy: { startDate: "asc" }, take: 4 }),
    db.auditLog.findMany({ include: { user: { select: { displayName: true } } }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);

  // enrollment by grade
  const byGrade = await db.studentEnrollment.groupBy({ by: ["gradeId"], where: { isCurrent: true }, _count: true });
  // attendance rate (last 10 days — daily register rows, one per student per day)
  const since = new Date(now.getTime() - 10 * 86400_000);
  const attendanceRows = await db.dailyAttendance.findMany({ where: { date: { gte: since }, academicYearId: yearId }, select: { status: true } });
  const attSummary = {
    present: 0, absent: 0, late: 0, excused: 0, total: attendanceRows.length,
  };
  attendanceRows.forEach((r) => {
    if (attSummary[r.status.toLowerCase() as "present" | "absent" | "late" | "excused"] !== undefined) {
      (attSummary as Record<string, number>)[r.status.toLowerCase()]++;
    }
  });
  const attendanceRate = attSummary.total ? Math.round(((attSummary.present + attSummary.late * 0.5 + attSummary.excused) / attSummary.total) * 1000) / 10 : 0;

  // weekly publication trend (last 6 weeks)
  const pubTrend: { week: string; count: number }[] = [];
  for (let w = 5; w >= 0; w--) {
    const start = new Date(now.getTime() - (w + 1) * 7 * 86400_000);
    const end = new Date(now.getTime() - w * 7 * 86400_000);
    const count = await db.assessment.count({ where: { status: "PUBLISHED", subjectAssignment: { academicYearId: yearId }, publishedAt: { gte: start, lt: end } } });
    pubTrend.push({ week: `W-${6 - w}`, count });
  }

  return ok({
    stats: { totalStudents, totalTeachers, reviewCount, draftCount, pendingRequests, publishedThisWeek, attendanceRate },
    sections: sections.map((s) => ({ id: s.id, label: `Grade ${s.grade.level}${s.name}`, stream: s.grade.stream, students: s._count.enrollments })),
    byGrade,
    pubTrend,
    upcomingEvents,
    recentAudit,
  });
});
