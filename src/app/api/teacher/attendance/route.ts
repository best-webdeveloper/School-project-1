import { db } from "@/lib/db";
import { requireUser, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { dayKeyToDate, rosterForDate, saveDay, type DailyRecord } from "@/lib/daily-attendance";

/**
 * THE HOMEROOM DAILY REGISTER (teacher side).
 * GET  /api/teacher/attendance?sectionId=&date=  → the roster in
 *      roll-number order with any saved records for that date.
 * POST /api/teacher/attendance?sectionId=&date=  → upsert the day's
 *      records (one per student, editing re-sends never duplicate).
 *
 * Ownership follows the outreach pattern: the authenticated teacher
 * must BE the section's classTeacherId — a client-supplied sectionId
 * is never trusted. Future dates are rejected; every write is audited;
 * absent students still receive their notice.
 */
export const GET = route(async (req: Request) => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  const url = new URL(req.url);
  const sectionId = url.searchParams.get("sectionId") ?? "";
  const dateStr = url.searchParams.get("date") ?? new Date().toISOString().slice(0, 10);
  if (!sectionId) throw new ApiError(400, "sectionId is required");

  const section = await db.section.findUnique({ where: { id: sectionId }, select: { classTeacherId: true } });
  if (!section) throw new ApiError(404, "Section not found");
  if (section.classTeacherId !== user.teacher.id) throw new ApiError(403, "Only this section's homeroom teacher can view its register");

  const data = await rosterForDate(sectionId, dayKeyToDate(dateStr));
  return ok(data);
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  const url = new URL(req.url);
  const sectionId = url.searchParams.get("sectionId") ?? "";
  const dateStr = url.searchParams.get("date") ?? new Date().toISOString().slice(0, 10);
  if (!sectionId) throw new ApiError(400, "sectionId is required");
  const body = await readJson<{ records: DailyRecord[] }>(req);
  if (!Array.isArray(body.records) || body.records.length === 0) throw new ApiError(400, "records are required");

  const section = await db.section.findUnique({ where: { id: sectionId }, select: { classTeacherId: true } });
  if (!section) throw new ApiError(404, "Section not found");
  if (section.classTeacherId !== user.teacher.id) throw new ApiError(403, "Only this section's homeroom teacher can record its attendance");

  const result = await saveDay({
    sectionId,
    date: dayKeyToDate(dateStr),
    dateStr,
    records: body.records,
    actorId: user.id,
    actorLabel: `Homeroom teacher ${user.teacher.fullName}`,
    teacherId: user.teacher.id,
    action: "DAILY_ATTENDANCE_SAVE",
  });
  return ok(result);
});
