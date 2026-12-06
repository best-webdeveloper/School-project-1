import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { sectionTimetable, currentYearId, audit } from "@/lib/compute";

/**
 * Timetable builder — the Director's control room.
 * Directors and admins can lay out every section's week; everyone
 * else reads it via the public /api/timetable endpoint.
 */
type SlotBody = { id?: string; assignmentId: string; dayOfWeek: number; startMinutes: number; endMinutes: number; room: string };

export const GET = route(async (req: Request) => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const url = new URL(req.url);
  const sectionId = url.searchParams.get("section")?.trim().toUpperCase();
  if (!sectionId) throw new ApiError(400, "section is required");
  const yearId = await currentYearId();

  const [lessons, assignments, section] = await Promise.all([
    sectionTimetable(sectionId),
    db.subjectAssignment.findMany({
      where: { sectionId, academicYearId: yearId },
      include: { subject: true, teacher: true },
      orderBy: { subject: { name: "asc" } },
    }),
    db.section.findUnique({ where: { id: sectionId }, include: { grade: true } }),
  ]);
  if (!section) throw new ApiError(404, "Class not found");

  return ok({
    section: { id: section.id, label: `Grade ${section.grade.level}${section.name}` },
    lessons,
    assignments: assignments.map((a) => ({
      id: a.id,
      subject: { id: a.subject.id, name: a.subject.name, color: a.subject.color, icon: a.subject.icon },
      teacher: a.teacher ? { fullName: a.teacher.fullName, title: a.teacher.title } : null,
    })),
  });
});

export const POST = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const body = await readJson<SlotBody>(req);
  const { assignmentId, dayOfWeek, startMinutes, endMinutes, room } = body;

  if (!assignmentId) throw new ApiError(400, "Pick a subject");
  if (dayOfWeek < 1 || dayOfWeek > 5) throw new ApiError(400, "Day must be Monday–Friday");
  if (startMinutes >= endMinutes) throw new ApiError(400, "End time must be after start time");
  if (startMinutes < 6 * 60 || endMinutes > 18 * 60) throw new ApiError(400, "Keep lessons between 6:00 AM and 6:00 PM");

  const assignment = await db.subjectAssignment.findUnique({
    where: { id: assignmentId },
    include: { section: { include: { grade: true } }, subject: true },
  });
  if (!assignment) throw new ApiError(404, "Subject assignment not found");

  // overlap guard: same section, same day, overlapping time
  const existing = await db.timetableSlot.findMany({
    where: { subjectAssignment: { sectionId: assignment.sectionId, academicYearId: assignment.academicYearId }, dayOfWeek },
  });
  if (existing.some((s) => startMinutes < s.endMinutes && endMinutes > s.startMinutes)) {
    throw new ApiError(409, "That time overlaps another lesson in this class");
  }

  const slot = await db.timetableSlot.create({
    data: {
      id: `TS-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      subjectAssignmentId: assignmentId,
      dayOfWeek,
      startMinutes,
      endMinutes,
      room: room.trim() || (assignment.section.room ?? ""),
    },
  });
  await audit(user.id, "TIMETABLE_ADD", "TimetableSlot", slot.id, `${assignment.subject.name} · Grade ${assignment.section.grade.level}${assignment.section.name} · day ${dayOfWeek} ${startMinutes}-${endMinutes}`);
  return ok({ slot: { id: slot.id } }, 201);
});

export const PUT = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const body = await readJson<SlotBody>(req);
  if (!body.id) throw new ApiError(400, "Slot id is required");
  const slot = await db.timetableSlot.findUnique({ where: { id: body.id }, include: { subjectAssignment: { include: { section: true } } } });
  if (!slot) throw new ApiError(404, "Lesson not found");

  const dayOfWeek = body.dayOfWeek ?? slot.dayOfWeek;
  const startMinutes = body.startMinutes ?? slot.startMinutes;
  const endMinutes = body.endMinutes ?? slot.endMinutes;
  if (startMinutes >= endMinutes) throw new ApiError(400, "End time must be after start time");

  await db.timetableSlot.update({
    where: { id: body.id },
    data: {
      subjectAssignmentId: body.assignmentId || slot.subjectAssignmentId,
      dayOfWeek,
      startMinutes,
      endMinutes,
      room: body.room?.trim() || slot.room,
    },
  });
  await audit(user.id, "TIMETABLE_EDIT", "TimetableSlot", body.id, `day ${dayOfWeek} ${startMinutes}-${endMinutes}`);
  return ok({ updated: true });
});

export const DELETE = route(async (req: Request) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  if (!id) throw new ApiError(400, "id is required");
  const slot = await db.timetableSlot.findUnique({ where: { id } });
  if (!slot) throw new ApiError(404, "Lesson not found");
  // attendance is a daily register now — a slot can be dropped freely
  // (legacy per-lesson rows, if any, have their slotId set to null)
  await db.timetableSlot.delete({ where: { id } });
  await audit(user.id, "TIMETABLE_DELETE", "TimetableSlot", id, "removed lesson");
  return ok({ deleted: true });
});
