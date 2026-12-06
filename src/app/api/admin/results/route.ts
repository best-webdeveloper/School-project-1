import { db } from "@/lib/db";
import { requireRole } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";

/** School-wide results pipeline: review queue + published record. */
export const GET = route(async (req: Request) => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const url = new URL(req.url);
  const status = url.searchParams.get("status") ?? "REVIEW";
  const yearId = await currentYearId();
  const assessments = await db.assessment.findMany({
    where: { status, subjectAssignment: { academicYearId: yearId } },
    include: {
      subjectAssignment: { include: { subject: true, section: { include: { grade: true } }, teacher: true } },
      _count: { select: { results: true } },
    },
    orderBy: { date: "desc" },
  });
  const sectionIds = [...new Set(assessments.map((a) => a.subjectAssignment.sectionId))];
  const counts = await db.studentEnrollment.groupBy({ by: ["sectionId"], where: { sectionId: { in: sectionIds }, isCurrent: true }, _count: true });
  const roster = new Map(counts.map((c) => [c.sectionId, c._count]));
  return ok({
    assessments: assessments.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      maxScore: a.maxScore,
      date: a.date,
      status: a.status,
      subject: a.subjectAssignment.subject,
      sectionLabel: `Grade ${a.subjectAssignment.section.grade.level}${a.subjectAssignment.section.name}`,
      teacher: a.subjectAssignment.teacher,
      completed: a._count.results,
      roster: roster.get(a.subjectAssignment.sectionId) ?? 0,
    })),
  });
});
