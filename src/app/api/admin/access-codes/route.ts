import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId, audit } from "@/lib/compute";

function makeCode() {
  const raw = randomBytes(8).toString("base64url").replace(/[-_]/g, "").toUpperCase();
  return raw.slice(0, 8);
}

export const POST = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const body = await readJson<{ role: "STUDENT" | "TEACHER"; ids?: string[]; rotate?: boolean }>(req);
  const role = body.role;
  if (!["STUDENT", "TEACHER"].includes(role)) throw new ApiError(400, "role must be STUDENT or TEACHER");
  const yearId = await currentYearId();

  if (role === "STUDENT") {
    const students = await db.student.findMany({
      where: { status: "ACTIVE", ...(body.ids?.length ? { id: { in: body.ids } } : {}), user: { isNot: null } },
      include: { user: true, enrollments: { where: { isCurrent: true }, include: { section: { include: { grade: true } } } } },
      orderBy: { fullName: "asc" },
    });
    const issued: { id: string; name: string; code: string; section: string }[] = [];
    for (const s of students) {
      if (!s.user) continue;
      const code = s.user.accessCode && !body.rotate ? s.user.accessCode : makeCode();
      await db.user.update({ where: { id: s.user.id }, data: { accessCode: code, accessCodeYearId: yearId } });
      issued.push({ id: s.id, name: s.fullName, code, section: s.enrollments[0] ? `Grade ${s.enrollments[0].section.grade.level}${s.enrollments[0].section.name}` : "—" });
    }
    await audit(user.id, "ACCESS_CODES_ISSUE", "User", user.id, `Issued ${issued.length} student access codes for ${yearId}`);
    return ok({ yearId, role, issued });
  }

  const teachers = await db.teacher.findMany({ where: { ...(body.ids?.length ? { id: { in: body.ids } } : {}), user: { isNot: null } }, include: { user: true, classTeacherOf: { include: { grade: true } } }, orderBy: { fullName: "asc" } });
  const issued: { id: string; name: string; code: string; homerooms: string[] }[] = [];
  for (const t of teachers) {
    if (!t.user) continue;
    const code = t.user.accessCode && !body.rotate ? t.user.accessCode : makeCode();
    await db.user.update({ where: { id: t.user.id }, data: { accessCode: code, accessCodeYearId: yearId } });
    issued.push({ id: t.id, name: t.fullName, code, homerooms: t.classTeacherOf.map((s) => `Grade ${s.grade.level}${s.name}`) });
  }
  await audit(user.id, "ACCESS_CODES_ISSUE", "User", user.id, `Issued ${issued.length} teacher access codes for ${yearId}`);
  return ok({ yearId, role, issued });
});
