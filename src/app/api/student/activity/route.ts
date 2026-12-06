import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";

/** Unified reverse-chronological activity feed for one student's recent school life. */
export const GET = route(async () => {
  const user = await requireUser();
  if (!user.student) throw new ApiError(403, "Student access only");
  const sid = user.student.id;
  const now = new Date();

  const [results, absences, achievements, requests, announcements] = await Promise.all([
    db.result.findMany({
      where: { studentId: sid, assessment: { status: "PUBLISHED" } },
      include: { assessment: { include: { subjectAssignment: { include: { subject: true } } } } },
      orderBy: { assessment: { publishedAt: "desc" } },
      take: 6,
    }),
    db.dailyAttendance.findMany({
      where: { studentId: sid, status: { in: ["ABSENT", "LATE"] } },
      include: { recordedByTeacher: { select: { fullName: true, title: true } } },
      orderBy: { date: "desc" },
      take: 5,
    }),
    db.achievement.findMany({ where: { studentId: sid }, orderBy: { date: "desc" }, take: 4 }),
    db.request.findMany({ where: { studentId: sid }, orderBy: { createdAt: "desc" }, take: 3 }),
    db.announcement.findMany({
      where: { OR: [{ audience: "ALL" }, { gradeId: user.student.gradeId }, { sectionId: user.student.sectionId }] },
      orderBy: { publishedAt: "desc" },
      take: 4,
    }),
  ]);

  const feed: { type: string; date: Date; title: string; body: string; color: string; icon: string }[] = [];
  results.forEach((r) =>
    feed.push({
      type: "RESULT",
      date: r.assessment.publishedAt ?? r.assessment.date,
      title: `${r.assessment.name} — ${r.score}/${r.assessment.maxScore}`,
      body: `${r.assessment.subjectAssignment.subject.name} result published`,
      color: r.assessment.subjectAssignment.subject.color,
      icon: r.assessment.subjectAssignment.subject.icon,
    })
  );
  absences.forEach((a) =>
    feed.push({
      type: a.status === "ABSENT" ? "ABSENCE" : "LATE",
      date: a.date,
      title: a.status === "ABSENT" ? "Absent — school day" : "Late arrival — school day",
      body: a.note ?? (a.recordedByTeacher ? `Recorded by ${a.recordedByTeacher.fullName}` : "Recorded by your homeroom teacher"),
      color: "#a83a2c",
      icon: "CalendarX",
    })
  );
  achievements.forEach((a) =>
    feed.push({ type: "ACHIEVEMENT", date: a.date, title: a.title, body: a.description, color: "#b47f33", icon: a.icon })
  );
  requests.forEach((r) =>
    feed.push({ type: "REQUEST", date: r.createdAt, title: `Request ${r.status.toLowerCase()}`, body: r.body.slice(0, 90), color: "#3d6a85", icon: "FileQuestion" })
  );
  announcements.forEach((a) =>
    feed.push({ type: "ANNOUNCEMENT", date: a.publishedAt, title: a.title, body: a.body.slice(0, 90), color: "#2B6E6B", icon: "Megaphone" })
  );

  feed.sort((a, b) => b.date.getTime() - a.date.getTime());
  return ok({ feed: feed.slice(0, 18) });
});
