import { db } from "@/lib/db";
import { requireUser, ApiError, readJson } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { notify, audit } from "@/lib/compute";

/** Teacher request queue + respond. */
export const GET = route(async () => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  const requests = await db.request.findMany({
    where: { status: { in: ["PENDING", "UNDER_REVIEW"] } },
    include: { student: { include: { enrollments: { where: { isCurrent: true }, include: { section: true } }, user: { select: { id: true } } } } },
    orderBy: { createdAt: "desc" },
  });
  return ok({ requests });
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  if (!user.teacher) throw new ApiError(403, "Teacher access only");
  const body = await readJson<{ requestId: string; status: string; response: string }>(req);
  const request = await db.request.findUnique({ where: { id: body.requestId }, include: { student: { include: { user: true } } } });
  if (!request) throw new ApiError(404, "Request not found");
  await db.request.update({
    where: { id: body.requestId },
    data: { status: body.status, response: body.response, handledById: user.teacher.id, handledAt: new Date() },
  });
  if (request.student.user) {
    await notify(request.student.user.id, "REQUEST_UPDATE", `Request ${body.status.toLowerCase()}`, body.response.slice(0, 120), "requests");
  }
  await audit(user.id, "REQUEST_UPDATE", "Request", body.requestId, `${body.status}: ${request.type}`);
  return ok({ updated: true });
});
