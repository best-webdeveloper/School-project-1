import { db } from "@/lib/db";
import { requireUser, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit, currentTermId } from "@/lib/compute";

/**
 * FINISH SEMESTER — a teacher's own class+subject+term sign-off.
 * POST   { subjectAssignmentId, termId? } → mark finished (idempotent)
 * DELETE ?subjectAssignmentId=&termId=    → reopen (un-finish)
 * Ownership is verified server-side: the SubjectAssignment must belong
 * to the authenticated teacher. Audited both ways.
 */
async function ownAssignment(user: { id: string; teacher?: unknown }, subjectAssignmentId: string) {
  const teacher = await db.teacher.findUnique({ where: { userId: user.id } });
  if (!teacher) throw new ApiError(403, "Teacher access only");
  const sa = await db.subjectAssignment.findUnique({
    where: { id: subjectAssignmentId },
    include: { subject: true, section: { include: { grade: true } } },
  });
  if (!sa) throw new ApiError(404, "Assignment not found");
  if (sa.teacherId !== teacher.id) throw new ApiError(403, "Not your class");
  return { teacher, sa };
}

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const body = await readJson<{ subjectAssignmentId: string; termId?: string }>(req);
  if (!body.subjectAssignmentId) throw new ApiError(400, "subjectAssignmentId is required");

  const termId = body.termId || (await currentTermId());
  if (!termId) throw new ApiError(400, "No current term");

  const { teacher, sa } = await ownAssignment(user, body.subjectAssignmentId);

  const completion = await db.termCompletion.upsert({
    where: { subjectAssignmentId_termId: { subjectAssignmentId: sa.id, termId } },
    create: { subjectAssignmentId: sa.id, termId, teacherId: teacher.id },
    update: { teacherId: teacher.id, completedAt: new Date() },
    include: { term: true },
  });

  await audit(
    user.id,
    "TERM_COMPLETION_SET",
    "TermCompletion",
    completion.id,
    `Finished ${sa.subject.code} for Grade ${sa.section.grade.level}${sa.section.name} · ${completion.term.name}`,
  );
  return ok({
    done: true,
    subjectAssignmentId: sa.id,
    termId,
    completedAt: completion.completedAt.toISOString(),
  });
});

export const DELETE = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const subjectAssignmentId = url.searchParams.get("subjectAssignmentId");
  if (!subjectAssignmentId) throw new ApiError(400, "subjectAssignmentId is required");
  const termId = url.searchParams.get("termId") || (await currentTermId());

  const { sa } = await ownAssignment(user, subjectAssignmentId);

  const existing = await db.termCompletion.findUnique({
    where: { subjectAssignmentId_termId: { subjectAssignmentId: sa.id, termId } },
    include: { term: true },
  });
  if (existing) {
    await db.termCompletion.delete({ where: { id: existing.id } });
    await audit(
      user.id,
      "TERM_COMPLETION_REOPENED",
      "TermCompletion",
      existing.id,
      `Reopened ${sa.subject.code} for Grade ${sa.section.grade.level}${sa.section.name} · ${existing.term.name}`,
    );
  }
  return ok({ done: true, reopened: true });
});
