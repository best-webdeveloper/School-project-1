import { db } from "@/lib/db";
import { requireUser, ApiError, readJson } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";
import { audit } from "@/lib/compute";

/** List the teacher's assessments with per-class metadata. */
export const GET = route(async (req: Request) => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const assignments = await db.subjectAssignment.findMany({
    where: { teacherId: user.teacher.id, academicYearId: await currentYearId() },
    include: { subject: true, section: { include: { grade: true } }, _count: { select: { slots: true } } },
  });
  const assessments = await db.assessment.findMany({
    where: { subjectAssignmentId: { in: assignments.map((a) => a.id) }, ...(status ? { status } : {}) },
    include: {
      subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } },
      _count: { select: { results: true } },
    },
    orderBy: { date: "desc" },
  });
  // roster sizes
  const sectionIds = [...new Set(assignments.map((a) => a.sectionId))];
  const counts = await db.studentEnrollment.groupBy({ by: ["sectionId"], where: { sectionId: { in: sectionIds }, isCurrent: true }, _count: true });
  const rosterSize = new Map(counts.map((c) => [c.sectionId, c._count]));
  return ok({
    assessments: assessments.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      maxScore: a.maxScore,
      date: a.date,
      status: a.status,
      publishedAt: a.publishedAt,
      subject: a.subjectAssignment.subject,
      sectionLabel: `Grade ${a.subjectAssignment.section.grade.level}${a.subjectAssignment.section.name}`,
      sectionId: a.subjectAssignment.sectionId,
      completed: a._count.results,
      roster: rosterSize.get(a.subjectAssignment.sectionId) ?? 0,
    })),
    assignments: assignments.map((a) => ({
      id: a.id,
      subject: a.subject,
      sectionLabel: `Grade ${a.section.grade.level}${a.section.name}`,
      sectionId: a.sectionId,
    })),
  });
});

/** Create a new assessment. */
export const POST = route(async (req: Request) => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  const body = await readJson<{ assignmentId: string; name: string; type: string; maxScore: number; date: string }>(req);
  const assignment = await db.subjectAssignment.findFirst({
    where: { id: body.assignmentId, teacherId: user.teacher.id },
  });
  if (!assignment) throw new ApiError(404, "Assignment not found for you");
  const [term] = await db.term.findMany({ where: { academicYearId: assignment.academicYearId }, orderBy: { startDate: "asc" } });
  const currentTerm = (await db.term.findFirst({ where: { academicYearId: assignment.academicYearId, isCurrent: true } })) ?? term;
  const count = await db.assessment.count({ where: { subjectAssignmentId: assignment.id } });
  const assessment = await db.assessment.create({
    data: {
      id: `AS-${Date.now().toString(36).toUpperCase()}`,
      subjectAssignmentId: assignment.id,
      name: body.name,
      type: body.type ?? "TEST",
      maxScore: body.maxScore,
      date: new Date(body.date),
      termId: currentTerm?.id ?? assignment.termId ?? "2026/27-S1",
      status: "DRAFT",
      createdByTeacherId: user.teacher.id,
    },
  });
  await audit(user.id, "ASSESSMENT_CREATE", "Assessment", assessment.id, `Created ${body.name} (${body.maxScore} marks) for section ${assignment.sectionId}`);
  return ok({ assessment });
});
