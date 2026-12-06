"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  CalendarClock, Clock, DoorOpen, User, ChevronLeft, Loader2, SearchX,
  GraduationCap, Users, MapPin, Radio, CircleDot,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/store";
import { SubjectIcon } from "@/components/school/atoms";

/* ---------- types mirroring the public API ---------- */
type SectionInfo = { id: string; name: string; room: string | null; students: number; subjects: number; slots: number };
type GradeInfo = { id: string; level: number; name: string; stream: string; sections: SectionInfo[] };
type Directory = { yearId: string; grades: GradeInfo[] };

type Lesson = {
  slotId: string; dayOfWeek: number; startMinutes: number; endMinutes: number; room: string;
  subject: { id: string; name: string; color: string; icon: string };
  teacher: { id: string; fullName: string; title: string } | null;
  sectionId: string; sectionLabel: string;
};
type Lookup = {
  yearId: string;
  section: { id: string; label: string; gradeLevel: number; sectionName: string; stream: string; room: string | null; classTeacher: { fullName: string; title: string } | null };
  lessons: Lesson[];
  day: number;
  minutesNow: number;
};

const DAYS = [
  { n: 1, label: "Mon", full: "Monday" },
  { n: 2, label: "Tue", full: "Tuesday" },
  { n: 3, label: "Wed", full: "Wednesday" },
  { n: 4, label: "Thu", full: "Thursday" },
  { n: 5, label: "Fri", full: "Friday" },
];

export function fmt(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const ampm = h < 12 ? "AM" : "PM";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, "0")} ${ampm}`;
}

/**
 * The public "enter your class and section" timetable browser.
 * Works before sign-in (from the welcome screen) and inside the app.
 * OPALINE: op-chip pickers + op-card lesson grid + gem subject chips.
 */
export function TimetableBrowser({ preselectedSection }: { preselectedSection?: string }) {
  const [gradeLevel, setGradeLevel] = useState<number | null>(null);
  const [sectionId, setSectionId] = useState<string | null>(preselectedSection ?? null);
  const [day, setDay] = useState<number>(() => {
    const d = new Date().getDay();
    return d >= 1 && d <= 5 ? d : 1;
  });

  const { data: dir, isLoading: dirLoading } = useQuery<Directory>({
    queryKey: ["timetable-dir"],
    queryFn: () => api<Directory>("/api/timetable"),
  });

  // derived default: Grade 11 (the real roster) unless the user picks another
  const effectiveGrade = gradeLevel ?? (dir ? (dir.grades.find((g) => g.level === 11)?.level ?? dir.grades[0]?.level ?? null) : null);

  const { data: lookup, isFetching: looking } = useQuery<Lookup>({
    queryKey: ["timetable-lookup", sectionId],
    queryFn: () => api<Lookup>(`/api/timetable?section=${encodeURIComponent(sectionId ?? "")}`),
    enabled: !!sectionId,
  });

  const grade = dir?.grades.find((g) => g.level === effectiveGrade);
  const today = new Date().getDay();

  const dayLessons = useMemo(
    () => (lookup ? lookup.lessons.filter((l) => l.dayOfWeek === day).sort((a, b) => a.startMinutes - b.startMinutes) : []),
    [lookup, day],
  );

  return (
    <div className="op-acc-teal flex flex-col gap-4">
      {/* ---- grade picker ---- */}
      <div>
        <p className="op-rail-sub mb-2 text-center">1 · Pick your grade</p>
        {dirLoading ? (
          <div className="flex justify-center py-3"><Loader2 className="h-5 w-5 animate-spin" style={{ color: "var(--acc-deep)" }} /></div>
        ) : (
          <div className="flex flex-wrap justify-center gap-2">
            {dir?.grades.map((g) => {
              const active = g.level === effectiveGrade;
              return (
                <button
                  key={g.id}
                  onClick={() => { setGradeLevel(g.level); setSectionId(null); }}
                  className={cn(
                    "op-chip py-1.5 px-3.5 text-[13px] font-bold",
                    active ? "op-chip-on" : "op-chip-ghost",
                  )}
                >
                  Grade {g.level}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ---- section picker ---- */}
      {grade && (
        <div>
          <p className="op-rail-sub mb-2 text-center">2 · Pick your section</p>
          <div className="flex flex-wrap justify-center gap-2">
            {grade.sections.map((s) => {
              const active = s.id === sectionId;
              return (
                <button
                  key={s.id}
                  onClick={() => setSectionId(s.id)}
                  className={cn("op-chip py-1.5 px-3.5 text-[13px] font-bold", active ? "op-chip-on" : "op-chip-ghost")}
                >
                  {grade.level}{s.name}
                  {s.slots > 0 && (
                    <span className="ml-1 inline-flex items-center gap-0.5">
                      <CircleDot className="h-2.5 w-2.5" style={{ color: active ? "#ffffff" : "var(--acc-deep)" }} />
                      <span className="op-num text-[9px] font-semibold">{s.slots}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ---- result ---- */}
      {sectionId && (
        <div className="op-rise">
          {looking ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin" style={{ color: "var(--acc-deep)" }} />
            </div>
          ) : lookup ? (
            <div className="flex flex-col gap-3">
              {/* section header card */}
              <div className="op-card op-wash p-4">
                <div className="flex items-center justify-between relative">
                  <div className="flex items-center gap-3">
                    <span className="op-gem">
                      <GraduationCap className="h-5 w-5" strokeWidth={2} />
                    </span>
                    <div>
                      <p className="font-bricolage text-[17px] font-extrabold" style={{ color: "var(--acc-deep)" }}>{lookup.section.label}</p>
                      <p className="text-[10.5px] text-muted-foreground">{lookup.section.stream}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {lookup.section.room && (
                      <span className="op-chip py-1 px-2.5 text-[10px]">
                        <MapPin className="h-3 w-3" /> Room {lookup.section.room}
                      </span>
                    )}
                    {lookup.section.classTeacher && (
                      <span className="op-chip py-1 px-2.5 text-[10px]">
                        <User className="h-3 w-3" /> {lookup.section.classTeacher.title} {lookup.section.classTeacher.fullName.split(" ").slice(-1)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* day tabs */}
              <div className="flex gap-1.5">
                {DAYS.map((d) => {
                  const active = d.n === day;
                  const isToday = d.n === today;
                  return (
                    <button
                      key={d.n}
                      onClick={() => setDay(d.n)}
                      className={cn(
                        "flex-1 rounded-full py-2.5 text-center op-chip relative",
                        active ? "op-chip-on" : "op-chip-ghost",
                      )}
                    >
                      <p className="text-[12px] font-bold">{d.label}</p>
                      {isToday && <span className="absolute top-1 right-1.5 h-1.5 w-1.5 rounded-full" style={{ background: active ? "#ffffff" : "var(--acc)" }} />}
                    </button>
                  );
                })}
              </div>

              {/* lessons — clean grid with gem subject chips */}
              {dayLessons.length === 0 ? (
                <div className="op-card p-8 text-center flex flex-col items-center gap-2.5">
                  <CalendarClock className="h-8 w-8" style={{ color: "var(--acc-deep)" }} />
                  <p className="font-semibold text-[14px]">No lessons set</p>
                  <p className="text-[11px] text-muted-foreground">The director adds these per class</p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {dayLessons.map((l, i) => {
                    const nowActive = l.dayOfWeek === today && lookup.minutesNow >= l.startMinutes && lookup.minutesNow < l.endMinutes;
                    const past = l.dayOfWeek === today && lookup.minutesNow >= l.endMinutes;
                    return (
                      <motion.div
                        key={l.slotId}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(i * 0.045, 0.3) }}
                        className={cn("op-card p-3.5 flex items-center gap-3.5", past && "opacity-55")}
                        style={nowActive ? { boxShadow: "var(--op-e2), inset 0 0 0 1.5px color-mix(in srgb, var(--acc) 55%, transparent)" } : undefined}
                      >
                        <span
                          className="op-gem-sm"
                          style={{ "--acc": l.subject.color, "--acc-2": l.subject.color, "--acc-deep": l.subject.color, "--acc-soft": `color-mix(in srgb, ${l.subject.color} 11%, transparent)` } as React.CSSProperties}
                        >
                          <SubjectIcon icon={l.subject.icon} className="h-4 w-4" />
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-[14px] truncate">{l.subject.name}</p>
                            {nowActive && (
                              <span className="op-acc-green op-chip-on op-chip py-0.5 px-2 gap-1 text-[9px] font-bold uppercase tracking-wider">
                                <Radio className="h-2.5 w-2.5 animate-pulse" /> Now
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-1">
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              <span className="op-num tabular-nums">{fmt(l.startMinutes)} – {fmt(l.endMinutes)}</span>
                            </span>
                            {l.teacher && (
                              <span className="inline-flex items-center gap-1 text-[11px] truncate text-muted-foreground">
                                <User className="h-3 w-3" /> {l.teacher.title} {l.teacher.fullName.split(" ").slice(-1)}
                              </span>
                            )}
                          </div>
                        </div>
                        {l.room && (
                          <span className="op-chip rounded-xl py-1.5 px-2.5 text-[10px] font-bold shrink-0">
                            <DoorOpen className="h-3 w-3" />{l.room}
                          </span>
                        )}
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="op-card p-8 text-center flex flex-col items-center gap-2.5">
              <SearchX className="h-7 w-7" style={{ color: "var(--acc-deep)" }} />
              <p className="text-[13px] font-semibold">Class not found</p>
            </div>
          )}
        </div>
      )}

      {!sectionId && !looking && (
        <div className="op-card p-7 text-center flex flex-col items-center gap-2.5">
          <span className="op-gem-sm">
            <Users className="h-4 w-4" strokeWidth={2} />
          </span>
          <p className="text-[11px] text-muted-foreground">Pick a grade and section to see the full weekly timetable — no sign-in needed.</p>
        </div>
      )}
    </div>
  );
}

/** compact "back" header used inside the app screen variant */
export function TimetableScreenChrome({ onBack }: { onBack?: () => void }) {
  return (
    <div className="op-acc-teal flex items-center gap-3">
      {onBack && (
        <button onClick={onBack} className="op-chip p-2.5" aria-label="Back">
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}
      <div>
        <h2 className="font-bricolage text-xl font-extrabold op-text-grad tracking-wide text-center">CLASS TIMETABLES</h2>
        <p className="text-[11px] text-muted-foreground text-center">Every class · every period · live</p>
      </div>
    </div>
  );
}
