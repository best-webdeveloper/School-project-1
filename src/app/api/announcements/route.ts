import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";
import { ok, route } from "@/lib/api";

export const GET = route(async () => {
  const user = await requireUser();
  const my = user.student
    ? { gradeId: user.student.gradeId, sectionId: user.student.sectionId }
    : null;
  const announcements = await db.announcement.findMany({
    where: my ? { OR: [{ audience: "ALL" }, { gradeId: my.gradeId }, { sectionId: my.sectionId }, { audience: "STAFF" }] } : {},
    include: { author: { select: { displayName: true } } },
    orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
  });
  return ok({ announcements });
});
