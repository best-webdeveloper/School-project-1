import { db } from "@/lib/db";
import { requireRole, readJson, ApiError, ok, route } from "@/lib/api";
import { audit } from "@/lib/compute";

/**
 * Guardian outreach log — POST a new outreach entry (phone call, meeting,
 * visit, letter) for one student. The record keeps the connection alive:
 * it appears in the student workspace Guardian tab, and every entry is
 * audited. Class teachers may also log outreach for their own section.
 */

type Ctx = { params: Promise<{ id: string }> };

const CHANNELS = ["PHONE", "MEETING", "VISIT", "LETTER"] as const;
const OUTCOMES = ["ACKNOWLEDGED", "FOLLOW_UP", "NO_CONTACT", "RESOLVED"] as const;

type Body = {
  channel?: string;
  summary?: string;
  outcome?: string;
  followUp?: boolean;
};

export const POST = route<Ctx>(async (req, ctx) => {
  const staff = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN", "CLASS_TEACHER");
  const { id } = await ctx.params;

  const body = await readJson<Body>(req);
  const channel = (body.channel ?? "").toUpperCase();
  const outcome = (body.outcome ?? "").toUpperCase();
  const summary = (body.summary ?? "").trim();

  if (!CHANNELS.includes(channel as (typeof CHANNELS)[number]))
    throw new ApiError(400, "Choose a valid contact channel");
  if (!OUTCOMES.includes(outcome as (typeof OUTCOMES)[number]))
    throw new ApiError(400, "Choose a valid outcome");
  if (summary.length < 3 || summary.length > 600)
    throw new ApiError(400, "The summary must be 3–600 characters");

  const student = await db.student.findUnique({
    where: { id },
    include: { enrollments: { where: { isCurrent: true }, include: { section: true } } },
  });
  if (!student) throw new ApiError(404, "Student not found");
  const current = student.enrollments[0];

  // class teachers may only log outreach for students in their own section
  if (staff.role === "CLASS_TEACHER") {
    const teacher = await db.teacher.findUnique({ where: { userId: staff.id } });
    if (!teacher || teacher.id !== current?.section.classTeacherId)
      throw new ApiError(403, "As class teacher you can log outreach for your own section only");
  }

  const entry = await db.outreachLog.create({
    data: {
      studentId: id,
      userId: staff.id,
      channel,
      summary,
      outcome,
      followUp: body.followUp === true,
    },
    include: { user: { select: { displayName: true, role: true } } },
  });

  await audit(
    staff.id,
    "OUTREACH_LOG",
    "OutreachLog",
    entry.id,
    `Guardian ${channel.toLowerCase()} logged for ${student.fullName} — outcome ${outcome}${body.followUp === true ? " · follow-up flagged" : ""}`,
  );

  return ok(
    {
      id: entry.id,
      channel: entry.channel,
      summary: entry.summary,
      outcome: entry.outcome,
      followUp: entry.followUp,
      createdAt: entry.createdAt,
      by: entry.user ? { displayName: entry.user.displayName, role: entry.user.role } : null,
    },
    201,
  );
});
