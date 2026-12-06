import { db } from "@/lib/db";
import { ok, route, ApiError } from "@/lib/api";
import { sectionTimetable, currentYearId } from "@/lib/compute";

/**
 * PUBLIC timetable directory + lookup.
 * No sign-in needed: `GET /api/timetable` lists every grade & section;
 * `GET /api/timetable?section=11A` returns that section's weekly timetable.
 * This is the "enter your class and section" front-door for the whole school.
 */
export const GET = route(async (req: Request) => {
  const url = new URL(req.url);
  const sectionParam = url.searchParams.get("section");
  const yearId = await currentYearId();

  // ---- directory mode: grades → sections (with slot counts) ----
  if (!sectionParam) {
    const grades = await db.grade.findMany({
      orderBy: { level: "asc" },
      include: {
        sections: {
          orderBy: { name: "asc" },
          include: {
            _count: { select: { enrollments: { where: { isCurrent: true, academicYearId: yearId } } } },
            assignments: { where: { academicYearId: yearId }, select: { id: true, subjectId: true } },
          },
        },
      },
    });
    // count timetable slots per section for the current year
    const slots = await db.timetableSlot.findMany({
      where: { subjectAssignment: { academicYearId: yearId } },
      select: { subjectAssignment: { select: { sectionId: true } } },
    });
    const slotCount = new Map<string, number>();
    for (const s of slots) slotCount.set(s.subjectAssignment.sectionId, (slotCount.get(s.subjectAssignment.sectionId) ?? 0) + 1);

    return ok({
      yearId,
      grades: grades.map((g) => ({
        id: g.id,
        level: g.level,
        name: g.name,
        stream: g.stream,
        sections: g.sections.map((s) => ({
          id: s.id,
          name: s.name,
          room: s.room,
          students: s._count.enrollments,
          subjects: s.assignments.length,
          slots: slotCount.get(s.id) ?? 0,
        })),
      })),
    });
  }

  // ---- lookup mode: one section's timetable ----
  const sectionId = sectionParam.trim().toUpperCase();
  const section = await db.section.findUnique({
    where: { id: sectionId },
    include: { grade: true, classTeacher: true },
  });
  if (!section) throw new ApiError(404, "Class not found — try e.g. 11A");
  const lessons = await sectionTimetable(sectionId);
  return ok({
    yearId,
    section: {
      id: section.id,
      label: `Grade ${section.grade.level}${section.name}`,
      gradeLevel: section.grade.level,
      sectionName: section.name,
      stream: section.grade.stream,
      room: section.room,
      classTeacher: section.classTeacher ? { fullName: section.classTeacher.fullName, title: section.classTeacher.title } : null,
    },
    lessons,
    day: new Date().getDay(),
    minutesNow: new Date().getHours() * 60 + new Date().getMinutes(),
  });
});
