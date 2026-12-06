import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";
import { audit } from "@/lib/compute";

type Ctx = { params: Promise<{ id: string }> };

/** Roll-number governance: change with same-section collision detection + audit. */
export const PUT = route<Ctx>(async (req, ctx) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN");
  const { id } = await ctx.params;
  const body = await readJson<{ rollNumber: number; reason?: string }>(req);
  const roll = Number(body.rollNumber);
  if (!Number.isInteger(roll) || roll < 1 || roll > 999) throw new ApiError(400, "Roll number must be a positive whole number");

  const enrollment = await db.studentEnrollment.findFirst({ where: { studentId: id, isCurrent: true }, include: { student: true, section: true } });
  if (!enrollment) throw new ApiError(404, "No current enrollment");

  // collision detection within the same section
  const collision = await db.studentEnrollment.findFirst({ where: { sectionId: enrollment.sectionId, isCurrent: true, rollNumber: roll, studentId: { not: id } }, include: { student: true } });
  if (collision) {
    throw new ApiError(409, `Roll No. ${String(roll).padStart(2, "0")} is already taken by ${collision.student.fullName} in ${enrollment.sectionId}`);
  }

  const previous = enrollment.rollNumber;
  await db.studentEnrollment.update({ where: { id: enrollment.id }, data: { rollNumber: roll } });
  await audit(user.id, "ROLL_NUMBER_CHANGE", "Student", id, `Roll number ${previous} → ${roll} in ${enrollment.sectionId}${body.reason ? ` — ${body.reason}` : ""}`);
  return ok({ updated: true, previous, roll });
});

/** Grade advancement — explicit, guided; prior year preserved. */
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN");
  const { id } = await ctx.params;
  const body = await readJson<{ action: "promote"; gradeId: string; sectionId: string; rollNumber?: number }>(req);
  if (body.action !== "promote") throw new ApiError(400, "Unsupported action");
  const enrollment = await db.studentEnrollment.findFirst({ where: { studentId: id, isCurrent: true } });
  if (!enrollment) throw new ApiError(404, "No current enrollment");
  const section = await db.section.findUnique({ where: { id: body.sectionId }, include: { grade: true } });
  if (!section) throw new ApiError(404, "Target section not found");

  // freeze current year snapshot
  const snapshot = { promotedOn: new Date().toISOString() };
  await db.studentEnrollment.update({ where: { id: enrollment.id }, data: { isCurrent: false, archivedJson: JSON.stringify(snapshot) } });
  const roll = body.rollNumber ?? 1;
  await db.studentEnrollment.create({
    data: { id: `EN-${id}-ADV`, studentId: id, academicYearId: await currentYearId(), gradeId: section.gradeId, sectionId: section.id, rollNumber: roll, isCurrent: true },
  });
  await audit(user.id, "GRADE_ADVANCEMENT", "Student", id, `Advanced to ${section.id} (roll ${roll}) — prior year preserved in history`);
  return ok({ promoted: true });
});
