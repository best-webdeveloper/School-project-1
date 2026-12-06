"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Coffee, Radio, Utensils } from "lucide-react";
import { api } from "@/lib/store";
import { EmptyState, ErrorState, SkeletonBlock, SubjectIcon, DAY_LABELS } from "@/components/school/atoms";
import { DimMotes, SparkleStar } from "@/components/spatial/dimension";
import { cn } from "@/lib/utils";
import type { LessonSlot } from "@/lib/compute";

// ---------- API payload ----------
type TimetableData = { lessons: LessonSlot[]; day: number; minutesNow: number };

// school breaks (minutes from midnight) — 10:20–10:50 Break, 12:40–14:00 Lunch
const BREAKS = [
  { start: 620, end: 650, label: "Break" },
  { start: 760, end: 840, label: "Lunch" },
];

const DAY_NAMES_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SCHOOL_DAYS = [1, 2, 3, 4, 5];

function fmtHourShort(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** gemVars — subject-colored accent vars for gem sockets & the live tile */
function gemVars(color: string): React.CSSProperties {
  return {
    "--acc": color,
    "--acc-2": color,
    "--acc-deep": color,
    "--acc-soft": `color-mix(in srgb, ${color} 12%, transparent)`,
  } as React.CSSProperties;
}

type Entry =
  | { kind: "lesson"; lesson: LessonSlot; start: number; end: number }
  | { kind: "break"; label: string; start: number; end: number };

// ============================================================
// SCREEN — THE DAY RIVER · PRISM v6 teal world.
// A vertical river of lessons on an accent time rail: gem
// tiles that lift on hover, a glowing live lesson, breaks
// as ghost chips — floating over a teal grid floor.
// ============================================================
export function StudentTimetable() {
  const [weekDay, setWeekDay] = useState<number | null>(null);
  const { data: boot } = useQuery<{ user: { role: string; teacher?: { fullName: string } | null } }>({
    queryKey: ["bootstrap"],
    queryFn: () => api("/api/bootstrap"),
  });
  const isTeacher = boot?.user?.role === "TEACHER" || boot?.user?.role === "CLASS_TEACHER";
  const { data, isLoading, error, refetch } = useQuery<TimetableData>({
    queryKey: ["timetable", isTeacher ? "teacher" : "student"],
    queryFn: () => api<TimetableData>(isTeacher ? "/api/teacher/timetable" : "/api/student/timetable"),
    enabled: boot !== undefined,
  });

  if (isLoading) return <TimetableSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  const defaultWeekDay = SCHOOL_DAYS.includes(data.day) ? data.day : 1;
  const selectedWeekDay = weekDay ?? defaultWeekDay;
  const selectedLessons = data.lessons.filter((l) => l.dayOfWeek === selectedWeekDay).sort((a, b) => a.startMinutes - b.startMinutes);
  const lessonCountByDay = SCHOOL_DAYS.map((d) => data.lessons.filter((l) => l.dayOfWeek === d).length);

  return (
    <div className="op-acc-teal relative px-4 pt-7 pb-6 max-w-xl mx-auto">
      {/* ---------- the dimensional scene — teal grid floor + drifting motes ---------- */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="dim-floor" style={{ bottom: 0, zIndex: -10, "--acc": "#14b8a6" } as React.CSSProperties} />
        <DimMotes count={6} color="rgba(20,184,166,.7)" />
      </div>
      {/* ---------- header rail — day name + week dots ---------- */}
      <header className="relative px-2 pb-4 op-rise">
        <span aria-hidden className="dim-rays" style={{ "--acc": "#14b8a6" } as React.CSSProperties} />
        <SparkleStar color="#5eead4" size={13} className="right-[24%] top-[12%]" delay={0.6} />
        <SparkleStar color="#99f6e4" size={9} className="right-[9%] top-[58%]" delay={1.8} />
        <div className="op-rail">
          <div>
            <p className="op-rail-sub">{DAY_NAMES_FULL[data.day]} · {fmtHourShort(data.minutesNow)}</p>
            <h1
              className="dim-holo font-bricolage text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02] mt-1"
              style={{ "--acc": "#14b8a6", "--acc-2": "#5eead4" } as React.CSSProperties}
            >
              Timetable
            </h1>
          </div>
          {/* the week as five dots — today is solid accent */}
          <div className="flex flex-col items-end gap-[7px] pt-2" aria-hidden>
            {SCHOOL_DAYS.map((d) => {
              const today = d === data.day;
              return (
                <span
                  key={d}
                  className="rounded-full"
                  style={{
                    width: today ? 10 : 6,
                    height: today ? 10 : 6,
                    background: today
                      ? "var(--acc)"
                      : "color-mix(in srgb, var(--muted-foreground) 35%, transparent)",
                  }}
                />
              );
            })}
          </div>
        </div>
      </header>

      {/* ---------- day selector — chip pills ---------- */}
      <div className="op-rise-1 flex gap-2 px-1 pb-5 overflow-x-auto scroll-x-hidden">
        {SCHOOL_DAYS.map((day, i) => {
          const active = day === selectedWeekDay;
          return (
            <button
              key={day}
              onClick={() => setWeekDay(day)}
              aria-pressed={active}
              aria-label={`${DAY_NAMES_FULL[day]} — ${lessonCountByDay[i]} lessons`}
              className={cn("op-chip shrink-0 gap-2", active ? "op-chip-on" : "op-chip-ghost")}
            >
              <span className="font-bricolage text-[12px] font-bold">{DAY_LABELS[day]}</span>
              <span
                className={cn("op-num text-[10px]", active ? "text-white/80" : "text-muted-foreground")}
              >
                {lessonCountByDay[i] || "·"}
              </span>
              {day === data.day && (
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: active ? "#fff" : "var(--acc)" }}
                  aria-label="today"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* ---------- the timeline — lessons on an accent time rail ---------- */}
      <div className="op-rise-2">
        {selectedLessons.length === 0 ? (
          <div className="op-card p-2">
            <EmptyState icon={CalendarClock} title={`No classes on ${DAY_NAMES_FULL[selectedWeekDay]}`} hint="Free day · no lessons" />
          </div>
        ) : (
          <LessonRail
            lessons={selectedLessons}
            minutesNow={data.minutesNow}
            showNow={selectedWeekDay === data.day}
          />
        )}
      </div>

      {/* ---------- the week map — compact dot columns ---------- */}
      <section className="op-card op-rise-3 mt-5 p-4" aria-label="Week overview">
        <div className="op-rail">
          <p className="op-rail-sub">Week map</p>
          <p className="op-num text-[10px] font-bold" style={{ color: "var(--acc-deep)" }}>
            {data.lessons.length} periods
          </p>
        </div>
        <div className="mt-3 grid grid-cols-5 gap-2">
          {SCHOOL_DAYS.map((day) => {
            const dayLessons = data.lessons
              .filter((l) => l.dayOfWeek === day)
              .sort((a, b) => a.startMinutes - b.startMinutes);
            const isToday = day === data.day;
            return (
              <button
                key={day}
                onClick={() => setWeekDay(day)}
                aria-label={`${DAY_NAMES_FULL[day]} — ${dayLessons.length} lessons`}
                className="op-press flex min-h-[76px] flex-col items-center gap-1.5 rounded-2xl py-2.5"
                style={{
                  background: day === selectedWeekDay
                    ? "var(--acc-soft)"
                    : isToday
                      ? "color-mix(in srgb, var(--acc-2) 10%, transparent)"
                      : "transparent",
                  boxShadow: isToday && day !== selectedWeekDay
                    ? "inset 0 0 0 1.5px color-mix(in srgb, var(--acc) 40%, transparent)"
                    : undefined,
                }}
              >
                <span
                  className="text-[9px] font-bold tracking-[0.2em] uppercase"
                  style={{ color: isToday ? "var(--acc-deep)" : "var(--muted-foreground)" }}
                >
                  {DAY_LABELS[day][0]}
                </span>
                <span className="flex flex-1 flex-col items-center justify-center gap-[3px]">
                  {dayLessons.slice(0, 9).map((l) => (
                    <span key={l.slotId} className="h-[5px] w-[5px] rounded-full" style={{ background: l.subject.color }} />
                  ))}
                  {dayLessons.length === 0 && (
                    <span className="h-[4px] w-3 rounded-full" style={{ background: "color-mix(in srgb, var(--muted-foreground) 35%, transparent)" }} />
                  )}
                </span>
                <span className="op-num text-[8px] font-semibold text-muted-foreground">{dayLessons.length || "·"}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

// ============================================================
// THE RAIL — op-card lesson rows on a teal accent time rail
// ============================================================
function LessonRail({ lessons, minutesNow, showNow }: { lessons: LessonSlot[]; minutesNow: number; showNow: boolean }) {
  const entries = useMemo<Entry[]>(() => {
    const dayStart = Math.min(...lessons.map((l) => l.startMinutes));
    const dayEnd = Math.max(...lessons.map((l) => l.endMinutes));
    const list: Entry[] = lessons.map((l) => ({ kind: "lesson", lesson: l, start: l.startMinutes, end: l.endMinutes }));
    for (const b of BREAKS) {
      if (b.start >= dayStart && b.end <= dayEnd) list.push({ kind: "break", label: b.label, start: b.start, end: b.end });
    }
    return list.sort((a, b) => a.start - b.start);
  }, [lessons]);

  return (
    <ol className="relative space-y-2.5 pl-[56px]">
      {/* the rail — solid accent line */}
      <div
        aria-hidden
        className="absolute bottom-2 top-2 left-[45px] w-[3px] rounded-full"
        style={{ background: "color-mix(in srgb, var(--acc) 40%, transparent)" }}
      />

      {entries.map((e) => {
        if (e.kind === "break") {
          const past = showNow && e.end < minutesNow;
          return (
            <li key={`break-${e.label}`} className={cn("relative flex items-center gap-2.5", past && "opacity-50")}>
              <span className="op-num absolute -left-[48px] text-[9px] font-semibold text-muted-foreground">
                {fmtHourShort(e.start)}
              </span>
              {/* dashed ghost-chip break row */}
              <div
                className="op-chip-ghost flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2"
                style={{ border: "1.5px dashed var(--op-edge-strong)" }}
              >
                {e.label === "Lunch"
                  ? <Utensils className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
                  : <Coffee className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />}
                <span className="text-[9px] font-bold tracking-[0.18em] uppercase text-muted-foreground">{e.label}</span>
                <span className="h-px flex-1" style={{ background: "var(--op-edge)" }} />
                <span className="op-num text-[9px] font-semibold text-muted-foreground shrink-0">
                  {fmtHourShort(e.start)}–{fmtHourShort(e.end)}
                </span>
              </div>
            </li>
          );
        }

        const lesson = e.lesson;
        const live = showNow && minutesNow >= lesson.startMinutes && minutesNow < lesson.endMinutes;
        const done = showNow && lesson.endMinutes < minutesNow;

        return (
          <li
            key={lesson.slotId}
            className={cn("relative", done && "opacity-[0.55]")}
            title={`${lesson.subject.name} · ${lesson.teacher?.fullName ?? "TBA"} · ${lesson.room} · ${fmtHourShort(lesson.startMinutes)}–${fmtHourShort(lesson.endMinutes)}`}
          >
            {/* rail time */}
            <span
              className={cn(
                "op-num absolute -left-[48px] top-1/2 -translate-y-1/2 text-[10px] font-bold",
                live ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {fmtHourShort(lesson.startMinutes)}
            </span>

            {/* rail node — pulses for the live lesson */}
            <span
              aria-hidden
              className={cn("absolute -left-[13px] top-1/2 z-10 h-3 w-3 -translate-y-1/2 rounded-full", live && "op-pulse")}
              style={{
                background: live ? "var(--acc)" : done ? "color-mix(in srgb, var(--muted-foreground) 45%, transparent)" : lesson.subject.color,
                border: "2.5px solid var(--card)",
              }}
            />

            {/* the lesson — a lifting slab row with a subject-colored gem */}
            <div
              className={cn("op-card op-lift flex items-center gap-3 p-3", live && "op-card-e2 op-wash dim-glow op-pulse")}
              style={live ? gemVars(lesson.subject.color) : undefined}
            >
              <span className="op-gem-sm" style={gemVars(lesson.subject.color)} aria-hidden>
                <SubjectIcon icon={lesson.subject.icon} className="h-4 w-4" />
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="font-bricolage truncate text-[13.5px] font-bold leading-tight">{lesson.subject.name}</p>
                  {live && (
                    <span
                      className="op-chip op-chip-on shrink-0 gap-1 py-0.5 px-2 text-[9px]"
                      style={{ "--acc": "#14b8a6", "--acc-deep": "#0f766e" } as React.CSSProperties}
                    >
                      <Radio className="h-2.5 w-2.5 animate-pulse" strokeWidth={2.4} /> LIVE
                    </span>
                  )}
                </div>
                <p className="mt-1 truncate text-[9.5px] font-semibold tracking-[0.12em] uppercase text-muted-foreground">
                  {`${(lesson.teacher?.fullName ?? "Teacher TBA").split(" ").slice(-1)[0]} · ${lesson.room}`}
                </p>
              </div>

              <span className="op-num shrink-0 text-[11px] font-bold" style={{ color: live ? lesson.subject.color : "var(--foreground)" }}>
                {fmtHourShort(lesson.startMinutes)}
                <span className="text-muted-foreground">–</span>
                {fmtHourShort(lesson.endMinutes)}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ---------- skeleton ----------
function TimetableSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-7 pb-6">
      <div className="space-y-5">
        <SkeletonBlock className="h-16 rounded-2xl" />
        <div className="flex justify-center gap-2">
          {[...Array(5)].map((_, i) => <SkeletonBlock key={i} className="h-9 w-[72px] rounded-full" />)}
        </div>
        <div className="space-y-2.5">
          {[...Array(5)].map((_, i) => <SkeletonBlock key={i} className="h-16 rounded-[1.5rem]" />)}
        </div>
        <SkeletonBlock className="h-28 rounded-[1.5rem]" />
      </div>
    </div>
  );
}
