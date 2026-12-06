import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId, studentAttendanceSummary } from "@/lib/compute";

/**
 * The student's daily attendance — one record per school day, taken
 * by the homeroom teacher. Percentage = school DAYS, same counting
 * rule as always: (present + late×0.5 + excused) / total.
 */
export const GET = route(async (req: Request) => {
  const user = await requireUser();
  if (!user.student) throw new ApiError(403, "Student access only");
  const url = new URL(req.url);
  const month = url.searchParams.get("month"); // YYYY-MM
  let from: Date | undefined;
  let to: Date | undefined;
  if (month) {
    const [y, m] = month.split("-").map(Number);
    from = new Date(Date.UTC(y, m - 1, 1));
    to = new Date(Date.UTC(y, m, 0, 23, 59, 59));
  }
  const records = await db.dailyAttendance.findMany({
    where: { studentId: user.student.id, academicYearId: await currentYearId(), ...(from && to ? { date: { gte: from, lte: to } } : {}) },
    include: { recordedByTeacher: { select: { fullName: true, title: true } } },
    orderBy: { date: "desc" },
  });
  const summary = await studentAttendanceSummary(user.student.id);
  const recentAbsences = records
    .filter((r) => r.status === "ABSENT" || r.status === "LATE")
    .slice(0, 10)
    .map((r) => ({
      id: r.id,
      date: r.date,
      status: r.status,
      note: r.note,
      teacher: r.recordedByTeacher ? `${r.recordedByTeacher.title} ${r.recordedByTeacher.fullName}` : null,
    }));
  return ok({
    summary,
    calendar: records.map((r) => ({
      id: r.id,
      date: r.date,
      status: r.status,
      note: r.note,
      teacher: r.recordedByTeacher ? `${r.recordedByTeacher.title} ${r.recordedByTeacher.fullName}` : null,
    })),
    recentAbsences,
  });
});
