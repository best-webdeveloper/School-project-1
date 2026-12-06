import { db } from "@/lib/db";
import { requireRole, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId, pct } from "@/lib/compute";

/**
 * Year-end promotion — READ-ONLY dry run.
 * Shows exactly what the rollover would do: student movements per grade,
 * new sections that must be created, carried-over assignments/timetable,
 * graduating class, and readiness blockers.
 */
export const GET = route(async () => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");

  const yearId = await currentYearId();
  const [currentYear] = await db.academicYear.findMany({ where: { id: yearId } });
  if (!currentYear) throw new ApiError(500, "No current academic year found");

  // next year id: "2026/27" → "2027/28"
  const [a, b] = yearId.split("/").map(Number);
  const nextYearId = `${a + 1}/${b + 1}`;
  const existing = await db.academicYear.findUnique({ where: { id: nextYearId } });
  if (existing) throw new ApiError(409, `Academic year ${nextYearId} already exists — promotion can only run once per year.`);

  const grades = await db.grade.findMany({ orderBy: { level: "asc" } });
  const sections = await db.section.findMany({ orderBy: { id: "asc" } });
  const enrollments = await db.studentEnrollment.findMany({
    where: { isCurrent: true },
    include: { student: { select: { id: true, fullName: true, status: true } } },
  });

  // ---- per-grade movement map ----
  const movements: {
    fromGrade: string; fromLevel: number; toGrade: string | null; toLevel: number | null;
    studentCount: number; sections: { from: string; to: string | null; isNew: boolean; roster: number }[];
    newSections: { id: string; room: string; fromSection: string; classTeacherCarried: boolean }[];
  }[] = [];

  for (const g of grades) {
    const next = grades.find((x) => x.level === g.level + 1) ?? null;
    const fromSections = sections.filter((s) => s.gradeId === g.id);
    const sectionMap: { from: string; to: string | null; isNew: boolean; roster: number }[] = [];
    const newSections: { id: string; room: string; fromSection: string; classTeacherCarried: boolean }[] = [];

    for (const s of fromSections) {
      const roster = enrollments.filter((e) => e.sectionId === s.id).length;
      if (!next) {
        // graduating grade — no target
        sectionMap.push({ from: s.id, to: null, isNew: false, roster });
        continue;
      }
      const targetId = `${next.id}${s.name}`;
      const targetExists = sections.some((x) => x.id === targetId);
      if (targetExists) {
        sectionMap.push({ from: s.id, to: targetId, isNew: false, roster });
      } else {
        // a new section must be created in the next grade (same letter)
        newSections.push({ id: targetId, room: s.room ?? "TBD", fromSection: s.id, classTeacherCarried: !!s.classTeacherId });
        sectionMap.push({ from: s.id, to: targetId, isNew: true, roster });
      }
    }
    movements.push({
      fromGrade: g.id,
      fromLevel: g.level,
      toGrade: next?.id ?? null,
      toLevel: next?.level ?? null,
      studentCount: enrollments.filter((e) => e.gradeId === g.id).length,
      sections: sectionMap,
      newSections,
    });
  }

  // ---- graduating class honour roll (bulk averages) ----
  const topGrad = await computeSectionAverages(
    sections.filter((s) => s.gradeId === "12").map((s) => s.id),
    yearId,
  );
  const ranked = topGrad
    .filter((x) => x.average !== null)
    .sort((x, y) => (y.average ?? 0) - (x.average ?? 0));
  const graduates = {
    count: enrollments.filter((e) => e.gradeId === "12").length,
    withDistinction: ranked.filter((x) => (x.average ?? 0) >= 85).length,
    top: ranked.slice(0, 5).map((x) => ({
      id: x.studentId,
      fullName: enrollments.find((e) => e.studentId === x.studentId)?.student.fullName ?? x.studentId,
      average: x.average,
      sectionId: x.sectionId,
    })),
  };

  // ---- carried-over structure ----
  const assignments = await db.subjectAssignment.findMany({ where: { academicYearId: yearId } });
  const slots = await db.timetableSlot.findMany({ where: { subjectAssignment: { academicYearId: yearId } } });
  const teacherCount = new Set(assignments.map((x) => x.teacherId)).size;

  // ---- readiness blockers ----
  const unpublishedCount = await db.assessment.count({ where: { status: { in: ["DRAFT", "REVIEW"] } } });
  const unpublished = await db.assessment.findMany({
    where: { status: { in: ["DRAFT", "REVIEW"] } },
    include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true } }, teacher: true } } },
    orderBy: { date: "desc" },
    take: 24,
  });
  const pendingRequests = await db.request.count({ where: { status: { in: ["PENDING", "UNDER_REVIEW"] } } });

  return ok({
    currentYear: { id: yearId, name: currentYear.name, endDate: currentYear.endDate.toISOString() },
    nextYear: { id: nextYearId, name: `${nextYearId} Academic Year` },
    movements,
    graduates,
    carried: { assignments: assignments.length, timetableSlots: slots.length, teachers: teacherCount },
    blockers: {
      unpublishedCount,
      unpublishedAssessments: unpublished.map((x) => ({
        id: x.id,
        name: x.name,
        status: x.status,
        teacher: x.subjectAssignment.teacher?.fullName ?? "unassigned",
        sectionLabel: `Grade ${x.subjectAssignment.section.grade.level}${x.subjectAssignment.section.name}`,
        subject: x.subjectAssignment.subject.name,
        date: x.date,
      })),
      pendingRequests,
    },
    totals: {
      promoting: enrollments.filter((e) => e.gradeId !== "12").length,
      graduating: graduates.count,
      newSections: movements.flatMap((m) => m.newSections).map((s) => s.id),
    },
    executedAt: null,
  });
});

/** Bulk per-student averages for one year across the given sections. */
async function computeSectionAverages(sectionIds: string[], yearId: string) {
  if (!sectionIds.length) return [] as { studentId: string; sectionId: string; average: number | null }[];
  const assignments = await db.subjectAssignment.findMany({
    where: { sectionId: { in: sectionIds }, academicYearId: yearId },
    select: { id: true, subjectId: true, sectionId: true },
  });
  if (!assignments.length) return [];
  const results = await db.result.findMany({
    where: { assessment: { status: "PUBLISHED", subjectAssignmentId: { in: assignments.map((a) => a.id) } } },
    select: { studentId: true, score: true, assessment: { select: { maxScore: true, subjectAssignmentId: true } } },
  });
  // per-student totals
  const perStudent = new Map<string, { sum: number; max: number }>();
  for (const r of results) {
    const cur = perStudent.get(r.studentId) ?? { sum: 0, max: 0 };
    cur.sum += r.score;
    cur.max += r.assessment.maxScore;
    perStudent.set(r.studentId, cur);
  }
  const sectionOf = new Map(assignments.map((a) => [a.id, a.sectionId]));
  const sectionByStudent = new Map<string, string>();
  for (const a of assignments) sectionByStudent.set(a.id, a.sectionId);
  // map student → one of the sections (they only study in one section)
  const enrollments = await db.studentEnrollment.findMany({
    where: { sectionId: { in: sectionIds }, isCurrent: true },
    select: { studentId: true, sectionId: true },
  });
  const studentSection = new Map(enrollments.map((e) => [e.studentId, e.sectionId]));
  return [...perStudent.entries()].map(([studentId, t]) => ({
    studentId,
    sectionId: studentSection.get(studentId) ?? sectionOf.get(results[0].assessment.subjectAssignmentId) ?? sectionIds[0],
    average: t.max > 0 ? pct(t.sum, t.max) : null,
  }));
}
