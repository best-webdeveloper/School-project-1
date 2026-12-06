import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId, pct } from "@/lib/compute";

export const GET = route(async () => {
  const user = await requireUser();
  const allowed = ["STUDENT", "TEACHER", "CLASS_TEACHER", "ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR"];
  if (!allowed.includes(user.role)) return ok({ academicYear: "", updatedAt: new Date().toISOString(), rows: [] });

  const yearId = await currentYearId();
  const enrollments = await db.studentEnrollment.findMany({
    where: { academicYearId: yearId, isCurrent: true, student: { status: "ACTIVE" } },
    include: {
      student: { select: { id: true, fullName: true, user: { select: { avatarColor: true } } } },
      section: { include: { grade: true } },
    },
    orderBy: { rollNumber: "asc" },
  });

  const assignmentIds = (await db.subjectAssignment.findMany({ where: { academicYearId: yearId }, select: { id: true } })).map((x) => x.id);
  const results = assignmentIds.length
    ? await db.result.findMany({
        where: { assessment: { subjectAssignmentId: { in: assignmentIds }, status: "PUBLISHED" } },
        select: { studentId: true, score: true, assessment: { select: { maxScore: true } } },
      })
    : [];

  const totals = new Map<string, { score: number; max: number }>();
  for (const r of results) {
    const cur = totals.get(r.studentId) ?? { score: 0, max: 0 };
    cur.score += r.score;
    cur.max += r.assessment.maxScore;
    totals.set(r.studentId, cur);
  }

  const rows = enrollments.map((e) => {
    const total = totals.get(e.studentId);
    return {
      studentId: e.studentId,
      fullName: e.student.fullName,
      sectionLabel: `Grade ${e.section.grade.level}${e.section.name}`,
      average: total ? Math.round(pct(total.score, total.max) * 10) / 10 : null,
      avatarColor: e.student.user?.avatarColor ?? null,
    };
  });

  rows.sort((a, b) => {
    const av = a.average ?? -1;
    const bv = b.average ?? -1;
    if (bv !== av) return bv - av;
    return a.fullName.localeCompare(b.fullName);
  });

  return ok({
    academicYear: yearId,
    updatedAt: new Date().toISOString(),
    rows: rows.slice(0, 50).map((r, i) => ({ ...r, rank: i + 1 })),
  });
});
