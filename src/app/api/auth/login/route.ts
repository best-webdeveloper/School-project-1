import { db } from "@/lib/db";
import { verifyPassword, createSession, rateLimit } from "@/lib/auth";
import { ok, fail, readJson, route, ApiError } from "@/lib/api";

export const POST = route(async (req: Request) => {
  const body = await readJson<{ email?: string; password?: string; name?: string; code?: string; role?: "STUDENT" | "TEACHER" }>(req);
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const name = (body.name ?? "").trim().toLowerCase();
  const code = (body.code ?? "").trim().toUpperCase();
  if ((!email || !password) && (!name || !code)) throw new ApiError(400, "Enter your school name + code, or staff email + password");

  const ip = req.headers.get("x-forwarded-for") ?? "local";
  if (!rateLimit(`login:${ip}`, 12, 60_000)) throw new ApiError(429, "Too many attempts — try again in a minute");

  let user = email ? await db.user.findUnique({ where: { email } }) : null;
  if (name && code) {
    const candidate = await db.user.findUnique({ where: { accessCode: code }, include: { student: true, teacher: true } });
    const matchesRole = !body.role || candidate?.role === body.role || (body.role === "TEACHER" && candidate?.role === "CLASS_TEACHER");
    const candidateName = candidate?.student?.fullName ?? candidate?.teacher?.fullName ?? candidate?.displayName ?? "";
    if (candidate && matchesRole && candidateName.trim().toLowerCase() === name) user = candidate;
    else user = null;
  }
  if (!user || (name && code ? false : !verifyPassword(password, user.passwordHash))) {
    throw new ApiError(401, "Incorrect school name/code or staff credentials");
  }
  const token = await createSession(user.id);
  // The token mirrors the httpOnly cookie for cookie-blocked contexts
  // (cross-site iframe previews) — the client repeats it in the
  // x-session-token header on every API call.
  return ok({
    user: { id: user.id, email: user.email, role: user.role, displayName: user.displayName },
    mustResetPassword: user.mustResetPassword,
    token,
  });
});
