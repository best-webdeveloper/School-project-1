import { db } from "@/lib/db";
import { requireUser, isStaff, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { studentSubjectAverages, studentOverallAverage, studentAttendanceSummary, studentRank } from "@/lib/compute";

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const requestedId = url.searchParams.get("studentId");

  // privacy: students only see their own record; staff can view others
  let studentId: string;
  if (requestedId && isStaff(user)) {
    studentId = requestedId;
  } else if (user.student) {
    studentId = user.student.id;
  } else {
    throw new ApiError(403, "Not permitted");
  }

  const student = await db.student.findUnique({
    where: { id: studentId },
    include: { user: { select: { email: true, avatarColor: true } } },
  });
  if (!student) throw new ApiError(404, "Student not found");

  const [currentEnrollment] = await db.studentEnrollment.findMany({
    where: { studentId, isCurrent: true },
    include: { section: { include: { grade: true, classTeacher: true } } },
  });
  if (!currentEnrollment) throw new ApiError(404, "No current enrollment");

  const [subjects, average, attendance, rank, history, achievements, documents, requests, recentResults] = await Promise.all([
    studentSubjectAverages(studentId),
    studentOverallAverage(studentId),
    studentAttendanceSummary(studentId),
    studentRank(studentId),
    db.studentEnrollment.findMany({
      where: { studentId, isCurrent: false },
      include: { section: { include: { grade: true } }, academicYear: true },
      orderBy: { academicYear: { startDate: "desc" } },
    }),
    db.achievement.findMany({ where: { studentId }, orderBy: { date: "desc" } }),
    db.document.findMany({ where: { studentId }, orderBy: { createdAt: "desc" } }),
    db.request.findMany({ where: { studentId }, orderBy: { createdAt: "desc" } }),
    db.result.findMany({
      where: { studentId, assessment: { status: "PUBLISHED" } },
      include: { assessment: { include: { subjectAssignment: { include: { subject: true } } } } },
      orderBy: { assessment: { publishedAt: "desc" } },
      take: 8,
    }),
  ]);

  return ok({
    student: {
      id: student.id,
      fullName: student.fullName,
      firstName: student.firstName,
      sex: student.sex,
      photo: student.photo,
      avatarColor: student.user?.avatarColor ?? null,
      email: student.user?.email ?? null,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      address: student.address,
      status: student.status,
    },
    enrollment: {
      academicYear: currentEnrollment.academicYearId,
      gradeId: currentEnrollment.gradeId,
      sectionId: currentEnrollment.sectionId,
      sectionLabel: `Grade ${currentEnrollment.section.grade.level}${currentEnrollment.section.name}`,
      stream: currentEnrollment.section.grade.stream,
      rollNumber: currentEnrollment.rollNumber,
      room: currentEnrollment.section.room,
      classTeacher: currentEnrollment.section.classTeacher
        ? { id: currentEnrollment.section.classTeacher.id, fullName: currentEnrollment.section.classTeacher.fullName, subjectTaught: currentEnrollment.section.classTeacher.subjectTaught }
        : null,
    },
    subjects,
    average,
    attendance,
    rank,
    history: history.map((h) => ({
      academicYearId: h.academicYearId,
      gradeId: h.gradeId,
      sectionLabel: `Grade ${h.section.grade.level}${h.section.name}`,
      rollNumber: h.rollNumber,
      snapshot: h.archivedJson ? JSON.parse(h.archivedJson) : null,
    })),
    achievements,
    documents,
    requests,
    recentResults: recentResults.map((r) => ({
      id: r.id,
      score: r.score,
      max: r.assessment.maxScore,
      name: r.assessment.name,
      date: r.assessment.date,
      subject: r.assessment.subjectAssignment.subject,
    })),
    viewer: { role: user.role, isSelf: user.student?.id === studentId },
  });
});
