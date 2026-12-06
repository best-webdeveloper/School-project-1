import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit } from "@/lib/compute";

/**
 * TEACHER PUBLISHING PERMISSIONS (director console).
 * PATCH { teacherId, canPostGallery?: boolean, canPostNews?: boolean }
 * Takes effect immediately — no separate save step. Audited.
 * Directors/admins can always post regardless of these flags.
 */
export const PATCH = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const body = await readJson<{ teacherId: string; canPostGallery?: boolean; canPostNews?: boolean }>(req);
  if (!body.teacherId) throw new ApiError(400, "teacherId is required");
  if (body.canPostGallery === undefined && body.canPostNews === undefined) {
    throw new ApiError(400, "Nothing to change");
  }

  const teacher = await db.teacher.findUnique({ where: { id: body.teacherId } });
  if (!teacher) throw new ApiError(404, "Teacher not found");

  const data: { canPostGallery?: boolean; canPostNews?: boolean } = {};
  if (body.canPostGallery !== undefined) data.canPostGallery = body.canPostGallery;
  if (body.canPostNews !== undefined) data.canPostNews = body.canPostNews;

  const updated = await db.teacher.update({ where: { id: teacher.id }, data });

  const changes: string[] = [];
  if (body.canPostGallery !== undefined && body.canPostGallery !== teacher.canPostGallery) {
    changes.push(`gallery ${body.canPostGallery ? "granted" : "revoked"}`);
  }
  if (body.canPostNews !== undefined && body.canPostNews !== teacher.canPostNews) {
    changes.push(`news ${body.canPostNews ? "granted" : "revoked"}`);
  }
  if (changes.length) {
    await audit(
      user.id,
      "TEACHER_PERMISSIONS",
      "Teacher",
      teacher.id,
      `${teacher.fullName}: ${changes.join(", ")}`,
    );
  }

  return ok({
    teacherId: teacher.id,
    canPostGallery: updated.canPostGallery,
    canPostNews: updated.canPostNews,
  });
});
