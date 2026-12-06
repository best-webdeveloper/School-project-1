/**
 * One-off seed: the demo guardian portal account.
 *
 *   Mrs. Ejigu Lema — real guardian name from the Grade 9/10 roster —
 *   mother of Kassa (9A), Dinknesh (9B) and Ibrahim (10A).
 *
 * Creates:
 *   1. GUARDIAN user (email ejigu.lema@parent.csss.edu.et · comboni2026)
 *   2. GuardianLinks to her three children
 *   3. Lesson attendance for sections 9A / 9B / 10A (Sept 7–25, the same
 *      recorded window Grade 11 already has) so the family cards carry
 *      real attendance chips — and the class registers of Ms. Tigist,
 *      Ms. Kalkidan and Ms. Aberash come alive too.
 *   4. An outreach ledger entry (phone call re: Kassa's absences)
 *   5. A DIRECT conversation with Ms. Tigist Ayele (9A class teacher)
 *   6. A welcome notification
 *
 * Idempotent: re-running updates in place / skips what exists.
 */
import { db } from "../src/lib/db";
import { hashPassword } from "../src/lib/auth";

const GUARDIAN_EMAIL = "ejigu.lema@parent.csss.edu.et";
const CHILDREN = [
  { studentId: "ST-2026-0242", relation: "Mother" }, // Kassa Ejigu Lema · 9A
  { studentId: "ST-2026-0263", relation: "Mother" }, // Dinknesh Ejigu Lema · 9B
  { studentId: "ST-2026-0284", relation: "Mother" }, // Ibrahim Ejigu Lema · 10A
];
const SECTIONS = ["9A", "9B", "10A"];

// September 2026 school days already recorded for Grade 11
const DATES = [7, 8, 9, 10, 11, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25].map(
  (d) => new Date(Date.UTC(2026, 8, d)), // month 8 = September
);

// deterministic pseudo-random so re-runs are stable
let seed = 42;
function rnd() {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}

async function main() {
  /* ---------- 1. the guardian user ---------- */
  let user = await db.user.findUnique({ where: { email: GUARDIAN_EMAIL } });
  if (!user) {
    user = await db.user.create({
      data: {
        email: GUARDIAN_EMAIL,
        passwordHash: hashPassword("comboni2026"),
        role: "GUARDIAN",
        displayName: "Mrs. Ejigu Lema",
        avatarColor: "#B47F33",
      },
    });
    console.log("created guardian user", user.id);
  } else {
    await db.user.update({
      where: { id: user.id },
      data: { role: "GUARDIAN", displayName: "Mrs. Ejigu Lema" },
    });
    console.log("guardian user already exists — ensured role");
  }

  /* ---------- 2. family links ---------- */
  for (const c of CHILDREN) {
    const student = await db.student.findUnique({ where: { id: c.studentId } });
    if (!student) throw new Error(`student ${c.studentId} not found`);
    await db.guardianLink.upsert({
      where: { guardianUserId_studentId: { guardianUserId: user.id, studentId: c.studentId } },
      create: { guardianUserId: user.id, studentId: c.studentId, relation: c.relation },
      update: {},
    });
  }
  console.log("linked", CHILDREN.length, "children");

  /* ---------- 3. attendance for 9A / 9B / 10A ---------- */
  const existing = await db.attendance.count({ where: { academicYearId: "2026/27", student: { enrollments: { some: { sectionId: { in: SECTIONS }, isCurrent: true } } } } });
  if (existing > 0) {
    console.log("attendance already present for these sections:", existing, "rows — skipping");
  } else {
    const year = await db.academicYear.findUnique({ where: { id: "2026/27" } });
    const slots = await db.timetableSlot.findMany({
      where: { subjectAssignment: { sectionId: { in: SECTIONS }, academicYearId: "2026/27" } },
      include: { subjectAssignment: true },
    });
    const students = await db.studentEnrollment.findMany({
      where: { sectionId: { in: SECTIONS }, isCurrent: true },
      select: { studentId: true, sectionId: true },
    });
    const rows = [];
    for (const date of DATES) {
      const dow = date.getUTCDay(); // 1=Mon .. 5=Fri
      for (const { studentId, sectionId } of students) {
        for (const slot of slots.filter((s) => s.subjectAssignment.sectionId === sectionId && s.dayOfWeek === dow)) {
          const r = rnd();
          let status = "PRESENT";
          if (r > 0.985) status = "EXCUSED";
          else if (r > 0.965) status = "ABSENT";
          else if (r > 0.93) status = "LATE";
          // Kassa (the demo story): a handful of health-related absences
          if (studentId === "ST-2026-0242" && (date.getUTCDate() === 16 || date.getUTCDate() === 17 || date.getUTCDate() === 18) && r > 0.3) {
            status = "ABSENT";
          }
          rows.push({
            studentId,
            date,
            slotId: slot.id,
            subjectId: slot.subjectAssignment.subjectId,
            teacherId: slot.subjectAssignment.teacherId,
            status,
            academicYearId: year.id,
            recordedAt: date,
          });
        }
      }
    }
    // chunked createMany (SQLite variable limits)
    for (let i = 0; i < rows.length; i += 500) {
      await db.attendance.createMany({ data: rows.slice(i, i + 500) });
    }
    console.log("seeded", rows.length, "attendance rows across", SECTIONS.join(", "));
  }

  /* ---------- 4. outreach entry (the school → family call) ---------- */
  const tigist = await db.teacher.findFirst({ where: { fullName: { contains: "Tigist" } }, include: { user: true } });
  const kassa = await db.student.findUnique({ where: { id: "ST-2026-0242" } });
  const hasOutreach = await db.outreachLog.count({ where: { studentId: "ST-2026-0242" } });
  if (tigist?.user && kassa && hasOutreach === 0) {
    await db.outreachLog.create({
      data: {
        studentId: kassa.id,
        userId: tigist.user.id,
        channel: "PHONE",
        summary: "Called Kassa's mother about his three days of absence. She explained a short illness and will send a written note with him tomorrow. Agreed to check in again next week.",
        outcome: "ACKNOWLEDGED",
        followUp: true,
      },
    });
    console.log("outreach entry created (phone call re: Kassa)");
  } else {
    console.log("outreach entry exists or teacher missing — skipped");
  }

  /* ---------- 5. conversation with the 9A class teacher ---------- */
  if (tigist?.user) {
    let conversation = await db.conversation.findFirst({
      where: {
        type: "DIRECT",
        AND: [
          { participants: { some: { userId: user.id } } },
          { participants: { some: { userId: tigist.user.id } } },
        ],
      },
    });
    if (!conversation) {
      conversation = await db.conversation.create({ data: { type: "DIRECT", createdById: tigist.user.id } });
      await db.conversationParticipant.createMany({
        data: [
          { conversationId: conversation.id, userId: user.id },
          { conversationId: conversation.id, userId: tigist.user.id, studentId: "ST-2026-0242" },
        ],
      });
      const msgs = [
        {
          senderId: tigist.user.id,
          body: "Good afternoon Mrs. Ejigu — Ms. Tigist here, Kassa's class teacher. I called earlier about his absence this week. Thank you for taking the time to talk it through.",
          at: new Date(Date.UTC(2026, 8, 18, 14, 30)),
        },
        {
          senderId: user.id,
          body: "Thank you for calling, Ms. Tigist. Kassa was unwell for a few days but he is much better now. I will send the written note with him tomorrow morning.",
          at: new Date(Date.UTC(2026, 8, 18, 15, 5)),
        },
        {
          senderId: tigist.user.id,
          body: "That is all we need — get well soon to him. His mathematics result this month was one of the stronger papers in the class, so we are keen to have him back in full swing.",
          at: new Date(Date.UTC(2026, 8, 18, 15, 20)),
        },
      ];
      for (const m of msgs) {
        await db.message.create({
          data: { conversationId: conversation.id, senderId: m.senderId, body: m.body, sentAt: m.at },
        });
      }
      await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: msgs[msgs.length - 1].at } });
      console.log("conversation + 3 messages created");
    } else {
      console.log("conversation exists — skipped");
    }
  }

  /* ---------- 6. welcome notification ---------- */
  const hasWelcome = await db.notification.count({ where: { userId: user.id, type: "SYSTEM" } });
  if (hasWelcome === 0) {
    await db.notification.create({
      data: {
        userId: user.id,
        type: "SYSTEM",
        title: "Welcome to the family portal",
        body: "Your account is now linked to Kassa (9A), Dinknesh (9B) and Ibrahim (10A) — their report cards, attendance and class news are all here.",
        link: "home",
      },
    });
    console.log("welcome notification created");
  }

  await db.$disconnect();
  console.log("GUARDIAN SEED COMPLETE");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
