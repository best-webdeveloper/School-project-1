import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId, pct, studentAttendanceSummary, studentRank } from "@/lib/compute";

/**
 * Guardian portal — the family overview.
 * Everything a linked guardian may see, scoped strictly to their children:
 *   • per-child snapshot: class, class teacher, attendance, average, rank,
 *     latest published results, commendations, at-risk flag
 *   • the school → family ledger: outreach entries about their children
 *   • the family's conversations with staff (ids for deep-linking)
 * Guardians only; a guardian with no links gets an empty (but valid) payload.
 */
export const GET = route(async () => {
  const user = await requireUser();
  if (user.role !== "GUARDIAN") throw new ApiError(403, "Not permitted");

  const links = await db.guardianLink.findMany({
    where: { guardianUserId: user.id },
    include: {
      student: {
        include: {
          user: { select: { avatarColor: true } },
          enrollments: { where: { isCurrent: true }, include: { section: { include: { grade: true, classTeacher: true } } } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  const yearId = await currentYearId();

  type ChildCard = {
    id: string; fullName: string; sex: string; relation: string; avatarColor: string | null;
    sectionLabel: string; stream: string | null; room: string | null; rollNumber: number;
    classTeacher: { fullName: string; subjectTaught: string } | null;
    attendance: { present: number; absent: number; late: number; excused: number; total: number; rate: number };
    average: number | null;
    rank: { position: number; total: number; percentile: number } | null;
    lastResults: { subject: string; color: string; assessment: string; score: number; max: number; pct: number; publishedAt: Date | null }[];
    achievements: { title: string; tier: string; date: Date }[];
    atRisk: boolean;
  };
  const children: ChildCard[] = [];
  for (const link of links) {
    const s = link.student;
    const e = s.enrollments[0];
    if (!e) continue; // graduated/alumni children — not shown on the porch

    const [attendance, rank] = await Promise.all([
      studentAttendanceSummary(s.id),
      studentRank(s.id),
    ]);

    // latest published results (this year) with subject context
    const results = await db.result.findMany({
      where: { studentId: s.id, assessment: { status: "PUBLISHED" } },
      include: {
        assessment: {
          include: {
            subjectAssignment: { include: { subject: true } },
            term: true,
          },
        },
      },
      orderBy: { assessment: { publishedAt: "desc" } },
      take: 4,
    });

    // published average this year
    const avg = await computeAverage(s.id, yearId);

    const achievements = await db.achievement.findMany({
      where: { studentId: s.id },
      orderBy: { date: "desc" },
      take: 3,
    });

    children.push({
      id: s.id,
      fullName: s.fullName,
      sex: s.sex,
      relation: link.relation,
      avatarColor: s.user?.avatarColor ?? null,
      sectionLabel: `Grade ${e.section.grade.level}${e.section.name}`,
      stream: e.section.grade.stream,
      room: e.section.room,
      rollNumber: e.rollNumber,
      classTeacher: e.section.classTeacher
        ? { fullName: e.section.classTeacher.fullName, subjectTaught: e.section.classTeacher.subjectTaught }
        : null,
      attendance,
      average: avg,
      rank: rank && rank.total >= 2 ? rank : null,
      lastResults: results.map((r) => ({
        subject: r.assessment.subjectAssignment.subject.name,
        color: r.assessment.subjectAssignment.subject.color,
        assessment: r.assessment.name,
        score: r.score,
        max: r.assessment.maxScore,
        pct: pct(r.score, r.assessment.maxScore),
        publishedAt: r.assessment.publishedAt,
      })),
      achievements: achievements.map((a) => ({ title: a.title, tier: a.tier, date: a.date })),
      atRisk: attendance.total >= 10 && attendance.rate < 85,
    });
  }

  // the school → family ledger (outreach about their children only)
  const outreach = await db.outreachLog.findMany({
    where: { studentId: { in: links.map((l) => l.studentId) } },
    include: { student: { select: { fullName: true } }, user: { select: { displayName: true } } },
    orderBy: { createdAt: "desc" },
    take: 8,
  });

  // existing DIRECT conversations with staff
  const participations = await db.conversationParticipant.findMany({
    where: { userId: user.id, conversation: { type: "DIRECT" } },
    include: {
      conversation: {
        include: {
          participants: { include: { user: { select: { id: true, displayName: true } } } },
          messages: { orderBy: { sentAt: "desc" }, take: 1 },
        },
      },
    },
    orderBy: { conversation: { lastMessageAt: "desc" } },
  });
  const conversations = participations.map((p) => {
    const other = p.conversation.participants.find((x) => x.userId !== user.id)?.user ?? null;
    const last = p.conversation.messages[0] ?? null;
    return {
      id: p.conversation.id,
      with: other?.displayName ?? "Staff",
      lastMessage: last ? { body: last.body.slice(0, 120), sentAt: last.sentAt, fromMe: last.senderId === user.id } : null,
      unread: last ? (!p.lastReadAt || p.lastReadAt < last.sentAt) && last.senderId !== user.id : false,
    };
  });

  return ok({
    guardian: { name: user.displayName, year: yearId },
    children,
    outreach: outreach.map((o) => ({
      id: o.id,
      studentName: o.student.fullName,
      channel: o.channel,
      summary: o.summary,
      outcome: o.outcome,
      followUp: o.followUp,
      by: o.user?.displayName ?? "Staff",
      createdAt: o.createdAt,
    })),
    conversations,
  });
});

/** Weighted percentage over all published results of the current year. */
async function computeAverage(studentId: string, yearId: string): Promise<number | null> {
  const rows = await db.result.findMany({
    where: {
      studentId,
      assessment: { status: "PUBLISHED", subjectAssignment: { academicYearId: yearId } },
    },
    select: { score: true, assessment: { select: { maxScore: true } } },
  });
  if (rows.length === 0) return null;
  const sum = rows.reduce((a, r) => a + r.score, 0);
  const max = rows.reduce((a, r) => a + r.assessment.maxScore, 0);
  return max > 0 ? pct(sum, max) : null;
}
