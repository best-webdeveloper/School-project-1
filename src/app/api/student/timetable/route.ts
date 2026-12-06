import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { sectionTimetable } from "@/lib/compute";

export const GET = route(async () => {
  const user = await requireUser();
  if (!user.student) throw new ApiError(403, "Student access only");
  const lessons = await sectionTimetable(user.student.sectionId);
  return ok({ lessons, day: new Date().getDay(), minutesNow: new Date().getHours() * 60 + new Date().getMinutes() });
});
