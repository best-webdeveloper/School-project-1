import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { teacherTimetable, fmtTime, DAY_NAMES, currentYearId } from "@/lib/compute";

export const GET = route(async () => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  const tid = user.teacher.id;
  const now = new Date();
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const dayIdx = now.getDay();

  const lessons = await teacherTimetable(tid);
  const todayLessons = lessons.filter((l) => l.dayOfWeek === dayIdx).sort((a, b) => a.startMinutes - b.startMinutes);
  const nextLesson = todayLessons.find((l) => l.endMinutes >= minutesNow) ?? null;
  const inProgress = todayLessons.find((l) => l.startMinutes <= minutesNow && l.endMinutes > minutesNow) ?? null;

  // assessments needing attention (draft or review)
  const myAssignments = await db.subjectAssignment.findMany({
    where: { teacherId: tid, academicYearId: await currentYearId() },
    include: { subject: true, section: { include: { grade: true } } },
  });
  const assignmentIds = myAssignments.map((a) => a.id);
  const assessments = await db.assessment.findMany({
    where: { subjectAssignmentId: { in: assignmentIds } },
    include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } }, _count: { select: { results: true } } },
    orderBy: { date: "desc" },
  });
  const pendingResults = assessments.filter((a) => a.status === "DRAFT" || a.status === "REVIEW");

  // requests pending
  const requests = await db.request.findMany({
    where: { status: { in: ["PENDING", "UNDER_REVIEW"] } },
    include: { student: { include: { enrollments: { where: { isCurrent: true }, include: { section: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  // unread student questions
  const pendingQuestions = await db.conversation.findMany({
    where: {
      type: "DIRECT",
      participants: { some: { userId: user.id } },
      messages: { some: { senderId: { not: user.id } } },
    },
    include: {
      participants: { include: { user: { select: { displayName: true } } } },
      messages: { orderBy: { sentAt: "desc" }, take: 1 },
    },
    orderBy: { lastMessageAt: "desc" },
    take: 6,
  });

  // homeroom attendance: the one morning register this teacher owes
  // their own section (null for teachers without a homeroom)
  const homeroomSections = await db.section.findMany({
    where: { classTeacherId: tid },
    include: { grade: true },
    orderBy: { id: "asc" },
  });
  const todayKey = now.toISOString().slice(0, 10);
  const homeroomAttendance = homeroomSections.length
    ? await Promise.all(
        homeroomSections.map(async (s) => {
          const taken = await db.dailyAttendance.findFirst({
            where: { sectionId: s.id, date: new Date(`${todayKey}T00:00:00Z`) },
            select: { id: true },
          });
          return { sectionId: s.id, label: `Grade ${s.grade.level}${s.name}`, room: s.room, taken: !!taken };
        }),
      )
    : null;

  return ok({
    teacher: { id: tid, fullName: user.teacher.fullName, subjectTaught: user.teacher.subjectTaught, email: user.email },
    today: { dayName: DAY_NAMES[dayIdx], lessons: todayLessons, nextLesson, inProgress, minutesNow },
    pendingResults,
    homeroomAttendance,
    requests,
    pendingQuestions: pendingQuestions
      .filter((c) => c.messages[0] && c.messages[0].senderId !== user.id)
      .map((c) => ({
        conversationId: c.id,
        studentName: c.participants.find((p) => p.userId !== user.id)?.user.displayName ?? "Student",
        lastMessage: c.messages[0]?.body ?? "",
        sentAt: c.lastMessageAt,
      })),
    announcements: await db.announcement.findMany({ where: { OR: [{ audience: "STAFF" }, { audience: "ALL" }] }, orderBy: { publishedAt: "desc" }, take: 3 }),
  });
});
