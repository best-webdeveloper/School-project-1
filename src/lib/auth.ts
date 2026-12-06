import { cookies, headers } from "next/headers";
import { scryptSync, timingSafeEqual, randomBytes } from "crypto";
import { db } from "@/lib/db";

const SESSION_COOKIE = "comboni_session";
const SESSION_DAYS = 7;

/**
 * Fallback session channel for cookie-blocked contexts (e.g. the app is
 * previewed inside a cross-site iframe, where SameSite cookies are never
 * sent). The login screen stores the token client-side and every API call
 * repeats it in this header.
 */
export const SESSION_TOKEN_HEADER = "x-session-token";

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.session.create({ data: { id: token, userId, expiresAt } });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    // SameSite=None + Secure keeps the session alive even when the app is
    // embedded in a cross-site iframe (preview panels). Chromium accepts
    // Secure cookies on localhost, so local development is unaffected.
    sameSite: "none",
    secure: true,
    path: "/",
    expires: expiresAt,
  });
  return token;
}

async function readSessionToken(): Promise<string | null> {
  const jar = await cookies();
  const fromCookie = jar.get(SESSION_COOKIE)?.value;
  if (fromCookie) return fromCookie;
  const h = await headers();
  return h.get(SESSION_TOKEN_HEADER);
}

export async function destroySession() {
  const token = await readSessionToken();
  if (token) {
    await db.session.deleteMany({ where: { id: token } });
  }
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export type SessionUser = {
  id: string;
  email: string;
  role: "STUDENT" | "TEACHER" | "CLASS_TEACHER" | "ACADEMIC_ADMIN" | "SUPER_ADMIN" | "DIRECTOR" | "GUARDIAN";
  displayName: string;
  avatarColor: string | null;
  mustResetPassword?: boolean;
  student?: {
    id: string;
    fullName: string;
    sectionId: string;
    rollNumber: number;
    gradeId: string;
    photo: string | null;
  } | null;
  teacher?: {
    id: string;
    fullName: string;
    subjectTaught: string;
    canPostGallery: boolean;
    canPostNews: boolean;
    homeroomSectionId: string | null;
  } | null;
  guardian?: {
    children: { id: string; fullName: string; sectionLabel: string }[];
  } | null;
};

export async function getSessionUser(): Promise<SessionUser | null> {
  const token = await readSessionToken();
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { id: token },
    include: {
      user: {
        include: {
          student: {
            include: {
              enrollments: { where: { isCurrent: true }, include: { section: true, grade: true } },
            },
          },
          teacher: { include: { classTeacherOf: { select: { id: true } } } },
          guardianOf: {
            include: {
              student: {
                include: {
                  enrollments: { where: { isCurrent: true }, include: { section: { include: { grade: true } } } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!session || session.expiresAt < new Date()) return null;
  const u = session.user;
  const currentEnrollment = u.student?.enrollments.find((e) => e.isCurrent);
  const children = u.guardianOf.map((g) => {
    const e = g.student.enrollments.find((x) => x.isCurrent);
    return {
      id: g.student.id,
      fullName: g.student.fullName,
      sectionLabel: e ? `Grade ${e.section.grade.level}${e.section.name}` : g.student.id,
    };
  });
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    displayName: u.displayName,
    avatarColor: u.avatarColor,
    mustResetPassword: u.mustResetPassword,
    student: u.student
      ? {
          id: u.student.id,
          fullName: u.student.fullName,
          sectionId: currentEnrollment?.sectionId ?? "",
          rollNumber: currentEnrollment?.rollNumber ?? 0,
          gradeId: currentEnrollment?.gradeId ?? "",
          photo: u.student.photo,
        }
      : null,
    teacher: u.teacher
      ? {
          id: u.teacher.id,
          fullName: u.teacher.fullName,
          subjectTaught: u.teacher.subjectTaught,
          canPostGallery: u.teacher.canPostGallery,
          canPostNews: u.teacher.canPostNews,
          homeroomSectionId: u.teacher.classTeacherOf[0]?.id ?? null,
        }
      : null,
    guardian: u.role === "GUARDIAN" && children.length > 0 ? { children } : null,
  };
}

// ---------- in-memory rate limiter (login) ----------
const attempts = new Map<string, { count: number; resetAt: number }>();
export function rateLimit(key: string, max = 10, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count++;
  return entry.count <= max;
}
