import { db } from "@/lib/db";
import { requireRole } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";

export const GET = route(async () => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const yearId = await currentYearId();
  const today = new Date();
  const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const [students, teachers, sections, attendanceRows, pendingAssessments, requests, recentAudit] = await Promise.all([
    db.studentEnrollment.count({ where: { academicYearId: yearId, isCurrent: true, student: { status: "ACTIVE" } } }),
    db.teacher.count(),
    db.section.count(),
    db.dailyAttendance.groupBy({ by: ["status"], where: { academicYearId: yearId, date: day } }),
    db.assessment.count({ where: { status: { in: ["DRAFT", "REVIEW"] }, subjectAssignment: { academicYearId: yearId } } }),
    db.request.count({ where: { status: { in: ["PENDING", "UNDER_REVIEW"] } } }),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, select: { id: true, action: true, detail: true, createdAt: true } }),
  ]);
  const byStatus = new Map(attendanceRows.map((r) => [r.status, r._count._all]));
  const present = byStatus.get("PRESENT") ?? 0, late = byStatus.get("LATE") ?? 0, absent = byStatus.get("ABSENT") ?? 0, total = present + late + absent + (byStatus.get("EXCUSED") ?? 0);
  const attention = [
    ...(pendingAssessments > 0 ? [{ id: "results-review", kind: "RESULTS", label: `${pendingAssessments} assessment${pendingAssessments === 1 ? "" : "s"} need attention`, detail: "Draft or review status", target: "admin-results" }] : []),
    ...(requests > 0 ? [{ id: "requests", kind: "REQUESTS", label: `${requests} open request${requests === 1 ? "" : "s"}`, detail: "Student requests waiting", target: "admin-students" }] : []),
    ...((students > 0 && total > 0 && absent > 0) ? [{ id: "attendance", kind: "ATTENDANCE", label: `${absent} students absent today`, detail: `${Math.round((absent / total) * 100)}% of today’s register`, target: "admin-attendance" }] : []),
  ];
  return ok({ counts: { students, teachers, sections, pending: pendingAssessments + requests }, attendance: { present, late, absent, total, rate: total ? Math.round(((present + late * 0.5) / total) * 1000) / 10 : 0 }, attention, recent: recentAudit.map((x) => ({ ...x, createdAt: x.createdAt.toISOString() })) });
});
