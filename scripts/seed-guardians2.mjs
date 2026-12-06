/**
 * One-off seed: two more guardian portal accounts, deliberately UNLINKED
 * (except one demo link) so the admin "link a family portal account" flow
 * has real accounts to pick from.
 *
 *   1. Mr. Abebe Tadesse — father, no links yet (the E2E link candidate)
 *   2. Mrs. Almaz Wolde — grandmother, linked to one Grade 12 student
 *      (keeps her porch meaningful without touching the demo families)
 *
 * Idempotent: re-running updates in place / skips what exists.
 */
import { db } from "../src/lib/db";
import { hashPassword } from "../src/lib/auth";

const ACCOUNTS = [
  {
    email: "abebe.tadesse@parent.csss.edu.et",
    displayName: "Mr. Abebe Tadesse",
    avatarColor: "#1F4731",
    links: [],
  },
  {
    email: "almaz.wolde@parent.csss.edu.et",
    displayName: "Mrs. Almaz Wolde",
    avatarColor: "#5A4A7A",
    links: [{ studentId: "ST-2026-0360", relation: "Grandmother" }], // a Grade 12 student
  },
];

async function main() {
  for (const acc of ACCOUNTS) {
    let user = await db.user.findUnique({ where: { email: acc.email } });
    if (!user) {
      user = await db.user.create({
        data: {
          email: acc.email,
          passwordHash: hashPassword("comboni2026"),
          role: "GUARDIAN",
          displayName: acc.displayName,
          avatarColor: acc.avatarColor,
        },
      });
      console.log("created", user.email);
    } else {
      await db.user.update({ where: { id: user.id }, data: { role: "GUARDIAN", displayName: acc.displayName } });
      console.log("exists", user.email);
    }
    for (const l of acc.links) {
      const student = await db.student.findUnique({ where: { id: l.studentId }, select: { id: true, fullName: true } });
      if (!student) { console.log("skip missing student", l.studentId); continue; }
      const existing = await db.guardianLink.findUnique({
        where: { guardianUserId_studentId: { guardianUserId: user.id, studentId: l.studentId } },
      });
      if (!existing) {
        await db.guardianLink.create({ data: { guardianUserId: user.id, studentId: l.studentId, relation: l.relation } });
        console.log("linked", user.displayName, "→", student.fullName, `(${l.relation})`);
      } else {
        console.log("link exists", user.displayName, "→", student.fullName);
      }
    }
  }
  const total = await db.user.count({ where: { role: "GUARDIAN" } });
  console.log("guardian accounts total:", total);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
