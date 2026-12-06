import { db } from "@/lib/db";
import { requireRole } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";

export const GET = route(async () => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const teachers = await db.teacher.findMany({
    include: {
      user: { select: { id: true, email: true, avatarColor: true, role: true } },
      assignments: { where: { academicYearId: await currentYearId() }, include: { subject: true, section: { include: { grade: true } } } },
      classTeacherOf: true,
      _count: { select: { assessmentsMade: true } },
    },
    orderBy: { id: "asc" },
  });
  // students per teacher (via current assignments)
  const result: Record<string, unknown>[] = [];
  for (const t of teachers) {
    const sectionIds = t.assignments.map((a) => a.sectionId);
    const studentCount = sectionIds.length
      ? await db.studentEnrollment.count({ where: { sectionId: { in: sectionIds }, isCurrent: true } })
      : 0;
    result.push({
      id: t.id,
      fullName: t.fullName,
      title: t.title,
      subjectTaught: t.subjectTaught,
      userId: t.user?.id ?? null,
      canPostGallery: t.canPostGallery,
      canPostNews: t.canPostNews,
      email: t.user?.email ?? null,
      phone: t.phone,
      avatarColor: t.user?.avatarColor ?? null,
      role: t.user?.role ?? null,
      assignments: t.assignments.map((a) => ({
        id: a.id,
        subject: a.subject,
        sectionLabel: `Grade ${a.section.grade.level}${a.section.name}`,
      })),
      classTeacherOf: t.classTeacherOf.map((s) => s.id),
      studentCount,
      assessmentsMade: t._count.assessmentsMade,
    });
  }
  return ok({ teachers: result });
});
