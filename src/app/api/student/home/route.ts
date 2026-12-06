import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";
import { ok, route, ApiError } from "@/lib/api";
import { sectionTimetable, studentOverallAverage, studentAttendanceSummary, fmtTime, DAY_NAMES, currentYearId } from "@/lib/compute";

export const GET = route(async () => {
  const user = await requireUser();
  if (!user.student) throw new ApiError(403, "Student access only");
  const sid = user.student.id;

  const now = new Date();
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const dayIdx = now.getDay();
  const [enrollment] = await db.studentEnrollment.findMany({ where: { studentId: sid, isCurrent: true }, include: { section: { include: { grade: true } } } });
  if (!enrollment) throw new ApiError(404, "No current enrollment");

  const [lessons, average, attendance] = await Promise.all([
    sectionTimetable(user.student.sectionId),
    studentOverallAverage(sid),
    studentAttendanceSummary(sid),
  ]);

  // today's lessons + next up
  const todayLessons = lessons.filter((l) => l.dayOfWeek === dayIdx).sort((a, b) => a.startMinutes - b.startMinutes);
  const isToday = dayIdx >= 1 && dayIdx <= 5;
  const nextLesson = todayLessons.find((l) => l.endMinutes >= minutesNow) ?? null;
  const inProgress = todayLessons.find((l) => l.startMinutes <= minutesNow && l.endMinutes > minutesNow) ?? null;

  // recent published results (last 5)
  const recentResults = await db.result.findMany({
    where: { studentId: sid, assessment: { status: "PUBLISHED" } },
    include: {
      assessment: {
        include: {
          subjectAssignment: { include: { subject: true, teacher: { select: { id: true, fullName: true, title: true } } } },
        },
      },
    },
    orderBy: { assessment: { publishedAt: "desc" } },
    take: 5,
  });

  const announcements = await db.announcement.findMany({
    where: { OR: [{ audience: "ALL" }, { gradeId: enrollment.gradeId }, { sectionId: enrollment.sectionId }] },
    orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
    take: 4,
  });

  const featuredAlbums = await db.galleryAlbum.findMany({ where: { featured: true }, take: 3, orderBy: { createdAt: "desc" } });

  const upcomingEvents = await db.schoolEvent.findMany({ where: { startDate: { gte: now } }, orderBy: { startDate: "asc" }, take: 3 });

  const upcomingAssessments = await db.assessment.findMany({
    where: { subjectAssignment: { sectionId: user.student.sectionId, academicYearId: await currentYearId() }, date: { gte: now } },
    include: { subjectAssignment: { include: { subject: true } } },
    orderBy: { date: "asc" },
    take: 3,
  });

  // attendance today (current year only) — one daily register record (00:00Z date key)
  const todayDate = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const todayAttendance = await db.dailyAttendance.findFirst({
    where: { studentId: sid, academicYearId: await currentYearId(), date: todayDate },
    select: { status: true },
  });

  return ok({
    student: {
      id: sid,
      fullName: user.student.fullName,
      gradeId: enrollment.gradeId,
      sectionId: enrollment.sectionId,
      sectionLabel: `Grade ${enrollment.section.grade.level}${enrollment.section.name}`,
      rollNumber: enrollment.rollNumber,
      photo: user.student.photo,
      avatarColor: user.avatarColor,
    },
    today: {
      isSchoolDay: isToday,
      dayName: DAY_NAMES[dayIdx],
      lessons: todayLessons,
      nextLesson,
      inProgress,
      minutesNow,
      attendance: { status: todayAttendance?.status ?? null },
    },
    academic: { average, recentResults: recentResults.map((r) => ({ id: r.id, score: r.score, max: r.assessment.maxScore, name: r.assessment.name, date: r.assessment.date, subject: r.assessment.subjectAssignment.subject })) },
    attendance,
    announcements,
    gallery: featuredAlbums,
    events: upcomingEvents,
    upcomingAssessments: upcomingAssessments.map((a) => ({ id: a.id, name: a.name, type: a.type, date: a.date, maxScore: a.maxScore, subject: { name: a.subjectAssignment.subject.name, color: a.subjectAssignment.subject.color, icon: a.subjectAssignment.subject.icon } })),
  });
});
