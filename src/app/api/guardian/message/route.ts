import { db } from "@/lib/db";
import { requireUser, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";

/**
 * Guardian → staff messaging — the conversation book, made two-way.
 * Ensures a DIRECT conversation with the class teacher of one of the
 * guardian's children (optionally sends the first message right away).
 * Returns the conversation id for deep-linking into the chat screen.
 */
export const POST = route(async (req: Request) => {
  const user = await requireUser();
  if (user.role !== "GUARDIAN") throw new ApiError(403, "Not permitted");

  const body = await readJson<{ studentId: string; message?: string }>(req);
  if (!body?.studentId) throw new ApiError(400, "studentId is required");

  // the child must be linked to this guardian, and have a current section
  const link = await db.guardianLink.findFirst({
    where: { guardianUserId: user.id, studentId: body.studentId },
    include: {
      student: {
        include: {
          enrollments: {
            where: { isCurrent: true },
            include: { section: { include: { classTeacher: { include: { user: true } } } } },
          },
        },
      },
    },
  });
  if (!link) throw new ApiError(403, "Not your child");
  const section = link.student.enrollments[0]?.section;
  const classTeacher = section?.classTeacher;
  if (!classTeacher?.user) throw new ApiError(404, "This class has no class teacher to message yet");

  // ensure a DIRECT conversation guardian ↔ class teacher
  let conversation = await db.conversation.findFirst({
    where: {
      type: "DIRECT",
      AND: [
        { participants: { some: { userId: user.id } } },
        { participants: { some: { userId: classTeacher.user.id } } },
      ],
    },
  });
  if (!conversation) {
    conversation = await db.conversation.create({ data: { type: "DIRECT", createdById: user.id } });
    await db.conversationParticipant.createMany({
      data: [
        { conversationId: conversation.id, userId: user.id },
        { conversationId: conversation.id, userId: classTeacher.user.id, studentId: link.studentId },
      ],
    });
  }

  // optional first message
  if (body.message?.trim()) {
    await db.message.create({
      data: {
        conversationId: conversation.id,
        senderId: user.id,
        body: body.message.trim(),
      },
    });
    await db.conversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: new Date() },
    });
  }

  return ok({ conversationId: conversation.id, with: classTeacher.fullName });
});
