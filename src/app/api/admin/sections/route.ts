import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId, audit } from "@/lib/compute";

/**
 * SECTIONS (director console).
 * GET   → all sections with rosters, class teacher and subject assignments
 * PATCH → { sectionId, classTeacherId } set/clear the homeroom teacher.
 *         This is what makes the teacher's "My Section" drawer group
 *         (Section Results / Finish Semester desk) appear. Audited.
 */
export const GET = route(async () => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const sections = await db.section.findMany({
    include: {
      grade: true,
      classTeacher: true,
      _count: { select: { enrollments: { where: { isCurrent: true } } } },
      assignments: { where: { academicYearId: await currentYearId() }, include: { subject: true, teacher: true } },
    },
    orderBy: { id: "asc" },
  });
  const announcements = await db.announcement.findMany({ orderBy: { publishedAt: "desc" }, take: 6 });
  return ok({
    sections: sections.map((s) => ({
      id: s.id,
      label: `Grade ${s.grade.level}${s.name}`,
      stream: s.grade.stream,
      room: s.room,
      classTeacher: s.classTeacher,
      students: s._count.enrollments,
      subjects: s.assignments
        .map((a) => ({ id: a.id, subject: a.subject, teacher: a.teacher }))
        .sort((a, b) => a.subject.name.localeCompare(b.subject.name)),
    })),
    announcements,
  });
});

export const PATCH = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const body = await readJson<{ sectionId: string; classTeacherId: string | null }>(req);
  if (!body.sectionId) throw new ApiError(400, "sectionId is required");

  const section = await db.section.findUnique({
    where: { id: body.sectionId },
    include: { grade: true, classTeacher: true },
  });
  if (!section) throw new ApiError(404, "Section not found");

  let teacherName = "—";
  if (body.classTeacherId) {
    const teacher = await db.teacher.findUnique({ where: { id: body.classTeacherId } });
    if (!teacher) throw new ApiError(404, "Teacher not found");
    teacherName = `${teacher.title} ${teacher.fullName}`;
  }

  await db.section.update({
    where: { id: section.id },
    data: { classTeacherId: body.classTeacherId ?? null },
  });

  await audit(
    user.id,
    "SECTION_CLASS_TEACHER",
    "Section",
    section.id,
    `Grade ${section.grade.level}${section.name} homeroom: ${section.classTeacher?.fullName ?? "—"} → ${teacherName}`,
  );
  return ok({ done: true, sectionId: section.id, classTeacherId: body.classTeacherId ?? null });
});
