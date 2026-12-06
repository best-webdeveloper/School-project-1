import { db } from "@/lib/db";
import { requireUser, ok, route } from "@/lib/api";
import { currentYearId } from "@/lib/compute";

/**
 * GET /api/chat/contacts — Telegram-style people directory, role-aware:
 *  - STUDENT   → their subject teachers + class teacher + admins
 *  - TEACHER / CLASS_TEACHER → all staff + their students
 *  - ADMIN / DIRECTOR → everyone
 *  - GUARDIAN  → children's teachers + admins
 * Contacts are sorted alphabetically by first name (honorifics skipped).
 */

type ContactRow = {
  userId: string;
  displayName: string;
  role: string;
  avatarColor: string | null;
  sectionLabel: string; // "11A" for students · "Physics" for teachers · role tag for admins
  isTeacher: boolean;
};

const ADMIN_ROLES = ["ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR"] as const;
const STAFF_ROLES = ["TEACHER", "CLASS_TEACHER", ...ADMIN_ROLES] as const;

function firstName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/);
  if (parts.length > 1 && /^(mr|mrs|ms|dr|sr|fr|prof)$/i.test(parts[0].replace(/\./g, ""))) return parts[1];
  return parts[0] ?? displayName;
}

function dedupe(rows: ContactRow[]): ContactRow[] {
  const seen = new Set<string>();
  const out: ContactRow[] = [];
  for (const r of rows) {
    if (seen.has(r.userId)) continue;
    seen.add(r.userId);
    out.push(r);
  }
  return out;
}

/** teacher users with their main subject as the section label */
async function teacherRows(where: { userId?: string }): Promise<ContactRow[]> {
  const teachers = await db.teacher.findMany({
    ...(where.userId ? { where: { userId: where.userId } } : {}),
    include: { user: true },
  });
  return teachers
    .filter((t) => !!t.userId && !!t.user)
    .map((t) => ({
      userId: t.user!.id,
      displayName: t.user!.displayName,
      role: t.user!.role,
      avatarColor: t.user!.avatarColor,
      sectionLabel: t.subjectTaught,
      isTeacher: true,
    }));
}

async function adminRows(): Promise<ContactRow[]> {
  const admins = await db.user.findMany({ where: { role: { in: [...ADMIN_ROLES] } } });
  return admins.map((u) => ({
    userId: u.id,
    displayName: u.displayName,
    role: u.role,
    avatarColor: u.avatarColor,
    sectionLabel: u.role === "DIRECTOR" ? "Director" : u.role === "SUPER_ADMIN" ? "Principal" : "Academic Office",
    isTeacher: false,
  }));
}

/** students enrolled in the given sections (current year) that have a messaging account */
async function studentRows(sectionIds: string[]): Promise<ContactRow[]> {
  if (sectionIds.length === 0) return [];
  const enrollments = await db.studentEnrollment.findMany({
    where: { sectionId: { in: sectionIds }, isCurrent: true },
    include: { student: { include: { user: true } } },
  });
  return enrollments
    .filter((e) => !!e.student.userId && !!e.student.user)
    .map((e) => ({
      userId: e.student.user!.id,
      displayName: e.student.user!.displayName,
      role: "STUDENT",
      avatarColor: e.student.user!.avatarColor,
      sectionLabel: e.sectionId, // "11A"
      isTeacher: false,
    }));
}

export const GET = route(async () => {
  const user = await requireUser();
  const yearId = await currentYearId();

  let rows: ContactRow[] = [];

  if (user.role === "STUDENT" && user.student?.sectionId) {
    const sectionId = user.student.sectionId;
    // subject teachers for my class
    const assignments = await db.subjectAssignment.findMany({
      where: { sectionId, academicYearId: yearId },
      include: { teacher: { include: { user: true } } },
    });
    rows.push(
      ...assignments
        .filter((a) => !!a.teacher?.userId && !!a.teacher.user)
        .map((a) => ({
          userId: a.teacher!.user!.id,
          displayName: a.teacher!.user!.displayName,
          role: a.teacher!.user!.role,
          avatarColor: a.teacher!.user!.avatarColor,
          sectionLabel: a.teacher!.subjectTaught,
          isTeacher: true,
        })),
    );
    // class teacher
    const section = await db.section.findUnique({ where: { id: sectionId }, include: { classTeacher: { include: { user: true } } } });
    if (section?.classTeacher?.userId && section.classTeacher.user) {
      rows.push({
        userId: section.classTeacher.user.id,
        displayName: section.classTeacher.user.displayName,
        role: section.classTeacher.user.role,
        avatarColor: section.classTeacher.user.avatarColor,
        sectionLabel: section.classTeacher.subjectTaught,
        isTeacher: true,
      });
    }
    rows.push(...(await adminRows()));
  } else if (user.role === "TEACHER" || user.role === "CLASS_TEACHER") {
    // everyone on staff + the students I teach
    const myAssignments = user.teacher
      ? await db.subjectAssignment.findMany({ where: { teacherId: user.teacher.id, academicYearId: yearId }, select: { sectionId: true } })
      : [];
    const sectionIds = [...new Set(myAssignments.map((a) => a.sectionId))];
    const allTeachers = await teacherRows({});
    rows.push(...allTeachers, ...(await adminRows()), ...(await studentRows(sectionIds)));
  } else if (user.role === "ACADEMIC_ADMIN" || user.role === "SUPER_ADMIN" || user.role === "DIRECTOR") {
    // everyone: staff + all students
    const currentEnrollments = await db.studentEnrollment.findMany({ where: { isCurrent: true }, select: { sectionId: true } });
    const allTeachers = await teacherRows({});
    rows.push(...allTeachers, ...(await adminRows()), ...(await studentRows([...new Set(currentEnrollments.map((e) => e.sectionId))])));
  } else if (user.role === "GUARDIAN") {
    // my children's subject teachers + class teachers + admins
    const links = await db.guardianLink.findMany({
      where: { guardianUserId: user.id },
      include: { student: { include: { enrollments: { where: { isCurrent: true }, select: { sectionId: true } } } } },
    });
    const sectionIds = [...new Set(links.flatMap((l) => l.student.enrollments.map((e) => e.sectionId)))];
    const assignments = await db.subjectAssignment.findMany({
      where: { sectionId: { in: sectionIds }, academicYearId: yearId },
      include: { teacher: { include: { user: true } } },
    });
    rows.push(
      ...assignments
        .filter((a) => !!a.teacher?.userId && !!a.teacher.user)
        .map((a) => ({
          userId: a.teacher!.user!.id,
          displayName: a.teacher!.user!.displayName,
          role: a.teacher!.user!.role,
          avatarColor: a.teacher!.user!.avatarColor,
          sectionLabel: a.teacher!.subjectTaught,
          isTeacher: true,
        })),
    );
    if (sectionIds.length > 0) {
      const sections = await db.section.findMany({
        where: { id: { in: sectionIds } },
        include: { classTeacher: { include: { user: true } } },
      });
      for (const s of sections) {
        if (s.classTeacher?.userId && s.classTeacher.user) {
          rows.push({
            userId: s.classTeacher.user.id,
            displayName: s.classTeacher.user.displayName,
            role: s.classTeacher.user.role,
            avatarColor: s.classTeacher.user.avatarColor,
            sectionLabel: s.classTeacher.subjectTaught,
            isTeacher: true,
          });
        }
      }
    }
    rows.push(...(await adminRows()));
  }

  const contacts = dedupe(rows)
    .filter((r) => r.userId !== user.id)
    .sort((a, b) => firstName(a.displayName).localeCompare(firstName(b.displayName)) || a.displayName.localeCompare(b.displayName));

  return ok({ contacts, total: contacts.length });
});
