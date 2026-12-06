import { db } from "@/lib/db";
import { requireUser, readJson } from "@/lib/api";
import { ok, route } from "@/lib/api";

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const unreadOnly = url.searchParams.get("unread") === "1";
  const notifications = await db.notification.findMany({
    where: { userId: user.id, ...(unreadOnly ? { read: false } : {}) },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return ok({ notifications, unread: notifications.filter((n) => !n.read).length });
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const body = await readJson<{ ids?: string[]; all?: boolean }>(req);
  if (body.all) {
    await db.notification.updateMany({ where: { userId: user.id, read: false }, data: { read: true } });
  } else if (body.ids?.length) {
    await db.notification.updateMany({ where: { userId: user.id, id: { in: body.ids } }, data: { read: true } });
  }
  return ok({ success: true });
});
