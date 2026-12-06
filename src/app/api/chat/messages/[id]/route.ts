import { db } from "@/lib/db";
import { requireUser, ApiError, ok, route } from "@/lib/api";

/**
 * DELETE /api/chat/messages/[id] — only the sender may delete their message.
 * Replies pointing at it are detached (parentId → null) so the thread stays intact.
 */
export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;

  const message = await db.message.findUnique({ where: { id } });
  if (!message) throw new ApiError(404, "Message not found");
  if (message.senderId !== user.id) throw new ApiError(403, "You can only delete your own messages");

  // detach replies + forward references so foreign keys stay valid
  await db.message.updateMany({ where: { parentId: id }, data: { parentId: null } });
  await db.message.updateMany({ where: { forwardedFromId: id }, data: { forwardedFromId: null } });

  await db.message.delete({ where: { id } });
  return ok({ ok: true });
});
