import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";
import { ok, route } from "@/lib/api";

export const GET = route(async (req: Request) => {
  await requireUser();
  const url = new URL(req.url);
  const scope = url.searchParams.get("scope"); // "upcoming" | "past"
  const now = new Date();
  const events = await db.schoolEvent.findMany({
    where: scope === "upcoming" ? { startDate: { gte: now } } : scope === "past" ? { startDate: { lt: now } } : {},
    orderBy: { startDate: scope === "past" ? "desc" : "asc" },
  });
  return ok({ events, now });
});
