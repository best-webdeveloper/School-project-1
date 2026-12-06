import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { teacherTimetable } from "@/lib/compute";

export const GET = route(async () => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  const lessons = await teacherTimetable(user.teacher.id);
  return ok({ lessons, day: new Date().getDay(), minutesNow: new Date().getHours() * 60 + new Date().getMinutes() });
});
