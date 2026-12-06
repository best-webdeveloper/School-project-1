import { db } from "@/lib/db";
import { requireUser, ApiError, readJson } from "@/lib/api";
import { ok, route } from "@/lib/api";

export const GET = route(async () => {
  const user = await requireUser();
  if (!user.student) throw new ApiError(403, "Student access only");
  const requests = await db.request.findMany({
    where: { studentId: user.student.id },
    include: { handledBy: { select: { fullName: true, title: true } } },
    orderBy: { createdAt: "desc" },
  });
  return ok({ requests });
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  if (!user.student) throw new ApiError(403, "Student access only");
  const body = await readJson<{ type: string; subjectId?: string; absenceDate?: string; body: string }>(req);
  if (!body.body?.trim()) throw new ApiError(400, "A message is required");
  const request = await db.request.create({
    data: {
      studentId: user.student.id,
      type: body.type ?? "OTHER",
      subjectId: body.subjectId ?? null,
      absenceDate: body.absenceDate ? new Date(body.absenceDate) : null,
      body: body.body.trim(),
    },
  });
  return ok({ request });
});
