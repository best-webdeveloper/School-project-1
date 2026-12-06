import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { dayKeyToDate, rosterForDate, saveDay, type DailyRecord } from "@/lib/daily-attendance";

/**
 * THE DAILY REGISTER — director / academic admin / super admin side.
 * GET  /api/admin/attendance?date=            → the Attendance Today
 *      board: every section as a tile — done (with counts) or not yet
 *      taken, and a flag for sections with NO homeroom teacher.
 * GET  /api/admin/attendance?sectionId=&date= → any section's roster
 *      and saved day (for the correction view).
 * POST /api/admin/attendance?sectionId=&date= → correct a day, with
 *      the same per-student-per-date upserts as the teacher route.
 * Role-guarded; every write is audited.
 */
export const GET = route(async (req: Request) => {
  await requireRole("DIRECTOR", "ACADEMIC_ADMIN", "SUPER_ADMIN");
  const url = new URL(req.url);
  const sectionId = url.searchParams.get("sectionId");
  const dateStr = url.searchParams.get("date") ?? new Date().toISOString().slice(0, 10);

  /* the board — every grade/section in one glance */
  if (!sectionId) {
    const date = dayKeyToDate(dateStr);
    const sections = await db.section.findMany({
      include: { grade: true, classTeacher: { select: { id: true, fullName: true, title: true } } },
      orderBy: { id: "asc" },
    });
    const rows = await db.dailyAttendance.findMany({
      where: { date, academicYearId: await currentYearIdSafe() },
      select: { sectionId: true, status: true },
    });
    const bySection = new Map<string, { PRESENT: number; ABSENT: number; LATE: number; EXCUSED: number; total: number }>();
    for (const r of rows) {
      const rec = bySection.get(r.sectionId) ?? { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, total: 0 };
      if (r.status === "PRESENT") rec.PRESENT++;
      else if (r.status === "ABSENT") rec.ABSENT++;
      else if (r.status === "LATE") rec.LATE++;
      else if (r.status === "EXCUSED") rec.EXCUSED++;
      rec.total++;
      bySection.set(r.sectionId, rec);
    }
    const enrollments = await db.studentEnrollment.groupBy({
      by: ["sectionId"],
      where: { isCurrent: true, student: { status: "ACTIVE" } },
      _count: true,
    });
    const rosterOf = new Map(enrollments.map((e) => [e.sectionId, e._count]));
    return ok({
      date: dateStr,
      sections: sections.map((s) => {
        const counts = bySection.get(s.id);
        return {
          sectionId: s.id,
          label: `Grade ${s.grade.level}${s.name}`,
          gradeLevel: s.grade.level,
          classTeacher: s.classTeacher ? `${s.classTeacher.title} ${s.classTeacher.fullName}` : null,
          roster: rosterOf.get(s.id) ?? 0,
          taken: (counts?.total ?? 0) > 0,
          present: counts?.PRESENT ?? 0,
          absent: counts?.ABSENT ?? 0,
          late: counts?.LATE ?? 0,
          excused: counts?.EXCUSED ?? 0,
        };
      }),
    });
  }

  const data = await rosterForDate(sectionId, dayKeyToDate(dateStr));
  return ok(data);
});

export const POST = route(async (req: Request) => {
  const user = await requireRole("DIRECTOR", "ACADEMIC_ADMIN", "SUPER_ADMIN");
  const url = new URL(req.url);
  const sectionId = url.searchParams.get("sectionId") ?? "";
  const dateStr = url.searchParams.get("date") ?? new Date().toISOString().slice(0, 10);
  if (!sectionId) throw new ApiError(400, "sectionId is required");
  const body = await readJson<{ records: DailyRecord[] }>(req);
  if (!Array.isArray(body.records) || body.records.length === 0) throw new ApiError(400, "records are required");

  const section = await db.section.findUnique({ where: { id: sectionId }, select: { classTeacherId: true } });
  if (!section) throw new ApiError(404, "Section not found");

  const result = await saveDay({
    sectionId,
    date: dayKeyToDate(dateStr),
    dateStr,
    records: body.records,
    actorId: user.id,
    actorLabel: `${user.role} ${user.displayName}`,
    teacherId: section.classTeacherId,
    action: "DAILY_ATTENDANCE_CORRECT",
  });
  return ok(result);
});

/** currentYearId without importing compute's cache twice */
async function currentYearIdSafe(): Promise<string> {
  const y = await db.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } });
  return y?.id ?? "2026/27";
}
