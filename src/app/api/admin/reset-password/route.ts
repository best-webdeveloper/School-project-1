import { randomInt } from "crypto";
import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit, notify } from "@/lib/compute";
import { hashPassword } from "@/lib/auth";

/**
 * DIRECTOR-ISSUED PASSWORD RESET — for STUDENT and TEACHER accounts only.
 * POST { userId } → generates a fresh one-time password, sets it, and
 * returns it exactly once. Student/teacher accounts keep director-issued
 * credentials permanently (they cannot change their own password), so
 * mustResetPassword stays false — the new password simply works.
 * Reuses the intake credential pattern (css-xxxxxx).
 */
function issuePassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let pw = "css-";
  for (let i = 0; i < 6; i++) pw += alphabet[randomInt(alphabet.length)];
  return pw;
}

export const POST = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const body = await readJson<{ userId: string }>(req);
  if (!body.userId) throw new ApiError(400, "userId is required");

  const target = await db.user.findUnique({ where: { id: body.userId } });
  if (!target) throw new ApiError(404, "Account not found");
  if (target.role !== "STUDENT" && target.role !== "TEACHER" && target.role !== "CLASS_TEACHER") {
    throw new ApiError(400, "Password resets are issued for student and teacher accounts");
  }

  const password = issuePassword();
  await db.user.update({
    where: { id: target.id },
    data: { passwordHash: hashPassword(password), mustResetPassword: false },
  });

  // invalidate existing sessions — the old password stops working everywhere
  await db.session.deleteMany({ where: { userId: target.id } });

  await audit(
    user.id,
    "PASSWORD_ADMIN_RESET",
    "User",
    target.id,
    `Director-issued password reset for ${target.displayName} (${target.role})`,
  );
  await notify(
    target.id,
    "SYSTEM",
    "Your password was reset",
    "The front office issued you a new password. Ask them for it the next time you sign in.",
    "settings",
  );

  return ok({ userId: target.id, displayName: target.displayName, email: target.email, password });
});
