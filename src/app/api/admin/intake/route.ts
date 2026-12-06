import { db } from "@/lib/db";
import { requireRole, readJson, ApiError, ok, route } from "@/lib/api";
import { currentYearId, audit } from "@/lib/compute";
import { hashPassword } from "@/lib/auth";
import { randomInt } from "crypto";

/**
 * FRONT OFFICE — New admissions (intake) desk.
 * GET  → the desk: grade 9 section balance board, recommended section,
 *        stats, next student-ID preview and the recent-intake ledger.
 * POST → enroll a batch of applicants: creates User + Student +
 *        StudentEnrollment in one transaction, issues IDs/emails/temp
 *        passwords, notifies the new students and the class teachers,
 *        and writes an audit row per student.
 */

const SECTION_CAPACITY = 55;
const AVATAR_COLORS = ["#28593F", "#96662A", "#4E5D78", "#A85B38", "#6B4A72", "#47805C", "#8A3B4A", "#2B6E6B", "#5E6B35", "#5C4033"];

type Applicant = {
  fullName: string;
  sex: string;
  guardianName?: string;
  guardianPhone?: string;
  address?: string;
};

/* -------------------------------------------------------------- */
/* GET — the desk                                                  */
/* -------------------------------------------------------------- */
export const GET = route(async () => {
  await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN");

  const yearId = await currentYearId();
  const [year, grade9] = await Promise.all([
    db.academicYear.findUnique({ where: { id: yearId } }),
    db.grade.findFirst({ where: { level: 9 } }),
  ]);
  if (!year) throw new ApiError(500, "No current academic year found");
  if (!grade9) throw new ApiError(500, "Grade 9 is not configured");

  const sections = await db.section.findMany({
    where: { gradeId: grade9.id },
    orderBy: { id: "asc" },
    include: { classTeacher: true },
  });
  if (!sections.length) throw new ApiError(500, "Grade 9 has no sections");

  const enrollments = await db.studentEnrollment.findMany({
    where: { isCurrent: true, sectionId: { in: sections.map((s) => s.id) } },
    include: { student: { select: { sex: true } } },
  });

  const sectionViews = sections.map((s) => {
    const mine = enrollments.filter((e) => e.sectionId === s.id);
    const girls = mine.filter((e) => e.student.sex === "F").length;
    return {
      id: s.id,
      label: `${grade9.name} ${s.name}`,
      room: s.room ?? "TBD",
      roster: mine.length,
      girls,
      boys: mine.length - girls,
      capacity: SECTION_CAPACITY,
      freeSeats: Math.max(0, SECTION_CAPACITY - mine.length),
      classTeacher: s.classTeacher ? { fullName: s.classTeacher.fullName, title: s.classTeacher.title } : null,
    };
  });

  // recommended = the section with the most free seats (ties → first by id)
  const recommended = [...sectionViews].sort(
    (a, b) => b.freeSeats - a.freeSeats || a.id.localeCompare(b.id),
  )[0].id;

  const total = enrollments.length;
  const girls = enrollments.filter((e) => e.student.sex === "F").length;

  // next student-ID preview (global max suffix + 1, same year prefix)
  const prefix = yearId.split("/")[0];
  const allIds = await db.student.findMany({ select: { id: true } });
  let maxSeq = 0;
  for (const s of allIds) {
    const m = /^ST-(\d{4})-(\d+)$/.exec(s.id);
    if (m) maxSeq = Math.max(maxSeq, Number(m[2]));
  }
  const nextIdPreview = `ST-${prefix}-${String(maxSeq + 1).padStart(4, "0")}`;

  // recent intake ledger — actual INTAKE_ENROLL audit rows
  const recentAudits = await db.auditLog.findMany({
    where: { action: "INTAKE_ENROLL" },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: { user: { select: { displayName: true } } },
  });
  const recentIds = [...new Set(recentAudits.map((a) => a.entityId))];
  const recentStudents = recentIds.length
    ? await db.student.findMany({
        where: { id: { in: recentIds } },
        include: { enrollments: { where: { isCurrent: true }, include: { section: true } } },
      })
    : [];
  const studentById = new Map(recentStudents.map((s) => [s.id, s]));
  const recent = recentAudits
    .map((a) => {
      const st = studentById.get(a.entityId);
      if (!st) return null;
      const en = st.enrollments[0];
      return {
        id: st.id,
        fullName: st.fullName,
        sex: st.sex,
        sectionId: en?.sectionId ?? "",
        sectionLabel: en ? `Grade 9${en.section.name}` : "—",
        rollNumber: en?.rollNumber ?? 0,
        when: a.createdAt.toISOString(),
        by: a.user?.displayName ?? "system",
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return ok({
    year: { id: year.id, name: year.name },
    grade: { id: grade9.id, name: grade9.name, stream: grade9.stream },
    sections: sectionViews,
    recommended,
    stats: {
      total,
      girls,
      boys: total - girls,
      freeSeats: sectionViews.reduce((acc, s) => acc + s.freeSeats, 0),
      avgSize: sectionViews.length ? Math.round(total / sectionViews.length) : 0,
    },
    nextIdPreview,
    recent,
    capacity: SECTION_CAPACITY,
  });
});

/* -------------------------------------------------------------- */
/* POST — enroll a batch                                           */
/* -------------------------------------------------------------- */
type EnrollBody = {
  applicants: Applicant[];
  mode?: "auto" | "pick";
  sectionId?: string;
};

function tempPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let pw = "css-";
  for (let i = 0; i < 6; i++) pw += alphabet[randomInt(alphabet.length)];
  return pw;
}

function slugEmail(fullName: string): string {
  const parts = fullName.trim().toLowerCase().split(/\s+/);
  const first = parts[0] ?? "student";
  const last = parts.length > 1 ? parts[parts.length - 1] : first;
  return `${first}.${last}`;
}

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export const POST = route(async (req) => {
  const admin = await requireRole("ACADEMIC_ADMIN", "SUPER_ADMIN");
  const body = await readJson<EnrollBody>(req);

  const applicants = Array.isArray(body.applicants) ? body.applicants : [];
  if (!applicants.length) throw new ApiError(400, "No applicants in the batch");
  if (applicants.length > 40) throw new ApiError(400, "A batch may enroll at most 40 students at once");
  for (const a of applicants) {
    const name = (a.fullName ?? "").trim().replace(/\s+/g, " ");
    if (name.length < 3 || name.length > 80) throw new ApiError(400, `"${a.fullName ?? ""}" — full name must be 3–80 characters`);
    if (!/^[A-Za-z][A-Za-z .'-]*$/.test(name)) throw new ApiError(400, `"${name}" — only letters, spaces, apostrophes and hyphens are allowed`);
    if (!["M", "F"].includes(a.sex)) throw new ApiError(400, `"${name}" — sex must be M or F`);
  }

  const mode = body.mode === "pick" ? "pick" : "auto";
  const yearId = await currentYearId();
  const [year, grade9] = await Promise.all([
    db.academicYear.findUnique({ where: { id: yearId } }),
    db.grade.findFirst({ where: { level: 9 } }),
  ]);
  if (!year || !grade9) throw new ApiError(500, "Academic structure is not configured");

  const sections = await db.section.findMany({
    where: { gradeId: grade9.id },
    orderBy: { id: "asc" },
    include: { classTeacher: { include: { user: true } } },
  });
  if (!sections.length) throw new ApiError(500, "Grade 9 has no sections to enroll into");

  if (mode === "pick") {
    const target = sections.find((s) => s.id === body.sectionId);
    if (!target) throw new ApiError(400, "Choose a valid Grade 9 section");
    const roster = await db.studentEnrollment.count({ where: { isCurrent: true, sectionId: target.id } });
    if (roster + applicants.length > SECTION_CAPACITY)
      throw new ApiError(400, `Grade 9${target.name} only has ${SECTION_CAPACITY - roster} free seat(s) — the batch needs ${applicants.length}`);
  }

  // ---- roll numbers: current max per section ----
  const rolls = new Map<string, number>();
  for (const s of sections) {
    const last = await db.studentEnrollment.findFirst({
      where: { isCurrent: true, sectionId: s.id },
      orderBy: { rollNumber: "desc" },
      select: { rollNumber: true },
    });
    rolls.set(s.id, last?.rollNumber ?? 0);
  }

  // ---- IDs & emails (globally unique) ----
  const prefix = yearId.split("/")[0];
  const allStudents = await db.student.findMany({ select: { id: true } });
  const existingIds = new Set(allStudents.map((s) => s.id));
  let maxSeq = 0;
  for (const s of allStudents) {
    const m = /^ST-(\d{4})-(\d+)$/.exec(s.id);
    if (m) maxSeq = Math.max(maxSeq, Number(m[2]));
  }
  const allEmails = new Set(
    (await db.user.findMany({ select: { email: true } })).map((u) => u.email.toLowerCase()),
  );

  type Issued = {
    id: string; userId: string; fullName: string; firstName: string; sex: string;
    email: string; tempPassword: string; sectionId: string; sectionLabel: string; rollNumber: number;
    guardianName: string | null; guardianPhone: string | null; address: string | null; avatarColor: string;
  };
  const issued: Issued[] = [];

  // live rosters for auto-balance
  const liveRoster = new Map<string, number>();
  for (const s of sections) {
    const c = await db.studentEnrollment.count({ where: { isCurrent: true, sectionId: s.id } });
    liveRoster.set(s.id, c);
  }
  const sortedSections = [...sections].sort(
    (a, b) => (liveRoster.get(a.id) ?? 0) - (liveRoster.get(b.id) ?? 0) || a.id.localeCompare(b.id),
  );

  for (const a of applicants) {
    const fullName = a.fullName.trim().replace(/\s+/g, " ");
    const firstName = fullName.split(" ")[0];

    // student id
    let id = "";
    do {
      maxSeq += 1;
      id = `ST-${prefix}-${String(maxSeq).padStart(4, "0")}`;
    } while (existingIds.has(id));
    existingIds.add(id);

    // email
    const base = slugEmail(fullName);
    let email = `${base}@student.csss.edu.et`;
    let n = 2;
    while (allEmails.has(email)) {
      email = `${base}${n}@student.csss.edu.et`;
      n += 1;
    }
    allEmails.add(email);

    // section assignment
    let sectionId: string;
    if (mode === "pick") {
      sectionId = body.sectionId as string;
    } else {
      const target = sortedSections.reduce((best, s) =>
        (liveRoster.get(s.id) ?? 0) < (liveRoster.get(best.id) ?? 0) ? s : best,
      sortedSections[0]);
      sectionId = target.id;
    }
    const section = sections.find((s) => s.id === sectionId)!;
    liveRoster.set(sectionId, (liveRoster.get(sectionId) ?? 0) + 1);
    const rollNumber = (rolls.get(sectionId) ?? 0) + 1;
    rolls.set(sectionId, rollNumber);

    const pw = tempPassword();

    issued.push({
      id,
      userId: `U-${id}`,
      fullName,
      firstName,
      sex: a.sex,
      email,
      tempPassword: pw,
      sectionId,
      sectionLabel: `${grade9.name} ${section.name}`,
      rollNumber,
      guardianName: (a.guardianName ?? "").trim() || null,
      guardianPhone: (a.guardianPhone ?? "").trim() || null,
      address: (a.address ?? "").trim() || null,
      avatarColor: AVATAR_COLORS[hashStr(id) % AVATAR_COLORS.length],
    });
  }

  // ---- one transaction: users + students + enrollments + welcome notifications ----
  await db.$transaction([
    db.user.createMany({
      data: issued.map((s) => ({
        id: s.userId,
        email: s.email,
        passwordHash: hashPassword(s.tempPassword),
        role: "STUDENT" as const,
        displayName: s.fullName,
        avatarColor: s.avatarColor,
        mustResetPassword: true, // one-time password — student sets their own at first sign-in
      })),
    }),
    db.student.createMany({
      data: issued.map((s) => ({
        id: s.id,
        userId: s.userId,
        fullName: s.fullName,
        firstName: s.firstName,
        sex: s.sex,
        photoSynthetic: true,
        guardianName: s.guardianName,
        guardianPhone: s.guardianPhone,
        address: s.address,
      })),
    }),
    db.studentEnrollment.createMany({
      data: issued.map((s) => ({
        id: `EN-${s.id}-${yearId.replace("/", "-")}`,
        studentId: s.id,
        academicYearId: yearId,
        gradeId: grade9.id,
        sectionId: s.sectionId,
        rollNumber: s.rollNumber,
        isCurrent: true,
      })),
    }),
    db.notification.createMany({
      data: issued.map((s) => ({
        userId: s.userId,
        type: "ANNOUNCEMENT",
        title: "Welcome to Comboni",
        body: `Your student record is live: ${s.id} · ${s.sectionLabel} · Roll No. ${String(s.rollNumber).padStart(2, "0")}. Always more, always better!`,
        link: "home",
      })),
    }),
  ]);

  // ---- class-teacher notifications (one per receiving section) ----
  const bySection = new Map<string, Issued[]>();
  for (const s of issued) {
    const list = bySection.get(s.sectionId) ?? [];
    list.push(s);
    bySection.set(s.sectionId, list);
  }
  const teacherNotifs: { userId: string; type: string; title: string; body: string; link: string }[] = [];
  for (const [sectionId, list] of bySection) {
    const section = sections.find((s) => s.id === sectionId)!;
    const teacherUser = section.classTeacher?.user;
    if (teacherUser) {
      teacherNotifs.push({
        userId: teacherUser.id,
        type: "ANNOUNCEMENT",
        title: `${list.length} new student${list.length > 1 ? "s" : ""} joined ${grade9.name} ${section.name}`,
        body: `${list.map((s) => s.fullName).join(", ")} enrolled via the front office. Their records are live in your class register.`,
        link: "home",
      });
    }
  }
  if (teacherNotifs.length) {
    await db.notification.createMany({ data: teacherNotifs });
  }

  // ---- audit: one row per student ----
  for (const s of issued) {
    await audit(
      admin.id,
      "INTAKE_ENROLL",
      "Student",
      s.id,
      `Enrolled via front-office intake → ${s.sectionLabel} · Roll ${String(s.rollNumber).padStart(2, "0")} · ID ${s.id} · Guardian ${s.guardianName ?? "on file"}`,
    );
  }

  return ok(
    {
      issued: issued.map((s) => ({
        id: s.id,
        fullName: s.fullName,
        sex: s.sex,
        email: s.email,
        tempPassword: s.tempPassword,
        sectionId: s.sectionId,
        sectionLabel: s.sectionLabel,
        rollNumber: s.rollNumber,
        guardianName: s.guardianName ?? "—",
        avatarColor: s.avatarColor,
      })),
      counts: {
        students: issued.length,
        notifications: issued.length + teacherNotifs.length,
        audits: issued.length,
      },
    },
    201,
  );
});
