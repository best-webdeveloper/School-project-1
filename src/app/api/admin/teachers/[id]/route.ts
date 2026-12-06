import { db } from "@/lib/db";
import { requireRole, isStaff, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { teacherTimetable, summarizeAttendance, currentYearId, type LessonSlot } from "@/lib/compute";

type Params = { params: Promise<{ id: string }> };

/**
 * The full teacher graph — the faculty dossier.
 * Staff only (admins deep-dive any teacher; a teacher may view their own).
 */
export const GET = route(async (req: Request, ctx: Params) => {
  const user = await requireRole("TEACHER", "CLASS_TEACHER", "ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const { id } = await ctx.params;

  const teacher = await db.teacher.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, email: true, avatarColor: true, role: true, createdAt: true } },
      classTeacherOf: { include: { grade: true } },
    },
  });
  if (!teacher) throw new ApiError(404, "Teacher not found");
  if (!isStaff(user)) throw new ApiError(403, "Not permitted");

  const yearId = await currentYearId();

  // ---- teaching portfolio: every subject-section combination ----
  const assignments = await db.subjectAssignment.findMany({
    where: { teacherId: id, academicYearId: yearId },
    include: {
      subject: true,
      section: { include: { grade: true, classTeacher: true } },
      assessments: { orderBy: { date: "desc" }, include: { _count: { select: { results: true } } } },
      slots: true,
    },
    orderBy: [{ subject: { name: "asc" } }, { section: { name: "asc" } }],
  });

  type PortfolioEntry = {
    assignmentId: string;
    subject: { id: string; name: string; code: string; color: string; icon: string };
    section: {
      id: string; label: string; gradeLevel: number; stream: string; room: string | null;
      roster: number; classTeacher: { id: string; fullName: string } | null;
    };
    lessonsPerWeek: number;
    pipeline: { drafts: number; review: number; published: number };
    recentAssessments: { id: string; name: string; type: string; status: string; maxScore: number; date: Date; entered: number }[];
  };
  const portfolio: PortfolioEntry[] = [];
  for (const a of assignments) {
    const roster = await db.studentEnrollment.count({ where: { sectionId: a.sectionId, isCurrent: true } });
    const published = a.assessments.filter((x) => x.status === "PUBLISHED");
    portfolio.push({
      assignmentId: a.id,
      subject: { id: a.subject.id, name: a.subject.name, code: a.subject.code, color: a.subject.color, icon: a.subject.icon },
      section: {
        id: a.sectionId,
        label: `Grade ${a.section.grade.level}${a.section.name}`,
        gradeLevel: a.section.grade.level,
        stream: a.section.grade.stream,
        room: a.section.room,
        roster,
        classTeacher: a.section.classTeacher ? { id: a.section.classTeacher.id, fullName: a.section.classTeacher.fullName } : null,
      },
      lessonsPerWeek: a.slots.length,
      pipeline: {
        drafts: a.assessments.filter((x) => x.status === "DRAFT").length,
        review: a.assessments.filter((x) => x.status === "REVIEW").length,
        published: published.length,
      },
      recentAssessments: a.assessments.slice(0, 3).map((x) => ({
        id: x.id, name: x.name, type: x.type, status: x.status, maxScore: x.maxScore,
        date: x.date, entered: x._count.results,
      })),
    });
  }

  // ---- weekly schedule ----
  let timetable: LessonSlot[] = [];
  try { timetable = await teacherTimetable(id); } catch { timetable = []; }

  // ---- workload: lessons per day for the mini strip ----
  const perDay = [1, 2, 3, 4, 5].map((d) => timetable.filter((s) => s.dayOfWeek === d).length);

  // ---- corrections ledger (scores changed after the fact) ----
  const corrections = await db.result.findMany({
    where: { correctedById: id, originalScore: { not: null } },
    orderBy: { correctedAt: "desc" },
    take: 6,
    include: {
      assessment: { include: { subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } } } },
      student: { select: { id: true, fullName: true } },
    },
  });
  const totalCorrections = await db.result.count({ where: { correctedById: id, originalScore: { not: null } } });

  // ---- requests handled ----
  const requestsHandled = await db.request.findMany({
    where: { handledById: id, status: { in: ["APPROVED", "REJECTED"] } },
    orderBy: { handledAt: "desc" },
    take: 6,
    include: { student: { select: { id: true, fullName: true } } },
  });
  const [approvedCount, rejectedCount] = await Promise.all([
    db.request.count({ where: { handledById: id, status: "APPROVED" } }),
    db.request.count({ where: { handledById: id, status: "REJECTED" } }),
  ]);

  // ---- register discipline: daily registers taken + punctuality ----
  // a homeroom teacher records one daily register per school day
  const attendanceRows = await db.dailyAttendance.findMany({ where: { recordedByTeacherId: id, academicYearId: yearId } });
  const attendanceSummary = summarizeAttendance(attendanceRows);
  const attendanceSessions = new Set(attendanceRows.map((r) => r.date.toISOString().slice(0, 10))).size;

  // ---- assessment activity (recent, for the ledger) ----
  const recentAssessments = await db.assessment.findMany({
    where: { createdByTeacherId: id },
    orderBy: { createdAt: "desc" },
    take: 6,
    include: {
      subjectAssignment: { include: { subject: true, section: { include: { grade: true } } } },
      _count: { select: { results: true } },
    },
  });

  // ---- audit trail (this teacher's account actions) ----
  const audit = teacher.user?.id
    ? await db.auditLog.findMany({
        where: { userId: teacher.user.id },
        orderBy: { createdAt: "desc" },
        take: 8,
      })
    : [];

  // ---- class-teacher section detail (if homeroom) ----
  const homeroom = teacher.classTeacherOf.length
    ? await Promise.all(
        teacher.classTeacherOf.map(async (s) => {
          const roster = await db.studentEnrollment.findMany({
            where: { sectionId: s.id, isCurrent: true },
            orderBy: { rollNumber: "asc" },
            include: { student: { select: { id: true, fullName: true, status: true } } },
            take: 200,
          });
          // class averages via a light pass on published results for this section
          const results = await db.result.findMany({
            where: { student: { enrollments: { some: { sectionId: s.id, isCurrent: true } } }, assessment: { status: "PUBLISHED", subjectAssignment: { academicYearId: yearId, sectionId: s.id } } },
            select: { score: true, assessment: { select: { maxScore: true } } },
          });
          const classAverage = results.length
            ? Math.round((results.reduce((sum, r) => sum + (r.score / r.assessment.maxScore) * 100, 0) / results.length) * 10) / 10
            : null;
          return {
            sectionId: s.id,
            label: `Grade ${s.grade.level}${s.name}`,
            room: s.room,
            rosterSize: roster.length,
            classAverage,
            students: roster.map((r) => ({ id: r.student.id, fullName: r.student.fullName, rollNumber: r.rollNumber, status: r.student.status })),
          };
        }),
      )
    : [];

  const totals = {
    sections: portfolio.length,
    subjects: new Set(portfolio.map((p) => p.subject.id)).size,
    studentsReached: portfolio.reduce((n, p) => n + p.section.roster, 0),
    weeklyLessons: timetable.length,
    assessments: portfolio.reduce((n, p) => n + p.pipeline.drafts + p.pipeline.review + p.pipeline.published, 0),
    published: portfolio.reduce((n, p) => n + p.pipeline.published, 0),
    corrections: totalCorrections,
    requestsHandled: approvedCount + rejectedCount,
  };

  return ok({
    teacher: {
      id: teacher.id,
      fullName: teacher.fullName,
      title: teacher.title,
      subjectTaught: teacher.subjectTaught,
      userId: teacher.user?.id ?? null,
      canPostGallery: teacher.canPostGallery,
      canPostNews: teacher.canPostNews,
      email: teacher.user?.email ?? teacher.email,
      phone: teacher.phone,
      avatarColor: teacher.user?.avatarColor ?? null,
      role: teacher.user?.role ?? "TEACHER",
      memberSince: (teacher.user?.createdAt ?? teacher.createdAt).toISOString(),
    },
    portfolio,
    timetable,
    perDay,
    homeroom,
    corrections: corrections.map((c) => ({
      id: c.id,
      student: { id: c.student.id, fullName: c.student.fullName },
      subject: c.assessment.subjectAssignment.subject.name,
      sectionLabel: `Grade ${c.assessment.subjectAssignment.section.grade.level}${c.assessment.subjectAssignment.section.name}`,
      assessmentName: c.assessment.name,
      original: c.originalScore,
      corrected: c.score,
      max: c.assessment.maxScore,
      reason: c.correctionReason,
      at: c.correctedAt,
    })),
    requestsHandled: requestsHandled.map((r) => ({
      id: r.id,
      student: { id: r.student.id, fullName: r.student.fullName },
      type: r.type,
      status: r.status,
      at: r.handledAt ?? r.createdAt,
    })),
    requestTally: { approved: approvedCount, rejected: rejectedCount },
    attendance: { ...attendanceSummary, sessions: attendanceSessions },
    recentAssessments: recentAssessments.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      status: a.status,
      date: a.date,
      entered: a._count.results,
      subject: a.subjectAssignment.subject.name,
      sectionLabel: `Grade ${a.subjectAssignment.section.grade.level}${a.subjectAssignment.section.name}`,
    })),
    audit: audit.map((a) => ({ id: a.id, action: a.action, entityType: a.entityType, detail: a.detail, createdAt: a.createdAt })),
    totals,
  });
});
