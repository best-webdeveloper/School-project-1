/**
 * COMBONI SCHOOL OS — SEED
 * Real data: Grade 11 rosters (sections A–E) verbatim from the school's official list.
 * Everything unsupplied is clearly-fictional demo content.
 * Deterministic: seeded RNG so every run yields the same demo.
 */
import { PrismaClient } from "@prisma/client";
import { scryptSync, randomBytes } from "crypto";
import { readFileSync } from "fs";
import * as path from "path";

const db = new PrismaClient();

// ---------- deterministic RNG ----------
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rng(seed: string) {
  let a = hashStr(seed);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(r: () => number, arr: T[]): T => arr[Math.floor(r() * arr.length)];

// ---------- password hashing (same scheme as src/lib/auth) ----------
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

// ---------- constants ----------
const SCHOOL = {
  name: "Saint Daniel Comboni Catholic Secondary & Preparatory School",
  short: "Comboni Senior Secondary School",
  city: "Hawassa, Sidama Region, Ethiopia",
  founded: 1991,
  principal: "Sr. Lucia Disconsi, CMS",
  motto: "Always More, Always Better — for God & Our Country",
};

const SUBJECTS: { id: string; name: string; code: string; color: string; icon: string; description: string }[] = [
  { id: "MAT", name: "Mathematics", code: "MAT-11", color: "#4E5D78", icon: "Sigma", description: "The language of pattern and proof — algebra, calculus foundations and statistics." },
  { id: "PHY", name: "Physics", code: "PHY-11", color: "#A85B38", icon: "Atom", description: "Mechanics, electricity and waves with weekly laboratory practicals." },
  { id: "CHE", name: "Chemistry", code: "CHE-11", color: "#6B4A72", icon: "FlaskConical", description: "Physical, organic and analytical chemistry with lab work." },
  { id: "BIO", name: "Biology", code: "BIO-11", color: "#47805C", icon: "Dna", description: "Cell biology, genetics, human systems and ecology." },
  { id: "ENG", name: "English", code: "ENG-11", color: "#8A3B4A", icon: "BookOpen", description: "Language skills, literature and communicative competence." },
  { id: "CIV", name: "Civics & Ethical Education", code: "CIV-11", color: "#2B6E6B", icon: "Scale", description: "Democracy, civic responsibility and moral reasoning." },
  { id: "GEO", name: "Geography", code: "GEO-11", color: "#5E6B35", icon: "Globe2", description: "Physical and human geography of Ethiopia and the world." },
  { id: "HIS", name: "History", code: "HIS-11", color: "#5C4033", icon: "Landmark", description: "Ethiopian and world history from antiquity to modern times." },
  { id: "ECO", name: "Economics", code: "ECO-11", color: "#8A5A6E", icon: "TrendingUp", description: "Micro and macroeconomics for the social science stream." },
  { id: "BUS", name: "Business", code: "BUS-11", color: "#35788A", icon: "Briefcase", description: "Entrepreneurship, accounting and business management." },
  { id: "ICT", name: "ICT", code: "ICT-11", color: "#4A4A5A", icon: "Monitor", description: "Information & communication technology fundamentals." },
  { id: "PED", name: "Physical Education", code: "PED-11", color: "#6E8A5A", icon: "Volleyball", description: "Sports, athletics and healthy living." },
  { id: "REL", name: "Religious Education", code: "REL-11", color: "#94742B", icon: "Church", description: "Catholic formation with an ecumenical option." },
  { id: "AMH", name: "Amharic", code: "AMH-09", color: "#6B4226", icon: "Languages", description: "Amharic language and literature for the general cycle." },
];

const TEACHERS: { id: string; fullName: string; title: string; subjectTaught: string; subjectId: string; phone: string }[] = [
  { id: "TC-0001", fullName: "Alemayehu Bekele", title: "Mr.", subjectTaught: "Mathematics", subjectId: "MAT", phone: "+251 911 234 501" },
  { id: "TC-0002", fullName: "Yonas Girma", title: "Mr.", subjectTaught: "Physics", subjectId: "PHY", phone: "+251 911 234 502" },
  { id: "TC-0003", fullName: "Selamawit Haile", title: "Ms.", subjectTaught: "Chemistry", subjectId: "CHE", phone: "+251 911 234 503" },
  { id: "TC-0004", fullName: "Getachew Worku", title: "Mr.", subjectTaught: "Biology", subjectId: "BIO", phone: "+251 911 234 504" },
  { id: "TC-0005", fullName: "Rahel Tesfaye", title: "Ms.", subjectTaught: "English", subjectId: "ENG", phone: "+251 911 234 505" },
  { id: "TC-0006", fullName: "Tesfaye Wolde", title: "Mr.", subjectTaught: "Civics & Ethical Education", subjectId: "CIV", phone: "+251 911 234 506" },
  { id: "TC-0007", fullName: "Marta Abebe", title: "Sr.", subjectTaught: "Religious Education", subjectId: "REL", phone: "+251 911 234 507" },
  { id: "TC-0008", fullName: "Samuel Kassa", title: "Mr.", subjectTaught: "Physical Education", subjectId: "PED", phone: "+251 911 234 508" },
  { id: "TC-0009", fullName: "Daniel Mekonnen", title: "Mr.", subjectTaught: "Mathematics", subjectId: "MAT", phone: "+251 911 234 509" },
  { id: "TC-0010", fullName: "Hiwot Alemu", title: "Ms.", subjectTaught: "Geography", subjectId: "GEO", phone: "+251 911 234 510" },
  { id: "TC-0011", fullName: "Solomon Tadesse", title: "Mr.", subjectTaught: "History", subjectId: "HIS", phone: "+251 911 234 511" },
  { id: "TC-0012", fullName: "Meseret Girma", title: "Ms.", subjectTaught: "Economics", subjectId: "ECO", phone: "+251 911 234 512" },
  { id: "TC-0013", fullName: "Biniyam Assefa", title: "Mr.", subjectTaught: "Business", subjectId: "BUS", phone: "+251 911 234 513" },
  { id: "TC-0014", fullName: "Tigist Ayele", title: "Ms.", subjectTaught: "Mathematics", subjectId: "MAT", phone: "+251 911 234 514" },
  { id: "TC-0015", fullName: "Fikru Getaneh", title: "Mr.", subjectTaught: "Mathematics", subjectId: "MAT", phone: "+251 911 234 515" },
  { id: "TC-0016", fullName: "Andargachew Tsegaye", title: "Mr.", subjectTaught: "Mathematics", subjectId: "MAT", phone: "+251 911 234 516" },
  { id: "TC-0017", fullName: "Zeyneba Mohammed", title: "Ms.", subjectTaught: "Mathematics", subjectId: "MAT", phone: "+251 911 234 517" },
  { id: "TC-0018", fullName: "Kebede Wolde", title: "Mr.", subjectTaught: "Physics", subjectId: "PHY", phone: "+251 911 234 518" },
  { id: "TC-0019", fullName: "Bekelech Girma", title: "Ms.", subjectTaught: "Chemistry", subjectId: "CHE", phone: "+251 911 234 519" },
  { id: "TC-0020", fullName: "Aster Mengistu", title: "Ms.", subjectTaught: "Biology", subjectId: "BIO", phone: "+251 911 234 520" },
  { id: "TC-0021", fullName: "Hanna Solomon", title: "Ms.", subjectTaught: "English", subjectId: "ENG", phone: "+251 911 234 521" },
  { id: "TC-0022", fullName: "Petros Abebe", title: "Mr.", subjectTaught: "English", subjectId: "ENG", phone: "+251 911 234 522" },
  { id: "TC-0023", fullName: "Aberash Fikre", title: "Ms.", subjectTaught: "Amharic", subjectId: "AMH", phone: "+251 911 234 523" },
  { id: "TC-0024", fullName: "Chala Desta", title: "Mr.", subjectTaught: "ICT", subjectId: "ICT", phone: "+251 911 234 524" },
  { id: "TC-0025", fullName: "Genet Tadesse", title: "Ms.", subjectTaught: "Geography", subjectId: "GEO", phone: "+251 911 234 525" },
  { id: "TC-0026", fullName: "Wondimu Legesse", title: "Mr.", subjectTaught: "History", subjectId: "HIS", phone: "+251 911 234 526" },
  { id: "TC-0027", fullName: "Kalkidan Bekele", title: "Ms.", subjectTaught: "English", subjectId: "ENG", phone: "+251 911 234 527" },
  { id: "TC-0028", fullName: "Mulugeta Ayalew", title: "Mr.", subjectTaught: "English", subjectId: "ENG", phone: "+251 911 234 528" },
];

// (grade-11 class teachers)
const CLASS_TEACHERS: Record<string, string> = {
  "11A": "TC-0002", // Mr. Yonas Girma (Physics) — demo chain
  "11B": "TC-0003",
  "11C": "TC-0005",
  "11D": "TC-0010",
  "11E": "TC-0011",
  "12A": "TC-0004",
  "12B": "TC-0012",
  "10A": "TC-0023",
  "10B": "TC-0019",
  "9A": "TC-0014",
  "9B": "TC-0027",
};

const AVATAR_COLORS = ["#28593F", "#96662A", "#4E5D78", "#A85B38", "#6B4A72", "#47805C", "#8A3B4A", "#2B6E6B", "#5E6B35", "#5C4033"];

// ---------- parse real Grade 11 roster ----------
type RosterEntry = { section: string; roll: number; fullName: string; sex: "M" | "F"; isNew: boolean };
function parseRoster(): RosterEntry[] {
  const txt = readFileSync(path.join(__dirname, "grade11-roster.txt"), "utf-8");
  const lines = txt.split("\n").map((l) => l.replace(/\f/g, ""));
  const entries: RosterEntry[] = [];
  let section = "";
  let unnumberedRoll = 0;
  for (const raw of lines) {
    const line = raw.trimEnd();
    // section headers — "NAME (11A)" column titles, or bare "11B" lines
    const secMatch = line.match(/NAME\s*\(\s*(11[A-E])\s*\)/) || line.match(/^\s{10,}(11[A-E])\s*$/);
    if (secMatch) {
      section = secMatch[1];
      unnumberedRoll = 0;
      continue;
    }
    // numbered row
    const m = line.match(/^\s*(\d+)\s+(.+?)\s+([MF])\s*$/);
    if (m && section) {
      let name = m[2].trim();
      let isNew = false;
      if (name.endsWith("(N)")) {
        name = name.slice(0, -3).trim();
        isNew = true;
      }
      entries.push({ section, roll: parseInt(m[1]), fullName: name.replace(/\s+/g, " "), sex: m[3] as "M" | "F", isNew });
      continue;
    }
    // unnumbered row (11E) — may carry an "(N)" new-student marker
    const u = line.match(/^\s*([A-Z][A-Z'() ]+?)\s+([MF])\s*$/);
    if (u && section === "11E" && u[1].length > 3) {
      let name = u[1].trim();
      let isNew = false;
      if (name.endsWith("(N)")) {
        name = name.slice(0, -3).trim();
        isNew = true;
      }
      unnumberedRoll++;
      entries.push({ section, roll: unnumberedRoll, fullName: name.replace(/\s+/g, " "), sex: u[2] as "M" | "F", isNew });
    }
  }
  return entries;
}

// ---------- fictional name pools for other grades ----------
const FIRST_M = ["Abebe", "Berhanu", "Chalachew", "Dawit", "Ermias", "Fasil", "Girum", "Habtamu", "Ibrahim", "Jemal", "Kassa", "Lencho", "Mulugeta", "Nardos" /*f*/];
const FIRST_F = ["Almaz", "Bethlehem", "Chaltu", "Desta", "Ejigu", "Frehiwot", "Genet", "Hirut", "Ifa", "Jermt", "Kalkidan", "Lensa", "Marta", "Nigist"];
const FIRSTS = { M: ["Abebe", "Berhanu", "Chalachew", "Dawit", "Ermias", "Fasil", "Girum", "Habtamu", "Ibrahim", "Jemal", "Kassa", "Mulugeta", "Nahom", "Obsa", "Paulos", "Robel", "Sisay", "Tariku", "Umer", "Wubshet", "Yohannes", "Zerihun"], F: ["Almaz", "Bethlehem", "Chaltu", "Dinknesh", "Frehiwot", "Genet", "Hirut", "Kidist", "Lensa", "Marta", "Nigist", "Roman", "Sara", "Tigist", "Wubet", "Yodit", "Zewditu", "Meron", "Hanan", "Selam"] };
const MIDDLES = ["Abebe", "Bekele", "Desta", "Ejigu", "Fikre", "Gebre", "Haile", "Kebede", "Lema", "Mekonnen", "Nigatu", "Oda", "Tesfaye", "Worku", "Yirga", "Zeleke"];
const LASTS = ["Assefa", "Bekele", "Desta", "Gebre", "Haile", "Kassa", "Mengistu", "Tadesse", "Wolde", "Ayele", "Girma", "Lema", "Nigussie", "Sisay", "Terefe", "Getu"];

function fictionalName(r: () => number) {
  const sex: "M" | "F" = r() > 0.5 ? "M" : "F";
  const first = pick(r, FIRSTS[sex]);
  const middle = pick(r, MIDDLES);
  const last = pick(r, LASTS);
  return { fullName: `${first} ${middle} ${last}`, sex, first };
}

// ---------- timetable ----------
const PERIODS = [
  { start: 450, end: 500 }, // 07:30–08:20
  { start: 510, end: 560 }, // 08:30–09:20
  { start: 570, end: 620 }, // 09:30–10:20
  { start: 650, end: 700 }, // 10:50–11:40
  { start: 710, end: 760 }, // 11:50–12:40
  { start: 840, end: 890 }, // 14:00–14:50
  { start: 900, end: 950 }, // 15:00–15:50
];
const DAYS = [1, 2, 3, 4, 5]; // Mon–Fri

// section → subject quotas (weekly periods)
const SECTION_PLAN: Record<string, Record<string, number>> = {
  "9A": { MAT: 6, ENG: 5, AMH: 3, BIO: 3, CHE: 3, PHY: 4, GEO: 3, HIS: 3, CIV: 2, ICT: 1, PED: 1, REL: 1 },
  "9B": { MAT: 6, ENG: 5, AMH: 3, BIO: 3, CHE: 3, PHY: 4, GEO: 3, HIS: 3, CIV: 2, ICT: 1, PED: 1, REL: 1 },
  "10A": { MAT: 6, ENG: 5, AMH: 3, BIO: 3, CHE: 3, PHY: 4, GEO: 3, HIS: 3, CIV: 2, ICT: 1, PED: 1, REL: 1 },
  "10B": { MAT: 6, ENG: 5, AMH: 3, BIO: 3, CHE: 3, PHY: 4, GEO: 3, HIS: 3, CIV: 2, ICT: 1, PED: 1, REL: 1 },
  "11A": { MAT: 6, PHY: 5, CHE: 5, BIO: 5, ENG: 5, CIV: 2, REL: 1, PED: 1 },
  "11B": { MAT: 6, PHY: 5, CHE: 5, BIO: 5, ENG: 5, CIV: 2, REL: 1, PED: 1 },
  "11C": { MAT: 6, PHY: 5, CHE: 5, BIO: 5, ENG: 5, CIV: 2, REL: 1, PED: 1 },
  "11D": { MAT: 6, GEO: 5, HIS: 5, ECO: 5, BUS: 4, ENG: 5, CIV: 2, REL: 1, PED: 1 },
  "11E": { MAT: 6, GEO: 5, HIS: 5, ECO: 5, BUS: 4, ENG: 5, CIV: 2, REL: 1, PED: 1 },
  "12A": { MAT: 6, PHY: 5, CHE: 5, BIO: 5, ENG: 5, CIV: 2, REL: 1, PED: 1 },
  "12B": { MAT: 6, GEO: 5, HIS: 5, ECO: 5, BUS: 4, ENG: 5, CIV: 2, REL: 1, PED: 1 },
};

// (section, subject) → teacher id
const ASSIGN_TEACHER: Record<string, string> = {
  "9A|MAT": "TC-0014", "9B|MAT": "TC-0014",
  "10A|MAT": "TC-0015", "10B|MAT": "TC-0015",
  "11A|MAT": "TC-0001", "11B|MAT": "TC-0001", "11C|MAT": "TC-0001",
  "11D|MAT": "TC-0009", "11E|MAT": "TC-0009",
  "12A|MAT": "TC-0016", "12B|MAT": "TC-0017",
  "9A|PHY": "TC-0018", "9B|PHY": "TC-0018", "10A|PHY": "TC-0018", "10B|PHY": "TC-0018",
  "11A|PHY": "TC-0002", "11B|PHY": "TC-0002", "11C|PHY": "TC-0002", "12A|PHY": "TC-0002",
  "9A|CHE": "TC-0019", "9B|CHE": "TC-0019", "10A|CHE": "TC-0019", "10B|CHE": "TC-0019",
  "11A|CHE": "TC-0003", "11B|CHE": "TC-0003", "11C|CHE": "TC-0003", "12A|CHE": "TC-0003",
  "9A|BIO": "TC-0020", "9B|BIO": "TC-0020", "10A|BIO": "TC-0020", "10B|BIO": "TC-0020",
  "11A|BIO": "TC-0004", "11B|BIO": "TC-0004", "11C|BIO": "TC-0004", "12A|BIO": "TC-0004",
  "9A|ENG": "TC-0027", "9B|ENG": "TC-0027", "10A|ENG": "TC-0028", "10B|ENG": "TC-0028",
  "11A|ENG": "TC-0005", "11B|ENG": "TC-0005", "11C|ENG": "TC-0005",
  "11D|ENG": "TC-0021", "11E|ENG": "TC-0021", "12A|ENG": "TC-0022", "12B|ENG": "TC-0022",
  "9A|AMH": "TC-0023", "9B|AMH": "TC-0023", "10A|AMH": "TC-0023", "10B|AMH": "TC-0023",
  "9A|GEO": "TC-0025", "9B|GEO": "TC-0025", "10A|GEO": "TC-0025", "10B|GEO": "TC-0025",
  "11D|GEO": "TC-0010", "11E|GEO": "TC-0010", "12B|GEO": "TC-0010",
  "9A|HIS": "TC-0026", "9B|HIS": "TC-0026", "10A|HIS": "TC-0026", "10B|HIS": "TC-0026",
  "11D|HIS": "TC-0011", "11E|HIS": "TC-0011", "12B|HIS": "TC-0011",
  "11D|ECO": "TC-0012", "11E|ECO": "TC-0012", "12B|ECO": "TC-0012",
  "11D|BUS": "TC-0013", "11E|BUS": "TC-0013", "12B|BUS": "TC-0013",
  "9A|ICT": "TC-0024", "9B|ICT": "TC-0024", "10A|ICT": "TC-0024", "10B|ICT": "TC-0024",
};
// CIV / REL / PED → shared across all sections
for (const sec of Object.keys(SECTION_PLAN)) {
  ASSIGN_TEACHER[`${sec}|CIV`] = "TC-0006";
  ASSIGN_TEACHER[`${sec}|REL`] = "TC-0007";
  ASSIGN_TEACHER[`${sec}|PED`] = "TC-0008";
}

const ROOM_BY_SUBJECT: Record<string, string> = {
  PHY: "Physics Lab", CHE: "Chemistry Lab", BIO: "Biology Lab", ICT: "ICT Lab",
  PED: "Sports Field", REL: "Chapel Hall",
};
const SECTION_ROOM: Record<string, string> = {
  "9A": "R-101", "9B": "R-102", "10A": "R-105", "10B": "R-106",
  "11A": "R-201", "11B": "R-202", "11C": "R-203", "11D": "R-204", "11E": "R-205",
  "12A": "R-301", "12B": "R-302",
};

const DEMO_STUDENT = "DAGIM DAWIT DARIMO"; // Grade 11A · Roll 07
const PASSWORD = "comboni2026";

// ---------- school days ----------
function schoolDays(startISO: string, endISO: string): Date[] {
  const out: Date[] = [];
  const d = new Date(startISO + "T00:00:00Z");
  const end = new Date(endISO + "T00:00:00Z");
  while (d <= end) {
    const dow = d.getUTCDay();
    if (dow >= 1 && dow <= 5) out.push(new Date(d));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

async function main() {
  console.log("🌱 Seeding Comboni School OS…");

  // wipe
  await db.$executeRawUnsafe(`DELETE FROM AuditLog; DELETE FROM Document; DELETE FROM Request; DELETE FROM Achievement;
    DELETE FROM Notification; DELETE FROM Message; DELETE FROM ConversationParticipant; DELETE FROM Conversation;
    DELETE FROM Resource; DELETE FROM GalleryAlbum; DELETE FROM NewsArticle; DELETE FROM SchoolEvent;
    DELETE FROM Announcement; DELETE FROM Result; DELETE FROM Assessment; DELETE FROM Attendance;
    DELETE FROM TimetableSlot; DELETE FROM SubjectAssignment; DELETE FROM StudentEnrollment; DELETE FROM Student;
    DELETE FROM Section; DELETE FROM Grade; DELETE FROM Term; DELETE FROM AcademicYear; DELETE FROM Teacher;
    DELETE FROM Session; DELETE FROM User; DELETE FROM Subject;`);

  // ---------- academic years ----------
  const ay = {
    "2024/25": await db.academicYear.create({ data: { id: "2024/25", name: "2024/25 Academic Year", startDate: new Date("2024-09-09"), endDate: new Date("2025-07-04"), isCurrent: false } }),
    "2025/26": await db.academicYear.create({ data: { id: "2025/26", name: "2025/26 Academic Year", startDate: new Date("2025-09-08"), endDate: new Date("2026-07-03"), isCurrent: false } }),
    "2026/27": await db.academicYear.create({ data: { id: "2026/27", name: "2026/27 Academic Year", startDate: new Date("2026-09-07"), endDate: new Date("2027-07-02"), isCurrent: true } }),
  };
  const terms = {
    "2026/27-S1": await db.term.create({ data: { id: "2026/27-S1", academicYearId: "2026/27", name: "Semester 1", startDate: new Date("2026-09-07"), endDate: new Date("2027-01-29"), isCurrent: true } }),
    "2026/27-S2": await db.term.create({ data: { id: "2026/27-S2", academicYearId: "2026/27", name: "Semester 2", startDate: new Date("2027-02-01"), endDate: new Date("2027-07-02"), isCurrent: false } }),
    "2025/26-S1": await db.term.create({ data: { id: "2025/26-S1", academicYearId: "2025/26", name: "Semester 1", startDate: new Date("2025-09-08"), endDate: new Date("2026-01-30"), isCurrent: false } }),
    "2024/25-S1": await db.term.create({ data: { id: "2024/25-S1", academicYearId: "2024/25", name: "Semester 1", startDate: new Date("2024-09-09"), endDate: new Date("2025-01-31"), isCurrent: false } }),
  };

  // ---------- grades & sections (moved after teachers) ----------
  const sectionSpecs: { id: string; gradeId: string; name: string; room: string }[] = [
    { id: "9A", gradeId: "9", name: "A", room: "R-101" },
    { id: "9B", gradeId: "9", name: "B", room: "R-102" },
    { id: "10A", gradeId: "10", name: "A", room: "R-105" },
    { id: "10B", gradeId: "10", name: "B", room: "R-106" },
    { id: "11A", gradeId: "11", name: "A", room: "R-201" },
    { id: "11B", gradeId: "11", name: "B", room: "R-202" },
    { id: "11C", gradeId: "11", name: "C", room: "R-203" },
    { id: "11D", gradeId: "11", name: "D", room: "R-204" },
    { id: "11E", gradeId: "11", name: "E", room: "R-205" },
    { id: "12A", gradeId: "12", name: "A", room: "R-301" },
    { id: "12B", gradeId: "12", name: "B", room: "R-302" },
  ];
  
  // ---------- subjects ----------
  const subjects = await Promise.all(SUBJECTS.map((s) => db.subject.create({ data: s })));

  // ---------- teachers & users ----------
  const pwHash = hashPassword(PASSWORD);
  const teacherUsers: { id: string; email: string; role: string; displayName: string }[] = [];
  const teacherEmailBase: Record<string, string> = {};
  for (const t of TEACHERS) {
    const emailBase = `${t.fullName.split(" ")[0].toLowerCase()}.${t.fullName.split(" ")[1].toLowerCase()}`;
    teacherEmailBase[t.id] = `${emailBase}@csss.edu.et`;
  }
  const DEMO_TEACHER_USER = "U-TC-0002"; // Mr. Yonas Girma
  const DEMO_TEACHER_CODE = "TEACHER2026";
  const DEMO_STUDENT_CODE = "STUDENT2026";
  // admins
  await db.user.create({ data: { id: "U-ADMIN-1", email: "sr.lucia@csss.edu.et", passwordHash: pwHash, role: "SUPER_ADMIN", displayName: "Sr. Lucia Disconsi, CMS", avatarColor: "#28593F" } });
  await db.user.create({ data: { id: "U-ADMIN-2", email: "dawit.haile@csss.edu.et", passwordHash: pwHash, role: "ACADEMIC_ADMIN", displayName: "Mr. Dawit Haile", avatarColor: "#96662A" } });
  for (const t of TEACHERS) {
    const uid = `U-${t.id}`;
    const role = Object.values(CLASS_TEACHERS).includes(t.id) ? "CLASS_TEACHER" : "TEACHER";
    await db.user.create({ data: { id: uid, email: teacherEmailBase[t.id], passwordHash: pwHash, role, displayName: `${t.title} ${t.fullName}`, avatarColor: AVATAR_COLORS[hashStr(t.id) % AVATAR_COLORS.length], accessCode: t.id === "TC-0002" ? DEMO_TEACHER_CODE : null, accessCodeYearId: t.id === "TC-0002" ? "2026/27" : null } });
    teacherUsers.push({ id: uid, email: teacherEmailBase[t.id], role, displayName: t.fullName });
    await db.teacher.create({ data: { id: t.id, userId: uid, fullName: `${t.title} ${t.fullName}`, subjectTaught: t.subjectTaught, email: teacherEmailBase[t.id], phone: t.phone, title: t.title } });
  }
  // ---------- grades & sections ----------
  await Promise.all([
    db.grade.create({ data: { id: "9", level: 9, name: "Grade 9", stream: "General" } }),
    db.grade.create({ data: { id: "10", level: 10, name: "Grade 10", stream: "General" } }),
    db.grade.create({ data: { id: "11", level: 11, name: "Grade 11", stream: "Preparatory" } }),
    db.grade.create({ data: { id: "12", level: 12, name: "Grade 12", stream: "Preparatory" } }),
  ]);
  await Promise.all(
    sectionSpecs.map((s) => db.section.create({ data: { ...s, classTeacherId: CLASS_TEACHERS[s.id] || null } }))
  );

  // ---------- students ----------
  const roster = parseRoster();
  console.log(`   Grade 11 real roster: ${roster.length} students`);
  const emailSeen = new Set<string>();
  function uniqueEmail(base: string): string {
    let email = `${base}@student.csss.edu.et`;
    let i = 2;
    while (emailSeen.has(email)) {
      email = `${base}${i}@student.csss.edu.et`;
      i++;
    }
    emailSeen.add(email);
    return email;
  }

  type StudentSeed = { id: string; fullName: string; firstName: string; sex: string; sectionId: string; roll: number; userId: string; email: string; isNew: boolean; synthetic: boolean };
  const studentsSeed: StudentSeed[] = [];
  let idx = 0;
  for (const r of roster) {
    idx++;
    const id = `ST-2026-${String(idx).padStart(4, "0")}`;
    const first = r.fullName.split(" ")[0].toLowerCase();
    const last = r.fullName.split(" ").slice(-1)[0].toLowerCase();
    const email = uniqueEmail(`${first}.${last}`);
    const uid = `U-${id}`;
    studentsSeed.push({ id, fullName: r.fullName, firstName: r.fullName.split(" ")[0], sex: r.sex, sectionId: r.section, roll: r.roll, userId: uid, email, isNew: r.isNew, synthetic: false });
  }
  // fictional cohorts 9/10/12
  const fictionalSpecs: { sectionId: string; count: number }[] = [
    { sectionId: "9A", count: 30 }, { sectionId: "9B", count: 30 },
    { sectionId: "10A", count: 30 }, { sectionId: "10B", count: 30 },
    { sectionId: "12A", count: 42 }, { sectionId: "12B", count: 36 },
  ];
  for (const spec of fictionalSpecs) {
    for (let i = 1; i <= spec.count; i++) {
      idx++;
      const r = rng(`fictional-${spec.sectionId}-${i}`);
      const { fullName, sex, first } = fictionalName(r);
      const id = `ST-2026-${String(idx).padStart(4, "0")}`;
      const email = uniqueEmail(`${first.toLowerCase()}.${fullName.split(" ").slice(-1)[0].toLowerCase()}`);
      studentsSeed.push({ id, fullName, firstName: first, sex, sectionId: spec.sectionId, roll: i, userId: `U-${id}`, email, isNew: false, synthetic: true });
    }
  }
  console.log(`   Total students: ${studentsSeed.length}`);

  // create users + students (bulk)
  const userRows = studentsSeed.map((s) => ({
    id: s.userId, email: s.email, passwordHash: pwHash, role: "STUDENT" as const,
    displayName: s.fullName, avatarColor: AVATAR_COLORS[hashStr(s.id) % AVATAR_COLORS.length],
    accessCode: s.email === "dagim.darimo@student.csss.edu.et" ? DEMO_STUDENT_CODE : null,
    accessCodeYearId: s.email === "dagim.darimo@student.csss.edu.et" ? "2026/27" : null,
  }));
  await db.user.createMany({ data: userRows });
  const studentRows = studentsSeed.map((s) => ({
    id: s.id, userId: s.userId, fullName: s.fullName, firstName: s.firstName, sex: s.sex,
    photoSynthetic: true,
    guardianName: `${pick(rng(`guard-${s.id}`), ["Mr.", "Mrs."])} ${s.fullName.split(" ").slice(1).join(" ")}`,
    guardianPhone: `+251 9${String(Math.floor(rng(`gp-${s.id}`) * 90000000) + 10000000)}`,
    address: pick(rng(`addr-${s.id}`), ["Hawassa, Tabor Sub-city", "Hawassa, Amora Gedel", "Hawassa, Piassa", "Hawassa, Menaharia", "Hawassa, Addis Ras"]),
  }));
  await db.student.createMany({ data: studentRows });

  // enrollments (current year)
  const enrollRows = studentsSeed.map((s) => ({
    id: `EN-${s.id}-2026`, studentId: s.id, academicYearId: "2026/27",
    gradeId: s.sectionId.replace(/[A-E]/, ""), sectionId: s.sectionId, rollNumber: s.roll, isCurrent: true,
  }));
  await db.studentEnrollment.createMany({ data: enrollRows });

  // ---------- academic history (2025/26 Grade 10, 2024/25 Grade 9 — real students only) ----------
  const historyRows: {
    id: string; studentId: string; academicYearId: string; gradeId: string; sectionId: string;
    rollNumber: number; isCurrent: boolean; archivedJson: string;
  }[] = [];
  const pastSections = { "11A": "10A", "11B": "10B", "11C": "10B", "11D": "10A", "11E": "10B" } as Record<string, string>;
  for (const s of studentsSeed.filter((x) => x.sectionId.startsWith("11"))) {
    // 2025/26 — Grade 10
    const r = rng(`hist-10-${s.id}`);
    const subjects10 = ["Mathematics", "Biology", "Chemistry", "Physics", "English", "Civics & Ethical Education"];
    const snapshot = {
      average: Math.round((68 + r() * 26) * 10) / 10,
      attendance: Math.round(90 + r() * 9),
      rank: `${Math.ceil(r() * 12)}/40`,
      subjects: subjects10.map((name) => ({ name, average: Math.round((60 + r() * 38) * 10) / 10 })),
      teachers: ["Mr. Alemayehu Bekele", "Ms. Aster Mengistu", "Ms. Bekelech Girma", "Mr. Kebede Wolde", "Mr. Mulugeta Ayalew", "Mr. Tesfaye Wolde"],
      classTeacher: "Ms. Aberash Fikre",
    };
    historyRows.push({
      id: `EN-${s.id}-2025`, studentId: s.id, academicYearId: "2025/26", gradeId: "10",
      sectionId: pastSections[s.sectionId] || "10A", rollNumber: ((s.roll - 1) % 40) + 1, isCurrent: false,
      archivedJson: JSON.stringify(snapshot),
    });
    // 2024/25 — Grade 9 (for a subset — students who joined from grade 9, not new)
    if (!s.isNew && hashStr(`nine-${s.id}`) % 5 !== 0) {
      const r9 = rng(`hist-9-${s.id}`);
      historyRows.push({
        id: `EN-${s.id}-2024`, studentId: s.id, academicYearId: "2024/25", gradeId: "9",
        sectionId: hashStr(`sec9-${s.id}`) % 2 === 0 ? "9A" : "9B", rollNumber: ((s.roll * 7) % 38) + 1, isCurrent: false,
        archivedJson: JSON.stringify({
          average: Math.round((66 + r9() * 28) * 10) / 10,
          attendance: Math.round(89 + r9() * 10),
          rank: `${Math.ceil(r9() * 14)}/38`,
          subjects: ["Mathematics", "English", "Amharic", "Biology", "Chemistry", "Physics", "Geography", "History"].map((name) => ({ name, average: Math.round((58 + r9() * 40) * 10) / 10 })),
          teachers: ["Ms. Tigist Ayele", "Ms. Kalkidan Bekele", "Ms. Aberash Fikre", "Ms. Aster Mengistu", "Ms. Bekelech Girma", "Mr. Kebede Wolde", "Ms. Genet Tadesse", "Mr. Wondimu Legesse"],
          classTeacher: "Ms. Tigist Ayele",
        }),
      });
    }
  }
  await db.studentEnrollment.createMany({ data: historyRows });
  console.log(`   Academic history records: ${historyRows.length}`);

  // ---------- subject assignments ----------
  const assignments: { id: string; sectionId: string; subjectId: string; teacherId: string }[] = [];
  let saIdx = 0;
  for (const sec of sectionSpecs) {
    for (const subjectId of Object.keys(SECTION_PLAN[sec.id])) {
      saIdx++;
      const id = `SA-${String(saIdx).padStart(4, "0")}`;
      assignments.push({ id, sectionId: sec.id, subjectId, teacherId: ASSIGN_TEACHER[`${sec.id}|${subjectId}`] });
      await db.subjectAssignment.create({
        data: { id, subjectId, gradeId: sec.gradeId, sectionId: sec.id, teacherId: ASSIGN_TEACHER[`${sec.id}|${subjectId}`], academicYearId: "2026/27", termId: "2026/27-S1" },
      });
    }
  }
  console.log(`   Subject assignments: ${assignments.length}`);

  // ---------- timetable (clash-free greedy) ----------
  const slotRows: {
    id: string; subjectAssignmentId: string; dayOfWeek: number; startMinutes: number; endMinutes: number; room: string;
  }[] = [];
  const assignmentBySectionSubject = new Map<string, string>();
  assignments.forEach((a) => assignmentBySectionSubject.set(`${a.sectionId}|${a.subjectId}`, a.id));
  const teacherOf = new Map<string, string>();
  assignments.forEach((a) => teacherOf.set(a.id, a.teacherId));

  const remaining: Record<string, Record<string, number>> = {};
  for (const sec of Object.keys(SECTION_PLAN)) remaining[sec] = { ...SECTION_PLAN[sec] };
  const teacherBusy = new Set<string>(); // `${day}|${periodIdx}|${teacherId}`
  let ttIdx = 0;
  const sectionOrder = Object.keys(SECTION_PLAN);
  for (const day of DAYS) {
    for (let p = 0; p < PERIODS.length; p++) {
      for (const sec of sectionOrder) {
        // pick the subject with the most remaining periods whose teacher is free
        const options = Object.entries(remaining[sec])
          .filter(([sub, q]) => q > 0 && !teacherBusy.has(`${day}|${p}|${ASSIGN_TEACHER[`${sec}|${sub}`]}`))
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        if (!options.length) continue;
        const [subjectId] = options[0];
        remaining[sec][subjectId]--;
        teacherBusy.add(`${day}|${p}|${ASSIGN_TEACHER[`${sec}|${subjectId}`]}`);
        ttIdx++;
        const saId = assignmentBySectionSubject.get(`${sec}|${subjectId}`)!;
        const room = ROOM_BY_SUBJECT[subjectId] || SECTION_ROOM[sec];
        slotRows.push({ id: `TT-${String(ttIdx).padStart(4, "0")}`, subjectAssignmentId: saId, dayOfWeek: day, startMinutes: PERIODS[p].start, endMinutes: PERIODS[p].end, room });
      }
    }
  }
  await db.timetableSlot.createMany({ data: slotRows });
  const leftover = Object.values(remaining).reduce((acc, m) => acc + Object.values(m).reduce((a, b) => a + b, 0), 0);
  console.log(`   Timetable slots: ${slotRows.length} (unplaced periods: ${leftover})`);

  // ---------- assessments + results ----------
  const studentsBySection = new Map<string, StudentSeed[]>();
  studentsSeed.forEach((s) => {
    if (!studentsBySection.has(s.sectionId)) studentsBySection.set(s.sectionId, []);
    studentsBySection.get(s.sectionId)!.push(s);
  });

  const assessmentsBySa = new Map<string, { id: string; name: string; type: string; maxScore: number; date: Date; status: string }[]>();
  let asIdx = 0;
  for (const a of assignments) {
    // Grade 11 gets a full demo set; other grades lighter (Test 1 published only)
    const isGrade11 = a.sectionId.startsWith("11");
    const list: { id: string; name: string; type: string; maxScore: number; date: Date; status: string }[] = [];
    const mk = (name: string, type: string, maxScore: number, date: string, status: string) => {
      asIdx++;
      const id = `AS-${String(asIdx).padStart(4, "0")}`;
      const row = { id, name, type, maxScore, date: new Date(`${date}T09:00:00Z`), status };
      list.push(row);
      return row;
    };
    if (isGrade11) {
      mk("Assignment 1", "ASSIGNMENT", 10, "2026-09-11", "PUBLISHED");
      mk("Quiz 1", "QUIZ", 10, "2026-09-14", "PUBLISHED");
      mk("Test 1", "TEST", 20, "2026-09-18", "PUBLISHED");
      const r = rng(`t2-${a.id}`);
      const t2status = r() < 0.25 ? "REVIEW" : r() < 0.6 ? "DRAFT" : "PUBLISHED";
      mk("Test 2", "TEST", 20, "2026-09-24", t2status);
      mk("Midterm Exam", "MIDTERM", 50, "2026-10-05", "DRAFT");
    } else {
      mk("Test 1", "TEST", 20, "2026-09-18", "PUBLISHED");
    }
    assessmentsBySa.set(a.id, list);
    for (const row of list) {
      await db.assessment.create({
        data: {
          id: row.id, subjectAssignmentId: a.id, name: row.name, type: row.type, maxScore: row.maxScore,
          date: row.date, termId: "2026/27-S1", status: row.status,
          createdByTeacherId: ASSIGN_TEACHER[`${a.sectionId}|${SUBJECTS.find((s) => s.id === a.subjectId)!.id}`] || null,
          publishedAt: row.status === "PUBLISHED" ? new Date(row.date.getTime() + 3600_000 * 6) : null,
        },
      });
    }
    // results for PUBLISHED/REVIEW assessments
    const rosterSec = studentsBySection.get(a.sectionId) || [];
    for (const row of list) {
      if (row.status === "DRAFT") continue;
      const resultRows = rosterSec.map((s) => {
        let pct = 0.55 + rng(`score-${row.id}-${s.id}`)() * 0.42;
        if (s.id === "ST-2026-0007") {
          // demo student — pinned narrative scores for Physics, sensible elsewhere
          if (a.subjectId === "PHY" && row.name === "Test 1") pct = 0.9;
          if (a.subjectId === "PHY" && row.name === "Test 2") pct = 0.85;
          if (a.subjectId === "PHY" && row.name === "Quiz 1") pct = 0.8;
          if (a.subjectId === "PHY" && row.name === "Assignment 1") pct = 0.9;
        }
        const score = Math.round(pct * row.maxScore * 2) / 2;
        return { assessmentId: row.id, studentId: s.id, score };
      });
      await db.result.createMany({ data: resultRows });
    }
  }
  console.log(`   Assessments: ${asIdx}`);

  // ---------- attendance (Sept 7 – Sept 25, grade 11 sections) ----------
  const days = schoolDays("2026-09-07", "2026-09-25");
  const slotsBySectionDay = new Map<string, typeof slotRows>();
  slotRows.forEach((slot) => {
    const sa = assignments.find((a) => a.id === slot.subjectAssignmentId)!;
    const key = `${sa.sectionId}|${slot.dayOfWeek}`;
    if (!slotsBySectionDay.has(key)) slotsBySectionDay.set(key, []);
    slotsBySectionDay.get(key)!.push({ ...slot, startMinutes: slot.startMinutes });
  });
  const attRows: {
    id: string; studentId: string; date: Date; slotId: string; subjectId: string; teacherId: string;
    status: string; academicYearId: string; recordedAt: Date; note: string | null;
  }[] = [];
  let attId = 0;
  for (const day of days) {
    const dow = day.getUTCDay();
    for (const sec of ["11A", "11B", "11C", "11D", "11E"]) {
      const secSlots = (slotsBySectionDay.get(`${sec}|${dow}`) || []).sort((x, y) => x.startMinutes - y.startMinutes);
      for (const slot of secSlots) {
        const sa = assignments.find((a) => a.id === slot.subjectAssignmentId)!;
        const subject = SUBJECTS.find((s) => s.id === sa.subjectId)!;
        for (const s of studentsBySection.get(sec)!) {
          const r = rng(`att-${day.toISOString().slice(0, 10)}-${slot.id}-${s.id}`);
          const v = r();
          let status = "PRESENT";
          if (v > 0.985) status = "EXCUSED";
          else if (v > 0.955) status = "ABSENT";
          else if (v > 0.93) status = "LATE";
          // narrative: demo student absent on Sept 24 in English
          if (s.id === "ST-2026-0007" && day.toISOString().slice(0, 10) === "2026-09-24" && sa.subjectId === "ENG") status = "ABSENT";
          attId++;
          attRows.push({
            id: `AT-${String(attId).padStart(6, "0")}`, studentId: s.id, date: day, slotId: slot.id,
            subjectId: sa.subjectId, teacherId: sa.teacherId, status, academicYearId: "2026/27",
            recordedAt: new Date(day.getTime() + slot.startMinutes * 60_000 + 300_000),
            note: status === "ABSENT" && r() > 0.5 ? "No prior notice from guardian." : null,
          });
        }
      }
    }
  }
  // bulk insert in batches
  for (let i = 0; i < attRows.length; i += 2000) {
    await db.attendance.createMany({ data: attRows.slice(i, i + 2000) });
  }
  console.log(`   Attendance ledger: ${attRows.length} records`);

  // ---------- announcements ----------
  const ann = [
    { title: "Semester 1 Continuous Assessment Schedule Published", body: "The complete continuous-assessment calendar for Semester 1 is now available. Weekly quizzes count toward 60% of the term grade, with the midterm examination carrying 40%. Students should confirm dates with each subject teacher.", category: "ACADEMIC", audience: "ALL", pinned: true },
    { title: "Feast of St. Daniel Comboni — October 10", body: "Our patronal feast will be celebrated with morning Mass at 8:00 in the school chapel, followed by student exhibitions, choral performances and the community lunch. All families are warmly invited.", category: "FAITH", audience: "ALL", pinned: true },
    { title: "Grade 11 Physics Midterm — October 5", body: "The Physics midterm for all Grade 11 Natural Science sections covers mechanics and work-energy. Practical revision sessions run Thursday afternoons in the Physics Lab.", category: "ACADEMIC", audience: "GRADE", gradeId: "11", pinned: false },
    { title: "Inter-House Athletics Championship — October 3", body: "Houses Comboni, Daniel, Torrh and Hawassa compete in track and field events starting 9:00 at the sports field. House colours required.", category: "SPORT", audience: "ALL", pinned: false },
    { title: "Library Hours Extended for Exam Season", body: "The library is now open 7:00–18:00 on weekdays until the midterm examinations. Silent study room booking is available at the front desk.", category: "GENERAL", audience: "ALL", pinned: false },
    { title: "Scholarship Applications Open — Comboni Bursary Fund", body: "Applications for the Comboni Missionary bursary are open until October 20. Forms are available from the academic office; families may request confidentiality.", category: "GENERAL", audience: "ALL", pinned: false },
    { title: "Grade 11A Class Assembly Reminder", body: "Weekly class assembly with Mr. Yonas Girma moves to Tuesday first period in R-201 this week only.", category: "GENERAL", audience: "SECTION", sectionId: "11A", pinned: false },
    { title: "Science Club Recruitment — Lab Sessions Begin", body: "The Science Club meets Thursdays at 16:00 in the Chemistry Lab. This term's project: regional science fair preparation on renewable energy.", category: "ACADEMIC", audience: "ALL", pinned: false },
  ];
  for (const a of ann) {
    await db.announcement.create({
      data: { ...a, authorId: "U-ADMIN-2", academicYearId: "2026/27", publishedAt: new Date(`2026-09-${String(8 + Math.floor(rng(a.title)() * 14)).padStart(2, "0")}T08:00:00Z`) },
    });
  }

  // ---------- events ----------
  const events = [
    { title: "Feast of St. Daniel Comboni", description: "The whole school community gathers for the patronal feast: Mass at 8:00, student exhibitions of academic and artistic work, choral performances, games and the community lunch on the lawn.", category: "FAITH", location: "School Chapel & Main Lawn", startDate: "2026-10-10", endDate: "2026-10-10", coverPhoto: "/school/gallery-39.jpg", galleryPhotoIds: JSON.stringify([39, 40, 41]) },
    { title: "Inter-House Athletics Championship", description: "A full day of track and field as the four houses battle for the athletics trophy. Parents welcome; refreshments by the PTA.", category: "SPORT", location: "Sports Field", startDate: "2026-10-03", endDate: "2026-10-03", coverPhoto: "/school/gallery-12.jpg", galleryPhotoIds: JSON.stringify([12, 22, 30]) },
    { title: "Grade 11 Midterm Examinations", description: "Midterm examinations for all Grade 11 subjects. The Physics paper (Oct 5) includes a practical component.", category: "ACADEMIC", location: "Examination Halls R-201–R-205", startDate: "2026-10-05", endDate: "2026-10-09", coverPhoto: "/school/gallery-3.jpg", galleryPhotoIds: null },
    { title: "Parents' General Assembly", description: "Semester 1 progress briefings with class teachers, plus the fees and bursary Q&A with the academic office.", category: "COMMUNITY", location: "Main Hall", startDate: "2026-09-30", endDate: "2026-09-30", coverPhoto: "/school/gallery-15.jpg", galleryPhotoIds: null },
    { title: "Regional Science Fair", description: "Comboni Science Club presented two projects — a low-cost water filtration prototype and a solar dehydrator study — earning a regional commendation.", category: "ACADEMIC", location: "Hawassa University Campus", startDate: "2026-09-17", endDate: "2026-09-17", coverPhoto: "/school/gallery-7.jpg", galleryPhotoIds: JSON.stringify([7, 8, 16]) },
    { title: "Ethiopian Flag Day Celebration", description: "The school marked Flag Day with the flag ceremony, civic education presentations by the Civics department and the house parade.", category: "CULTURAL", location: "Main Courtyard", startDate: "2026-09-14", endDate: "2026-09-14", coverPhoto: "/school/gallery-25.jpg", galleryPhotoIds: JSON.stringify([25, 26]) },
  ];
  for (const e of events) {
    await db.schoolEvent.create({
      data: { ...e, startDate: new Date(`${e.startDate}T08:00:00Z`), endDate: e.endDate ? new Date(`${e.endDate}T16:00:00Z`) : null },
    });
  }

  // ---------- news ----------
  /* The card-deck format: a headline (≤ 60 chars), a body of two or
     three short lines (≤ 140), a small date, and up to five
     photographs that travel with the story. Cover = photos[0];
     a story with no photographs is finished typographically. */
  const news = [
    { title: "Five Hawks in the National Sky", excerpt: "Five students among Ethiopia's top scorers — laptops and full scholarships.", category: "ACHIEVEMENT", coverPhoto: "/school/gallery-44.jpg", photos: JSON.stringify(["/school/gallery-49.jpg", "/school/gallery-52.jpg", "/school/gallery-50.jpg", "/school/gallery-53.jpg"]), featured: true, body: "Five students among Ethiopia's top scorers — laptops and full scholarships." },
    { title: "Top 20 in the Nation", excerpt: "The Ministry of Education named Comboni among Ethiopia's top twenty secondary schools.", category: "ACHIEVEMENT", coverPhoto: "", photos: null, featured: false, body: "The Ministry of Education named Comboni among Ethiopia's top twenty secondary schools." },
    { title: "169 Pass, Eight Above 500", excerpt: "169 passes, eight above 500 — placement into the top programmes.", category: "ACHIEVEMENT", coverPhoto: "/school/gallery-52.jpg", photos: null, featured: false, body: "169 passes, eight above 500 — placement into the top programmes." },
    { title: "Science Club Takes Two Commendations", excerpt: "A water filter and a solar dehydrator earned regional commendation.", category: "ACADEMIC", coverPhoto: "/school/gallery-7.jpg", photos: JSON.stringify(["/school/gallery-8.jpg"]), featured: false, body: "A water filter and a solar dehydrator earned regional commendation." },
    { title: "The Feast of St. Daniel Comboni", excerpt: "One community, one table — Mass, exhibitions and the parents' lunch on the main lawn.", category: "FAITH", coverPhoto: "/school/gallery-39.jpg", photos: JSON.stringify(["/school/gallery-40.jpg", "/school/gallery-41.jpg"]), featured: false, body: "One community, one table — Mass, exhibitions and the parents' lunch on the main lawn." },
    { title: "New Laboratory Equipment Commissioned", excerpt: "New equipment across the three labs — practicals every week.", category: "ACADEMIC", coverPhoto: "/school/gallery-3.jpg", photos: JSON.stringify(["/school/gallery-4.jpg"]), featured: false, body: "New equipment across the three labs — practicals every week." },
    { title: "Choir Records Festival Album", excerpt: "The school choir spent a weekend in the chapel recording liturgical and Sidama songs.", category: "COMMUNITY", coverPhoto: "/school/gallery-47.jpg", photos: null, featured: false, body: "The school choir spent a weekend in the chapel recording liturgical and Sidama songs." },
    { title: "Grade 9 Entrance Examination Announced", excerpt: "English and Mathematics this August — very few seats in the Natural Science stream.", category: "ADMISSIONS", coverPhoto: "", photos: null, featured: false, body: "English and Mathematics this August — very few seats in the Natural Science stream." },
  ];
  for (const n of news) {
    await db.newsArticle.create({
      data: { ...n, authorId: "U-ADMIN-1", publishedAt: new Date(`2026-09-${String(2 + Math.floor(rng(n.title)() * 20)).padStart(2, "0")}T10:00:00Z`) },
    });
  }

  // ---------- gallery albums ----------
  const albums = [
    { title: "Sports Day 2026", description: "Houses clash on the field — sprints, relays and the long jump under a perfect Hawassa sky.", category: "SPORTS", cover: 12, photos: [12, 22, 30, 37, 43, 2, 26], featured: true, date: "2026-03-14" },
    { title: "Graduation 2026", description: "The Class of 2026 — gowns, tears, hymns and the walk across the stage.", category: "GRADUATION", cover: 52, photos: [52, 53, 54, 55, 56, 57, 1, 4], featured: true, date: "2026-07-04" },
    { title: "Regional Science Fair", description: "Science Club at Hawassa University — filtration prototypes and solar dehydrators.", category: "ACADEMIC", cover: 7, photos: [7, 8, 16, 21, 34], featured: false, date: "2026-09-17" },
    { title: "Feast of St. Daniel Comboni", description: "One community, one table — the patronal feast in the chapel and on the lawn.", category: "FAITH", cover: 39, photos: [39, 40, 41, 48], featured: true, date: "2025-10-10" },
    { title: "Lake Hawassa Study Trip", description: "Geography and Biology fieldwork on the rift-valley lake shore.", category: "TRIPS", cover: 10, photos: [10, 13, 17, 24, 33, 51], featured: false, date: "2026-04-22" },
    { title: "Clubs & Arts", description: "Drama Club's staging, the choir in rehearsal, and the art show.", category: "CLUBS", cover: 47, photos: [47, 31, 36, 5, 29], featured: false, date: "2026-05-30" },
    { title: "Campus Life", description: "Morning light on the courtyard, library hours, chapel evenings.", category: "CAMPUS", cover: 20, photos: [20, 25, 32, 45, 14, 6], featured: false, date: "2026-09-01" },
    { title: "Awards & Achievements", description: "Top scorers, athletics medals and the ministry award moments.", category: "AWARDS", cover: 44, photos: [44, 49, 50, 9, 42], featured: false, date: "2026-02-28" },
  ];
  for (const alb of albums) {
    await db.galleryAlbum.create({
      data: {
        title: alb.title, description: alb.description, category: alb.category,
        coverPhoto: `/school/gallery-${alb.cover}.jpg`,
        photos: JSON.stringify(alb.photos.map((p) => `/school/gallery-${p}.jpg`)),
        featured: alb.featured, eventDate: new Date(`${alb.date}T09:00:00Z`),
      },
    });
  }

  // ---------- conversations & messages ----------
  const demoStudentUser = "U-ST-2026-0007";
  // class group for 11A
  const group11A = await db.conversation.create({ data: { type: "CLASS_GROUP", title: "Grade 11A · Class Group", sectionId: "11A", createdById: "U-ADMIN-2" } });
  const groupParticipants = (studentsBySection.get("11A") || []).map((s) => ({ conversationId: group11A.id, userId: s.userId, studentId: s.id }));
  groupParticipants.push({ conversationId: group11A.id, userId: "U-TC-0002", studentId: null });
  groupParticipants.push({ conversationId: group11A.id, userId: "U-ADMIN-2", studentId: null });
  await db.conversationParticipant.createMany({ data: groupParticipants });
  await db.message.createMany({
    data: [
      { conversationId: group11A.id, senderId: "U-TC-0002", body: "Good morning 11A — weekly class assembly moves to Tuesday first period in R-201 this week. Bring your Physics lab notebooks.", sentAt: new Date("2026-09-21T07:15:00Z") },
      { conversationId: group11A.id, senderId: "U-ADMIN-2", body: "Reminder: Grade 11 Physics midterm is October 5. Practical revision sessions run Thursday afternoons in the Physics Lab.", sentAt: new Date("2026-09-23T09:00:00Z"), contextType: "EVENT_CARD", contextJson: JSON.stringify({ title: "Grade 11 Midterm Examinations", date: "2026-10-05", location: "Examination Halls", category: "ACADEMIC" }) },
    ],
  });

  // subject group — Grade 11A Physics
  const phySa = assignmentBySectionSubject.get("11A|PHY")!;
  const phyGroup = await db.conversation.create({ data: { type: "SUBJECT_GROUP", title: "Grade 11A · Physics", subjectAssignmentId: phySa, createdById: "U-TC-0002" } });
  const phyParticipants = (studentsBySection.get("11A") || []).map((s) => ({ conversationId: phyGroup.id, userId: s.userId, studentId: s.id }));
  phyParticipants.push({ conversationId: phyGroup.id, userId: "U-TC-0002", studentId: null });
  await db.conversationParticipant.createMany({ data: phyParticipants });
  await db.message.createMany({
    data: [
      { conversationId: phyGroup.id, senderId: "U-TC-0002", body: "Test 2 scripts are marked. If your result looks off, ask me before Thursday — I'll walk through the marking scheme.", sentAt: new Date("2026-09-24T16:30:00Z") },
    ],
  });

  // direct: demo student ↔ physics teacher — the "Ask About This Result" thread
  const demoDirect = await db.conversation.create({ data: { type: "DIRECT", createdById: demoStudentUser } });
  await db.conversationParticipant.createMany({
    data: [
      { conversationId: demoDirect.id, userId: demoStudentUser, studentId: "ST-2026-0007", lastReadAt: new Date("2026-09-25T10:00:00Z") },
      { conversationId: demoDirect.id, userId: "U-TC-0002" },
    ],
  });
  await db.message.createMany({
    data: [
      {
        conversationId: demoDirect.id, senderId: demoStudentUser,
        body: "Good afternoon Mr. Yonas. I saw my Test 2 result — could you help me understand where I lost the marks? I expected to do better on the mechanics section.",
        contextType: "RESULT_CARD", contextJson: JSON.stringify({ subject: "Physics", assessment: "Test 2", score: 17, maxScore: 20, date: "2026-09-24", student: "Dagim Dawit", color: "#A85B38" }),
        sentAt: new Date("2026-09-25T14:02:00Z"),
      },
      {
        conversationId: demoDirect.id, senderId: "U-TC-0002",
        body: "Of course, Dagim. Your work-energy problem was strong — you lost most marks on the friction component of question 3. Come to the lab Thursday at 16:00 and we'll go through the scheme together.",
        sentAt: new Date("2026-09-25T14:40:00Z"), readAt: new Date("2026-09-25T14:41:00Z"),
      },
    ],
  });

  // teacher triage queue: pending questions from 4 students
  const askers = [
    { userId: "U-ST-2026-0001", studentId: "ST-2026-0001", body: "Mr. Yonas, is the midterm practical included in the 50 marks or separate?" },
    { userId: "U-ST-2026-0009", studentId: "ST-2026-0009", body: "I was absent for Test 2 — will there be a make-up sitting?" },
    { userId: "U-ST-2026-0013", studentId: "ST-2026-0013", body: "Could you re-check question 2 of my Test 2? I think the units were converted correctly.", context: true, score: 14 },
    { userId: "U-ST-2026-0025", studentId: "ST-2026-0025", body: "For the midterm, do we need to memorise the derivations or just apply them?" },
  ];
  for (const a of askers) {
    const conv = await db.conversation.create({ data: { type: "DIRECT", createdById: a.userId } });
    await db.conversationParticipant.createMany({
      data: [
        { conversationId: conv.id, userId: a.userId, studentId: a.studentId },
        { conversationId: conv.id, userId: "U-TC-0002" },
      ],
    });
    await db.message.create({
      data: {
        conversationId: conv.id, senderId: a.userId, body: a.body,
        contextType: a.context ? "RESULT_CARD" : null,
        contextJson: a.context ? JSON.stringify({ subject: "Physics", assessment: "Test 2", score: a.score, maxScore: 20, date: "2026-09-24", student: "Student", color: "#A85B38" }) : null,
        sentAt: new Date(`2026-09-2${Math.floor(rng(a.body)() * 5) + 3}T${String(9 + Math.floor(rng(`h-${a.studentId}`)() * 8)).padStart(2, "0")}:00:00Z`),
      },
    });
  }

  // ---------- notifications ----------
  const notifs = [
    { userId: demoStudentUser, type: "RESULT_PUBLISHED", title: "New Physics result published", body: "Your Test 1 result (18/20) has been published.", link: "subjects:PHY" },
    { userId: demoStudentUser, type: "RESULT_PUBLISHED", title: "New Mathematics result published", body: "Your Test 1 result (16/20) has been published.", link: "subjects:MAT" },
    { userId: demoStudentUser, type: "ANNOUNCEMENT", title: "Feast of St. Daniel Comboni — October 10", body: "Morning Mass, exhibitions and community lunch. Families invited.", link: "announcements" },
    { userId: demoStudentUser, type: "EVENT", title: "Grade 11 Midterm Examinations", body: "Begin October 5. Physics paper includes a practical component.", link: "events" },
    { userId: demoStudentUser, type: "MESSAGE", title: "Mr. Yonas Girma replied", body: "Come to the lab Thursday at 16:00 and we'll go through the scheme together.", link: `chat:${demoDirect.id}` },
    { userId: demoStudentUser, type: "ATTENDANCE", title: "Absence recorded — September 24", body: "You were marked absent in English. Submit an explanation if this was excused.", link: "attendance" },
    { userId: "U-TC-0002", type: "MESSAGE", title: "3 student questions pending", body: "Abenezer, Dagimawit and others asked about Physics results.", link: "chat" },
  ];
  for (const n of notifs) {
    await db.notification.create({ data: { ...n, createdAt: new Date(`2026-09-${String(20 + Math.floor(rng(n.title)() * 5)).padStart(2, "0")}T10:00:00Z`) } });
  }

  // ---------- achievements ----------
  await db.achievement.createMany({
    data: [
      { studentId: "ST-2026-0007", title: "Science Club — Regional Commendation", description: "Water filtration prototype project at the Hawassa University regional fair.", icon: "Atom", tier: "GOLD", date: new Date("2026-09-17"), academicYearId: "2026/27" },
      { studentId: "ST-2026-0007", title: "Debating Society Finalist", description: "Reached the inter-house debate final on the ethics of AI.", icon: "Mic", tier: "SILVER", date: new Date("2026-05-20"), academicYearId: "2025/26" },
      { studentId: "ST-2026-0007", title: "Perfect Attendance — Semester 2", description: "Present every school day of Semester 2, 2025/26.", icon: "CalendarCheck", tier: "BRONZE", date: new Date("2026-07-03"), academicYearId: "2025/26" },
      { studentId: "ST-2026-0001", title: "National Top Scorer", description: "Among the 273 honoured at the Museum of Science ceremony.", icon: "Trophy", tier: "GOLD", date: new Date("2025-02-28"), academicYearId: "2024/25" },
      { studentId: "ST-2026-0009", title: "Athletics — 1500m House Champion", description: "First place for House Torrh at the 2026 athletics championship.", icon: "Medal", tier: "SILVER", date: new Date("2026-03-14"), academicYearId: "2025/26" },
      { studentId: "ST-2026-0013", title: "Choir — Feast Day Soloist", description: "Led the choral performance at the feast of St. Daniel Comboni.", icon: "Music", tier: "GOLD", date: new Date("2025-10-10"), academicYearId: "2025/26" },
    ],
  });

  // ---------- requests ----------
  await db.request.create({
    data: {
      studentId: "ST-2026-0007", type: "ABSENCE_EXPLANATION", subjectId: "ENG",
      absenceDate: new Date("2026-09-24T00:00:00Z"),
      body: "I was absent from English on September 24 due to a medical appointment at Hawassa Referral Hospital. I have the appointment card and can bring it to the office.",
      status: "PENDING", createdAt: new Date("2026-09-25T09:30:00Z"),
    },
  });
  await db.request.create({
    data: {
      studentId: "ST-2026-0009", type: "DOCUMENT", body: "I need a stamped transcript copy for my scholarship application. The deadline is October 20.",
      status: "UNDER_REVIEW", createdAt: new Date("2026-09-22T11:00:00Z"),
    },
  });

  // ---------- documents ----------
  await db.document.createMany({
    data: [
      { studentId: "ST-2026-0007", title: "Transcript — 2025/26 Grade 10", type: "TRANSCRIPT", accessLevel: "STUDENT", url: "/docs/transcript-2025.pdf", uploadedById: "U-ADMIN-2", createdAt: new Date("2026-07-05T10:00:00Z") },
      { studentId: "ST-2026-0007", title: "Semester Report Card — 2026/27 S1", type: "REPORT_CARD", accessLevel: "STUDENT", url: "/docs/report-2026-s1.pdf", uploadedById: "U-ADMIN-2", createdAt: new Date("2026-09-20T10:00:00Z") },
    ],
  });

  // ---------- resources ----------
  await db.resource.createMany({
    data: [
      { title: "Physics — Mechanics Problem Set 2", description: "Worked problems on Newton's laws and friction, with solutions.", type: "PDF", url: "/docs/phy-mechanics-ps2.pdf", subjectAssignmentId: phySa, uploadedById: "U-TC-0002" },
      { title: "Physics — Lab Report Template", description: "Standard laboratory report format for practical sessions.", type: "PDF", url: "/docs/phy-lab-template.pdf", subjectAssignmentId: phySa, uploadedById: "U-TC-0002" },
      { title: "Physics — Midterm Revision Guide", description: "Topic checklist and past-paper questions for the October 5 midterm.", type: "PDF", url: "/docs/phy-midterm-guide.pdf", subjectAssignmentId: phySa, uploadedById: "U-TC-0002" },
    ],
  });

  // ---------- audit log ----------
  await db.auditLog.createMany({
    data: [
      { userId: "U-ADMIN-2", action: "RESULT_PUBLISH", entityType: "Assessment", entityId: "AS-0000", detail: "Published Physics Test 1 — Grade 11A · 52 results distributed", createdAt: new Date("2026-09-18T15:00:00Z") },
      { userId: "U-TC-0002", action: "RESULT_ENTER", entityType: "Assessment", entityId: "AS-0000", detail: "Entered marks for Physics Test 2 — Grade 11A", createdAt: new Date("2026-09-24T16:00:00Z") },
      { userId: "U-ADMIN-2", action: "ROLL_NUMBER_CHANGE", entityType: "Student", entityId: "ST-2026-0044", detail: "Roll number 44 → 43 in section 11A (vacancy after transfer)", createdAt: new Date("2026-09-12T11:30:00Z") },
      { userId: "U-ADMIN-1", action: "ANNOUNCEMENT_PUBLISH", entityType: "Announcement", entityId: "ann-1", detail: "Published 'Semester 1 Continuous Assessment Schedule' to All", createdAt: new Date("2026-09-08T08:00:00Z") },
      { userId: "U-ADMIN-2", action: "TEACHER_ASSIGN", entityType: "SubjectAssignment", entityId: "SA-0001", detail: "Assigned Mr. Alemayehu Bekele to Grade 11A Mathematics (6 periods/week)", createdAt: new Date("2026-09-06T09:00:00Z") },
      { userId: "U-ADMIN-2", action: "ATTENDANCE_EDIT", entityType: "Attendance", entityId: "AT-000000", detail: "Excused absence recorded for ST-2026-0009 on 2026-09-15 (medical)", createdAt: new Date("2026-09-16T08:30:00Z") },
    ],
  });

  console.log("✅ Seed complete.");
  console.log(`   Demo logins (password: ${PASSWORD}):`);
  console.log(`   • Student  dagim.dawit.darimo@student.csss.edu.et  (DAGIM DAWIT DARIMO — Grade 11A · Roll 07)`);
  console.log(`   • Teacher  yonas.girma@csss.edu.et  (Mr. Yonas Girma — Physics)`);
  console.log(`   • Admin    sr.lucia@csss.edu.et  (Sr. Lucia Disconsi — Super Admin)`);
  console.log(`   • Admin    dawit.haile@csss.edu.et  (Mr. Dawit Haile — Academic Admin)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
