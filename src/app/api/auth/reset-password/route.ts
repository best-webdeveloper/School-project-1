import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { requireUser, ok, fail, readJson, route, ApiError } from "@/lib/api";
import { notify } from "@/lib/compute";

/**
 * POST /api/auth/reset-password — the first-login (and voluntary) password change.
 *  · verifies the current password
 *  · validates the new one (min 8 chars, must differ)
 *  · rehashes + clears mustResetPassword
 *  · invalidates every OTHER session (a leaked one-time password stops working)
 *  · writes an audit row + a notification so the change is on the record
 */
export const POST = route(async (req: Request) => {
  const user = await requireUser();
  // Students and teachers keep their director-issued password permanently —
  // only guardians and admin-tier users manage their own credentials.
  if (user.role === "STUDENT" || user.role === "TEACHER" || user.role === "CLASS_TEACHER") {
    throw new ApiError(403, "Your password is managed by the school front office");
  }
  const body = await readJson<{ currentPassword: string; newPassword: string }>(req);
  const currentPassword = body.currentPassword ?? "";
  const newPassword = body.newPassword ?? "";
  if (!currentPassword || !newPassword) throw new ApiError(400, "Both passwords are required");

  const fresh = await db.user.findUnique({ where: { id: user.id } });
  if (!fresh || !verifyPassword(currentPassword, fresh.passwordHash)) {
    throw new ApiError(401, "Your current password doesn't match");
  }
  if (newPassword.length < 8) throw new ApiError(400, "New password needs at least 8 characters");
  if (newPassword === currentPassword) throw new ApiError(400, "Pick something different from your current password");

  // keep THIS session, drop every other device
  const jar = await cookies();
  const token = jar.get("comboni_session")?.value;
  await db.session.deleteMany({ where: { userId: user.id, NOT: { id: token ?? "none" } } });

  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: hashPassword(newPassword), mustResetPassword: false },
  });

  await Promise.all([
    db.auditLog.create({
      data: {
        userId: user.id,
        action: "PASSWORD_RESET",
        entityType: "user",
        entityId: user.id,
        detail: fresh.mustResetPassword
          ? "First sign-in: one-time password replaced with a personal password"
          : "Password changed from settings",
      },
    }),
    notify(user.id, "SYSTEM", "Your password was changed", "Your school account password was updated. If this wasn't you, tell the front office immediately.", "settings"),
  ]);

  return ok({ done: true });
});
