import { db } from "@/lib/db";
import { requireUser, readJson, ApiError, ok, route } from "@/lib/api";

/**
 * POST /api/chat/conversations — body { withUserId }.
 * Finds the existing DIRECT conversation between the two users or creates one.
 * Returns { id }.
 */
export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const body = await readJson<{ withUserId?: string }>(req);
  const withUserId = body.withUserId;
  if (!withUserId) throw new ApiError(400, "withUserId is required");
  if (withUserId === user.id) throw new ApiError(400, "You cannot message yourself");

  const other = await db.user.findUnique({ where: { id: withUserId } });
  if (!other) throw new ApiError(404, "That person does not exist");

  // find an existing 1:1 conversation shared by both users
  const existing = await db.conversation.findFirst({
    where: {
      type: "DIRECT",
      AND: [
        { participants: { some: { userId: user.id } } },
        { participants: { some: { userId: withUserId } } },
      ],
    },
  });
  if (existing) return ok({ id: existing.id });

  const conversation = await db.conversation.create({ data: { type: "DIRECT", createdById: user.id } });
  await db.conversationParticipant.createMany({
    data: [
      { conversationId: conversation.id, userId: user.id, studentId: user.student?.id ?? null },
      { conversationId: conversation.id, userId: withUserId },
    ],
  });

  return ok({ id: conversation.id });
});
