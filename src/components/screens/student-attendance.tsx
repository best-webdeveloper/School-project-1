"use client";
import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarCheck, ChevronLeft, ChevronRight, Flame, Send, X,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { useSchoolYear } from "@/lib/use-school-year";
import { EmptyState, ErrorState, Ring, SkeletonBlock } from "@/components/school/atoms";
import { DimMotes, SparkleStar } from "@/components/spatial/dimension";
import { cn } from "@/lib/utils";

// ---------- API payload types ----------
// one record per school day — the homeroom register
type CalendarEntry = {
  id: string; date: string; status: string;
  note: string | null; teacher: string | null;
};

type AbsenceRow = CalendarEntry;

type AttendanceData = {
  summary: { present: number; absent: number; late: number; excused: number; total: number; rate: number };
  calendar: CalendarEntry[];
  recentAbsences: AbsenceRow[];
};

// ---------- constants & helpers ----------
const STATUS_DOT: Record<string, string> = {
  PRESENT: "#65a30d",
  ABSENT: "#fb7185",
  LATE: "#f59e0b",
  EXCUSED: "#94a3b8",
};
const STATUS_LABEL: Record<string, string> = {
  PRESENT: "Present",
  ABSENT: "Absent",
  LATE: "Late",
  EXCUSED: "Excused",
};

/** worst-first order for day dots */
const STATUS_RANK: Record<string, number> = { ABSENT: 0, LATE: 1, EXCUSED: 2, PRESENT: 3 };

const LIME = "#84cc16";

function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

function dayKeyOf(ym: string, day: number): string {
  return `${ym}-${String(day).padStart(2, "0")}`;
}

/** weeks × Mon–Fri grid */
function buildMonthGrid(ym: string): (number | null)[][] {
  const [y, m] = ym.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const weeks: (number | null)[][] = [];
  let week: (number | null)[] = [null, null, null, null, null];
  for (let day = 1; day <= daysInMonth; day++) {
    const dow = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    week[dow - 1] = day;
    if (dow === 5) { weeks.push(week); week = [null, null, null, null, null]; }
  }
  if (week.some((d) => d !== null)) weeks.push(week);
  return weeks;
}

// ============================================================
// DOT — the single dot language of the whole screen
// ============================================================
function Dot({ status, size = 14 }: { status: string | null; size?: number }) {
  /** lit-bead halo — the status color glowing at ~45% alpha, small blur */
  const halo = (color: string) => `0 0 ${Math.max(4, size * 0.55)}px color-mix(in srgb, ${color} 45%, transparent)`;
  if (status === null) {
    return <span className="block rounded-full" style={{ width: size * 0.7, height: 2, background: "color-mix(in srgb, var(--muted-foreground) 40%, transparent)" }} aria-hidden />;
  }
  if (status === "PRESENT") {
    return (
      <span
        className="block rounded-full"
        style={{
          width: size, height: size,
          background: LIME,
          boxShadow: halo(LIME),
        }}
        aria-hidden
      />
    );
  }
  if (status === "LATE") {
    return (
      <span
        className="block rounded-full"
        style={{ width: size, height: size, background: "#f59e0b", boxShadow: halo("#f59e0b") }}
        aria-hidden
      />
    );
  }
  if (status === "ABSENT") {
    return <span className="block rounded-full" style={{ width: size, height: size, boxShadow: `inset 0 0 0 2.5px #fb7185, ${halo("#fb7185")}` }} aria-hidden />;
  }
  return <span className="block rounded-full" style={{ width: size, height: size, border: "1.5px dashed #94a3b8", boxShadow: halo("#94a3b8") }} aria-hidden />;
}

// ============================================================
// SCREEN — THE REGISTER GARDEN · PRISM v6 emerald world.
// A glowing ring gauge over a grid-floor garden, a month as
// lit beads, a flame streak key, absence slabs on the lawn.
// ============================================================
export function StudentAttendance() {
  const year = useSchoolYear();
  const nav = useNav();
  const [month, setMonth] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);

  const base = useQuery<AttendanceData>({
    queryKey: ["student-attendance"],
    queryFn: () => api<AttendanceData>("/api/student/attendance"),
  });

  // default month is derived from the latest record (school-time aware)
  const derivedMonth = base.data?.calendar.length ? monthOf(base.data.calendar[0].date) : null;
  const activeMonth = month ?? derivedMonth;

  // flawless-register streak — trailing run of fully-present school days
  const streak = useMemo(() => {
    const cal = base.data?.calendar ?? [];
    if (!cal.length) return 0;
    const worstByDay = new Map<string, string>();
    for (const e of cal) {
      const key = e.date.slice(0, 10);
      const cur = worstByDay.get(key);
      if (!cur || STATUS_RANK[e.status] < STATUS_RANK[cur]) worstByDay.set(key, e.status);
    }
    const days = [...worstByDay.keys()].sort().reverse();
    let n = 0;
    for (const day of days) {
      if (worstByDay.get(day) === "PRESENT") n++;
      else break;
    }
    return n;
  }, [base.data]);

  const monthQuery = useQuery<AttendanceData>({
    queryKey: ["student-attendance", activeMonth],
    queryFn: () => api<AttendanceData>(`/api/student/attendance?month=${activeMonth}`),
    enabled: month !== null && activeMonth !== null,
    placeholderData: (prev) => prev,
  });

  const calendar = month !== null ? (monthQuery.data?.calendar ?? []) : (base.data?.calendar ?? []);

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();
    for (const e of calendar) {
      const key = monthOf(e.date) + "-" + e.date.slice(8, 10);
      const list = map.get(key) ?? [];
      list.push(e);
      map.set(key, list);
    }
    return map;
  }, [calendar]);

  if (base.isLoading) return <AttendanceSkeleton />;
  if (base.error) return <div className="p-6"><ErrorState message={base.error.message} onRetry={base.refetch} /></div>;
  if (!base.data) return null;
  const d = base.data;

  const openEntries = openDay ? (byDay.get(openDay) ?? []) : [];

  return (
    <div className="op-acc-green relative px-4 pt-7 pb-6 max-w-xl mx-auto">
      {/* ---------- the dimensional scene — emerald grid floor + drifting motes ---------- */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="dim-floor" style={{ bottom: 0, zIndex: -10, "--acc": "#10b981" } as React.CSSProperties} />
        <DimMotes count={6} color="rgba(16,185,129,.75)" />
      </div>
      {/* ---------- header rail ---------- */}
      <header className="relative px-2 pb-4 op-rise">
        <span aria-hidden className="dim-rays" style={{ "--acc": "#10b981" } as React.CSSProperties} />
        <SparkleStar color="#6ee7b7" size={13} className="right-[15%] top-[12%]" delay={0.4} />
        <SparkleStar color="#a7f3d0" size={9} className="right-[31%] top-[64%]" delay={1.7} />
        <div className="op-rail">
          <div>
            <p className="op-rail-sub">Register · {year.yearId}</p>
            <h1
              className="dim-holo font-bricolage mt-1 text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02]"
              style={{ "--acc": "#10b981", "--acc-2": "#6ee7b7" } as React.CSSProperties}
            >
              Attendance
            </h1>
          </div>
          <span className="op-gem-sm" aria-hidden>
            <CalendarCheck className="h-4 w-4" strokeWidth={2} />
          </span>
        </div>
      </header>

      {/* ---------- hero: the big ring + streak + stat dots ---------- */}
      <section className="op-card op-card-e2 op-wash op-rise-1 mt-4 p-5" aria-label="Year attendance rate">
        <div className="flex items-center gap-5">
          <Ring
            value={d.summary.rate}
            size={116}
            stroke={11}
            color="var(--acc)"
            label={`${d.summary.rate}`}
            sublabel="present %"
            className="dim-glow"
          />
          <div className="min-w-0 flex-1">
            <span
              className="op-chip op-chip-on py-1.5 px-3 text-[10px]"
              style={{
                "--acc": streak > 0 ? "#f59e0b" : "#94a3b8",
                "--acc-deep": streak > 0 ? "#b45309" : "#64748b",
              } as React.CSSProperties}
            >
              <Flame className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden />
              <span className="op-num">{streak}</span>-day streak
            </span>
            {/* the four dots — numbers only */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(["present", "late", "absent", "excused"] as const).map((key) => {
                const count = d.summary[key];
                const label = key === "excused" ? "Exc" : key === "absent" ? "Abs" : key === "late" ? "Late" : "Pres";
                return (
                  <div
                    key={key}
                    className="op-card op-lift flex items-center gap-2 rounded-2xl px-2.5 py-1.5"
                    style={{ background: `color-mix(in srgb, ${STATUS_DOT[key.toUpperCase()]} 9%, transparent)` }}
                    aria-label={`${STATUS_LABEL[key.toUpperCase()]}: ${count} of ${d.summary.total} school days`}
                  >
                    <Dot status={key.toUpperCase()} size={10} />
                    <span className="op-num text-[15px] font-bold leading-none" style={{ color: STATUS_DOT[key.toUpperCase()] }}>{count}</span>
                    <span className="text-[7.5px] font-bold tracking-[0.18em] uppercase text-muted-foreground">{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ---------- the dot field — a month as dots, not boxes ---------- */}
      <section className="op-rise-2 mt-5" aria-label="Day by day">
        <div className="op-rail mb-3 px-1">
          <div>
            <p className="op-rail-sub">The field</p>
            <h2 className="font-bricolage mt-1 text-[17px] font-bold">{activeMonth ? monthLabel(activeMonth) : "Calendar"}</h2>
          </div>
          {activeMonth && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setMonth(shiftMonth(activeMonth, -1))}
                className="op-card op-press grid h-9 w-9 place-items-center rounded-xl"
                style={{ borderRadius: "0.75rem" }}
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={2.2} />
              </button>
              <button
                onClick={() => setMonth(shiftMonth(activeMonth, 1))}
                className="op-card op-press grid h-9 w-9 place-items-center rounded-xl"
                style={{ borderRadius: "0.75rem" }}
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={2.2} />
              </button>
            </div>
          )}
        </div>

        {activeMonth ? (
          <div className={cn("op-card p-4", monthQuery.isFetching && "opacity-60 transition-opacity")}>
            {/* weekday letters */}
            <div className="grid grid-cols-5 gap-1.5 pb-2">
              {["M", "T", "W", "T", "F"].map((l, i) => (
                <p key={i} className="text-center text-[9px] font-bold tracking-[0.3em] text-muted-foreground">{l}</p>
              ))}
            </div>
            {/* the dot field */}
            <div className="grid grid-cols-5 gap-x-1.5 gap-y-1">
              {buildMonthGrid(activeMonth).flat().map((day, i) => {
                if (day === null) return <div key={`empty-${i}`} aria-hidden />;
                const key = dayKeyOf(activeMonth, day);
                const entries = byDay.get(key) ?? [];
                const worst = entries.length
                  ? entries.reduce((w, e) => (STATUS_RANK[e.status] < STATUS_RANK[w] ? e.status : w), entries[0].status)
                  : null;
                return (
                  <button
                    key={key}
                    onClick={() => entries.length > 0 && setOpenDay(key)}
                    disabled={entries.length === 0}
                    aria-label={`${new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}${entries.length ? ` — ${STATUS_LABEL[worst ?? "PRESENT"]}` : " — no record"}`}
                    className={cn(
                      "op-press flex flex-col items-center gap-1 rounded-full py-1.5",
                      entries.length > 0 ? "cursor-pointer" : "cursor-default",
                    )}
                    style={entries.length > 0
                      ? { background: `color-mix(in srgb, ${STATUS_DOT[worst ?? "PRESENT"]} 7%, transparent)` }
                      : undefined}
                  >
                    <span className={cn("op-num text-[8.5px] font-semibold leading-none", !worst && "opacity-40 text-muted-foreground")}>{day}</span>
                    <Dot status={worst} />
                  </button>
                );
              })}
            </div>
            {/* legend — dots only */}
            <div className="op-divider mt-3" />
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5">
              {Object.entries(STATUS_DOT).map(([k, col]) => (
                <span key={k} className="inline-flex items-center gap-1.5 text-[8.5px] font-bold tracking-[0.12em] uppercase text-muted-foreground">
                  <Dot status={k} size={9} />
                  {STATUS_LABEL[k]}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div className="op-card p-2">
            <EmptyState icon={CalendarCheck} title="No attendance recorded yet" hint="The register fills day by day" />
          </div>
        )}
      </section>

      {/* ---------- recent absences — coral whispers ---------- */}
      <section className="op-rise-3 mt-5" aria-label="Recent absences">
        <div className="op-rail mb-3 px-1">
          <p className="op-rail-sub" style={{ color: "var(--danger)" }}>Attention</p>
          <h2 className="font-bricolage mt-1 text-[17px] font-bold">Recent absences</h2>
        </div>
        {d.recentAbsences.length === 0 ? (
          <div className="op-card p-2">
            <EmptyState icon={CalendarCheck} title="No absences recorded" hint="Every school day accounted for" />
          </div>
        ) : (
          <ul className="space-y-2.5">
            {d.recentAbsences.map((r) => {
              const tone = r.status === "ABSENT" ? "#fb7185" : "#f59e0b";
              return (
                <li key={r.id} className="op-card op-lift flex items-center gap-3 p-3">
                  <span
                    aria-hidden
                    className="absolute inset-y-3 left-0 w-[4px] rounded-full"
                    style={{ background: tone }}
                  />
                  <span
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl"
                    style={{ background: `color-mix(in srgb, ${tone} 13%, transparent)` }}
                  >
                    <span className="flex flex-col items-center">
                      <span className="op-num text-[16px] font-bold leading-none" style={{ color: tone }}>{new Date(r.date).getUTCDate()}</span>
                      <span className="text-[7.5px] font-bold tracking-[0.14em] uppercase" style={{ color: tone }}>
                        {new Date(r.date).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}
                      </span>
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Dot status={r.status} size={9} />
                      <p className="truncate text-[13px] font-semibold">{new Date(r.date).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })} register</p>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <Dot status={r.status} size={8} />
                      <span className="text-[8.5px] font-bold tracking-[0.14em] uppercase" style={{ color: tone }}>
                        {STATUS_LABEL[r.status] ?? r.status}
                      </span>
                      {r.note && (
                        <span
                          className="truncate rounded-md px-1.5 py-0.5 text-[10px] text-muted-foreground"
                          style={{
                            background: "var(--surface-sunken)",
                            boxShadow: "inset 0 1px 2px rgba(0, 0, 0, .12), inset 0 0 0 1px color-mix(in srgb, var(--foreground) 5%, transparent)",
                          }}
                        >
                          {r.note}
                        </span>
                      )}
                    </div>
                  </div>
                  {r.status === "ABSENT" && (
                    <button
                      onClick={() => nav.navigate("requests")}
                      className="op-btn op-btn-soft shrink-0 gap-1.5 py-2 px-3 text-[11px]"
                    >
                      <Send className="h-3 w-3" strokeWidth={2.2} />
                      Explain
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---------- day detail sheet ---------- */}
      {openDay !== null && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          style={{ background: "rgba(0,0,0,0.45)" }}
          onClick={() => setOpenDay(null)}
        >
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 38 }}
            className="op-sheet scroll-slim mx-auto max-h-[75dvh] w-full max-w-xl overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={openDay ? new Date(`${openDay}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "Day details"}
          >
            <div className="p-5">
              <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full" style={{ background: "color-mix(in srgb, var(--foreground) 18%, transparent)" }} />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="op-rail-sub">The school day</p>
                  <h2 className="font-bricolage mt-1 text-[19px] font-extrabold leading-tight">
                    {new Date(`${openDay}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}
                  </h2>
                </div>
                <button
                  onClick={() => setOpenDay(null)}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full"
                  style={{ background: "color-mix(in srgb, var(--foreground) 8%, transparent)" }}
                  aria-label="Close"
                >
                  <X className="h-4 w-4" strokeWidth={2.2} />
                </button>
              </div>
              <div className="op-divider my-4" />
              <ul className="max-h-80 space-y-2 overflow-y-auto scroll-slim pr-1">
                {openEntries.map((e) => (
                  <li
                    key={e.id}
                    className="flex items-center gap-3 rounded-2xl py-2.5 pl-3 pr-2"
                    style={{ background: "color-mix(in srgb, var(--foreground) 4%, transparent)" }}
                  >
                    <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: STATUS_DOT[e.status] ?? "var(--muted-foreground)" }} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-[13.5px] font-semibold">{STATUS_LABEL[e.status] ?? e.status} day</p>
                        <span className="inline-flex items-center gap-1.5 text-[8.5px] font-bold tracking-[0.14em] uppercase" style={{ color: STATUS_DOT[e.status] }}>
                          <Dot status={e.status} size={8} /> {STATUS_LABEL[e.status] ?? e.status}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                        {e.teacher ?? "Recorded by the homeroom register"}{e.note ? ` · ${e.note}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}

// ---------- skeleton ----------
function AttendanceSkeleton() {
  return (
    <div className="mx-auto max-w-xl px-4 pt-7 pb-6 space-y-5">
      <SkeletonBlock className="h-16 w-52 rounded-2xl" />
      <SkeletonBlock className="h-44 rounded-[1.5rem]" />
      <SkeletonBlock className="h-64 rounded-[1.5rem]" />
      <SkeletonBlock className="h-40 rounded-[1.5rem]" />
    </div>
  );
}
