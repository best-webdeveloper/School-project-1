import { db } from "@/lib/db";
import { ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";

/**
 * Public: live details for the three demo accounts on the login screen.
 * Keeps the login card truthful after events like year promotion.
 */
export const GET = route(async () => {
  const yearId = await currentYearId();
  const [studentUser, teacherUser, adminUser, guardianUser, directorUser] = await Promise.all([
    db.user.findUnique({ where: { email: "dagim.darimo@student.csss.edu.et" }, include: { student: true } }),
    db.user.findUnique({ where: { email: "yonas.girma@csss.edu.et" }, include: { teacher: true } }),
    db.user.findUnique({ where: { email: "sr.lucia@csss.edu.et" } }),
    db.user.findUnique({
      where: { email: "ejigu.lema@parent.csss.edu.et" },
      include: {
        guardianOf: {
          include: {
            student: { include: { enrollments: { where: { isCurrent: true }, include: { section: { include: { grade: true } } } } } },
          },
        },
      },
    }),
    db.user.findUnique({ where: { email: "director@csss.edu.et" } }),
  ]);

  let studentDetail = "Student";
  if (studentUser?.student) {
    const e = await db.studentEnrollment.findFirst({
      where: { studentId: studentUser.student.id, isCurrent: true },
      include: { section: { include: { grade: true } } },
    });
    if (e) {
      studentDetail = `Grade ${e.section.grade.level}${e.section.name} · Roll No. ${String(e.rollNumber).padStart(2, "0")} · ${studentUser.student.id}`;
    } else {
      studentDetail = `${studentUser.student.id} · alumni`;
    }
  }

  let teacherDetail = "Teacher";
  if (teacherUser?.teacher) {
    const t = teacherUser.teacher;
    const homeroom = await db.section.findFirst({ where: { classTeacherId: t.id } });
    teacherDetail = homeroom
      ? `${t.subjectTaught} · Class teacher of ${homeroom.id}`
      : t.subjectTaught;
  }

  let guardianDetail = "Guardian";
  if (guardianUser?.guardianOf?.length) {
    const labels = guardianUser.guardianOf.map((g) => {
      const e = g.student.enrollments[0];
      return e ? `Grade ${e.section.grade.level}${e.section.name}` : null;
    }).filter(Boolean);
    guardianDetail = labels.length
      ? `Guardian · ${guardianUser.guardianOf.length} ${guardianUser.guardianOf.length === 1 ? "child" : "children"} (${labels.join(", ")})`
      : "Guardian";
  }

  const accounts = [
    { role: "Student", name: "Dagim Dawit Darimo", detail: studentDetail, email: "dagim.darimo@student.csss.edu.et" },
    { role: "Teacher", name: "Mr. Yonas Girma", detail: teacherDetail, email: "yonas.girma@csss.edu.et" },
    { role: "Super Admin", name: "Sr. Lucia Disconsi", detail: "Principal · Full access", email: "sr.lucia@csss.edu.et" },
  ];
  if (guardianUser) {
    accounts.push({ role: "Guardian", name: "Mrs. Ejigu Lema", detail: guardianDetail, email: "ejigu.lema@parent.csss.edu.et" });
  }
  if (directorUser) {
    accounts.push({ role: "Director", name: directorUser.displayName, detail: "Director · Sees everything · Results read-only", email: "director@csss.edu.et" });
  }

  return ok({
    yearId,
    accounts,
  });
});
