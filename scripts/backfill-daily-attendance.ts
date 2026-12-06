/**
 * ONE-TIME BACKFILL — collapse the legacy per-lesson Attendance rows
 * into one DailyAttendance row per student per date, so historical
 * attendance percentages survive the switch to the daily register.
 *
 * COLLAPSE RULE (stated): for each (student, date) group of legacy
 * per-lesson rows —
 *   1. ABSENT if the student was ABSENT in the MAJORITY of that day's
 *      recorded lessons;
 *   2. else LATE if ANY lesson that day was LATE;
 *   3. else PRESENT (excused lessons count as present, matching the
 *      app's rate formula (present + late*0.5 + excused) / total).
 *
 * Safe + re-runnable: existing DailyAttendance rows for (studentId,
 * date) are never overwritten. The legacy Attendance table is left
 * completely untouched as history. A DB backup was taken before the
 * schema push (db/pre-daily-attendance-backup.db).
 *
 * Usage: bun scripts/backfill-daily-attendance.mjs [--dry]
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const DRY = process.argv.includes("--dry");

async function main() {
  const legacy = await db.attendance.findMany({
    orderBy: { date: "asc" },
    select: { id: true, studentId: true, date: true, status: true, academicYearId: true, teacherId: true },
  });
  console.log(`legacy per-lesson rows: ${legacy.length}`);

  /* group by student + UTC date */
  const groups = new Map<string, { studentId: string; dateKey: string; date: Date; academicYearId: string; statuses: string[]; teacherIds: string[] }>();
  for (const r of legacy) {
    const dateKey = r.date.toISOString().slice(0, 10);
    const key = `${r.studentId}|${dateKey}`;
    let g = groups.get(key);
    if (!g) {
      g = { studentId: r.studentId, dateKey, date: new Date(`${dateKey}T00:00:00Z`), academicYearId: r.academicYearId, statuses: [], teacherIds: [] };
      groups.set(key, g);
    }
    g.statuses.push(r.status);
    if (r.teacherId) g.teacherIds.push(r.teacherId);
  }
  console.log(`(student, date) groups: ${groups.size}`);

  /* current sections for enrolled students (one lookup) */
  const enrollments = await db.studentEnrollment.findMany({
    where: { isCurrent: true },
    select: { studentId: true, sectionId: true },
  });
  const sectionOf = new Map(enrollments.map((e) => [e.studentId, e.sectionId]));

  let created = 0, skippedExisting = 0, skippedNoSection = 0;
  const rows = [];
  for (const g of groups.values()) {
    const sectionId = sectionOf.get(g.studentId);
    if (!sectionId) { skippedNoSection++; continue; }

    /* the collapse rule */
    const total = g.statuses.length;
    const absent = g.statuses.filter((s) => s === "ABSENT").length;
    const late = g.statuses.filter((s) => s === "LATE").length;
    const status = absent > total / 2 ? "ABSENT" : late > 0 ? "LATE" : "PRESENT";

    /* the day's dominant recorder, when there was one */
    const teacherId = mostCommon(g.teacherIds) ?? null;

    rows.push({
      id: `AT-${g.dateKey}-${g.studentId}`,
      studentId: g.studentId,
      sectionId,
      date: g.date,
      status,
      note: null,
      recordedByTeacherId: teacherId,
      academicYearId: g.academicYearId,
    });
  }

  if (DRY) {
    const byStatus = rows.reduce((acc, r) => { acc[r.status] = (acc[r.status] ?? 0) + 1; return acc; }, {});
    console.log(`DRY RUN — would create ${rows.length} rows: ${JSON.stringify(byStatus)}`);
    console.log(`would skip: ${skippedNoSection} (no current section)`);
    return;
  }

  for (const row of rows) {
    const existing = await db.dailyAttendance.findUnique({ where: { id: row.id } });
    if (existing) { skippedExisting++; continue; }
    await db.dailyAttendance.create({ data: row });
    created++;
  }

  const finalCount = await db.dailyAttendance.count();
  const byStatus = await db.dailyAttendance.groupBy({ by: ["status"], _count: true });
  console.log(`\ncreated: ${created} · skipped (already existed): ${skippedExisting} · skipped (no section): ${skippedNoSection}`);
  console.log(`DailyAttendance rows now: ${finalCount} · by status: ${byStatus.map((b) => `${b.status}=${b._count}`).join(" ")}`);
}

function mostCommon(arr) {
  if (arr.length === 0) return null;
  const counts = new Map();
  for (const v of arr) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
