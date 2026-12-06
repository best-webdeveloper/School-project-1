import { db } from "@/lib/db";
import { requireUser, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";

/** Conversation list for the signed-in user — only what they belong to. */
export const GET = route(async () => {
  const user = await requireUser();
  const participations = await db.conversationParticipant.findMany({
    where: { userId: user.id },
    include: {
      conversation: {
        include: {
          participants: { include: { user: { select: { id: true, displayName: true, avatarColor: true, role: true } } } },
          messages: { orderBy: { sentAt: "desc" }, take: 1, include: { attachment: { select: { id: true, name: true, mime: true, size: true } } } },
          subjectAssignment: { include: { subject: true } },
          _count: { select: { participants: true } },
        },
      },
    },
    orderBy: { conversation: { lastMessageAt: "desc" } },
  });
  // Telegram-style unread counts: messages from others still unread in each conversation
  const convIds = participations.map((p) => p.conversation.id);
  const unreadRows = convIds.length
    ? await db.message.findMany({
        where: { conversationId: { in: convIds }, senderId: { not: user.id }, readAt: null },
        select: { conversationId: true },
      })
    : [];
  const unreadCounts = new Map<string, number>();
  for (const r of unreadRows) unreadCounts.set(r.conversationId, (unreadCounts.get(r.conversationId) ?? 0) + 1);
  const conversations = participations.map((p) => {
    const conv = p.conversation;
    const last = conv.messages[0] ?? null;
    const unread = last ? (!p.lastReadAt || p.lastReadAt < last.sentAt) && last.senderId !== user.id : false;
    const other = conv.participants.find((x) => x.userId !== user.id)?.user ?? null;
    return {
      id: conv.id,
      type: conv.type,
      title: conv.title,
      subject: conv.subjectAssignment?.subject ?? null,
      sectionId: conv.sectionId,
      other,
      participantCount: conv._count.participants,
      unreadCount: unreadCounts.get(conv.id) ?? 0,
      lastMessage: last
        ? {
            body: last.body.slice(0, 90),
            senderId: last.senderId,
            senderName: conv.participants.find((x) => x.userId === last.senderId)?.user.displayName ?? "Someone",
            sentAt: last.sentAt,
            hasContext: !!last.contextType,
            hasAttachment: !!last.attachmentId,
            attachment: last.attachment ?? null,
          }
        : null,
      unread,
    };
  });
  return ok({ conversations });
});
