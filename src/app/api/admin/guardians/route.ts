import { db } from "@/lib/db";
import { requireRole } from "@/lib/api";
import { ok, route } from "@/lib/api";

/**
 * Guardian portal accounts — the admin's picker for family links.
 * Lists every GUARDIAN-role user with their current link count and a
 * preview of the children already connected, searchable by name/email.
 * Powers the "link a family portal account" flow in the student workspace.
 */
export const GET = route(async (req: Request) => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();

  const users = await db.user.findMany({
    where: {
      role: "GUARDIAN",
      ...(q ? { OR: [{ displayName: { contains: q } }, { email: { contains: q } }] } : {}),
    },
    select: {
      id: true,
      displayName: true,
      email: true,
      avatarColor: true,
      guardianOf: {
        select: { id: true, relation: true, student: { select: { id: true, fullName: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { displayName: "asc" },
    take: 20,
  });

  const accounts = users.map((u) => ({
    id: u.id,
    name: u.displayName,
    email: u.email,
    avatarColor: u.avatarColor,
    links: u.guardianOf.map((l) => ({ id: l.id, studentId: l.student.id, studentName: l.student.fullName, relation: l.relation })),
    linkCount: u.guardianOf.length,
  }));

  return ok({
    accounts,
    total: await db.user.count({ where: { role: "GUARDIAN" } }),
  });
});
