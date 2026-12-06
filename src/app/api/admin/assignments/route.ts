import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit, currentYearId } from "@/lib/compute";

/**
 * SUBJECT ASSIGNMENTS (director console) — live teacher↔class↔subject wiring.
 * POST   { teacherId, subjectId, gradeId, sectionId } → create for current year
 * PATCH  { id, teacherId }                             → reassign the teacher
 * DELETE ?id=                                          → remove the assignment
 * All guarded by the admin trio; every change audited.
 */

async function nextSaId(): Promise<string> {
  const rows = await db.subjectAssignment.findMany({ select: { id: true }, orderBy: { id: "asc" } });
  let max = 0;
  for (const r of rows) {
    const n = Number(r.id.replace("SA-", ""));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `SA-${String(max + 1).padStart(4, "0")}`;
}

function labelOf(gradeLevel: number, sectionName: string, subjectCode: string, teacherName: string) {
  return `Grade ${gradeLevel}${sectionName} · ${subjectCode} · ${teacherName}`;
}

export const POST = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const body = await readJson<{ teacherId: string; subjectId: string; gradeId: string; sectionId: string; termId?: string }>(req);
  if (!body.teacherId || !body.subjectId || !body.gradeId || !body.sectionId) {
    throw new ApiError(400, "teacherId, subjectId, gradeId and sectionId are required");
  }

  const [teacher, subject, grade, section] = await Promise.all([
    db.teacher.findUnique({ where: { id: body.teacherId } }),
    db.subject.findUnique({ where: { id: body.subjectId } }),
    db.grade.findUnique({ where: { id: body.gradeId } }),
    db.section.findUnique({ where: { id: body.sectionId }, include: { grade: true } }),
  ]);
  if (!teacher) throw new ApiError(404, "Teacher not found");
  if (!subject) throw new ApiError(404, "Subject not found");
  if (!grade || !section) throw new ApiError(404, "Grade/section not found");
  if (section.gradeId !== grade.id) throw new ApiError(400, "Section does not belong to that grade");

  const yearId = await currentYearId();

  // exact duplicate guard (same subject+section+year+teacher)
  const dup = await db.subjectAssignment.findFirst({
    where: { subjectId: subject.id, sectionId: section.id, academicYearId: yearId, teacherId: teacher.id },
  });
  if (dup) throw new ApiError(409, "That teacher already teaches that subject in this section this year");

  const sa = await db.subjectAssignment.create({
    data: {
      id: await nextSaId(),
      subjectId: subject.id,
      gradeId: grade.id,
      sectionId: section.id,
      teacherId: teacher.id,
      academicYearId: yearId,
      termId: body.termId ?? null,
    },
    include: { subject: true, section: { include: { grade: true } }, teacher: true },
  });

  await audit(
    user.id,
    "ASSIGNMENT_CREATE",
    "SubjectAssignment",
    sa.id,
    labelOf(sa.section.grade.level, sa.section.name, sa.subject.code, teacher.fullName),
  );
  return ok({ assignment: { id: sa.id, subject: sa.subject, sectionId: sa.sectionId, teacher: { id: teacher.id, fullName: teacher.fullName, title: teacher.title } } }, 201);
});

export const PATCH = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const body = await readJson<{ id: string; teacherId: string }>(req);
  if (!body.id || !body.teacherId) throw new ApiError(400, "id and teacherId are required");

  const sa = await db.subjectAssignment.findUnique({
    where: { id: body.id },
    include: { subject: true, section: { include: { grade: true } }, teacher: true },
  });
  if (!sa) throw new ApiError(404, "Assignment not found");
  const teacher = await db.teacher.findUnique({ where: { id: body.teacherId } });
  if (!teacher) throw new ApiError(404, "Teacher not found");
  if (sa.teacherId === teacher.id) return ok({ assignment: { id: sa.id, teacher: { id: teacher.id, fullName: teacher.fullName, title: teacher.title } } });

  const yearId = await currentYearId();
  const dup = await db.subjectAssignment.findFirst({
    where: { subjectId: sa.subjectId, sectionId: sa.sectionId, academicYearId: yearId, teacherId: teacher.id },
  });
  if (dup) throw new ApiError(409, "That teacher already teaches that subject in this section");

  await db.subjectAssignment.update({ where: { id: sa.id }, data: { teacherId: teacher.id } });
  await audit(
    user.id,
    "ASSIGNMENT_REASSIGN",
    "SubjectAssignment",
    sa.id,
    `${sa.subject.code} Grade ${sa.section.grade.level}${sa.section.name}: ${sa.teacher?.fullName ?? "—"} → ${teacher.fullName}`,
  );
  return ok({ assignment: { id: sa.id, teacher: { id: teacher.id, fullName: teacher.fullName, title: teacher.title } } });
});

export const DELETE = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  if (!id) throw new ApiError(400, "id is required");

  const sa = await db.subjectAssignment.findUnique({
    where: { id },
    include: { subject: true, section: { include: { grade: true } }, teacher: true, _count: { select: { assessments: true, slots: true } } },
  });
  if (!sa) throw new ApiError(404, "Assignment not found");
  if (sa._count.assessments > 0 || sa._count.slots > 0) {
    throw new ApiError(409, "This assignment has assessments or timetable slots and cannot be removed");
  }

  await db.subjectAssignment.delete({ where: { id } });
  await audit(
    user.id,
    "ASSIGNMENT_REMOVE",
    "SubjectAssignment",
    id,
    labelOf(sa.section.grade.level, sa.section.name, sa.subject.code, sa.teacher?.fullName ?? "—"),
  );
  return ok({ done: true });
});
