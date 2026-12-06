# Comboni School OS — Source Package (2026-10-05)

**Saint Daniel Comboni Catholic Secondary & Preparatory School, Hawassa, Ethiopia.**
A full digital school lifecycle: admissions → classes → timetable → attendance →
grades → communication → year rollover. Three access tiers (Student / Staff /
Guardian) with a five-level role system and audit logging.

## What's inside

| Path | What it is |
| --- | --- |
| `src/` | Next.js App Router application — single route `/`, client-side module navigation, 40+ API endpoints |
| `prisma/` | Prisma schema (SQLite) + seed script + the real Grade-11 roster file |
| `db/custom.db` | Seeded database snapshot — 412 students, teachers, classes, timetable, news, events, chat |
| `public/school/` | Real school media — crest logo + 57 campus photos |
| `scripts/` | Data seeding helpers |
| `*.json / *.ts / *.mjs` | Project config (package.json, tsconfig, tailwind, next, postcss, eslint, components) |
| `.env.example` | Environment template (DATABASE_URL) |

## Quick start

```bash
# 1. Install Bun ≥ 1.1  (or Node ≥ 20 — swap "bun" for "npm run")
bun install

# 2. Environment
cp .env.example .env

# 3. Prisma client
bunx prisma generate

# 4. Run
bun run dev          # → http://localhost:3000
```

The bundled `db/custom.db` already contains everything — no migration or seed
run needed. To start from an empty schema instead: delete `db/custom.db`,
run `bunx prisma db push`, then `bunx prisma db seed` (see `prisma/seed.ts`).

## Demo accounts — password: `comboni2026`

| Tier | Email |
| --- | --- |
| Student (Grade 11A) | `dagim.darimo@student.csss.edu.et` |
| Teacher (Physics, class teacher 11A) | `yonas.girma@csss.edu.et` |
| Director (read-only oversight) | `director@csss.edu.et` |
| Super Admin (Principal) | `sr.lucia@csss.edu.et` |
| Guardian (3 children) | `ejigu.lema@parent.csss.edu.et` |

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
- The database in this archive is a snapshot taken 2026-10-05. Session rows
  are purged at packaging time — every copy starts at a clean login.
- Built mobile-first for 390×844.
