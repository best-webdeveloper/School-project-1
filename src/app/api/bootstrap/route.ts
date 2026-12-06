import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";

export const GET = route(async () => {
  const user = await requireUser();
  const yearId = await currentYearId();
  const [year, unreadNotifications, unreadChat] = await Promise.all([
    db.academicYear.findUnique({ where: { id: yearId }, include: { terms: { where: { isCurrent: true } } } }),
    db.notification.count({ where: { userId: user.id, read: false } }),
    db.conversationParticipant.count({
      where: {
        userId: user.id,
        conversation: { messages: { some: {} } },
        OR: [{ lastReadAt: null }, { lastReadAt: { lt: new Date() } }],
      },
    }),
  ]);
  // teacher triage count
  let pendingQuestions = 0;
  if (user.teacher) {
    pendingQuestions = await db.conversation.count({
      where: {
        type: "DIRECT",
        participants: { some: { userId: user.id, OR: [{ lastReadAt: null }, { lastReadAt: { lt: new Date() } }] } },
        messages: { some: { senderId: { not: user.id } } },
      },
    });
  }
  const pendingRequests = user.teacher
    ? await db.request.count({ where: { status: { in: ["PENDING", "UNDER_REVIEW"] } } })
    : 0;
  return ok({
    user,
    year: {
      id: yearId,
      termLabel: year?.terms[0]?.name ?? "Semester 1",
    },
    unreadNotifications, unreadChat, pendingQuestions, pendingRequests,
  });
});
