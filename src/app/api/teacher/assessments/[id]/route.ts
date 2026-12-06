import { db } from "@/lib/db";
import { requireUser, ApiError, readJson } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit } from "@/lib/compute";

type Ctx = { params: Promise<{ id: string }> };

/** Result entry view: roster with existing scores for an assessment. */
export const GET = route<Ctx>(async (_req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const assessment = await db.assessment.findUnique({
    where: { id },
    include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true } }, teacher: true } } },
  });
  if (!assessment) throw new ApiError(404, "Assessment not found");
  const allowed = user.teacher && assessment.subjectAssignment.teacherId === user.teacher.id;
  const admin = user.role === "ACADEMIC_ADMIN" || user.role === "SUPER_ADMIN";
  const director = user.role === "DIRECTOR"; // sees everything, edits nothing
  if (!allowed && !admin && !director) throw new ApiError(403, "You are not the teacher of this assessment");

  const roster = await db.studentEnrollment.findMany({
    where: { sectionId: assessment.subjectAssignment.sectionId, isCurrent: true },
    include: { student: { include: { results: { where: { assessmentId: id } } } } },
    orderBy: { rollNumber: "asc" },
  });
  return ok({
    assessment: {
      id: assessment.id,
      name: assessment.name,
      type: assessment.type,
      maxScore: assessment.maxScore,
      date: assessment.date,
      status: assessment.status,
      subject: assessment.subjectAssignment.subject,
      sectionLabel: `Grade ${assessment.subjectAssignment.section.grade.level}${assessment.subjectAssignment.section.name}`,
      teacher: assessment.subjectAssignment.teacher,
    },
    students: roster.map((r) => ({
      studentId: r.studentId,
      rollNumber: r.rollNumber,
      fullName: r.student.fullName,
      score: r.student.results[0]?.score ?? null,
      originalScore: r.student.results[0]?.originalScore ?? null,
      comment: r.student.results[0]?.comment ?? null,
    })),
  });
});

/** Save scores (draft). */
export const PUT = route<Ctx>(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const assessment = await db.assessment.findUnique({
    where: { id },
    include: { subjectAssignment: true },
  });
  if (!assessment) throw new ApiError(404, "Assessment not found");
  const admin = user.role === "ACADEMIC_ADMIN" || user.role === "SUPER_ADMIN";
  if (user.role === "DIRECTOR") throw new ApiError(403, "Directors view results — only teachers and admins can edit them");
  if (!user.teacher && !admin) throw new ApiError(403, "Teachers only");
  if (user.teacher && assessment.subjectAssignment.teacherId !== user.teacher.id && !admin) throw new ApiError(403, "Not your assessment");

  const body = await readJson<{ scores: { studentId: string; score: number | null }[]; status?: string; name?: string }>(req);
  if (assessment.status === "PUBLISHED") throw new ApiError(400, "Published results are locked — use a correction instead");
  // inline rename from the score list (kept draft-safe: ignored once published)
  const newName = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const renamed = newName !== "" && newName !== assessment.name;
  if (renamed) {
    await db.assessment.update({ where: { id }, data: { name: newName } });
  }
  // validation
  for (const s of body.scores ?? []) {
    if (s.score !== null && (s.score < 0 || s.score > assessment.maxScore)) {
      throw new ApiError(400, `Scores must be between 0 and ${assessment.maxScore}`);
    }
  }
  const sectionStudents = await db.studentEnrollment.findMany({ where: { sectionId: assessment.subjectAssignment.sectionId, isCurrent: true }, select: { studentId: true } });
  const valid = new Set(sectionStudents.map((s) => s.studentId));
  for (const s of body.scores ?? []) {
    if (!valid.has(s.studentId)) continue;
    if (s.score === null) {
      await db.result.deleteMany({ where: { assessmentId: id, studentId: s.studentId } });
    } else {
      await db.result.upsert({
        where: { assessmentId_studentId: { assessmentId: id, studentId: s.studentId } },
        create: { assessmentId: id, studentId: s.studentId, score: s.score },
        update: { score: s.score },
      });
    }
  }
  if (body.status === "REVIEW" || body.status === "DRAFT") {
    await db.assessment.update({ where: { id }, data: { status: body.status } });
  }
  await audit(user.id, "RESULT_ENTER", "Assessment", id, `Saved marks for ${renamed ? (body.name ?? "").trim() : assessment.name} (${body.scores?.length ?? 0} entries) — status ${body.status ?? assessment.status}${renamed ? " — renamed" : ""}`);
  return ok({ saved: true });
});
