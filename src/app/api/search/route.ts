import { db } from "@/lib/db";
import { currentYearId } from "@/lib/compute";
import { requireUser } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { isAdmin, isStaff } from "@/lib/api";

type SearchHit = {
  kind: "STUDENT" | "TEACHER" | "SECTION" | "SUBJECT" | "NEWS" | "EVENT" | "ANNOUNCEMENT";
  id: string;
  title: string;
  subtitle: string;
  module: string;
  params?: Record<string, string>;
};

const MAX_PER_KIND = 6;

function fold(s: string): string {
  return s.toLowerCase().trim();
}

/** Role-aware global search. Students never search other students; teachers only see their own classes. */
export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const q = fold(new URL(req.url).searchParams.get("q") ?? "");
  if (q.length < 2) return ok({ groups: [] });

  const admin = isAdmin(user);
  const staff = isStaff(user);

  const groups: { key: string; label: string; results: SearchHit[] }[] = [];

  /* ---------- MY CHILDREN (guardian only) ---------- */
  if (user.role === "GUARDIAN") {
    const links = await db.guardianLink.findMany({
      where: { guardianUserId: user.id },
      include: {
        student: {
          include: { enrollments: { where: { isCurrent: true }, include: { section: { include: { grade: true } } } } },
        },
      },
    });
    const childHits: SearchHit[] = links
      .map((l) => {
        const s = l.student;
        const e = s.enrollments[0];
        return {
          kind: "STUDENT" as const,
          id: s.id,
          title: s.fullName,
          subtitle: e ? `My ${l.relation.toLowerCase()} · Grade ${e.section.grade.level}${e.section.name} · Roll ${String(e.rollNumber).padStart(2, "0")}` : s.id,
          module: "guardian-child",
          params: { studentId: s.id },
        };
      })
      .filter((h) => fold(h.title).includes(q) || fold(h.id).includes(q) || fold(h.subtitle).includes(q))
      .slice(0, MAX_PER_KIND);
    if (childHits.length) groups.push({ key: "children", label: "My children", results: childHits });
  }

  /* ---------- STUDENTS (staff only, teacher-scoped) ---------- */
  if (staff) {
    let sectionScope: string[] | undefined;
    if (!admin && user.teacher) {
      // teachers see only students in sections they teach (incl. class-teacher section)
      const assignments = await db.subjectAssignment.findMany({
        where: { teacherId: user.teacher.id, academicYearId: await currentYearId() },
        select: { sectionId: true },
      });
      const classTeacherOf = await db.section.findMany({
        where: { classTeacherId: user.teacher.id },
        select: { id: true },
      });
      sectionScope = [...new Set([...assignments.map((a) => a.sectionId), ...classTeacherOf.map((s) => s.id)])];
      if (sectionScope.length === 0) sectionScope = ["__none__"];
    }

    // DB-side match on name or student ID (SQLite LIKE is ASCII case-insensitive),
    // so late-created students are found too — no in-memory take-cutting.
    const students = await db.student.findMany({
      where: {
        ...(sectionScope ? { enrollments: { some: { sectionId: { in: sectionScope }, isCurrent: true } } } : {}),
        status: "ACTIVE",
        OR: [{ fullName: { contains: q } }, { id: { contains: q } }],
      },
      include: { enrollments: { where: { isCurrent: true }, include: { section: { include: { grade: true } } } } },
      take: MAX_PER_KIND,
    });
    const studentHits: SearchHit[] = students
      .map((s) => {
        const e = s.enrollments[0];
        return {
          kind: "STUDENT" as const,
          id: s.id,
          title: s.fullName,
          subtitle: e ? `Grade ${e.section.grade.level}${e.section.name} · Roll ${String(e.rollNumber).padStart(2, "0")} · ${s.id}` : s.id,
          module: "admin-student",
          params: { studentId: s.id },
        };
      });
    if (studentHits.length) groups.push({ key: "students", label: "Students", results: studentHits });
  }

  /* ---------- TEACHERS (staff only) ---------- */
  if (staff) {
    const teachers = await db.teacher.findMany({ take: 100 });
    const teacherHits: SearchHit[] = teachers
      .filter((t) => fold(t.fullName).includes(q) || fold(t.subjectTaught).includes(q))
      .slice(0, MAX_PER_KIND)
      .map((t) => ({
        kind: "TEACHER" as const,
        id: t.id,
        title: t.fullName,
        subtitle: `${t.subjectTaught} · ${t.id}`,
        module: admin ? "admin-teacher" : "chat",
        params: admin ? { teacherId: t.id } : undefined,
      }));
    if (teacherHits.length) groups.push({ key: "teachers", label: "Teachers", results: teacherHits });
  }

  /* ---------- SECTIONS (staff only) ---------- */
  if (staff) {
    const sections = await db.section.findMany({ include: { grade: true } });
    const sectionHits: SearchHit[] = sections
      .filter((s) => fold(`Grade ${s.grade.level}${s.name} ${s.grade.stream ?? ""}`).includes(q))
      .slice(0, MAX_PER_KIND)
      .map((s) => ({
        kind: "SECTION" as const,
        id: s.id,
        title: `Grade ${s.grade.level}${s.name}`,
        subtitle: admin ? `Section · ${s.room ? `Room ${s.room}` : "no room"} · ${s.id}` : "Your class",
        module: admin ? "admin-sections" : "timetable",
      }));
    if (sectionHits.length) groups.push({ key: "sections", label: "Classes", results: sectionHits });
  }

  /* ---------- SUBJECTS (everyone) ---------- */
  const subjects = await db.subject.findMany();
  const subjectHits: SearchHit[] = subjects
    .filter((s) => fold(`${s.name} ${s.code}`).includes(q))
    .slice(0, MAX_PER_KIND)
    .map((s) => ({
      kind: "SUBJECT" as const,
      id: s.id,
      title: s.name,
      subtitle: s.code,
      module: "subjects",
      params: { subject: s.id },
    }));
  if (subjectHits.length) groups.push({ key: "subjects", label: "Subjects", results: subjectHits });

  /* ---------- NEWS ---------- */
  const news = await db.newsArticle.findMany({ take: 60 });
  const newsHits: SearchHit[] = news
    .filter((n) => fold(`${n.title} ${n.category}`).includes(q))
    .slice(0, MAX_PER_KIND)
    .map((n) => ({
      kind: "NEWS" as const,
      id: n.id,
      title: n.title,
      subtitle: `News · ${n.category.toLowerCase()}`,
      module: "news",
    }));
  if (newsHits.length) groups.push({ key: "news", label: "News & stories", results: newsHits });

  /* ---------- ANNOUNCEMENTS (role-scoped audience) ---------- */
  const announcements = await db.announcement.findMany({
    where: {
      OR: [
        { audience: "ALL" },
        ...(admin ? [] : [{ audience: "STAFF" } as const]),
        ...(user.student ? [{ audience: "GRADE" as const, gradeId: user.student.gradeId }] : []),
        ...(user.student ? [{ audience: "SECTION" as const, sectionId: user.student.sectionId }] : []),
      ],
    },
    take: 60,
    orderBy: { publishedAt: "desc" },
  });
  const announcementHits: SearchHit[] = announcements
    .filter((a) => fold(`${a.title} ${a.category}`).includes(q))
    .slice(0, MAX_PER_KIND)
    .map((a) => ({
      kind: "ANNOUNCEMENT" as const,
      id: a.id,
      title: a.title,
      subtitle: `Notice · ${a.category.toLowerCase()}${a.pinned ? " · pinned" : ""}`,
      module: "announcements",
    }));
  if (announcementHits.length) groups.push({ key: "announcements", label: "Notices", results: announcementHits });

  return ok({ groups });
});
