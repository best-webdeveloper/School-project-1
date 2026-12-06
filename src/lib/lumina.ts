/* ============================================================
   LUMINA — color worlds + shared design tokens
   Each section lives in its own color world (see globals.css
   .world-* classes). This registry exposes the same colors
   for programmatic use (charts, avatars, gradients inline).
   ============================================================ */

export type World = {
  key: string;
  /** main gradient stop */
  c1: string;
  /** second gradient stop */
  c2: string;
  /** deep accent (text / focus) */
  a: string;
};

export const WORLDS: Record<string, World> = {
  sunrise:   { key: "sunrise",   c1: "#f59e0b", c2: "#fb7185", a: "#ea580c" },
  mint:      { key: "mint",      c1: "#14b8a6", c2: "#34d399", a: "#0d9488" },
  violet:    { key: "violet",    c1: "#8b5cf6", c2: "#ec4899", a: "#7c3aed" },
  lime:      { key: "lime",      c1: "#84cc16", c2: "#22c55e", a: "#65a30d" },
  emerald:   { key: "emerald",   c1: "#10b981", c2: "#6ee7b7", a: "#059669" },
  tangerine: { key: "tangerine", c1: "#f97316", c2: "#fbbf24", a: "#ea580c" },
  rose:      { key: "rose",      c1: "#fb7185", c2: "#fda4af", a: "#e11d48" },
  editorial: { key: "editorial", c1: "#d97706", c2: "#ea580c", a: "#b45309" },
  fuchsia:   { key: "fuchsia",   c1: "#c026d3", c2: "#a855f7", a: "#a21caf" },
  teal:      { key: "teal",      c1: "#0d9488", c2: "#2dd4bf", a: "#0f766e" },
  gold:      { key: "gold",      c1: "#f59e0b", c2: "#fcd34d", a: "#b45309" },
  graphite:  { key: "graphite",  c1: "#334155", c2: "#64748b", a: "#1e293b" },
  coral:     { key: "coral",     c1: "#fb7185", c2: "#f97316", a: "#e11d48" },
};

/** deterministic pick from a list — stable colors for lists/avatars */
export function pick<T>(list: T[], seed: string): T {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return list[h % list.length];
}

/** bright avatar palette (no indigo/blue dominance) */
export const AVATAR_COLORS = [
  "#f59e0b", "#fb7185", "#10b981", "#8b5cf6", "#ec4899",
  "#14b8a6", "#f97316", "#84cc16", "#e11d48", "#0d9488",
  "#d97706", "#c026d3",
];

/** status → world mapping for quick chips */
export const STATUS_WORLD: Record<string, string> = {
  PRESENT: "lime",
  ABSENT: "coral",
  LATE: "tangerine",
  EXCUSED: "graphite",
  DRAFT: "graphite",
  REVIEW: "tangerine",
  PUBLISHED: "lime",
  PENDING: "tangerine",
  APPROVED: "lime",
  REJECTED: "coral",
  RESOLVED: "mint",
};
