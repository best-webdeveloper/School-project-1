import { db } from "@/lib/db";
import { requireRole, ok, route, ApiError } from "@/lib/api";
import { currentYearId } from "@/lib/compute";

/**
 * GET /api/admin/analytics/cell?gradeId=…&subjectId=… — the drill-down behind
 * one heatmap cell: everything the office needs to understand a grade × subject.
 *  · the cell itself (average, result count)
 *  · per-section comparison within the grade
 *  · 10-band distribution of result percentages
 *  · top 5 performers + 5 students needing support (deep-linkable)
 *  · the published assessments behind the numbers + who teaches them
 * Admins only.
 */
export const GET = route(async (req: Request) => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const url = new URL(req.url);
  const gradeId = url.searchParams.get("gradeId");
  const subjectId = url.searchParams.get("subjectId");
  if (!gradeId || !subjectId) throw new ApiError(400, "gradeId and subjectId are required");

  const yearId = await currentYearId();
  const [grade, subject] = await Promise.all([
    db.grade.findUnique({ where: { id: gradeId } }),
    db.subject.findUnique({ where: { id: subjectId } }),
  ]);
  if (!grade || !subject) throw new ApiError(404, "Unknown grade or subject");

  // every published result of this grade × subject, current year
  const rows = await db.result.findMany({
    where: {
      assessment: {
        status: "PUBLISHED",
        subjectAssignment: { academicYearId: yearId, gradeId, subjectId },
      },
    },
    select: {
      score: true,
      student: {
        select: {
          id: true, fullName: true,
          user: { select: { avatarColor: true } },
          enrollments: { where: { isCurrent: true }, select: { section: { select: { name: true } } } },
        },
      },
      assessment: {
        select: {
          id: true, name: true, type: true, maxScore: true, createdAt: true,
          subjectAssignment: { select: { section: { select: { name: true } }, teacher: { select: { fullName: true } } } },
        },
      },
    },
  });

  // ---- the cell ----
  let sum = 0;
  const pcts = rows.map((r) => (r.score / Math.max(r.assessment.maxScore, 1)) * 100);
  for (const p of pcts) sum += p;
  const avg = rows.length ? Math.round((sum / rows.length) * 10) / 10 : null;

  // ---- per-section comparison ----
  const sectionMap = new Map<string, { sum: number; count: number }>();
  for (const r of rows) {
    const sec = r.assessment.subjectAssignment.section.name;
    const rec = sectionMap.get(sec) ?? { sum: 0, count: 0 };
    rec.sum += (r.score / Math.max(r.assessment.maxScore, 1)) * 100;
    rec.count++;
    sectionMap.set(sec, rec);
  }
  const sections = [...sectionMap.entries()]
    .map(([name, v]) => ({ name, label: `Grade ${grade.level}${name}`, average: Math.round((v.sum / v.count) * 10) / 10, results: v.count }))
    .sort((a, b) => b.average - a.average);

  // ---- 10-band distribution (0–9 … 90–100) ----
  const bands = Array.from({ length: 10 }, (_, i) => ({ from: i * 10, to: i === 9 ? 100 : i * 10 + 9, count: 0 }));
  for (const p of pcts) {
    const idx = Math.min(Math.floor(p / 10), 9);
    bands[idx].count++;
  }

  // ---- per-student averages (this subject) ----
  const studentMap = new Map<string, { sum: number; count: number; name: string; avatarColor: string | null; section: string }>();
  for (const r of rows) {
    const p = (r.score / Math.max(r.assessment.maxScore, 1)) * 100;
    const st = studentMap.get(r.student.id) ?? {
      sum: 0, count: 0, name: r.student.fullName,
      avatarColor: r.student.user?.avatarColor ?? null,
      section: `Grade ${grade.level}${r.student.enrollments[0]?.section.name ?? ""}`,
    };
    st.sum += p; st.count++;
    studentMap.set(r.student.id, st);
  }
  const ranked = [...studentMap.entries()]
    .map(([id, v]) => ({ id, name: v.name, section: v.section, avatarColor: v.avatarColor, average: Math.round((v.sum / v.count) * 10) / 10, results: v.count }))
    .sort((a, b) => b.average - a.average);
  const top = ranked.slice(0, 5);
  const support = ranked.length > 8 ? ranked.slice(-5).reverse() : ranked.slice(5);

  // ---- the assessments behind the cell + who teaches it ----
  const assessmentMap = new Map<string, { name: string; type: string; maxScore: number; sum: number; count: number; createdAt: Date; teacher: string; section: string }>();
  const teacherSet = new Set<string>();
  for (const r of rows) {
    const a = r.assessment;
    teacherSet.add(a.subjectAssignment.teacher.fullName);
    const rec = assessmentMap.get(a.id) ?? {
      name: a.name, type: a.type, maxScore: a.maxScore, sum: 0, count: 0,
      createdAt: a.createdAt, teacher: a.subjectAssignment.teacher.fullName,
      section: `Grade ${grade.level}${a.subjectAssignment.section.name}`,
    };
    rec.sum += (r.score / Math.max(a.maxScore, 1)) * 100;
    rec.count++;
    assessmentMap.set(a.id, rec);
  }
  const assessments = [...assessmentMap.values()]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 6)
    .map((a) => ({ name: a.name, type: a.type, maxScore: a.maxScore, average: Math.round((a.sum / a.count) * 10) / 10, count: a.count, section: a.section, teacher: a.teacher }));

  return ok({
    grade: { id: grade.id, level: grade.level, stream: grade.stream },
    subject: { id: subject.id, name: subject.name, code: subject.code, color: subject.color },
    cell: { average: avg, results: rows.length },
    sections, bands, top, support, assessments,
    teachers: [...teacherSet],
  });
});
