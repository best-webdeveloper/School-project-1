import { db } from "@/lib/db";
import { requireUser, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit, currentYearId } from "@/lib/compute";

/**
 * FINISH SEMESTER — MY SUBJECT (the teacher's own sign-off console).
 *
 * The unit of submission is ONE CLASS (subject assignment) × ONE SEMESTER:
 * e.g. "Grade 11A Physics — Semester 1 result". Each class is listed under
 * Semester 1 and Semester 2 with its own SUBMITTED / NOT SUBMITTED state
 * and its own submit button.
 *
 * GET                              → every semester of the year, each with the
 *                                    teacher's classes, their submitted state,
 *                                    and per-class test + assignment counts
 *                                    (legacy fields; the UI no longer gates on
 *                                    them).
 * POST   { termId, assignmentId }  → submit that one class's semester result.
 *                                    NOT gated on published assessments — a
 *                                    teacher may seal any of their classes at
 *                                    any time. Duplicate submissions are
 *                                    handled idempotently by the upsert below
 *                                    (re-submitting just refreshes the
 *                                    completedAt timestamp), never by blocking.
 * DELETE ?termId=&assignmentId=    → reopen (un-submit) that one class — the
 *                                    undo for a premature submit.
 * Ownership is verified server-side and audited both ways.
 */

const ASSIGNMENT_LIKE = new Set(["ASSIGNMENT", "PROJECT"]);

function sectionLabelOf(a: { section: { grade: { level: number }; name: string } }) {
  return `Grade ${a.section.grade.level}${a.section.name}`;
}

async function myContext(user: { id: string; teacher?: unknown }) {
  const teacher = await db.teacher.findUnique({ where: { userId: user.id } });
  if (!teacher) throw new ApiError(403, "Teacher access only");
  const yearId = await currentYearId();
  const assignments = await db.subjectAssignment.findMany({
    where: { teacherId: teacher.id, academicYearId: yearId },
    include: {
      subject: { select: { id: true, name: true, code: true, color: true, icon: true } },
      section: { include: { grade: { select: { level: true, name: true } } } },
    },
    orderBy: [{ sectionId: "asc" }, { subject: { name: "asc" } }],
  });
  return { teacher, yearId, assignments };
}

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const { teacher, yearId, assignments } = await myContext(user);

  const terms = await db.term.findMany({
    where: { academicYearId: yearId },
    orderBy: { startDate: "asc" },
  });

  const assignmentIds = assignments.map((a) => a.id);

  // every completion of this teacher's assignments: assignmentId|termId → when
  const completions = assignmentIds.length
    ? await db.termCompletion.findMany({ where: { subjectAssignmentId: { in: assignmentIds } } })
    : [];
  const doneAt = new Map<string, Date>();
  for (const c of completions) doneAt.set(`${c.subjectAssignmentId}|${c.termId}`, c.completedAt);

  // every assessment of this teacher's assignments, with type + status
  const assessments = assignmentIds.length
    ? await db.assessment.findMany({
        where: { subjectAssignmentId: { in: assignmentIds } },
        select: { subjectAssignmentId: true, termId: true, status: true, type: true },
      })
    : [];

  const payload = terms.map((t) => {
    const classes = assignments.map((a) => {
      const mine = assessments.filter((x) => x.subjectAssignmentId === a.id && x.termId === t.id);
      const published = mine.filter((x) => x.status === "PUBLISHED");
      const tests = mine.filter((x) => !ASSIGNMENT_LIKE.has(x.type));
      const testsPub = tests.filter((x) => x.status === "PUBLISHED");
      const works = mine.filter((x) => ASSIGNMENT_LIKE.has(x.type));
      const worksPub = works.filter((x) => x.status === "PUBLISHED");
      const when = doneAt.get(`${a.id}|${t.id}`);
      return {
        assignmentId: a.id,
        sectionLabel: sectionLabelOf(a),
        subject: a.subject,
        finished: doneAt.has(`${a.id}|${t.id}`),
        completedAt: when ? when.toISOString() : null,
        testsTotal: tests.length,
        testsPublished: testsPub.length,
        assignTotal: works.length,
        assignPublished: worksPub.length,
        // THE GATE — every test AND every assignment of this semester,
        // in this class, must be submitted (PUBLISHED) first.
        allSubmitted: mine.length === published.length,
      };
    });
    const submitted = assignmentIds.length > 0 && classes.every((c) => c.finished);
    const allWorkSubmitted = classes.every((c) => c.allSubmitted);
    const when = completions
      .filter((c) => c.termId === t.id)
      .map((c) => c.completedAt)
      .sort((a, b) => b.getTime() - a.getTime())[0];
    return {
      termId: t.id,
      name: t.name,
      isCurrent: t.isCurrent,
      submitted,
      completedAt: when ? when.toISOString() : null,
      allTestsSubmitted: allWorkSubmitted,
      classes,
    };
  });

  return ok({
    teacher: { fullName: teacher.fullName, subjectTaught: teacher.subjectTaught },
    subject: assignments[0]?.subject ?? null,
    classes: assignments.map((a) => ({
      assignmentId: a.id,
      sectionLabel: sectionLabelOf(a),
    })),
    terms: payload,
  });
});

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const body = await readJson<{ termId?: string; assignmentId?: string }>(req);
  const { teacher, yearId, assignments } = await myContext(user);
  if (!assignments.length) throw new ApiError(400, "You have no classes this year");

  const termId = body.termId
    ?? (await db.term.findFirst({ where: { academicYearId: yearId, isCurrent: true }, select: { id: true } }))?.id;
  const term = termId ? await db.term.findUnique({ where: { id: termId } }) : null;
  if (!term || term.academicYearId !== yearId) throw new ApiError(400, "No such semester this year");

  // per-class submission — the one class whose semester result is being sealed
  let targets = assignments;
  let single: (typeof assignments)[number] | null = null;
  if (body.assignmentId) {
    single = assignments.find((a) => a.id === body.assignmentId) ?? null;
    if (!single) throw new ApiError(403, "That class is not yours to submit");
    targets = [single];
  }

  // No assessment-published gate: a teacher may seal any of their classes
  // at any time. Duplicates are handled idempotently by the upsert below
  // (re-submitting refreshes completedAt instead of erroring).

  for (const a of targets) {
    await db.termCompletion.upsert({
      where: { subjectAssignmentId_termId: { subjectAssignmentId: a.id, termId: term.id } },
      create: { subjectAssignmentId: a.id, termId: term.id, teacherId: teacher.id },
      update: { teacherId: teacher.id, completedAt: new Date() },
    });
  }

  const scope = single
    ? `${sectionLabelOf(single)} ${single.subject.name}`
    : `all ${assignments.length} of ${teacher.fullName}'s classes`;
  await audit(user.id, "TERM_COMPLETION_SET", "TermCompletion", term.id, `Submitted ${term.name} result for ${scope}`);
  return ok({
    done: true,
    termId: term.id,
    termName: term.name,
    assignmentId: single?.id ?? null,
    sectionLabel: single ? sectionLabelOf(single) : null,
    subjectName: single?.subject.name ?? null,
    submittedCount: targets.length,
    completedAt: new Date().toISOString(),
  });
});

export const DELETE = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const termId = url.searchParams.get("termId");
  const assignmentId = url.searchParams.get("assignmentId");
  const { teacher, yearId, assignments } = await myContext(user);
  const term = termId ? await db.term.findUnique({ where: { id: termId } }) : null;
  if (!term || term.academicYearId !== yearId) throw new ApiError(400, "No such semester this year");

  if (assignmentId) {
    const single = assignments.find((a) => a.id === assignmentId);
    if (!single) throw new ApiError(403, "That class is not yours to reopen");
    const removed = await db.termCompletion.deleteMany({
      where: { termId: term.id, subjectAssignmentId: single.id },
    });
    await audit(user.id, "TERM_COMPLETION_REOPENED", "TermCompletion", term.id, `Reopened ${term.name} result for ${sectionLabelOf(single)} ${single.subject.name}`);
    return ok({
      done: true, reopened: true, termId: term.id, termName: term.name,
      assignmentId: single.id, sectionLabel: sectionLabelOf(single), subjectName: single.subject.name,
      reopenedCount: removed.count,
    });
  }

  const removed = await db.termCompletion.deleteMany({
    where: { termId: term.id, subjectAssignmentId: { in: assignments.map((a) => a.id) } },
  });
  await audit(user.id, "TERM_COMPLETION_REOPENED", "TermCompletion", term.id, `Reopened ${term.name} results for ${teacher.fullName} (${removed.count} classes)`);
  return ok({ done: true, reopened: true, termId: term.id, termName: term.name, reopenedCount: removed.count });
});
