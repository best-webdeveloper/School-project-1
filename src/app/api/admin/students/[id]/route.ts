import { db } from "@/lib/db";
import { requireRole, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { sectionTimetable, studentAttendanceSummary, studentOverallAverage, audit } from "@/lib/compute";

type Ctx = { params: Promise<{ id: string }> };

/** The admin student workspace — one student, everything connected. */
export const GET = route<Ctx>(async (_req, ctx) => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR");
  const { id } = await ctx.params;
  const student = await db.student.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, email: true, avatarColor: true } },
      enrollments: { include: { section: { include: { grade: true, classTeacher: true } }, academicYear: true }, orderBy: { academicYear: { startDate: "desc" } } },
      achievements: true,
      documents: true,
      requests: { include: { handledBy: { select: { fullName: true } } }, orderBy: { createdAt: "desc" } },
      guardianLinks: { include: { guardianUser: { select: { id: true, displayName: true, email: true } } } },
    },
  });
  if (!student) throw new ApiError(404, "Student not found");
  const current = student.enrollments.find((e) => e.isCurrent);
  if (!current) throw new ApiError(400, "Student has no current enrollment");

  const [subjects, average, attendance, lessons, allAttendance, conversations, notifications, outreachLogs] = await Promise.all([
    // subjects & teachers via assignments
    db.subjectAssignment.findMany({
      where: { sectionId: current.sectionId, academicYearId: current.academicYearId },
      include: { subject: true, teacher: true, assessments: { where: { status: "PUBLISHED" }, include: { results: { where: { studentId: id } } } } },
    }),
    studentOverallAverage(id),
    studentAttendanceSummary(id),
    current.sectionId ? sectionTimetable(current.sectionId) : Promise.resolve([]),
    db.dailyAttendance.findMany({ where: { studentId: id, academicYearId: current.academicYearId }, orderBy: { date: "desc" }, take: 200, include: { recordedByTeacher: { select: { fullName: true, title: true } } } }),
    db.conversationParticipant.findMany({ where: { studentId: id }, include: { conversation: { include: { participants: { include: { user: { select: { displayName: true } } } }, messages: { orderBy: { sentAt: "desc" }, take: 1 } } } }, take: 10 }),
    db.notification.findMany({ where: { userId: student.user?.id ?? "__none__" }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.outreachLog.findMany({ where: { studentId: id }, include: { user: { select: { displayName: true, role: true } } }, orderBy: { createdAt: "desc" } }),
  ]);

  // audit history for this student
  const auditEntries = await db.auditLog.findMany({ where: { OR: [{ entityId: id }, { detail: { contains: id } }] }, include: { user: { select: { displayName: true } } }, orderBy: { createdAt: "desc" } });

  return ok({
    student: {
      id: student.id,
      fullName: student.fullName,
      sex: student.sex,
      status: student.status,
      email: student.user?.email ?? null,
      avatarColor: student.user?.avatarColor ?? null,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      address: student.address,
      guardianAccounts: student.guardianLinks.map((g) => ({
        linkId: g.id,
        name: g.guardianUser.displayName,
        email: g.guardianUser.email,
        relation: g.relation,
      })),
    },
    enrollment: {
      academicYearId: current.academicYearId,
      sectionId: current.sectionId,
      sectionLabel: `Grade ${current.section.grade.level}${current.section.name}`,
      stream: current.section.grade.stream,
      rollNumber: current.rollNumber,
      room: current.section.room,
      classTeacher: current.section.classTeacher,
    },
    history: student.enrollments.filter((e) => !e.isCurrent).map((e) => ({
      academicYearId: e.academicYearId,
      sectionLabel: `Grade ${e.section.grade.level}${e.section.name}`,
      rollNumber: e.rollNumber,
      snapshot: e.archivedJson ? JSON.parse(e.archivedJson) : null,
    })),
    subjects: subjects.map((s) => ({
      assignmentId: s.id,
      subject: s.subject,
      teacher: s.teacher,
      results: s.assessments.flatMap((a) => a.results.map((r) => ({ name: a.name, score: r.score, max: a.maxScore, date: a.date }))),
    })),
    average,
    attendance,
    lessons,
    attendanceLedger: allAttendance.map((a) => ({
      date: a.date,
      status: a.status,
      note: a.note,
      teacher: a.recordedByTeacher?.fullName ?? null,
    })),
    achievements: student.achievements,
    documents: student.documents,
    requests: student.requests,
    conversations: conversations.map((c) => ({
      id: c.conversation.id,
      type: c.conversation.type,
      title: c.conversation.title,
      lastMessage: c.conversation.messages[0]?.body.slice(0, 80) ?? "",
    })),
    notifications: notifications.map((n) => ({ type: n.type, title: n.title, createdAt: n.createdAt, read: n.read })),
    outreach: outreachLogs.map((o) => ({
      id: o.id,
      channel: o.channel,
      summary: o.summary,
      outcome: o.outcome,
      followUp: o.followUp,
      createdAt: o.createdAt,
      by: o.user ? { displayName: o.user.displayName, role: o.user.role } : null,
    })),
    audit: auditEntries,
  });
});

/** Edit identity fields. */
export const PUT = route<Ctx>(async (req, ctx) => {
  const user = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN");
  const { id } = await ctx.params;
  const body = await readJson<{ fullName?: string; guardianName?: string; guardianPhone?: string; address?: string; status?: "ACTIVE" | "SUSPENDED" | "ARCHIVED" }>(req);
  const before = await db.student.findUnique({ where: { id } });
  if (!before) throw new ApiError(404, "Student not found");
  await db.student.update({ where: { id }, data: { fullName: body.fullName, guardianName: body.guardianName, guardianPhone: body.guardianPhone, address: body.address, status: body.status } });
  const changes = Object.entries(body).filter(([k]) => (before as Record<string, unknown>)[k] !== (body as Record<string, unknown>)[k]).map(([k]) => k);
  await audit(user.id, "STUDENT_EDIT", "Student", id, `Updated ${changes.join(", ")} for ${before.fullName}`);
  return ok({ updated: true });
});
