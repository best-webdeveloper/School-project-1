"use client";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  animate, motion, useMotionValue, useReducedMotion, useTransform,
} from "framer-motion";
import {
  Award, BookOpen, CalendarClock, CalendarHeart, Images,
  MessageCircle, Newspaper, Radio, School, Sun, Sunrise, Sunset, TrendingUp,
  UserCheck, type LucideIcon,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import {
  CrestMark, ErrorState, SkeletonBlock, SubjectIcon, fmtClock, titleCaseName,
} from "@/components/school/atoms";
import { cn } from "@/lib/utils";
import { DimMotes, Pedestal, SparkleStar } from "@/components/spatial/dimension";
import type { LessonSlot } from "@/lib/compute";

type HomeData = {
  student: { id: string; fullName: string; sectionLabel: string; rollNumber: number; avatarColor: string | null; photo: string | null };
  today: {
    isSchoolDay: boolean; dayName: string; lessons: LessonSlot[];
    nextLesson: LessonSlot | null; inProgress: LessonSlot | null; minutesNow: number;
    attendance: { status: string | null };
  };
  academic: {
    average: number | null;
    recentResults: { id: string; score: number; max: number; name: string; date: string; subject: { id: string; name: string; color: string; icon: string } }[];
  };
  attendance: { present: number; absent: number; late: number; excused: number; total: number; rate: number };
  announcements: { id: string; title: string; body: string; category: string; pinned: boolean; publishedAt: string }[];
  gallery: { id: string; title: string; coverPhoto: string; category: string }[];
  events: { id: string; title: string; startDate: string; location: string; category: string }[];
  upcomingAssessments: { id: string; name: string; type: string; date: string; maxScore: number; subject: { name: string; color: string; icon?: string } | null }[];
};

export function greeting(d: Date): string {
  const h = d.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function greetingIcon(d: Date) {
  const h = d.getHours();
  if (h < 12) return Sunrise;
  if (h < 17) return Sun;
  return Sunset;
}

function daysUntil(dateISO: string): number {
  return Math.ceil((new Date(dateISO).getTime() - Date.now()) / 86400000);
}

/** subject / personal accent colors drive the gem + slab accent tokens inline */
function gemVars(color: string): React.CSSProperties {
  return {
    "--acc": color,
    "--acc-2": color,
    "--acc-deep": color,
    "--acc-soft": `color-mix(in srgb, ${color} 12%, transparent)`,
  } as React.CSSProperties;
}

const CAT_ACC: Record<string, string> = {
  ACADEMIC: "op-acc-violet", FAITH: "op-acc-gold", COMMUNITY: "op-acc-teal",
  SPORT: "op-acc-green", SPORTS: "op-acc-green", GENERAL: "op-acc-fuchsia",
};

// ============================================================
// STUDENT HOME — PRISM v6 "SKY DECK".
// One oversized hero — a bevel-cut dimensional stage floating in
// the aurora sky over a gold perspective floor (greeting, attendance
// ring, what's-next strip in the student's own accent) — then THE
// CONSTELLATION: a deck-plated mega-tile anchoring stepped small
// tiles, five bloom-lit shortcut gems beneath, closing on a two-card
// DISCOVER strip of unequal widths.
// No "coming up" rail — what's next lives inside the hero.
// Numbers speak; text whispers.
// ============================================================
export function StudentHome() {
  const nav = useNav();
  const { data, isLoading, error, refetch } = useQuery<HomeData>({
    queryKey: ["student-home"],
    queryFn: () => api<HomeData>("/api/student/home"),
  });

  if (isLoading) return <HomeSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  const now = new Date();
  const firstName = titleCaseName(data.student.fullName).split(" ")[0];
  const GIcon = greetingIcon(now);
  const dateStr = now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const lastResult = data.academic.recentResults[0] ?? null;
  const nextAssessment = data.upcomingAssessments[0] ?? null;
  const nextEvent = data.events[0] ?? null;
  const daysToExam = nextAssessment ? daysUntil(nextAssessment.date) : null;
  const galleryAlbum = data.gallery[0] ?? null;
  const notice = data.announcements.find((a) => a.pinned) ?? data.announcements[0] ?? null;

  // ---- what the hero strip carries: next class, else the next real thing ----
  const lesson = data.today.inProgress ?? data.today.nextLesson;
  const strip = lesson
    ? { kind: "lesson" as const, lesson, live: !!data.today.inProgress, countdown: Math.max(0, (data.today.inProgress ? lesson.endMinutes : lesson.startMinutes) - data.today.minutesNow) }
    : nextEvent
      ? { kind: "event" as const, title: nextEvent.title, whisper: nextEvent.location, days: daysUntil(nextEvent.startDate), target: "feed" as const }
      : nextAssessment
        ? { kind: "assessment" as const, title: nextAssessment.name, whisper: nextAssessment.subject?.name ?? "Assessment", days: daysToExam ?? 0, target: "subjects" as const }
        : { kind: "rest" as const };

  return (
    <div className="op-acc-gold relative mx-auto w-full max-w-xl px-4 pb-6 pt-4">
      {/* ============ THE HERO — the student's own sky ============ */}
      <PersonalHero
        greetingWord={greeting(now)}
        GIcon={GIcon}
        dateStr={dateStr}
        firstName={firstName}
        sectionLabel={data.student.sectionLabel}
        rollNumber={data.student.rollNumber}
        avatarColor={data.student.avatarColor}
        rate={data.attendance.rate}
        present={data.attendance.present}
        total={data.attendance.total}
        isSchoolDay={data.today.isSchoolDay}
        strip={strip}
        onOpenAttendance={() => nav.navigate("attendance")}
        onOpenTimetable={() => nav.navigate("timetable")}
        onOpenStripTarget={(target) => nav.navigate(target)}
      />

      {/* ============ THE CONSTELLATION — stats + shortcuts, woven ============ */}
      <Constellation
        average={data.academic.average}
        results={data.academic.recentResults}
        lastResult={lastResult}
        nextAssessment={nextAssessment}
        daysToExam={daysToExam}
        attendance={data.attendance}
        onNavigate={(m) => nav.navigate(m)}
        onOpenProgress={() => nav.navigate("progress")}
        onOpenReportCard={() => nav.navigate("report-card")}
        onOpenSubjects={() => nav.navigate("subjects")}
        onOpenAttendance={() => nav.navigate("attendance")}
      />

      {/* ============ THE DISCOVER STRIP — a photo + a headline ============ */}
      <DiscoverStrip
        album={galleryAlbum}
        notice={notice}
        onOpenGallery={() => nav.navigate("gallery")}
        onOpenNews={() => nav.navigate("news")}
      />
    </div>
  );
}

/* ================================================================
   THE HERO — the Sky Deck stage: a bevel-cut slab with a
   sculpted corner in the student's own accent, floating over a
   gold perspective floor with god rays, drifting dust and twin
   sparkle stars. The crest rides the top edge; the attendance
   ring hangs off the right edge above its pedestal. The bottom
   strip says what matters right now.
   ================================================================ */
type HeroStrip =
  | { kind: "lesson"; lesson: LessonSlot; live: boolean; countdown: number }
  | { kind: "event"; title: string; whisper: string; days: number; target: "feed" | "subjects" }
  | { kind: "assessment"; title: string; whisper: string; days: number; target: "feed" | "subjects" }
  | { kind: "rest" };

function PersonalHero({
  greetingWord, GIcon, dateStr, firstName, sectionLabel, rollNumber, avatarColor,
  rate, present, total, isSchoolDay, strip,
  onOpenAttendance, onOpenTimetable, onOpenStripTarget,
}: {
  greetingWord: string; GIcon: LucideIcon; dateStr: string; firstName: string;
  sectionLabel: string; rollNumber: number; avatarColor: string | null;
  rate: number; present: number; total: number; isSchoolDay: boolean; strip: HeroStrip;
  onOpenAttendance: () => void; onOpenTimetable: () => void; onOpenStripTarget: (target: "feed" | "subjects") => void;
}) {
  const reduce = useReducedMotion();
  const personal = avatarColor ?? "#f59e0b";

  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.04, type: "spring", stiffness: 320, damping: 26 }}
      aria-label="Your day"
      className="op-rise op-rise-1 relative mt-1.5"
    >
      {/* the sky-deck scene — clipped so floor, rays and dust stay contained */}
      <div className="relative z-10 overflow-hidden pb-9">
        <div className="relative">
          {strip.kind === "lesson" && strip.live && (
            <>
              <span aria-hidden className="op-glow absolute inset-0 z-0 rounded-[1.75rem]" />
              <span aria-hidden className="op-pulse absolute inset-0 z-0 rounded-[1.75rem]" />
            </>
          )}
          <div className="op-bevel op-hero-cut relative z-10 overflow-hidden">
            <div aria-hidden className="op-mesh absolute inset-0" />

            <div className="relative p-5 pb-8">
              {/* date chip */}
              <span className="op-chip py-1 px-2.5 text-[9.5px]">
                <GIcon className="h-3 w-3" strokeWidth={2.2} />
                {dateStr}
              </span>

              {/* greeting + name (ring hangs off to the right) */}
              <div className="mt-3 min-h-[8.25rem] pr-24">
                <p className="text-[15px] font-extrabold text-foreground/80">{greetingWord},</p>
                <h1
                  className="font-bricolage dim-holo text-[clamp(2.1rem,8.5vw,2.6rem)] font-extrabold leading-[1.05]"
                  style={{ "--acc": personal, "--acc-2": "#fcd34d" } as React.CSSProperties}
                >
                  {firstName}
                </h1>
                <p className="op-num mt-2 text-[9.5px] font-bold tracking-[0.16em]" style={{ color: "var(--acc-deep)" }}>
                  {sectionLabel.toUpperCase()} · №{String(rollNumber).padStart(2, "0")}
                </p>
              </div>

              {/* the strip: what matters right now */}
              <HeroStripRow
                strip={strip}
                isSchoolDay={isSchoolDay}
                onOpenTimetable={onOpenTimetable}
                onOpenTarget={onOpenStripTarget}
              />
            </div>
          </div>
        </div>

        {/* ——— sky-deck atmosphere: god rays, gold dust, twin stars, grid floor ——— */}
        <span aria-hidden className="dim-rays absolute inset-0 z-20" style={{ "--acc": "#f59e0b" } as React.CSSProperties} />
        <DimMotes count={10} color="rgba(245,158,11,.85)" className="z-20" />
        <SparkleStar size={15} color="#fcd34d" delay={0.7} className="top-[0.85rem] right-[6.75rem] z-30" />
        <SparkleStar size={10} color="#fde68a" delay={1.9} className="top-[2.35rem] left-[57%] z-30" />
        <span aria-hidden className="dim-floor" style={{ "--acc": "#f59e0b" } as React.CSSProperties} />
      </div>

      {/* transparent crest floating over the top edge (outside the clip so it overhangs) */}
      <span className="pointer-events-none absolute -top-1.5 right-4 z-30">
        <CrestMark size={30} />
      </span>

      {/* the attendance ring badge, half off the card edge (outside the clip so it overhangs) */}
      <AttendanceRing
        rate={rate}
        present={present}
        total={total}
        onClick={onOpenAttendance}
        delay={0.3}
      />
    </motion.section>
  );
}

/* ---------- the hero's bottom row: next class / weekend teaser ---------- */
function HeroStripRow({
  strip, isSchoolDay, onOpenTimetable, onOpenTarget,
}: {
  strip: HeroStrip; isSchoolDay: boolean;
  onOpenTimetable: () => void; onOpenTarget: (target: "feed" | "subjects") => void;
}) {
  const reduce = useReducedMotion();
  if (strip.kind === "rest") {
    return (
      <button
        onClick={onOpenTimetable}
        aria-label="Nothing scheduled — open timetable"
        className="op-card op-press relative flex w-full items-center gap-3 rounded-2xl p-2.5 text-left"
      >
        <span className="op-gem-sm op-pop" style={gemVars("#f59e0b")}><Sun className="h-4 w-4" strokeWidth={2} /></span>
        <div className="min-w-0 flex-1">
          <span className="op-chip py-0 px-2 text-[8.5px]">FREE DAY</span>
          <p className="font-bricolage mt-1 truncate text-[15px] font-extrabold leading-tight">Rest well</p>
        </div>
      </button>
    );
  }

  if (strip.kind === "lesson") {
    const { lesson, live, countdown } = strip;
    return (
      <motion.button
        whileTap={reduce ? undefined : { scale: 0.98 }}
        onClick={onOpenTimetable}
        aria-label={`${live ? "Now in session" : "Next class"}: ${lesson.subject.name} in ${lesson.room} — open timetable`}
        className="op-card op-press relative flex w-full items-center gap-3 rounded-2xl p-2.5 text-left"
      >
        <span className="op-gem-sm" style={gemVars(lesson.subject.color)}>
          <SubjectIcon icon={lesson.subject.icon} className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {live ? (
              <span className="op-acc-coral op-chip py-0 px-2 text-[8.5px] gap-1">
                <Radio className="h-2.5 w-2.5 animate-pulse" strokeWidth={2.4} /> NOW
              </span>
            ) : (
              <span className="op-chip py-0 px-2 text-[8.5px]">NEXT</span>
            )}
            <span className="op-num text-[9.5px] font-bold text-muted-foreground">{fmtClock(lesson.startMinutes)}</span>
          </div>
          <p className="font-bricolage mt-1 truncate text-[15px] font-extrabold leading-tight">{lesson.subject.name}</p>
          <p className="truncate text-[9.5px] font-semibold text-muted-foreground">{lesson.room}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="op-num text-[26px] font-extrabold leading-none">{countdown}</p>
          <p className="mt-0.5 text-[8px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            {live ? "min left" : "min away"}
          </p>
        </div>
      </motion.button>
    );
  }

  const isEvent = strip.kind === "event";
  return (
    <motion.button
      whileTap={reduce ? undefined : { scale: 0.98 }}
      onClick={() => onOpenTarget(strip.target)}
      aria-label={isEvent
        ? `Next up: ${strip.title} at ${strip.whisper} in ${strip.days} days — open news`
        : `Next assessment: ${strip.title} in ${strip.days} days — open subjects`}
      className="op-card op-press relative flex w-full items-center gap-3 rounded-2xl p-2.5 text-left"
    >
      <span className="op-gem-sm" style={gemVars(isEvent ? "#14b8a6" : "#f43f5e")}>
        {isEvent ? <CalendarHeart className="h-4 w-4" strokeWidth={2} /> : <CalendarClock className="h-4 w-4" strokeWidth={2} />}
      </span>
      <div className="min-w-0 flex-1">
        <span className="op-chip py-0 px-2 text-[8.5px]">{isSchoolDay ? "AFTER SCHOOL" : "WEEKEND"}</span>
        <p className="font-bricolage mt-1 truncate text-[15px] font-extrabold leading-tight">{strip.title}</p>
        <p className="truncate text-[9.5px] font-semibold text-muted-foreground">{strip.whisper}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="op-num text-[26px] font-extrabold leading-none">{Math.max(0, strip.days)}</p>
        <p className="mt-0.5 text-[8px] font-bold uppercase tracking-[0.14em] text-muted-foreground">days</p>
      </div>
    </motion.button>
  );
}

/* ---------- the attendance ring — animates filling on load ---------- */
function AttendanceRing({ rate, present, total, onClick, delay }: {
  rate: number; present: number; total: number; onClick: () => void; delay: number;
}) {
  const reduce = useReducedMotion();
  const size = 112;
  const stroke = 10;
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, rate));

  return (
    <motion.button
      initial={reduce ? false : { opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay, type: "spring", stiffness: 300, damping: 22 }}
      whileTap={reduce ? undefined : { scale: 0.94 }}
      onClick={onClick}
      aria-label={`Attendance ${Math.round(clamped)} percent this term, ${present} of ${total} days present — open attendance`}
      className="dim-glow absolute -right-2.5 top-[3.5rem] z-20 grid place-items-center rounded-full"
      style={{ width: size, height: size, background: "var(--card)" }}
    >
      <Pedestal className="top-full" color="rgba(245,158,11,.42)" />
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r + 1} style={{ fill: "var(--card)", stroke: "var(--op-edge)", strokeWidth: 1 }} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="color-mix(in srgb, var(--acc) 15%, transparent)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke="var(--acc)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c}
          initial={reduce ? false : { strokeDashoffset: c }}
          animate={{ strokeDashoffset: c - (clamped / 100) * c }}
          transition={{ duration: 1.15, delay: delay + 0.15, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center">
        <span className="flex flex-col items-center">
          <span className="flex items-baseline">
            <CountUp to={clamped} delay={delay + 0.2} className="op-num text-[24px] font-extrabold leading-none" />
            <span className="ml-0.5 text-[11px] font-bold text-muted-foreground">%</span>
          </span>
          <span className="mt-1 text-[7px] font-bold uppercase tracking-[0.22em] text-muted-foreground">attend</span>
        </span>
      </span>
    </motion.button>
  );
}

/** numeral that counts up under the ring */
function CountUp({ to, delay, className }: { to: number; delay: number; className?: string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => String(Math.round(v)));
  useEffect(() => {
    if (reduce) { mv.set(to); return; }
    const controls = animate(mv, to, { duration: 1.05, delay, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [to, delay, reduce, mv]);
  return <motion.span className={className}>{text}</motion.span>;
}

/* ================================================================
   THE CONSTELLATION — one woven cluster, not two rows.
   A deck-plated bevel mega-tile (term average + gem sparkbars,
   holo number in violet) anchors the left; "Last" and "Due"
   tiles step around it; the five shortcuts scatter beneath as an
   archipelago of bloom-lit, differently-sized gems — buttons on
   a desk, not icons in a row.
   ================================================================ */
function Constellation({
  average, results, lastResult, nextAssessment, daysToExam, attendance,
  onNavigate, onOpenProgress, onOpenReportCard, onOpenSubjects, onOpenAttendance,
}: {
  average: number | null; results: HomeData["academic"]["recentResults"];
  lastResult: HomeData["academic"]["recentResults"][number] | null;
  nextAssessment: HomeData["upcomingAssessments"][number] | null; daysToExam: number | null;
  attendance: HomeData["attendance"];
  onNavigate: (m: "subjects" | "report-card" | "feed" | "chat" | "school-hub") => void;
  onOpenProgress: () => void; onOpenReportCard: () => void; onOpenSubjects: () => void; onOpenAttendance: () => void;
}) {
  const reduce = useReducedMotion();
  const bars = [...results].reverse().slice(-5);

  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.14, type: "spring", stiffness: 330, damping: 27 }}
      aria-label="Your numbers and quick links"
      className="mt-6 op-rise op-rise-2"
    >
      {/* ---- the stepped core: mega-tile + diagonal small tiles ---- */}
      <div className="grid grid-cols-5 gap-2.5">
        {/* THE MEGA TILE — term average + recent results as gem bars */}
        <div className="dim-tilt op-lift op-deck col-span-3 row-span-2" style={{ minHeight: "10.4rem" }}>
          <motion.button
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16, type: "spring", stiffness: 340, damping: 28 }}
            whileTap={reduce ? undefined : { scale: 0.98 }}
            onClick={onOpenProgress}
            aria-label={`Term average ${average !== null ? Math.round(average) : "not set"} percent — open progress`}
            className="op-bevel op-press-flat op-acc-violet flex h-full w-full flex-col p-3.5 pb-3 text-left"
          >
          <div className="flex items-center justify-between">
            <span className="op-gem-sm"><TrendingUp className="h-4 w-4" strokeWidth={2.1} /></span>
            <span className="op-rail-sub text-[8.5px]">Average</span>
          </div>
          <p className="op-num dim-holo mt-2 text-[40px] font-extrabold leading-none" style={{ "--acc": "#8b5cf6", "--acc-2": "#c4b5fd" } as React.CSSProperties}>
            {average !== null ? Math.round(average) : "—"}
            {average !== null && <span className="text-[16px] font-bold text-muted-foreground">%</span>}
          </p>
          {bars.length > 0 && (
            <div className="mt-auto flex h-9 items-end gap-2" aria-hidden>
              {bars.map((r, i) => (
                <motion.span
                  key={r.id}
                  initial={reduce ? false : { scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ delay: 0.34 + i * 0.07, type: "spring", stiffness: 320, damping: 24 }}
                  className="w-3 origin-bottom rounded-full"
                  style={{
                    height: 7 + Math.min(1, r.score / Math.max(1, r.max)) * 29,
                    background: r.subject.color,
                  }}
                />
              ))}
            </div>
          )}
          <p className="mt-1 text-[8.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            recent {bars.length}
          </p>
          </motion.button>
        </div>

        {/* STEP ONE — latest result */}
        <div className="col-span-2 flex flex-col gap-2.5 pt-3">
          {lastResult ? (
            <StepTile
              icon={Award} accent="op-acc-fuchsia" label="Last" delay={0.2}
              onClick={onOpenReportCard}
              ariaLabel={`Last result: ${lastResult.score} of ${lastResult.max} in ${lastResult.subject.name} — open report card`}
              num={<>{lastResult.score}<span className="text-[12px] font-bold text-muted-foreground">/{lastResult.max}</span></>}
              whisper={lastResult.subject.name}
            />
          ) : (
            <StepTile
              icon={UserCheck} accent="op-acc-fuchsia" label="Days" delay={0.2}
              onClick={onOpenAttendance}
              ariaLabel={`${attendance.present} of ${attendance.total} days present — open attendance`}
              num={<>{attendance.present}<span className="text-[12px] font-bold text-muted-foreground">/{attendance.total}</span></>}
              whisper="present"
            />
          )}

          {/* STEP TWO — next due */}
          {nextAssessment ? (
            <StepTile
              icon={CalendarClock} accent="op-acc-coral" label="Due" delay={0.24}
              onClick={onOpenSubjects}
              ariaLabel={`Next assessment in ${daysToExam ?? 0} days: ${nextAssessment.name} in ${nextAssessment.subject?.name ?? ""} — open subjects`}
              num={<>{Math.max(0, daysToExam ?? 0)}<span className="text-[12px] font-bold text-muted-foreground">d</span></>}
              whisper={nextAssessment.name}
            />
          ) : (
            <StepTile
              icon={UserCheck} accent="op-acc-coral" label="Days" delay={0.24}
              onClick={onOpenAttendance}
              ariaLabel={`${attendance.present} of ${attendance.total} days present — open attendance`}
              num={<>{attendance.present}<span className="text-[12px] font-bold text-muted-foreground">/{attendance.total}</span></>}
              whisper="present"
            />
          )}
        </div>
      </div>

      {/* ---- the archipelago — five gems scattered like desk buttons ---- */}
      <Archipelago onNavigate={onNavigate} />
    </motion.section>
  );
}

/* ---------- a small tile in the stepped cluster ---------- */
function StepTile({ icon: Icon, accent, label, onClick, ariaLabel, delay, num, whisper }: {
  icon: LucideIcon; accent: string; label: string; onClick: () => void; ariaLabel: string;
  delay: number; num: React.ReactNode; whisper: string;
}) {
  const reduce = useReducedMotion();
  return (
    <div className={cn("op-rise", delay >= 0.24 ? "op-rise-4" : "op-rise-3")}>
      <div className="op-lift">
        <motion.button
          initial={reduce ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay, type: "spring", stiffness: 340, damping: 28 }}
          whileTap={reduce ? undefined : { scale: 0.96 }}
          onClick={onClick}
          aria-label={ariaLabel}
          className={cn("op-card op-press flex w-full items-center gap-2.5 p-3 text-left", accent)}
        >
          <span className="op-gem-sm"><Icon className="h-4 w-4" strokeWidth={2.1} /></span>
          <span className="min-w-0">
            <span className="block text-[8.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{label}</span>
            <span className="op-num mt-0.5 block text-[20px] font-extrabold leading-tight">{num}</span>
            <span className="mt-0.5 block truncate text-[9.5px] font-semibold text-muted-foreground">{whisper}</span>
          </span>
        </motion.button>
      </div>
    </div>
  );
}

/* ---------- the shortcut archipelago — sized and offset shortcut gems ---------- */
function Archipelago({ onNavigate }: { onNavigate: (m: "subjects" | "report-card" | "feed" | "chat" | "school-hub") => void }) {
  const reduce = useReducedMotion();
  // scattered composition: sizes swell to the middle-right, offsets wave, rotations alternate
  const gems = [
    { icon: BookOpen, label: "Subjects", accent: "op-acc-teal", target: "subjects" as const, size: 46, dy: -7, mx: 0, bloom: "rgba(20,184,166,.55)" },
    { icon: Award, label: "Report", accent: "op-acc-green", target: "report-card" as const, size: 54, dy: 4, mx: 4, bloom: "rgba(16,185,129,.55)" },
    { icon: Newspaper, label: "News", accent: "op-acc-gold", target: "feed" as const, size: 62, dy: 10, mx: 0, bloom: "rgba(245,158,11,.6)" },
    { icon: MessageCircle, label: "Chat", accent: "op-acc-rose", target: "chat" as const, size: 54, dy: 4, mx: -4, bloom: "rgba(251,113,133,.55)" },
    { icon: School, label: "School", accent: "op-acc-gold", target: "school-hub" as const, size: 46, dy: -7, mx: 0, bloom: "rgba(245,158,11,.55)" },
  ];
  return (
    <motion.nav
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 0.3, duration: 0.4 }}
      aria-label="Quick links"
      className="mt-5 flex items-start justify-between px-0.5"
    >
      {gems.map((g, i) => (
        <motion.button
          key={g.label}
          initial={reduce ? false : { opacity: 0, scale: 0.3, y: g.dy - 16 }}
          animate={{ opacity: 1, scale: 1, y: g.dy }}
          transition={{ delay: 0.34 + i * 0.05, type: "spring", stiffness: 380, damping: 17 }}
          whileTap={reduce ? undefined : { scale: 0.88 }}
          whileHover={reduce ? undefined : { y: g.dy - 4, scale: 1.06 }}
          onClick={() => onNavigate(g.target)}
          aria-label={`Open ${g.label}`}
          className={cn("flex flex-col items-center gap-1", g.accent)}
          style={{ marginLeft: i === 0 ? 0 : g.mx, paddingTop: g.dy < 0 ? Math.abs(g.dy) : 0, zIndex: 10 - i }}
        >
          <span className="relative grid place-items-center">
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-[38%] blur-2xl"
              style={{ background: `radial-gradient(circle at 50% 40%, ${g.bloom}, transparent 72%)` }}
            />
            <motion.span
              className="op-gem relative grid place-items-center"
              style={{
                width: g.size, height: g.size,
                borderRadius: "38%",
                fontSize: g.size / 2.6,
              }}
            >
              <g.icon style={{ width: g.size * 0.42, height: g.size * 0.42 }} strokeWidth={2.1} />
            </motion.span>
          </span>
          <span className="text-[8.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">{g.label}</span>
        </motion.button>
      ))}
    </motion.nav>
  );
}

/* ================================================================
   THE DISCOVER STRIP — one wide rail, two unequal cards: a big
   gallery tile (stacked deck photos, a second peeking behind)
   and a narrower sheen-swept news card pushed down.
   ================================================================ */
function DiscoverStrip({ album, notice, onOpenGallery, onOpenNews }: {
  album: HomeData["gallery"][number] | null;
  notice: HomeData["announcements"][number] | null;
  onOpenGallery: () => void; onOpenNews: () => void;
}) {
  const reduce = useReducedMotion();
  const cover = album?.coverPhoto ?? "/school/gallery-9.jpg";
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.4, type: "spring", stiffness: 330, damping: 27 }}
      aria-label="Highlights"
      className="mt-7 flex items-start gap-3.5 op-rise op-rise-3"
    >
      {/* THE WIDE ONE — gallery, with a second photo behind */}
      <div className="dim-tilt op-lift op-deck flex-[1.6]">
        <motion.button
          initial={reduce ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.42, type: "spring", stiffness: 320, damping: 24 }}
          whileTap={reduce ? undefined : { scale: 0.97 }}
          onClick={onOpenGallery}
          aria-label={album ? `Latest album: ${album.title} — open gallery` : "Open gallery"}
          className="op-press relative block w-full text-left"
          style={{ borderRadius: "1.4rem" }}
        >
        <span className="relative block overflow-hidden rounded-[1.4rem]" style={{ border: "1px solid var(--op-edge)" }}>
          <img src={cover} alt="School life" className="h-[7.25rem] w-full object-cover" draggable={false} />
          <span
            aria-hidden
            className="absolute inset-0"
            style={{ background: "rgba(15,17,21,.45)" }}
          />
          <span className="absolute inset-x-3 bottom-2.5 flex items-center gap-1.5">
            <span className="op-chip op-chip-on py-0.5 px-2 text-[8.5px] gap-1">
              <Images className="h-3 w-3" strokeWidth={2.2} /> Gallery
            </span>
            {album && <span className="min-w-0 flex-1 truncate text-[10px] font-bold text-white">{album.title}</span>}
          </span>
        </span>
        {/* a second photo peeking out from behind the deck */}
        <span
          aria-hidden
          className="absolute -right-3 -top-2.5 z-[-1] h-[4.5rem] w-[3.25rem] overflow-hidden rounded-[0.9rem] opacity-70"
          style={{ border: "1px solid var(--op-edge)", boxShadow: "var(--op-e1)" }}
        >
          <img src="/school/gallery-18.jpg" alt="" className="h-full w-full object-cover" draggable={false} />
        </span>
        </motion.button>
      </div>

      {/* THE NARROW ONE — news, pushed down */}
      <div className="dim-tilt op-lift flex flex-[1] flex-col">
        <motion.button
          initial={reduce ? false : { opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 12 }}
          transition={{ delay: 0.46, type: "spring", stiffness: 320, damping: 24 }}
          whileTap={reduce ? undefined : { scale: 0.96 }}
          onClick={onOpenNews}
          aria-label={notice ? `Latest news: ${notice.title} — open news` : "Open news"}
          className="op-card op-acc-gold op-press dim-sheen relative flex w-full flex-col p-3 text-left"
        >
        <div className="flex items-center justify-between">
          <span className="op-gem-sm"><Newspaper className="h-4 w-4" strokeWidth={2.1} /></span>
          <span className="op-rail-sub text-[8.5px]">News</span>
        </div>
        <p className="mt-2 line-clamp-2 text-[11.5px] font-bold leading-snug">
          {notice ? notice.title : "Quiet week at Comboni"}
        </p>
        <span className="op-chip-ghost mt-auto self-start rounded-full px-2 py-0.5 text-[8px] font-bold uppercase tracking-[0.1em]">
          {notice ? notice.category : "News"}
        </span>
        </motion.button>
      </div>
    </motion.section>
  );
}

/* ============ skeleton ============ */
function HomeSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-4 pb-6" aria-busy>
      <div className="relative">
        <SkeletonBlock className="h-[19rem] rounded-[1.75rem]" />
        <SkeletonBlock className="absolute right-2 top-[3.5rem] h-28 w-28 rounded-full" />
      </div>
      <div className="mt-6 grid grid-cols-5 gap-2.5">
        <SkeletonBlock className="col-span-3 rounded-[1.75rem] min-h-[10.4rem]" />
        <div className="col-span-2 flex flex-col gap-2.5 pt-3">
          <SkeletonBlock className="h-[4.6rem] rounded-[1.5rem]" />
          <SkeletonBlock className="h-[4.6rem] rounded-[1.5rem]" />
        </div>
      </div>
      <div className="mt-6 flex justify-between px-1">
        {[...Array(5)].map((_, i) => <SkeletonBlock key={i} className="h-16 w-[58px] rounded-[38%]" />)}
      </div>
      <div className="mt-8 flex gap-3.5">
        <SkeletonBlock className="h-[7.25rem] flex-[1.6] rounded-[1.4rem]" />
        <SkeletonBlock className="h-[7.25rem] flex-1 rounded-[1.4rem] translate-y-3" />
      </div>
    </div>
  );
}
