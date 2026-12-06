import { db } from "@/lib/db";
import { requireRole } from "@/lib/api";
import { ok, route } from "@/lib/api";

export const GET = route(async (req: Request) => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR", "CLASS_TEACHER", "TEACHER");
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const grade = url.searchParams.get("grade");
  const section = url.searchParams.get("section");
  const roll = url.searchParams.get("roll");

  let students = await db.student.findMany({
    where: {
      ...(q
        ? {
            OR: [
              { fullName: { contains: q } },
              { id: { contains: q.toUpperCase() } },
              { enrollments: { some: { rollNumber: Number(q) || -1, isCurrent: true } } },
            ],
          }
        : {}),
    },
    include: {
      enrollments: { where: { isCurrent: true }, include: { section: { include: { grade: true } } } },
      user: { select: { avatarColor: true, email: true } },
    },
    orderBy: { id: "asc" },
  });
  if (section) students = students.filter((s) => s.enrollments[0]?.sectionId === section);
  else if (grade) students = students.filter((s) => s.enrollments[0]?.gradeId === grade);
  if (roll && !q) students = students.filter((s) => String(s.enrollments[0]?.rollNumber) === roll);

  return ok({
    students: students.map((s) => ({
      id: s.id,
      fullName: s.fullName,
      sex: s.sex,
      status: s.status,
      email: s.user?.email ?? null,
      avatarColor: s.user?.avatarColor ?? null,
      sectionId: s.enrollments[0]?.sectionId ?? "—",
      sectionLabel: s.enrollments[0] ? `Grade ${s.enrollments[0].section.grade.level}${s.enrollments[0].section.name}` : "—",
      rollNumber: s.enrollments[0]?.rollNumber ?? null,
    })),
    total: students.length,
  });
});
