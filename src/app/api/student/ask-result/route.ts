import { db } from "@/lib/db";
import { requireUser, ApiError, readJson } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { notify } from "@/lib/compute";

/**
 * "Ask About This Result" — opens (or reuses) the direct conversation with the
 * subject teacher and posts a message carrying a live result card.
 */
export const POST = route(async (req: Request) => {
  const user = await requireUser();
  if (!user.student) throw new ApiError(403, "Student access only");
  const body = await readJson<{ assessmentId: string; message: string }>(req);
  if (!body.assessmentId || !body.message?.trim()) throw new ApiError(400, "A question is required");

  const result = await db.result.findFirst({
    where: { assessmentId: body.assessmentId, studentId: user.student.id },
    include: {
      assessment: {
        include: {
          subjectAssignment: { include: { subject: true, teacher: { include: { user: true } } } },
        },
      },
    },
  });
  if (!result) throw new ApiError(404, "Result not found");
  const teacher = result.assessment.subjectAssignment.teacher;
  if (!teacher) throw new ApiError(400, "No teacher is assigned for this subject yet");
  if (!teacher.userId) throw new ApiError(400, "This teacher has no messaging account");

  // find or create the DIRECT conversation
  let conversation = await db.conversation.findFirst({
    where: {
      type: "DIRECT",
      AND: [
        { participants: { some: { userId: user.id } } },
        { participants: { some: { userId: teacher.userId } } },
      ],
    },
  });
  if (!conversation) {
    conversation = await db.conversation.create({ data: { type: "DIRECT", createdById: user.id } });
    await db.conversationParticipant.createMany({
      data: [
        { conversationId: conversation.id, userId: user.id, studentId: user.student.id },
        { conversationId: conversation.id, userId: teacher.userId },
      ],
    });
  }

  const contextJson = JSON.stringify({
    subject: result.assessment.subjectAssignment.subject.name,
    assessment: result.assessment.name,
    score: result.score,
    maxScore: result.assessment.maxScore,
    date: result.assessment.date,
    student: user.student.fullName,
    color: result.assessment.subjectAssignment.subject.color,
  });

  await db.message.create({
    data: {
      conversationId: conversation.id,
      senderId: user.id,
      body: body.message.trim(),
      contextType: "RESULT_CARD",
      contextJson,
    },
  });
  await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
  await notify(teacher.userId, "MESSAGE", `${user.student.fullName} asked about a result`, `${result.assessment.subjectAssignment.subject.name} · ${result.assessment.name} — ${result.score}/${result.assessment.maxScore}`, `chat:${conversation.id}`);

  return ok({ conversationId: conversation.id });
});
