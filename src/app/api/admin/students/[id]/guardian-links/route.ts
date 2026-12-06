import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit } from "@/lib/compute";

type Ctx = { params: Promise<{ id: string }> };

const RELATIONS = ["Mother", "Father", "Grandmother", "Grandfather", "Aunt", "Uncle", "Elder Brother", "Elder Sister", "Guardian"];

/**
 * Family portal links for one student — the admin side of the guardian
 * portal. Creating a link instantly connects a guardian account to the
 * child's record (porch, report cards, conversations); removing one
 * revokes that view. Both actions are audited and the guardian is
 * notified, so the family always knows who can see what.
 */
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN");
  const { id } = await ctx.params;
  const body = await readJson<{ guardianUserId?: string; relation?: string }>(req);
  if (!body?.guardianUserId) throw new ApiError(400, "Pick a guardian account first");
  const relation = body.relation?.trim() || "Guardian";
  if (!RELATIONS.includes(relation)) throw new ApiError(400, "Unknown relation");

  const [student, guardian] = await Promise.all([
    db.student.findUnique({ where: { id }, select: { id: true, fullName: true } }),
    db.user.findUnique({ where: { id: body.guardianUserId }, select: { id: true, displayName: true, role: true } }),
  ]);
  if (!student) throw new ApiError(404, "Student not found");
  if (!guardian || guardian.role !== "GUARDIAN") throw new ApiError(400, "That account is not a guardian portal account");

  const existing = await db.guardianLink.findUnique({
    where: { guardianUserId_studentId: { guardianUserId: guardian.id, studentId: student.id } },
  });
  if (existing) throw new ApiError(409, `${guardian.displayName} is already linked to ${student.fullName}`);

  const link = await db.guardianLink.create({
    data: { guardianUserId: guardian.id, studentId: student.id, relation },
  });

  await audit(user.id, "GUARDIAN_LINK", "GuardianLink", link.id, `Linked guardian ${guardian.displayName} (${relation}) to ${student.fullName}`);
  await db.notification.create({
    data: {
      userId: guardian.id,
      type: "GUARDIAN_LINK",
      title: "You are now connected",
      body: `The school office linked you to ${student.fullName}'s record as their ${relation.toLowerCase()}. Their report card, attendance and class news are now on your porch.`,
    },
  });

  return ok({ linkId: link.id, relation, guardianName: guardian.displayName, studentName: student.fullName });
});

export const DELETE = route<Ctx>(async (req, ctx) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN");
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const linkId = url.searchParams.get("linkId");
  if (!linkId) throw new ApiError(400, "linkId is required");

  const link = await db.guardianLink.findUnique({
    where: { id: linkId },
    include: {
      student: { select: { id: true, fullName: true } },
      guardianUser: { select: { id: true, displayName: true } },
    },
  });
  if (!link || link.studentId !== id) throw new ApiError(404, "That link does not belong to this student");

  await db.guardianLink.delete({ where: { id: link.id } });

  await audit(user.id, "GUARDIAN_UNLINK", "GuardianLink", link.id, `Unlinked guardian ${link.guardianUser.displayName} from ${link.student.fullName}`);
  await db.notification.create({
    data: {
      userId: link.guardianUser.id,
      type: "GUARDIAN_LINK",
      title: "A family link was removed",
      body: `The school office removed your link to ${link.student.fullName}'s record. If this is unexpected, please contact the school office.`,
    },
  });

  return ok({ removed: true });
});
