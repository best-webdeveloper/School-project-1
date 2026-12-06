import { db } from "@/lib/db";
import { requireRole, ApiError, readJson } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { currentYearId, resetYearCache, pct, audit } from "@/lib/compute";

type ExecuteBody = {
  confirm: string;
  expectedCurrentYear: string;
  acknowledgeUnpublished?: boolean;
};

/**
 * Year-end promotion — THE lifecycle event.
 * Atomically rolls the whole school into the next academic year:
 *   • archives every enrollment with a rich snapshot (average, attendance, rank, subjects)
 *   • moves Grade 9–11 students up (creating sections where the next grade lacks one)
 *   • graduates Grade 12 (student status → ARCHIVED)
 *   • carries over subject assignments + timetable to the new year
 *   • flips year/term flags, announces the new year, writes the audit trail
 */
export const POST = route(async (req: Request) => {
  const user = await requireRole("SUPER_ADMIN", "ACADEMIC_ADMIN");
  const body = await readJson<ExecuteBody>(req);

  if (body.confirm !== "PROMOTE") throw new ApiError(400, "Confirmation phrase missing — type PROMOTE to execute.");
  const yearId = await currentYearId();
  if (body.expectedCurrentYear !== yearId) throw new ApiError(409, `The current year changed (${yearId}) — review the preview and retry.`);

  const [a, b] = yearId.split("/").map(Number);
  const nextYearId = `${a + 1}/${b + 1}`;
  if (await db.academicYear.findUnique({ where: { id: nextYearId } })) {
    throw new ApiError(409, `Academic year ${nextYearId} already exists.`);
  }

  // ---- blockers ----
  const unpublishedCount = await db.assessment.count({ where: { status: { in: ["DRAFT", "REVIEW"] } } });
  if (unpublishedCount > 0 && !body.acknowledgeUnpublished) {
    throw new ApiError(409, `${unpublishedCount} assessments are still unpublished. Resolve them or acknowledge to proceed.`);
  }

  const grades = await db.grade.findMany({ orderBy: { level: "asc" } });
  const sections = await db.section.findMany();
  const enrollments = await db.studentEnrollment.findMany({
    where: { isCurrent: true },
    include: { student: { select: { id: true, status: true } } },
  });

  // section mapping: "11C" → "12C" (new) etc.
  const sectionTarget = new Map<string, { id: string; isNew: boolean }>();
  const newSectionsToCreate: { id: string; gradeId: string; name: string; room: string; classTeacherId: string | null }[] = [];
  for (const s of sections) {
    const grade = grades.find((g) => g.id === s.gradeId)!;
    const next = grades.find((g) => g.level === grade.level + 1);
    if (!next) continue; // grade 12 → graduates
    const targetId = `${next.id}${s.name}`;
    if (sections.some((x) => x.id === targetId) || newSectionsToCreate.some((x) => x.id === targetId)) {
      sectionTarget.set(s.id, { id: targetId, isNew: false });
    } else {
      newSectionsToCreate.push({ id: targetId, gradeId: next.id, name: s.name, room: s.room ?? "TBD", classTeacherId: s.classTeacherId });
      sectionTarget.set(s.id, { id: targetId, isNew: true });
    }
  }

  // ---- 1. bulk snapshots for the year being archived ----
  const snapshots = await buildSnapshots(yearId);

  // ---- 2. the transaction ----
  const result = await db.$transaction(async (tx) => {
    // 2a. new academic year + terms
    const oldYear = await tx.academicYear.findUniqueOrThrow({ where: { id: yearId }, include: { terms: true } });
    await tx.academicYear.create({
      data: {
        id: nextYearId,
        name: `${nextYearId} Academic Year`,
        startDate: shiftYear(oldYear.startDate),
        endDate: shiftYear(oldYear.endDate),
        isCurrent: true,
      },
    });
    const oldTerms = oldYear.terms.sort((x, y) => x.startDate.getTime() - y.startDate.getTime());
    for (const t of oldTerms) {
      await tx.term.create({
        data: {
          id: `${nextYearId}-S${t.id.split("-S")[1] ?? "1"}`,
          academicYearId: nextYearId,
          name: t.name,
          startDate: shiftYear(t.startDate),
          endDate: shiftYear(t.endDate),
          isCurrent: t.isCurrent,
        },
      });
    }
    await tx.academicYear.update({ where: { id: yearId }, data: { isCurrent: false } });
    await tx.term.updateMany({ where: { academicYearId: yearId }, data: { isCurrent: false } });

    // 2b. new sections (with class teacher carried over for continuity)
    for (const s of newSectionsToCreate) {
      await tx.section.create({ data: s });
    }

    // 2c. carry over subject assignments for every section
    const oldAssignments = await tx.subjectAssignment.findMany({
      where: { academicYearId: yearId },
      include: { slots: true },
    });
    const newAssignmentBySectionSubject = new Map<string, string>(); // `${sectionId}:${subjectId}` → new SA id
    let saSeq = 1;
    const nextYearTerms = oldTerms.map((t) => `${nextYearId}-S${t.id.split("-S")[1] ?? "1"}`);
    for (const sa of oldAssignments) {
      const newId = `SA-${String(saSeq++).padStart(4, "0")}-${nextYearId.replace("/", "")}`;
      await tx.subjectAssignment.create({
        data: {
          id: newId,
          subjectId: sa.subjectId,
          gradeId: sa.gradeId,
          sectionId: sa.sectionId,
          teacherId: sa.teacherId,
          academicYearId: nextYearId,
          termId: null,
        },
      });
      newAssignmentBySectionSubject.set(`${sa.sectionId}:${sa.subjectId}`, newId);
      // carry timetable slots
      for (const slot of sa.slots) {
        await tx.timetableSlot.create({
          data: {
            id: `TS-${slot.id}-${nextYearId.replace("/", "")}`,
            subjectAssignmentId: newId,
            dayOfWeek: slot.dayOfWeek,
            startMinutes: slot.startMinutes,
            endMinutes: slot.endMinutes,
            room: slot.room,
          },
        });
      }
    }

    // 2d. assignments for brand-new sections: mirror the target grade's first existing sibling
    for (const ns of newSectionsToCreate) {
      const siblingSection = sections.find((s) => s.gradeId === ns.gradeId && s.id !== ns.id)
        ?? newSectionsToCreate.find((s) => s.gradeId === ns.gradeId && s.id !== ns.id);
      if (siblingSection) {
        const siblingAssignments = oldAssignments.filter((sa) => sa.sectionId === siblingSection.id);
        for (const sa of siblingAssignments) {
          const newId = `SA-${String(saSeq++).padStart(4, "0")}-${nextYearId.replace("/", "")}`;
          await tx.subjectAssignment.create({
            data: {
              id: newId,
              subjectId: sa.subjectId,
              gradeId: ns.gradeId,
              sectionId: ns.id,
              teacherId: sa.teacherId,
              academicYearId: nextYearId,
              termId: null,
            },
          });
          newAssignmentBySectionSubject.set(`${ns.id}:${sa.subjectId}`, newId);
          // timetable: reuse the source section's rhythm (the students' rhythm), same subject
          const sourceSectionId = [...sectionTarget.entries()].find(([, v]) => v.id === ns.id)?.[0];
          if (sourceSectionId) {
            const sourceSlots = oldAssignments.find((x) => x.sectionId === sourceSectionId && x.subjectId === sa.subjectId)?.slots ?? [];
            for (const slot of sourceSlots) {
              await tx.timetableSlot.create({
                data: {
                  id: `TS-${slot.id}-${ns.id}-${nextYearId.replace("/", "")}`,
                  subjectAssignmentId: newId,
                  dayOfWeek: slot.dayOfWeek,
                  startMinutes: slot.startMinutes,
                  endMinutes: slot.endMinutes,
                  room: slot.room,
                },
              });
            }
          }
        }
      }
    }
    void nextYearTerms;

    // 2e. move the students
    let promoted = 0;
    let graduated = 0;
    let archivedOther = 0;
    for (const e of enrollments) {
      const snapshot = snapshots.get(e.studentId) ?? null;
      await tx.studentEnrollment.update({
        where: { id: e.id },
        data: { isCurrent: false, archivedJson: JSON.stringify(snapshot ?? { promotedOn: new Date().toISOString() }) },
      });
      const isGrade12 = e.gradeId === "12";
      if (isGrade12 || e.student.status !== "ACTIVE") {
        if (isGrade12 && e.student.status === "ACTIVE") {
          await tx.student.update({ where: { id: e.studentId }, data: { status: "ARCHIVED" } });
          graduated++;
        } else {
          archivedOther++;
        }
        continue;
      }
      const target = sectionTarget.get(e.sectionId);
      if (!target) continue; // no target section (shouldn't happen)
      await tx.studentEnrollment.create({
        data: {
          id: `EN-${e.studentId}-${nextYearId.replace("/", "")}`,
          studentId: e.studentId,
          academicYearId: nextYearId,
          gradeId: target.id.replace(/[A-Z]/g, ""),
          sectionId: target.id,
          rollNumber: e.rollNumber,
          isCurrent: true,
        },
      });
      promoted++;
    }

    return { promoted, graduated, archivedOther };
  });

  // ---- 3. announce + notify (outside the transaction — best effort) ----
  const users = await db.user.findMany({ select: { id: true } });
  await db.announcement.create({
    data: {
      id: `ANN-YEAR-${nextYearId.replace("/", "")}`,
      title: `The ${nextYearId} academic year has begun`,
      body: `The school has been promoted to the new academic year. All classes, timetables and subject assignments carried over. Welcome back — always more, always better.`,
      category: "GENERAL",
      audience: "ALL",
      academicYearId: nextYearId,
      authorId: user.id,
      pinned: true,
    },
  });
  await db.notification.createMany({
    data: users.map((u) => ({
      userId: u.id,
      type: "ANNOUNCEMENT",
      title: `The ${nextYearId} academic year has begun`,
      body: "Classes, timetables and assignments carried over. Welcome back!",
      link: "announcements",
    })),
  });

  await audit(user.id, "YEAR_PROMOTION", "AcademicYear", nextYearId,
    `Promoted school year ${yearId} → ${nextYearId}: ${result.promoted} students promoted, ${result.graduated} graduated, ${newSectionsToCreate.length} new sections (${newSectionsToCreate.map((s) => s.id).join(", ")})`);

  resetYearCache();

  return ok({
    promotedTo: nextYearId,
    ...result,
    newSections: newSectionsToCreate.map((s) => s.id),
    snapshotsWritten: snapshots.size,
  });
});

function shiftYear(d: Date): Date {
  const n = new Date(d);
  n.setUTCFullYear(n.getUTCFullYear() + 1);
  return n;
}

/** Rich per-student snapshot of the year being archived (bulk — 3 queries). */
async function buildSnapshots(yearId: string) {
  const assignments = await db.subjectAssignment.findMany({
    where: { academicYearId: yearId },
    include: { subject: true, teacher: true, section: { include: { grade: true, classTeacher: true } } },
  });
  const results = await db.result.findMany({
    where: { assessment: { status: "PUBLISHED", subjectAssignmentId: { in: assignments.map((a) => a.id) } } },
    select: { studentId: true, score: true, assessment: { select: { maxScore: true, subjectAssignmentId: true } } },
  });
  const attendance = await db.dailyAttendance.findMany({
    where: { academicYearId: yearId },
    select: { studentId: true, status: true },
  });

  // per-student subject scores
  const byStudent = new Map<string, {
    subjects: Map<string, { name: string; sum: number; max: number }>;
    sum: number; max: number; attendance: { p: number; total: number };
    sectionId: string;
  }>();
  const sectionOfAssignment = new Map(assignments.map((a) => [a.id, a]));
  for (const r of results) {
    const sa = sectionOfAssignment.get(r.assessment.subjectAssignmentId);
    if (!sa) continue;
    let rec = byStudent.get(r.studentId);
    if (!rec) {
      rec = { subjects: new Map(), sum: 0, max: 0, attendance: { p: 0, total: 0 }, sectionId: sa.sectionId };
      byStudent.set(r.studentId, rec);
    }
    rec.sum += r.score;
    rec.max += r.assessment.maxScore;
    const s = rec.subjects.get(sa.subjectId) ?? { name: sa.subject.name, sum: 0, max: 0 };
    s.sum += r.score;
    s.max += r.assessment.maxScore;
    rec.subjects.set(sa.subjectId, s);
  }
  for (const r of attendance) {
    const rec = byStudent.get(r.studentId);
    if (rec) {
      rec.attendance.total++;
      if (r.status === "PRESENT") rec.attendance.p++;
      else if (r.status === "LATE" || r.status === "EXCUSED") rec.attendance.p += 0.5;
    }
  }

  // per-section rank
  const sectionAverages = new Map<string, { studentId: string; avg: number }[]>();
  for (const [studentId, rec] of byStudent) {
    if (rec.max === 0) continue;
    const avg = pct(rec.sum, rec.max);
    const list = sectionAverages.get(rec.sectionId) ?? [];
    list.push({ studentId, avg });
    sectionAverages.set(rec.sectionId, list);
  }
  const rankOf = new Map<string, { position: number; total: number }>();
  for (const [, list] of sectionAverages) {
    list.sort((x, y) => y.avg - x.avg);
    list.forEach((x, i) => rankOf.set(x.studentId, { position: i + 1, total: list.length }));
  }

  const snapshots = new Map<string, unknown>();
  for (const [studentId, rec] of byStudent) {
    const sa = assignments.find((x) => x.sectionId === rec.sectionId);
    const rank = rankOf.get(studentId);
    snapshots.set(studentId, {
      average: rec.max > 0 ? pct(rec.sum, rec.max) : null,
      attendance: rec.attendance.total > 0 ? Math.round((rec.attendance.p / rec.attendance.total) * 1000) / 10 : null,
      rank: rank ? `${rank.position}/${rank.total}` : null,
      subjects: [...rec.subjects.entries()].map(([, s]) => ({ name: s.name, average: s.max > 0 ? pct(s.sum, s.max) : null })),
      teachers: [...new Set(assignments.filter((x) => x.sectionId === rec.sectionId && x.teacher).map((x) => x.teacher!.fullName))],
      classTeacher: sa?.section.classTeacher?.fullName ?? null,
      archivedOn: new Date().toISOString(),
    });
  }
  return snapshots;
}
