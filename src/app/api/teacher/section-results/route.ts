import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId, currentTermId } from "@/lib/compute";

/**
 * SECTION RESULTS — the homeroom teacher's class matrix.
 * Returns their OWN section only (scoped by Section.classTeacherId,
 * exactly like /api/teacher/outreach): students as rows in roll order,
 * every subject the section takes as columns, per-cell averages
 * (published results for the selected term), per-student overall average,
 * per-subject class average, and each subject's Finish Semester status.
 * Teachers without a homeroom get an empty payload (friendly empty state).
 */
export const GET = route(async (req: Request) => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");

  const teacher = await db.teacher.findUnique({ where: { userId: user.id } });
  if (!teacher) throw new ApiError(404, "No teacher profile");

  const url = new URL(req.url);
  const requestedTermId = url.searchParams.get("termId");
  const termId = requestedTermId ?? (await currentTermId());
  const yearId = await currentYearId();

  const [section] = await db.section.findMany({
    where: { classTeacherId: teacher.id },
    include: { grade: true },
  });
  if (!section) {
    return ok({ section: null, subjects: [], students: [], termId });
  }

  // subjects this section takes in the current year
  const assignments = await db.subjectAssignment.findMany({
    where: { sectionId: section.id, academicYearId: yearId },
    include: {
      subject: true,
      teacher: { select: { id: true, fullName: true, title: true } },
      termCompletions: { where: { termId }, include: { teacher: { select: { fullName: true } } } },
    },
    orderBy: { subject: { name: "asc" } },
  });
  const assignmentIds = assignments.map((a) => a.id);

  // published results for this term, this section's assignments
  const resultRows = assignmentIds.length
    ? await db.result.findMany({
        where: {
          assessment: {
            status: "PUBLISHED",
            termId,
            subjectAssignmentId: { in: assignmentIds },
          },
        },
        select: {
          studentId: true,
          score: true,
          assessment: { select: { maxScore: true, subjectAssignmentId: true } },
        },
      })
    : [];

  // group: student -> subject -> {sumPct, count}
  const cell = new Map<string, Map<string, { sum: number; count: number }>>();
  for (const r of resultRows) {
    const pct = (r.score / Math.max(r.assessment.maxScore, 1)) * 100;
    const bySubj = cell.get(r.studentId) ?? new Map();
    const rec = bySubj.get(r.assessment.subjectAssignmentId) ?? { sum: 0, count: 0 };
    rec.sum += pct;
    rec.count++;
    bySubj.set(r.assessment.subjectAssignmentId, rec);
    cell.set(r.studentId, bySubj);
  }

  // roster in roll order
  const enrollments = await db.studentEnrollment.findMany({
    where: { sectionId: section.id, isCurrent: true },
    include: { student: { select: { id: true, fullName: true, status: true, sex: true } } },
    orderBy: { rollNumber: "asc" },
  });

  const students = enrollments
    .filter((e) => e.student.status === "ACTIVE")
    .map((e) => {
      const bySubj = cell.get(e.studentId);
      const scores = assignments.map((a) => {
        const rec = bySubj?.get(a.id);
        return rec && rec.count > 0 ? Math.round((rec.sum / rec.count) * 10) / 10 : null;
      });
      const own = scores.filter((s): s is number => s !== null);
      return {
        id: e.studentId,
        fullName: e.student.fullName,
        rollNumber: e.rollNumber,
        sex: e.student.sex,
        scores, // aligned with subjects[] order
        average: own.length ? Math.round((own.reduce((a, b) => a + b, 0) / own.length) * 10) / 10 : null,
      };
    });

  // per-subject class average
  const subjects = assignments.map((a, i) => {
    const col = students.map((st) => st.scores[i]).filter((s): s is number => s !== null);
    const completion = a.termCompletions[0];
    return {
      assignmentId: a.id,
      subject: {
        id: a.subject.id,
        name: a.subject.name,
        code: a.subject.code,
        color: a.subject.color,
        icon: a.subject.icon,
      },
      teacher: a.teacher ? `${a.teacher.title} ${a.teacher.fullName}` : null,
      classAverage: col.length ? Math.round((col.reduce((x, y) => x + y, 0) / col.length) * 10) / 10 : null,
      finished: Boolean(completion),
      finishedAt: completion?.completedAt?.toISOString() ?? null,
      finishedBy: completion?.teacher?.fullName ?? null,
    };
  });

  return ok({
    section: {
      id: section.id,
      label: `Grade ${section.grade.level}${section.name}`,
      room: section.room,
      studentCount: students.length,
    },
    termId,
    subjects,
    students,
  });
});
