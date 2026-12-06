import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit, notifyMany } from "@/lib/compute";

export const POST = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN");
  const body = await readJson<{ title: string; description: string; category: string; location: string; startDate: string; endDate?: string; coverPhoto?: string }>(req);
  if (!body.title?.trim() || !body.startDate) throw new ApiError(400, "Title and start date are required");
  const event = await db.schoolEvent.create({
    data: {
      title: body.title.trim(),
      description: body.description?.trim() ?? "",
      category: body.category ?? "GENERAL",
      location: body.location?.trim() ?? "School Campus",
      startDate: new Date(`${body.startDate}T08:00:00Z`),
      endDate: body.endDate ? new Date(`${body.endDate}T16:00:00Z`) : null,
      coverPhoto: body.coverPhoto || "/school/gallery-15.jpg",
    },
  });
  // notify all users about new events
  const users = await db.user.findMany({ select: { id: true } });
  await notifyMany(users.map((u) => u.id), "EVENT", event.title, `${event.location} · ${body.startDate}`, "events");
  await audit(user.id, "EVENT_CREATE", "SchoolEvent", event.id, `Created event '${event.title}' on ${body.startDate}`);
  return ok({ event });
});
