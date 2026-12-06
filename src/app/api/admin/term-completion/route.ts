import { db } from "@/lib/db";
import { requireRole } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentTermId, currentYearId } from "@/lib/compute";

/**
 * SEMESTER PROGRESS (director oversight) — for every SubjectAssignment of
 * the current year (+ selected term), whether the subject's teacher has
 * hit Finish Semester, who and when. Grouped by grade/section client-side.
 */
export const GET = route(async (req: Request) => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");

  const url = new URL(req.url);
  const termId = url.searchParams.get("termId") || (await currentTermId());
  const yearId = await currentYearId();

  const assignments = await db.subjectAssignment.findMany({
    where: { academicYearId: yearId },
    include: {
      subject: { select: { id: true, name: true, code: true, color: true, icon: true } },
      teacher: { select: { id: true, fullName: true, title: true } },
      section: { include: { grade: { select: { level: true, name: true } } } },
      termCompletions: { where: { termId }, select: { id: true, completedAt: true, teacherId: true } },
    },
    orderBy: [{ sectionId: "asc" }, { subject: { name: "asc" } }],
  });

  // published assessment counts per assignment (has any data at all)
  const withResults = new Set(
    (
      await db.assessment.findMany({
        where: { subjectAssignmentId: { in: assignments.map((a) => a.id) }, status: "PUBLISHED", termId },
        select: { subjectAssignmentId: true },
        distinct: ["subjectAssignmentId"],
      })
    ).map((a) => a.subjectAssignmentId),
  );

  return ok({
    termId,
    assignments: assignments.map((a) => ({
      assignmentId: a.id,
      sectionId: a.section.id,
      sectionLabel: `Grade ${a.section.grade.level}${a.section.name}`,
      gradeLevel: a.section.grade.level,
      subject: a.subject,
      teacher: a.teacher ? `${a.teacher.title} ${a.teacher.fullName}` : null,
      teacherId: a.teacherId,
      finished: a.termCompletions.length > 0,
      finishedAt: a.termCompletions[0]?.completedAt?.toISOString() ?? null,
      hasPublishedResults: withResults.has(a.id),
    })),
  });
});
