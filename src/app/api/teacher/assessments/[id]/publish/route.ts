import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit, notify } from "@/lib/compute";
import { studentOverallAverage } from "@/lib/compute";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Publish an assessment — the signature workflow step.
 * On publish: every score attaches to the student record, notifications fire,
 * and results become visible. All automatic.
 */
export const POST = route<Ctx>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const assessment = await db.assessment.findUnique({
    where: { id },
    include: { subjectAssignment: { include: { subject: true, section: true, teacher: { include: { user: true } } } }, results: true },
  });
  if (!assessment) throw new ApiError(404, "Assessment not found");
  if (user.role === "DIRECTOR") throw new ApiError(403, "Directors view results — publishing is reserved for teachers and admins");
  const admin = user.role === "ACADEMIC_ADMIN" || user.role === "SUPER_ADMIN";
  if (!user.teacher && !admin) throw new ApiError(403, "Teachers only");
  if (user.teacher && assessment.subjectAssignment.teacherId !== user.teacher.id && !admin) throw new ApiError(403, "Not your assessment");
  if (assessment.status === "PUBLISHED") throw new ApiError(400, "Already published");

  const roster = await db.studentEnrollment.findMany({ where: { sectionId: assessment.subjectAssignment.sectionId, isCurrent: true } });
  const studentsWithResults = assessment.results.map((r) => r.studentId);
  const missing = roster.filter((r) => !studentsWithResults.includes(r.studentId));
  if (missing.length > 0) throw new ApiError(400, `${missing.length} students still missing scores — complete them before publishing`);

  await db.assessment.update({ where: { id }, data: { status: "PUBLISHED", publishedAt: new Date() } });

  // Auto-distribute to students + the homeroom teacher.
  // Students receive their individual result notification. The class teacher
  // receives only the section-level subject average, preserving the boundary
  // between subject-teacher mark entry and homeroom pastoral oversight.
  const users = await db.student.findMany({ where: { id: { in: roster.map((r) => r.studentId) } }, select: { id: true, userId: true } });
  const subjectName = assessment.subjectAssignment.subject.name;
  await notifyManyLocal(
    users.filter((u) => u.userId).map((u) => u.userId as string),
    "RESULT_PUBLISHED",
    `New ${subjectName} result published`,
    `Your ${assessment.name} result is now available on your subject page.`,
    `subjects:${assessment.subjectAssignment.subject.id}`
  );

  const classTeacher = await db.section.findUnique({
    where: { id: assessment.subjectAssignment.sectionId },
    include: { classTeacher: { include: { user: true }, }, grade: true },
  });
  if (classTeacher?.classTeacher?.user) {
    const average = assessment.results.length
      ? assessment.results.reduce((sum, r) => sum + (r.score / Math.max(assessment.maxScore, 1)) * 100, 0) / assessment.results.length
      : null;
    const averageLabel = average == null ? "—" : `${Math.round(average * 10) / 10}%`;
    await notifyManyLocal(
      [classTeacher.classTeacher.user.id],
      "RESULT_PUBLISHED",
      `${subjectName} · Grade ${classTeacher.grade.level}${classTeacher.name}`,
      `${assessment.name} published · class average ${averageLabel}. Individual student marks are not shown here.`,
      `teacher-section-results:${classTeacher.id}`
    );
  }

  await audit(user.id, "RESULT_PUBLISH", "Assessment", id, `Published ${subjectName} ${assessment.name} — ${roster.length} results distributed to section ${assessment.subjectAssignment.sectionId}`);

  return ok({ published: true, count: roster.length });
});

async function notifyManyLocal(userIds: string[], type: string, title: string, body: string, link: string) {
  await db.notification.createMany({ data: userIds.map((userId) => ({ userId, type, title, body, link })) });
}
