#!/usr/bin/env bun
/**
 * Comboni School OS — Source Packaging
 * ------------------------------------
 * Bundles the complete, runnable project into one downloadable archive:
 *
 *   public/downloads/comboni-school-os-src.zip
 *
 * Contents: full src/, prisma schema + seed, real school media (public/),
 * a point-in-time snapshot of the seeded SQLite database (412 students,
 * real Grade-11 roster, demo users, news, events, timetable), config files
 * and a SETUP.md with quick-start instructions.
 *
 * Usage:  bun run package:source
 * Safe to re-run any time — always rebuilds the archive from scratch.
 */
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Database } from "bun:sqlite";

const ROOT = path.resolve(import.meta.dir, "..");
const OUT_DIR = path.join(ROOT, "public", "downloads");
const OUT_FILE = "comboni-school-os-src.zip";
const OUT = path.join(OUT_DIR, OUT_FILE);
const TMP = "/tmp/comboni-src-pkg.zip";
const STAGE = "/tmp/comboni-src-stage";

const builtAt = new Date().toISOString();
const dateLabel = builtAt.slice(0, 10);

/* ---------- SETUP.md written into the archive root ---------- */
const SETUP_MD = `# Comboni School OS — Source Package (${dateLabel})

**Saint Daniel Comboni Catholic Secondary & Preparatory School, Hawassa, Ethiopia.**
A full digital school lifecycle: admissions → classes → timetable → attendance →
grades → communication → year rollover. Three access tiers (Student / Staff /
Guardian) with a five-level role system and audit logging.

## What's inside

| Path | What it is |
| --- | --- |
| \`src/\` | Next.js App Router application — single route \`/\`, client-side module navigation, 40+ API endpoints |
| \`prisma/\` | Prisma schema (SQLite) + seed script + the real Grade-11 roster file |
| \`db/custom.db\` | Seeded database snapshot — 412 students, teachers, classes, timetable, news, events, chat |
| \`public/school/\` | Real school media — crest logo + 57 campus photos |
| \`scripts/\` | Data seeding helpers |
| \`*.json / *.ts / *.mjs\` | Project config (package.json, tsconfig, tailwind, next, postcss, eslint, components) |
| \`.env.example\` | Environment template (DATABASE_URL) |

## Quick start

\`\`\`bash
# 1. Install Bun ≥ 1.1  (or Node ≥ 20 — swap "bun" for "npm run")
bun install

# 2. Environment
cp .env.example .env

# 3. Prisma client
bunx prisma generate

# 4. Run
bun run dev          # → http://localhost:3000
\`\`\`

The bundled \`db/custom.db\` already contains everything — no migration or seed
run needed. To start from an empty schema instead: delete \`db/custom.db\`,
run \`bunx prisma db push\`, then \`bunx prisma db seed\` (see \`prisma/seed.ts\`).

## Demo accounts — password: \`comboni2026\`

| Tier | Email |
| --- | --- |
| Student (Grade 11A) | \`dagim.darimo@student.csss.edu.et\` |
| Teacher (Physics, class teacher 11A) | \`yonas.girma@csss.edu.et\` |
| Director (read-only oversight) | \`director@csss.edu.et\` |
| Super Admin (Principal) | \`sr.lucia@csss.edu.et\` |
| Guardian (3 children) | \`ejigu.lema@parent.csss.edu.et\` |

## Notes

- Stack: Next.js (App Router) · TypeScript · React 19 · Prisma + SQLite ·
  TanStack Query · Zustand · Tailwind CSS v4 · Framer Motion · Lucide icons.
- Design: the "Opaline + Lumina" tactile system — beveled gem buttons with
  colored shadows, squircle chips, and a distinct layout skeleton per hub
  (zigzag stepping stones, bento grids, cluster islands, passport ID card,
  hero + rails). Light & dark themes, prefers-reduced-motion respected.
- Student News: a 3D "coverflow" stage — five physical-material story cards
  (leather / kraft / holographic foil / festival plaster / metal ticket)
  with polaroid photo fans, spring drag navigation and a frosted dock pill.
  Fully manual navigation (drag, dock arrows, keyboard, wheel) — the deck
  never auto-advances. Cards span ~77% of the stage width for readability.
- The database in this archive is a snapshot taken ${dateLabel}. Session rows
  are purged at packaging time — every copy starts at a clean login.
- Built mobile-first for 390×844.
`;

/* ---------- .env.example ---------- */
const ENV_EXAMPLE = `# SQLite database — path is resolved relative to prisma/schema.prisma
DATABASE_URL="file:../db/custom.db"
`;

/* ---------- top-level config files to include ---------- */
const ROOT_FILES = [
  "package.json",
  "bun.lock",
  "tsconfig.json",
  "next.config.ts",
  "tailwind.config.ts",
  "postcss.config.mjs",
  "components.json",
  "eslint.config.mjs",
  "next-env.d.ts",
].filter((f) => existsSync(path.join(ROOT, f)));

function die(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

/* ---------- 0 · clean previous artifacts ---------- */
rmSync(TMP, { force: true });
rmSync(OUT, { force: true });
rmSync(STAGE, { recursive: true, force: true });
mkdirSync(OUT_DIR, { recursive: true });

/* ---------- 1 · stage files that live at archive root ---------- */
mkdirSync(path.join(STAGE, "db"), { recursive: true });
writeFileSync(path.join(STAGE, "SETUP.md"), SETUP_MD);
writeFileSync(path.join(STAGE, ".env.example"), ENV_EXAMPLE);

const liveDb = path.join(ROOT, "db", "custom.db");
if (!existsSync(liveDb)) die("db/custom.db not found — run this from the project root with the database in place.");
copyFileSync(liveDb, path.join(STAGE, "db", "custom.db"));

// Purge sessions so every downloaded copy starts at a clean login.
try {
  const stagedDb = new Database(path.join(STAGE, "db", "custom.db"));
  const purged = stagedDb.run("DELETE FROM Session");
  stagedDb.close();
  console.log(`  · purged ${purged.changes} session row(s) from snapshot`);
} catch (e) {
  die(`failed to purge sessions from staged db: ${e}`);
}

execSync(`cd ${shq(STAGE)} && zip -q -r ${shq(TMP)} SETUP.md .env.example db`, { stdio: "pipe" });

/* ---------- 2 · append the working tree ---------- */
const includes = ["src", "prisma", "scripts", "public", ...ROOT_FILES];
const excludes = [
  "public/downloads/*", // never package the package into itself
  "*.log",
  "*.DS_Store",
].map((p) => `-x ${shq(p)}`).join(" ");

execSync(`cd ${shq(ROOT)} && zip -q -r ${shq(TMP)} ${includes.map(shq).join(" ")} ${excludes}`, { stdio: "pipe" });

/* ---------- 3 · publish + verify ---------- */
copyFileSync(TMP, OUT);
rmSync(TMP, { force: true });
rmSync(STAGE, { recursive: true, force: true });

const stats = statSync(OUT);
const mb = (stats.size / (1024 * 1024)).toFixed(1);
const entryCount = Number(
  execSync(`unzip -l ${shq(OUT)} | tail -n 1`, { encoding: "utf8" }).trim().split(/\s+/).reverse()[1] ?? "0",
);

console.log(`✓ Comboni School OS source package`);
console.log(`  → ${path.relative(ROOT, OUT)}`);
console.log(`  · ${mb} MB · ${entryCount.toLocaleString()} entries`);
console.log(`  · snapshot: ${builtAt}`);
console.log(`  · download url: /downloads/${OUT_FILE}`);

function shq(p) {
  return `"${p.replace(/(["\\$`])/g, "\\$1")}"`;
}
