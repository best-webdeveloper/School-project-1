"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle, CalendarClock, CheckCheck, ChevronLeft, ChevronRight,
  ClipboardCheck, ShieldAlert, UserCog,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { ErrorState, InitialsAvatar, SkeletonBlock } from "@/components/school/atoms";
import { DailyRegister } from "@/components/screens/teacher-attendance";
import { cn } from "@/lib/utils";

/* ==================================================================
   ATTENDANCE TODAY — the director's board. Every grade/section as
   one colored tile: done (with the present count) or not yet taken,
   and a warning flag for any section with NO homeroom teacher —
   nobody can take its attendance — with a one-tap jump to the
   homeroom picker. The director can open any section's day and
   correct it directly.
   ================================================================== */

type BoardSection = {
  sectionId: string; label: string; gradeLevel: number;
  classTeacher: string | null; roster: number;
  taken: boolean; present: number; absent: number; late: number; excused: number;
};
type BoardData = { date: string; sections: BoardSection[] };

const todayKey = () => new Date().toISOString().slice(0, 10);
const fmtDate = (k: string) =>
  new Date(`${k}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const shiftDay = (k: string, delta: number) => {
  const d = new Date(`${k}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

export function AdminAttendance() {
  const nav = useNav();
  const reduce = useReducedMotion();
  const [date, setDate] = useState(todayKey());
  const [open, setOpen] = useState<string | null>(null);

  const boardQ = useQuery<BoardData>({
    queryKey: ["admin-attendance-board", date],
    queryFn: () => api<BoardData>(`/api/admin/attendance?date=${date}`),
  });

  /* the correction view — one section's day, editable */
  if (open) {
    return <DailyRegister key={open} sectionId={open} admin onBack={() => setOpen(null)} />;
  }

  const sections = boardQ.data?.sections ?? [];
  const noTeacher = sections.filter((s) => !s.classTeacher);
  const takenCount = sections.filter((s) => s.taken).length;
  const totalPresent = sections.reduce((acc, s) => acc + s.present, 0);
  const totalAbsent = sections.reduce((acc, s) => acc + s.absent, 0);
  const isToday = date === todayKey();

  return (
    <div className="op-acc-teal mx-auto w-full max-w-3xl px-4 pb-10 pt-6">
      {/* ============ the header — the day, at a glance ============ */}
      <header className="op-rise px-1">
        <div className="op-rail">
          <div>
            <p className="op-rail-sub">Daily register</p>
            <h1 className="font-bricolage mt-1 text-[clamp(1.7rem,6.5vw,2.2rem)] font-extrabold leading-[1.04]">Attendance Today</h1>
          </div>
          <span className="op-gem-sm" aria-hidden>
            <ClipboardCheck className="h-4 w-4" strokeWidth={2} />
          </span>
        </div>

        {/* the day stepper — fix any earlier day, never the future */}
        <div className="mt-3.5 flex items-center gap-2">
          <button
            onClick={() => date < todayKey() && setDate(shiftDay(date, -1))}
            disabled={date >= todayKey()}
            aria-label="Previous day"
            className="op-press grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-card disabled:opacity-35"
            style={{ border: "1px solid var(--op-edge)" }}
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.3} />
          </button>
          <div className="op-card flex items-center gap-2 px-3 py-1.5">
            <CalendarClock className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} style={{ color: "var(--acc-deep)" }} aria-hidden />
            <input
              type="date"
              value={date}
              max={todayKey()}
              onChange={(e) => { if (e.target.value && e.target.value <= todayKey()) setDate(e.target.value); }}
              aria-label="Board date"
              className="op-num bg-transparent text-[12.5px] font-bold outline-none"
              style={{ color: "var(--foreground)" }}
            />
            {!isToday && (
              <button onClick={() => setDate(todayKey())} className="op-press op-chip-ghost op-num shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em]" aria-label="Back to today">
                Today
              </button>
            )}
          </div>
          <button
            onClick={() => setDate(shiftDay(date, 1))}
            disabled={isToday}
            aria-label="Next day"
            className="op-press grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-card disabled:opacity-35"
            style={{ border: "1px solid var(--op-edge)" }}
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2.3} />
          </button>

          <span className="op-num ml-auto shrink-0 rounded-full py-1.5 px-3 text-[10px] font-extrabold uppercase tracking-[0.08em]" style={{ background: "var(--acc-soft)", color: "var(--acc-deep)" }}>
            {takenCount}/{sections.length} done
          </span>
        </div>
      </header>

      {/* ============ the warning strip — sections nobody can check ============ */}
      {noTeacher.length > 0 && (
        <motion.button
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 27 }}
          onClick={() => nav.navigate("admin-sections")}
          className="op-press mt-4 flex w-full items-center gap-3.5 rounded-2xl p-3.5 text-left"
          aria-label={`${noTeacher.length} sections have no homeroom teacher — open the picker`}
          style={{
            background: "color-mix(in srgb, #f43f5e 10%, var(--card))",
            border: "1.5px solid color-mix(in srgb, #f43f5e 40%, var(--op-edge))",
          }}
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ background: "rgba(244,63,94,.14)", color: "#e11d48" }}>
            <ShieldAlert className="h-[18px] w-[18px]" strokeWidth={2.1} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-extrabold leading-tight">
              {noTeacher.length} {noTeacher.length === 1 ? "class has" : "classes have"} no homeroom teacher
            </span>
            <span className="mt-0.5 block truncate text-[11px] font-semibold text-muted-foreground">
              {noTeacher.map((s) => s.label).join(" · ")} — nobody can take their attendance
            </span>
          </span>
          <span className="op-chip shrink-0 py-1.5 px-2.5 text-[10px] font-bold">
            <UserCog className="h-3.5 w-3.5" strokeWidth={2.2} /> Assign
          </span>
        </motion.button>
      )}

      {/* ============ the board — one tile per grade/section ============ */}
      {boardQ.error ? (
        <div className="mt-6"><ErrorState message="Could not load the board." onRetry={() => void boardQ.refetch()} /></div>
      ) : boardQ.isLoading ? (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[...Array(6)].map((_, i) => <SkeletonBlock key={i} className="h-32 rounded-2xl" />)}
        </div>
      ) : (
        <>
          {/* the day's totals */}
          <div className="op-rise-1 mt-4 flex items-center gap-2.5">
            <span className="op-chip py-1.5 px-3 text-[10px]">
              <CheckCheck className="h-3.5 w-3.5" strokeWidth={2.2} />
              <span className="op-num">{totalPresent}</span> present
            </span>
            {totalAbsent > 0 && (
              <span className="op-chip py-1.5 px-3 text-[10px]" style={{ background: "rgba(244,63,94,.1)", borderColor: "rgba(244,63,94,.28)" }}>
                <span className="op-num font-extrabold" style={{ color: "#e11d48" }}>{totalAbsent}</span> absent
              </span>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {sections.map((s, i) => {
              const done = s.taken;
              return (
                <motion.button
                  key={s.sectionId}
                  initial={reduce ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(0.04 + i * 0.035, 0.4), type: "spring", stiffness: 340, damping: 27 }}
                  onClick={() => setOpen(s.sectionId)}
                  aria-label={`${s.label} — ${!s.classTeacher ? "no homeroom teacher" : done ? `done, ${s.present} of ${s.roster} present` : "not taken yet"} — open the day`}
                  className={cn("op-press relative flex flex-col rounded-2xl p-3.5 text-left")}
                  style={{
                    background: !s.classTeacher
                      ? "color-mix(in srgb, #f43f5e 10%, var(--card))"
                      : done
                        ? "color-mix(in srgb, #10b981 10%, var(--card))"
                        : "color-mix(in srgb, #f59e0b 9%, var(--card))",
                    border: `1.5px solid color-mix(in srgb, ${!s.classTeacher ? "#f43f5e" : done ? "#10b981" : "#f59e0b"} ${!s.classTeacher || !done ? 42 : 36}%, var(--op-edge))`,
                    minHeight: 128,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bricolage text-[16px] font-extrabold leading-none">{s.label}</span>
                    {!s.classTeacher ? (
                      <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={2.2} style={{ color: "#e11d48" }} aria-hidden />
                    ) : done ? (
                      <CheckCheck className="h-4 w-4 shrink-0" strokeWidth={2.3} style={{ color: "var(--success)" }} aria-hidden />
                    ) : (
                      <CalendarClock className="h-4 w-4 shrink-0" strokeWidth={2.2} style={{ color: "#b45309" }} aria-hidden />
                    )}
                  </div>

                  {/* the homeroom teacher — or the gap to fill */}
                  <div className="mt-2 flex min-h-[26px] items-center gap-2">
                    {s.classTeacher ? (
                      <>
                        <InitialsAvatar name={s.classTeacher} size={22} />
                        <span className="truncate text-[10.5px] font-semibold text-muted-foreground">{s.classTeacher}</span>
                      </>
                    ) : (
                      <span className="text-[10.5px] font-bold" style={{ color: "#e11d48" }}>No homeroom teacher</span>
                    )}
                  </div>

                  {/* the day's truth */}
                  <div className="mt-auto flex items-end justify-between gap-1.5 pt-2.5">
                    {done ? (
                      <>
                        <span className="op-num text-[19px] font-extrabold leading-none" style={{ color: "var(--success)" }}>
                          {s.present}<span className="text-[10px] font-bold text-muted-foreground">/{s.roster}</span>
                        </span>
                        <span className="flex items-center gap-1">
                          {s.absent > 0 && <span className="op-num rounded-full bg-black/[.05] px-1.5 py-0.5 text-[9px] font-extrabold" style={{ color: "#e11d48" }}>{s.absent}A</span>}
                          {s.late > 0 && <span className="op-num rounded-full bg-black/[.05] px-1.5 py-0.5 text-[9px] font-extrabold" style={{ color: "#b45309" }}>{s.late}L</span>}
                        </span>
                      </>
                    ) : (
                      <span className="op-num text-[9.5px] font-extrabold uppercase tracking-[0.1em]" style={{ color: s.classTeacher ? "#b45309" : "#e11d48" }}>
                        {s.classTeacher ? "Not taken yet" : "Cannot be taken"}
                      </span>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
