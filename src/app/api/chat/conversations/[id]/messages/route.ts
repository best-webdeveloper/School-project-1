import { db } from "@/lib/db";
import { requireUser, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { notify } from "@/lib/compute";

type Ctx = { params: Promise<{ id: string }> };

/** message shape shared by GET — sender, reply preview, attachment, forward source */
const MESSAGE_INCLUDE = {
  parent: { select: { id: true, body: true, sender: { select: { displayName: true } } } },
  attachment: { select: { id: true, name: true, mime: true, size: true } },
  forwardedFrom: { select: { id: true, body: true, sender: { select: { displayName: true } } } },
} as const;

function serialize(m: {
  id: string; senderId: string; body: string;
  contextType: string | null; contextJson: string | null;
  parentId: string | null;
  forwardedFromId: string | null;
  attachmentId: string | null;
  sentAt: Date; readAt: Date | null;
  parent: { id: string; body: string; sender: { displayName: string } } | null;
  attachment: { id: string; name: string; mime: string; size: number } | null;
  forwardedFrom: { id: string; body: string; sender: { displayName: string } } | null;
}) {
  return {
    id: m.id,
    senderId: m.senderId,
    body: m.body,
    contextType: m.contextType,
    context: m.contextJson ? JSON.parse(m.contextJson) : null,
    parentId: m.parentId,
    parent: m.parent ? { id: m.parent.id, body: m.parent.body, senderName: m.parent.sender.displayName } : null,
    forwardedFromId: m.forwardedFromId,
    forwardedFrom: m.forwardedFrom ? { id: m.forwardedFrom.id, body: m.forwardedFrom.body, senderName: m.forwardedFrom.sender.displayName } : null,
    attachmentId: m.attachmentId,
    attachment: m.attachment,
    sentAt: m.sentAt,
    readAt: m.readAt,
  };
}

export const GET = route<Ctx>(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const since = url.searchParams.get("since");
  const participation = await db.conversationParticipant.findFirst({ where: { conversationId: id, userId: user.id } });
  if (!participation) throw new ApiError(403, "You are not part of this conversation");
  const conversation = await db.conversation.findUnique({
    where: { id },
    include: {
      participants: { include: { user: { select: { id: true, displayName: true, avatarColor: true, role: true } } } },
      subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } },
    },
  });
  if (!conversation) throw new ApiError(404, "Conversation not found");
  const messages = await db.message.findMany({
    where: { conversationId: id, ...(since ? { sentAt: { gt: new Date(since) } } : {}) },
    orderBy: { sentAt: "asc" },
    take: since ? undefined : 80,
    include: MESSAGE_INCLUDE,
  });
  // mark read
  await db.conversationParticipant.update({ where: { id: participation.id }, data: { lastReadAt: new Date() } });
  await db.message.updateMany({ where: { conversationId: id, senderId: { not: user.id }, readAt: null }, data: { readAt: new Date() } });
  return ok({
    conversation: {
      id: conversation.id,
      type: conversation.type,
      title: conversation.title,
      subject: conversation.subjectAssignment?.subject ?? null,
      sectionLabel: conversation.subjectAssignment ? `Grade ${conversation.subjectAssignment.section.grade.level}${conversation.subjectAssignment.section.name}` : null,
      participants: conversation.participants.map((p) => ({
        userId: p.userId,
        displayName: p.user.displayName,
        avatarColor: p.user.avatarColor,
        role: p.user.role,
        studentId: p.studentId,
      })),
    },
    messages: messages.map(serialize),
    me: user.id,
  });
});

export const POST = route<Ctx>(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const body = await readJson<{
    body?: string;
    parentId?: string;
    attachmentId?: string;
    forwardedFromId?: string;
    contextType?: string;
    contextJson?: string;
  }>(req);

  const participation = await db.conversationParticipant.findFirst({ where: { conversationId: id, userId: user.id } });
  if (!participation) throw new ApiError(403, "You are not part of this conversation");

  let text = (body.body ?? "").trim();
  let attachmentId: string | null = null;
  let forwardedFromId: string | null = null;

  // ---- forward: copy the original message's body/attachment into this conversation ----
  if (body.forwardedFromId) {
    const original = await db.message.findUnique({
      where: { id: body.forwardedFromId },
      include: { attachment: { select: { id: true, uploadedById: true } } },
    });
    if (!original) throw new ApiError(404, "The message to forward was not found");
    // the forwarder must be able to read the original
    const sourceAccess = await db.conversationParticipant.findFirst({
      where: { conversationId: original.conversationId, userId: user.id },
    });
    if (!sourceAccess) throw new ApiError(403, "You can only forward messages from your own conversations");
    forwardedFromId = original.id;
    text = original.body;
    attachmentId = original.attachmentId;
  }

  // ---- attachment: must belong to the sender ----
  if (body.attachmentId) {
    const asset = await db.fileAsset.findUnique({ where: { id: body.attachmentId } });
    if (!asset) throw new ApiError(404, "Attachment not found");
    if (asset.uploadedById !== user.id) throw new ApiError(403, "That file was not uploaded by you");
    attachmentId = asset.id;
  }

  if (!text && !attachmentId) throw new ApiError(400, "A message or file is required");

  // ---- reply: the referenced message must live in this conversation ----
  let parentId: string | null = null;
  if (body.parentId) {
    const parent = await db.message.findUnique({ where: { id: body.parentId }, select: { id: true, conversationId: true } });
    if (parent && parent.conversationId === id) parentId = parent.id;
  }

  const message = await db.message.create({
    data: {
      conversationId: id,
      senderId: user.id,
      body: text,
      contextType: body.contextType ?? null,
      contextJson: body.contextJson ?? null,
      parentId,
      forwardedFromId,
      attachmentId,
    },
  });
  await db.conversation.update({ where: { id }, data: { lastMessageAt: new Date() } });
  // notify other participants
  const others = await db.conversationParticipant.findMany({ where: { conversationId: id, userId: { not: user.id } } });
  for (const o of others) {
    await notify(
      o.userId,
      "MESSAGE",
      `${user.displayName} sent you a message`,
      text ? text.slice(0, 100) : "📎 File",
      `chat:${id}`,
    );
  }
  return ok({ message: { id: message.id, sentAt: message.sentAt } });
});
