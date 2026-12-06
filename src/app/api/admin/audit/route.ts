import { db } from "@/lib/db";
import { requireRole } from "@/lib/api";
import { ok, route } from "@/lib/api";

export const GET = route(async (req: Request) => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const url = new URL(req.url);
  const action = url.searchParams.get("action");
  const q = (url.searchParams.get("q") ?? "").trim();
  const logs = await db.auditLog.findMany({
    where: {
      ...(action ? { action } : {}),
      ...(q ? { OR: [{ detail: { contains: q } }, { entityId: { contains: q } }] } : {}),
    },
    include: { user: { select: { displayName: true, role: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return ok({ logs });
});
