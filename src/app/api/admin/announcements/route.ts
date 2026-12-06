import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";
import { notifyMany, audit } from "@/lib/compute";

export const POST = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN");
  const body = await readJson<{ title: string; body: string; category: string; audience: string; gradeId?: string; sectionId?: string; pinned?: boolean }>(req);
  if (!body.title?.trim() || !body.body?.trim()) throw new ApiError(400, "Title and body are required");
  const announcement = await db.announcement.create({
    data: {
      title: body.title.trim(),
      body: body.body.trim(),
      category: body.category ?? "GENERAL",
      audience: body.audience ?? "ALL",
      gradeId: body.gradeId ?? null,
      sectionId: body.sectionId ?? null,
      pinned: body.pinned ?? false,
      authorId: user.id,
      academicYearId: await currentYearId(),
    },
  });
  // auto-notify the audience
  let userIds: string[] = [];
  if (body.audience === "ALL" || body.audience === "STAFF") {
    const users = await db.user.findMany({ where: { role: body.audience === "STAFF" ? { in: ["TEACHER", "CLASS_TEACHER", "ACADEMIC_ADMIN", "SUPER_ADMIN"] } : undefined }, select: { id: true } });
    userIds = users.map((u) => u.id);
  } else if (body.audience === "GRADE" && body.gradeId) {
    const students = await db.studentEnrollment.findMany({ where: { gradeId: body.gradeId, isCurrent: true }, include: { student: { select: { userId: true } } } });
    userIds = students.map((s) => s.student.userId).filter((x): x is string => !!x);
  } else if (body.audience === "SECTION" && body.sectionId) {
    const students = await db.studentEnrollment.findMany({ where: { sectionId: body.sectionId, isCurrent: true }, include: { student: { select: { userId: true } } } });
    userIds = students.map((s) => s.student.userId).filter((x): x is string => !!x);
  }
  if (userIds.length) {
    await notifyMany(userIds, "ANNOUNCEMENT", announcement.title, announcement.body.slice(0, 140), "announcements");
  }
  await audit(user.id, "ANNOUNCEMENT_PUBLISH", "Announcement", announcement.id, `Published '${announcement.title}' to ${body.audience}${body.sectionId ? ` (${body.sectionId})` : ""}`);
  return ok({ announcement });
});
