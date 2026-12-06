import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { studentSubjectAverages } from "@/lib/compute";

export const GET = route(async () => {
  const user = await requireUser();
  if (!user.student) throw new ApiError(403, "Student access only");
  const subjects = await studentSubjectAverages(user.student.id);
  const resources = await db.resource.findMany({
    where: { subjectAssignment: { sectionId: user.student.sectionId } },
    include: { subjectAssignment: { include: { subject: true } } },
    orderBy: { createdAt: "desc" },
  });
  return ok({ subjects, resources });
});
