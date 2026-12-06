"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowUpRight, CalendarClock, CheckCheck, ChevronRight, ClipboardCheck, Coffee, FileQuestion,
  Grid3x3, Megaphone, MessageCircleReply, PenSquare, Phone, Radio, Sun, Users, type LucideIcon,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import type { SessionUser } from "@/lib/auth";
import {
  SkeletonBlock, ErrorState, InitialsAvatar, SubjectIcon, StatusPill, fmtClock, DAY_LABELS, titleCaseName,
} from "@/components/school/atoms";
import { OutreachDialog, OutreachRow } from "@/components/school/outreach";
import { cn } from "@/lib/utils";
import type { LessonSlot } from "@/lib/compute";

/* ---------- exact API payload shapes (verified against route) ---------- */
type RawPendingAssessment = {
  id: string; name: string; type: string; maxScore: number; date: string; status: string;
  subjectAssignment: {
    subject: { id: string; name: string; color: string; icon: string };
    section: { name: string; grade: { level: number } };
  };
  _count: { results: number };
};

type HomeData = {
  teacher: { id: string; fullName: string; subjectTaught: string; email: string };
  today: {
    dayName: string; lessons: LessonSlot[];
    nextLesson: LessonSlot | null; inProgress: LessonSlot | null; minutesNow: number;
  };
  pendingResults: RawPendingAssessment[];
  homeroomAttendance: { sectionId: string; label: string; room: string | null; taken: boolean }[] | null;
  requests: {
    id: string; type: string; status: string; createdAt: string; body: string;
    student: { fullName: string; enrollments: { isCurrent: boolean; section: { name: string } }[] } | null;
  }[];
  pendingQuestions: { conversationId: string; studentName: string; lastMessage: string; sentAt: string }[];
  announcements: { id: string; title: string; body: string; category: string; pinned: boolean; publishedAt: string }[];
};

type AssignmentsData = {
  assignments: { id: string; subject: { name: string }; sectionLabel: string; sectionId: string }[];
};

type OutreachDeskData = {
  section: { id: string; label: string; room: string; studentCount: number } | null;
  students: {
    id: string; fullName: string; rollNumber: number; attendanceRate: number; attendanceTotal: number;
    atRisk: boolean; guardianName: string | null; guardianPhone: string | null; lastOutreachAt: string | null;
  }[];
  recent: {
    id: string; channel: string; summary: string; outcome: string; followUp: boolean;
    createdAt: string; by: { displayName: string } | null; studentName: string;
  }[];
  stats: { atRisk: number; followUps: number };
};

const REQUEST_TYPE_ICON: Record<string, LucideIcon> = {
  ABSENCE_EXPLANATION: CalendarClock,
  RESULT_CORRECTION: PenSquare,
  DOCUMENT: FileQuestion,
  LEAVE: ClipboardCheck,
};

function greeting(d: Date): string {
  const h = d.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function politeName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  const titles = ["Mr.", "Ms.", "Mrs.", "Sr.", "Dr.", "Fr."];
  if (parts.length > 1 && titles.includes(parts[0])) return `${parts[0]} ${parts[1]}`;
  return parts[0];
}

/* ============================================================
   OPALINE v4 TEACHER HOME — green accent.
   ONE hero (the lesson that matters now) + one-tap actions +
   ONE horizontal rail of today. Numbers speak; text whispers.
   ============================================================ */
export function TeacherHome() {
  const nav = useNav();
  const { data, isLoading, error, refetch } = useQuery<HomeData>({
    queryKey: ["teacher-home"],
    queryFn: () => api<HomeData>("/api/teacher/home"),
  });
  // family desk (class teachers): at-risk register + recent outreach
  const { data: outreachData } = useQuery<OutreachDeskData>({
    queryKey: ["teacher-outreach"],
    queryFn: () => api<OutreachDeskData>("/api/teacher/outreach"),
  });
  // secondary light query: sections taught (also pre-warms the results screen)
  const { data: assignmentsData } = useQuery<AssignmentsData>({
    queryKey: ["teacher-assessments"],
    queryFn: () => api<AssignmentsData>("/api/teacher/assessments"),
    select: (d) => ({ assignments: d.assignments }),
  });
  // next-service preview for lesson-free days (read-only GET)
  const { data: timetableData } = useQuery<{ lessons: LessonSlot[] }>({
    queryKey: ["teacher-timetable"],
    queryFn: () => api<{ lessons: LessonSlot[] }>("/api/teacher/timetable"),
  });
  // shared bootstrap cache — homeroom gate for the Section Results shortcut
  const { data: bootData } = useQuery<{ user: SessionUser }>({
    queryKey: ["bootstrap"],
    queryFn: () => api<{ user: SessionUser }>("/api/bootstrap"),
  });
  const homeroom = bootData?.user.teacher?.homeroomSectionId ?? null;

  if (isLoading) return <HomeSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const sectionsTaught = [...new Set((assignmentsData?.assignments ?? []).map((a) => a.sectionLabel))];

  /* the homeroom register state — the one attendance a teacher owes */
  const homeroomSections = data.homeroomAttendance ?? null;
  const homeroomPending = homeroomSections?.filter((s) => !s.taken).length ?? 0;

  // most urgent pending result: REVIEW first, then earliest date
  const urgentResult = [...data.pendingResults].sort((a, b) => {
    const rank = (x: RawPendingAssessment) => (x.status === "REVIEW" ? 0 : 1);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return new Date(a.date).getTime() - new Date(b.date).getTime();
  })[0];

  const attentionCount =
    homeroomPending + data.pendingResults.length + data.pendingQuestions.length + data.requests.length;

  // today's lessons, or — when the line rests — next school-day stops
  const todayLessons = data.today.lessons;
  const nextService = (() => {
    if (todayLessons.length > 0 || !timetableData?.lessons) return null;
    const todayDow = now.getDay();
    for (let step = 1; step <= 7; step++) {
      const dow = (todayDow + step) % 7;
      const stops = timetableData.lessons.filter((l) => l.dayOfWeek === dow).sort((a, b) => a.startMinutes - b.startMinutes);
      if (stops.length > 0) return { dow, stops, daysAway: step };
    }
    return null;
  })();

  // rail stops: the line still ahead (live first, then upcoming)
  const railLessons = todayLessons.filter(
    (l) => data.today.inProgress?.slotId === l.slotId || l.endMinutes >= data.today.minutesNow,
  );

  return (
    <div className="op-acc-green relative mx-auto w-full max-w-xl px-4 pb-8 pt-6">
      {/* ============ greeting + date — the hero's whisper header ============ */}
      <header className="op-rise">
        <span className="op-chip py-1.5 px-3 text-[10px]">
          <CalendarClock className="h-3 w-3" strokeWidth={2.2} />
          {dateLabel}
        </span>
        <h1 className="font-bricolage mt-2.5 text-[clamp(1.4rem,5.5vw,1.8rem)] font-bold leading-[1.05]">
          {greeting(now)},
        </h1>
        <p className="font-bricolage op-text-grad text-[clamp(2rem,9vw,2.7rem)] font-extrabold leading-[1.02]">
          {politeName(data.teacher.fullName)}
        </p>
        <p className="op-num mt-1.5 text-[10px] font-semibold tracking-[0.16em]" style={{ color: "var(--acc-deep)" }}>
          {data.teacher.subjectTaught}
          {sectionsTaught.length > 0 ? ` · ${sectionsTaught.join(" · ")}` : ""}
        </p>
      </header>

      {/* ============ THE HERO — the lesson that matters now ============ */}
      <TodayHero
        inProgress={data.today.inProgress}
        nextLesson={data.today.nextLesson}
        minutesNow={data.today.minutesNow}
        dayName={data.today.dayName}
        nextService={nextService}
        onOpenLesson={() => nav.navigate("timetable")}
        onOpenTimetable={() => nav.navigate("timetable")}
      />

      {/* ============ THE HOMEROOM REGISTER — the morning check, front and center ============ */}
      {homeroomSections && homeroomSections.length > 0 && (
        <motion.button
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, type: "spring", stiffness: 340, damping: 28 }}
          onClick={() => nav.navigate("teacher-attendance")}
          aria-label={`Attendance — ${homeroomSections.map((s) => `${s.label}: ${s.taken ? "done today" : "not taken yet"}`).join(". ")}`}
          className="op-press relative flex w-full items-center gap-3.5 rounded-2xl p-3.5 text-left"
          style={{
            minHeight: 64,
            background: homeroomPending > 0
              ? "color-mix(in srgb, #f59e0b 10%, var(--card))"
              : "color-mix(in srgb, #10b981 10%, var(--card))",
            border: `1.5px solid color-mix(in srgb, ${homeroomPending > 0 ? "#f59e0b" : "#10b981"} ${homeroomPending > 0 ? 42 : 38}%, var(--op-edge))`,
            boxShadow: "var(--op-e1)",
          }}
        >
          <span className="op-gem-sm shrink-0" style={{ "--acc": homeroomPending > 0 ? "#f59e0b" : "#10b981", "--acc-deep": homeroomPending > 0 ? "#b45309" : "#047857", "--acc-2": homeroomPending > 0 ? "#fcd34d" : "#6ee7b7", "--acc-soft": "transparent" } as React.CSSProperties}>
            <ClipboardCheck className="h-[17px] w-[17px]" strokeWidth={2.1} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-bricolage text-[14.5px] font-extrabold leading-tight">Attendance</span>
              <span className="op-num text-[10px] font-bold text-muted-foreground">{homeroomSections.map((s) => s.label).join(" · ")}</span>
            </span>
            <span className="mt-1 flex items-center gap-1.5 text-[11.5px] font-bold" style={{ color: homeroomPending > 0 ? "#b45309" : "var(--success)" }}>
              {homeroomPending > 0
                ? <><CalendarClock className="h-3.5 w-3.5" strokeWidth={2.2} /> Not taken yet{homeroomSections.length > 1 ? ` · ${homeroomPending} of ${homeroomSections.length}` : ""}</>
                : <><CheckCheck className="h-3.5 w-3.5" strokeWidth={2.2} /> Done today</>}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          {homeroomPending > 0 && (
            <span className="op-num absolute right-2.5 top-2 grid h-5 min-w-[20px] place-items-center rounded-full px-1 text-[10px] font-extrabold text-white" style={{ background: "#d97706" }}>
              {homeroomPending}
            </span>
          )}
        </motion.button>
      )}

      {/* ============ ONE-TAP ACTIONS — marks & the family desk ============ */}
      <div className="op-rise-1 mt-4 grid grid-cols-2 gap-3">
        <motion.button
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.13, type: "spring", stiffness: 340, damping: 28 }}
          onClick={() => nav.navigate("teacher-results", { quick: 1 })}
          aria-label={`Add marks${data.pendingResults.length > 0 ? ` — ${data.pendingResults.length} assessments waiting` : ""}`}
          className="op-tile op-acc-violet op-press h-16 w-full"
        >
          <span className="flex flex-col items-center gap-0.5">
            <PenSquare className="h-6 w-6" strokeWidth={2.1} />
            <span className="text-[11px] font-extrabold uppercase tracking-[0.08em]">Add marks</span>
          </span>
          {data.pendingResults.length > 0 && (
            <span className="op-num absolute right-2.5 top-2 rounded-full bg-white/25 px-2 py-0.5 text-[11px]">
              {data.pendingResults.length}
            </span>
          )}
        </motion.button>
        <motion.button
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16, type: "spring", stiffness: 340, damping: 28 }}
          onClick={() => nav.navigate("teacher-family")}
          aria-label="Open the family register"
          className="op-tile op-press h-16 w-full"
        >
          <span className="flex flex-col items-center gap-0.5">
            <Users className="h-6 w-6" strokeWidth={2.1} />
            <span className="text-[11px] font-extrabold uppercase tracking-[0.08em]">Families</span>
          </span>
        </motion.button>
      </div>

      {/* homeroom shortcut — Section Results, only for class teachers */}
      {homeroomSections && (
        <motion.button
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16, type: "spring", stiffness: 340, damping: 28 }}
          onClick={() => nav.navigate("teacher-section-results")}
          aria-label={`Section results, homeroom ${homeroom}`}
          className="op-acc-teal op-card op-press relative mt-3 flex w-full items-center gap-3.5 px-4 py-2.5 text-left"
          style={{ minHeight: 52 }}
        >
          <span className="op-gem-sm shrink-0"><Grid3x3 className="h-[17px] w-[17px]" strokeWidth={2} /></span>
          <span className="flex-1 font-bricolage text-[13.5px] font-bold leading-tight">Section Results</span>
          <span className="op-chip shrink-0 py-1 px-2.5 text-[10px]">{homeroom}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </motion.button>
      )}

      {/* ============ THE RAIL — today's stops + what's waiting ============ */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.16, type: "spring", stiffness: 330, damping: 27 }}
        aria-label="Today's lessons and waiting work"
        className="mt-5"
      >
        <div className="flex items-center justify-between px-0.5 pb-2">
          <p className="op-rail-sub">{todayLessons.length > 0 ? "Today" : "Next service"}</p>
          {todayLessons.length > 0 ? (
            <span className="op-num text-[10px] font-bold text-muted-foreground">
              {todayLessons.length} {todayLessons.length === 1 ? "lesson" : "lessons"}
            </span>
          ) : nextService ? (
            <span className="op-num text-[10px] font-bold text-muted-foreground">{DAY_LABELS[nextService.dow]}</span>
          ) : attentionCount === 0 ? (
            <span className="op-chip py-1 px-2.5 text-[10px]" style={{ background: "var(--success-soft)", color: "var(--success)", borderColor: "color-mix(in srgb, var(--success) 25%, transparent)" }}>
              <CheckCheck className="h-3 w-3" strokeWidth={2.2} /> All clear
            </span>
          ) : null}
        </div>
        <div className="op-rail-x scroll-x-hidden -mx-4 px-4">
          {(todayLessons.length > 0 ? railLessons : nextService?.stops ?? []).map((lesson, i) => {
            const live = data.today.inProgress?.slotId === lesson.slotId;
            return (
              <LessonPill
                key={lesson.slotId}
                lesson={lesson}
                delay={0.19 + i * 0.03}
                state={live ? "live" : "upcoming"}
                onClick={() => nav.navigate("timetable")}
              />
            );
          })}

          <CountCard
            icon={PenSquare}
            accent="op-acc-violet"
            label="Marks"
            count={data.pendingResults.length}
            detail={urgentResult?.name}
            delay={0.28}
            onClick={() =>
              urgentResult
                ? nav.navigate("teacher-results", { assessmentId: urgentResult.id })
                : nav.navigate("teacher-results")
            }
            ariaLabel={`${data.pendingResults.length} assessments to mark — open results`}
          />
          <CountCard
            icon={MessageCircleReply}
            accent="op-acc-teal"
            label="Replies"
            count={data.pendingQuestions.length}
            detail={data.pendingQuestions[0]?.studentName}
            delay={0.31}
            onClick={() =>
              data.pendingQuestions.length > 0
                ? nav.navigate("chat", { conversationId: data.pendingQuestions[0].conversationId })
                : nav.navigate("chat")
            }
            ariaLabel={`${data.pendingQuestions.length} student questions — open chat`}
          />
          <CountCard
            icon={FileQuestion}
            accent="op-acc-coral"
            label="Requests"
            count={data.requests.length}
            delay={0.34}
            onClick={() => nav.navigate("requests")}
            ariaLabel={`${data.requests.length} requests waiting — open requests`}
          />
          {outreachData?.stats.atRisk ? (
            <CountCard
              icon={Users}
              accent="op-acc-rose"
              label="At risk"
              count={outreachData.stats.atRisk}
              delay={0.37}
              onClick={() => nav.navigate("teacher-family")}
              ariaLabel={`${outreachData.stats.atRisk} students at risk — open family register`}
            />
          ) : null}
          <motion.button
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, type: "spring", stiffness: 340, damping: 28 }}
            onClick={() => nav.navigate("timetable")}
            aria-label="Open the full week timetable"
            className="op-card op-press w-32 p-3 text-left"
          >
            <span className="op-gem-sm">
              <CalendarClock className="h-4 w-4" strokeWidth={2.1} />
            </span>
            <p className="font-bricolage mt-2.5 text-[13px] font-extrabold leading-tight">Full week</p>
            <p className="mt-1 text-[8.5px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Timetable</p>
          </motion.button>
        </div>
      </motion.section>

      {/* ============ approvals queue — request stubs ============ */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2, type: "spring", stiffness: 340, damping: 28 }}
        aria-label="Requests waiting"
        className="op-card mt-5 p-4"
      >
        <div className="op-rail">
          <p className="op-rail-sub">Approvals queue</p>
          <button
            onClick={() => nav.navigate("requests")}
            className="flex items-center gap-1 text-[10px] font-bold"
            style={{ color: "var(--acc-deep)" }}
          >
            All <ArrowUpRight className="h-3 w-3" strokeWidth={2.4} />
          </button>
        </div>
        {data.requests.length === 0 ? (
          <p className="flex items-center gap-2 py-3 text-[12px] font-semibold" style={{ color: "var(--success)" }}>
            <CheckCheck className="h-4 w-4" strokeWidth={2} /> No requests waiting
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {data.requests.slice(0, 3).map((r) => {
              const Icon = REQUEST_TYPE_ICON[r.type] ?? FileQuestion;
              return (
                <li key={r.id}>
                  <button
                    onClick={() => nav.navigate("requests")}
                    className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left op-press"
                    style={{ background: "color-mix(in srgb, var(--acc) 6%, transparent)" }}
                    aria-label={`${r.type} from ${r.student?.fullName ?? "student"} — review`}
                  >
                    <span className="op-gem-sm">
                      <Icon className="h-4 w-4" strokeWidth={2} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-bold">
                        {r.student ? titleCaseName(r.student.fullName) : "Student"}
                      </span>
                      <span className="block truncate text-[11px] text-muted-foreground">{r.body}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <StatusPill status={r.status} size="sm" />
                      <span className="op-num text-[9.5px] text-muted-foreground">
                        {new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {data.requests.length > 3 && (
              <li>
                <button onClick={() => nav.navigate("requests")} className="op-chip-ghost op-chip mt-1 w-full justify-center py-2 text-[10.5px] font-bold">
                  + {data.requests.length - 3} more
                </button>
              </li>
            )}
          </ul>
        )}
      </motion.section>

      {/* ============ questions — chat stubs ============ */}
      {data.pendingQuestions.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.24, type: "spring", stiffness: 340, damping: 28 }}
          aria-label="Student questions"
          className="op-card mt-4 p-4"
        >
          <div className="op-rail">
            <p className="op-rail-sub">Questions</p>
            <button onClick={() => nav.navigate("chat")} className="op-chip-ghost op-chip py-1 px-2.5 text-[10px]">
              <MessageCircleReply className="h-3 w-3" strokeWidth={2.25} /> Inbox
            </button>
          </div>
          <ul className="mt-3 space-y-2">
            {data.pendingQuestions.slice(0, 3).map((q) => (
              <li key={q.conversationId}>
                <button
                  onClick={() => nav.navigate("chat", { conversationId: q.conversationId })}
                  className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left op-press"
                  style={{ background: "color-mix(in srgb, var(--acc) 5%, transparent)" }}
                >
                  <InitialsAvatar name={q.studentName} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-bold">{titleCaseName(q.studentName)}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{q.lastMessage}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={2.25} />
                </button>
              </li>
            ))}
          </ul>
        </motion.section>
      )}

      {/* ============ family desk (class teachers) ============ */}
      {outreachData?.section && <FamilyOutreachCard data={outreachData} />}

      {/* ============ staff notices ============ */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.28, type: "spring", stiffness: 340, damping: 28 }}
        aria-label="Announcements"
        className="op-card mt-4 p-4"
      >
        <div className="op-rail">
          <p className="op-rail-sub">Staff notices</p>
          <button onClick={() => nav.navigate("announcements")} className="op-chip-ghost op-chip p-0" style={{ width: 30, height: 30 }} aria-label="All announcements">
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.25} />
          </button>
        </div>
        {data.announcements.length === 0 ? (
          <p className="py-3 text-[12px] text-muted-foreground">None right now.</p>
        ) : (
          <ul className="mt-3 space-y-1.5">
            {data.announcements.slice(0, 3).map((a) => (
              <li key={a.id}>
                <button onClick={() => nav.navigate("announcements")} className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-2 text-left op-press">
                  {a.pinned && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--gold-500)" }} aria-hidden />}
                  <span className="min-w-0 flex-1 text-[12.5px] font-semibold line-clamp-2">{a.title}</span>
                  <span className="op-num shrink-0 text-[9.5px] text-muted-foreground">
                    {new Date(a.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </motion.section>
    </div>
  );
}

/* ---------- THE HERO: the lesson that matters now ---------- */
function TodayHero({ inProgress, nextLesson, minutesNow, dayName, nextService, onOpenLesson, onOpenTimetable }: {
  inProgress: LessonSlot | null; nextLesson: LessonSlot | null; minutesNow: number; dayName: string;
  nextService: { dow: number; stops: LessonSlot[]; daysAway: number } | null;
  onOpenLesson: (slotId: string) => void; onOpenTimetable: () => void;
}) {
  const lesson = inProgress ?? nextLesson;
  const live = !!inProgress;
  const free = !live && !!nextLesson;
  const countdown = lesson
    ? live
      ? Math.max(0, lesson.endMinutes - minutesNow)
      : Math.max(0, lesson.startMinutes - minutesNow)
    : null;

  const gemVars = lesson
    ? ({
        "--acc": lesson.subject.color,
        "--acc-2": lesson.subject.color,
        "--acc-deep": lesson.subject.color,
        "--acc-soft": `color-mix(in srgb, ${lesson.subject.color} 11%, transparent)`,
      } as React.CSSProperties)
    : undefined;

  return (
    <motion.button
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.07, type: "spring", stiffness: 320, damping: 26 }}
      whileTap={{ scale: 0.98 }}
      onClick={() => (lesson ? onOpenLesson(lesson.slotId) : onOpenTimetable())}
      aria-label={
        lesson
          ? `${live ? "In session now" : free ? "Free period" : "Next"}: ${lesson.subject.name}, ${lesson.sectionLabel}, ${lesson.room}`
          : nextService
            ? `Line rests — next service ${DAY_LABELS[nextService.dow]}`
            : "Line rests — no classes today"
      }
      className="relative mt-4 block w-full text-left"
    >
      {live && (
        <>
          <span aria-hidden className="op-glow absolute inset-0 rounded-[1.75rem]" />
          <span aria-hidden className="op-pulse absolute inset-0 rounded-[1.75rem]" />
        </>
      )}
      <div className="op-bevel op-hero-cut op-sheen overflow-hidden" style={gemVars}>
        <div className="op-mesh absolute inset-0" aria-hidden />
        <div className="relative flex items-center gap-4 p-5 pb-8">
          {lesson ? (
            <>
              <span className="op-gem-lg">
                <SubjectIcon icon={lesson.subject.icon} className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {live ? (
                    <span className="op-acc-coral op-chip py-0.5 px-2.5 text-[9px] gap-1.5">
                      <Radio className="h-2.5 w-2.5 animate-pulse" strokeWidth={2.4} /> LIVE
                    </span>
                  ) : free ? (
                    <span className="op-chip py-0.5 px-2.5 text-[9px] gap-1.5">
                      <Coffee className="h-2.5 w-2.5" strokeWidth={2.2} /> Free period
                    </span>
                  ) : (
                    <span className="op-chip py-0.5 px-2.5 text-[9px]">NEXT</span>
                  )}
                  <span className="op-num text-[10px] font-bold text-muted-foreground">{fmtClock(lesson.startMinutes)}</span>
                </div>
                <p className="font-bricolage mt-1.5 truncate text-[20px] font-extrabold leading-tight">{lesson.subject.name}</p>
                <p className="mt-1 truncate text-[11px] font-semibold text-muted-foreground">
                  {lesson.sectionLabel.replace("Grade ", "")} · {lesson.room}
                </p>
                {free && (
                  <p className="mt-0.5 truncate text-[10px] font-bold" style={{ color: "var(--acc-deep)" }}>
                    next at {fmtClock(lesson.startMinutes)}
                  </p>
                )}
              </div>
              <div className="shrink-0 text-right">
                <p className="op-num text-[34px] font-extrabold leading-none">{countdown}</p>
                <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  {live ? "min left" : "min till"}
                </p>
              </div>
            </>
          ) : (
            <>
              <span className="op-gem-lg op-pop">
                <Sun className="h-7 w-7" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <span className="op-chip py-0.5 px-2.5 text-[9px]">{dayName}</span>
                <p className="font-bricolage mt-1.5 text-[20px] font-extrabold leading-tight">Line rests</p>
                {nextService && (
                  <p className="mt-1 truncate text-[11px] font-semibold text-muted-foreground">
                    next {DAY_LABELS[nextService.dow]} · {fmtClock(nextService.stops[0].startMinutes)}
                  </p>
                )}
              </div>
              {nextService && (
                <div className="shrink-0 text-right">
                  <p className="op-num text-[34px] font-extrabold leading-none">{nextService.daysAway}</p>
                  <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground">days</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </motion.button>
  );
}

/* ---------- lesson pill: snap stop on the today rail ---------- */
function LessonPill({ lesson, state, onClick, delay }: {
  lesson: LessonSlot; state: "live" | "upcoming"; onClick: () => void; delay: number;
}) {
  const live = state === "live";
  const gemVars = {
    "--acc": lesson.subject.color,
    "--acc-2": lesson.subject.color,
    "--acc-deep": lesson.subject.color,
    "--acc-soft": `color-mix(in srgb, ${lesson.subject.color} 11%, transparent)`,
  } as React.CSSProperties;

  return (
    <motion.button
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, type: "spring", stiffness: 340, damping: 28 }}
      onClick={onClick}
      aria-label={`${lesson.subject.name} at ${fmtClock(lesson.startMinutes)} in ${lesson.room}${live ? " — in session now" : ""}`}
      className={cn("op-card op-press w-[150px] p-3 text-left", live && "op-glow")}
      style={{
        ...(live
          ? { background: `color-mix(in srgb, ${lesson.subject.color} 8%, var(--card))`, borderColor: `color-mix(in srgb, ${lesson.subject.color} 35%, transparent)` }
          : {}),
        ...gemVars,
      }}
    >
      <div className="flex items-center justify-between">
        <span className="op-num text-[13px] font-extrabold leading-none">
          {fmtClock(lesson.startMinutes).replace(" AM", "").replace(" PM", "")}
        </span>
        {live ? (
          <span className="flex items-center gap-1 text-[9px] font-extrabold" style={{ color: "var(--danger)" }}>
            <Radio className="h-3 w-3 animate-pulse" strokeWidth={2.4} /> LIVE
          </span>
        ) : null}
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: lesson.subject.color }} aria-hidden />
        <span className="min-w-0 truncate text-[12.5px] font-bold">{lesson.sectionLabel.replace("Grade ", "")}</span>
      </div>
      <p className="mt-0.5 truncate text-[10px] font-semibold text-muted-foreground">{lesson.subject.name} · {lesson.room}</p>
    </motion.button>
  );
}

/* ---------- count card: what's waiting, one number ---------- */
function CountCard({ icon: Icon, accent, label, count, detail, onClick, ariaLabel, delay }: {
  icon: LucideIcon; accent: string; label: string; count: number; detail?: string;
  onClick: () => void; ariaLabel: string; delay: number;
}) {
  const done = count === 0;
  return (
    <motion.button
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, type: "spring", stiffness: 340, damping: 28 }}
      onClick={onClick}
      aria-label={ariaLabel}
      className={cn("op-card op-press w-32 p-3 text-left", accent)}
    >
      <div className="flex items-center justify-between">
        <span className="op-gem-sm">
          <Icon className="h-4 w-4" strokeWidth={2.1} />
        </span>
        {done && <CheckCheck className="h-4 w-4" strokeWidth={2.25} style={{ color: "var(--success)" }} />}
      </div>
      <p className="op-num mt-2.5 text-[24px] font-extrabold leading-none">{count}</p>
      <p className="mt-1 text-[8.5px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      {detail && <p className="mt-1 truncate text-[10px] font-semibold text-muted-foreground">{detail}</p>}
    </motion.button>
  );
}

/* ---------- family outreach desk (class teachers) ---------- */
function FamilyOutreachCard({ data: desk }: { data: OutreachDeskData }) {
  const queryClient = useQueryClient();
  const nav = useNav();
  const [dialogFor, setDialogFor] = useState<{ id: string; name: string; guardian: string } | null>(null);
  const [showRecent, setShowRecent] = useState(false);
  const atRisk = desk.students.filter((s) => s.atRisk);

  function timeAgo(iso: string): string {
    const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return "just now";
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d}d ago`;
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.14, type: "spring", stiffness: 340, damping: 28 }}
      aria-label="Family outreach desk"
      className="op-card mt-4 p-4"
    >
      <div className="op-rail">
        <div className="flex min-w-0 items-center gap-3">
          <span className="op-gem-sm">
            <Users className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <div className="min-w-0">
            <p className="op-rail-sub">Family desk · {desk.section!.label}</p>
            <p className="font-bricolage mt-0.5 text-[14.5px] font-bold leading-tight">
              {atRisk.length > 0 ? (
                <><span className="op-num" style={{ color: "var(--danger)" }}>{atRisk.length}</span> guardian{atRisk.length > 1 ? "s" : ""} to call</>
              ) : (
                "Every family in good standing"
              )}
            </p>
          </div>
        </div>
        <button onClick={() => nav.navigate("teacher-family")} className="op-chip py-1.5 px-3 text-[10px]">
          Register <ChevronRight className="h-3 w-3" strokeWidth={2.5} />
        </button>
      </div>

      {atRisk.length > 0 && (
        <ul className="mt-4 flex gap-2.5 overflow-x-auto scroll-x-hidden pb-1">
          {atRisk.map((s) => (
            <li key={s.id} className="w-44 shrink-0">
              <div className="op-card h-full p-3" style={{ background: "color-mix(in srgb, var(--danger) 4%, var(--card))", borderColor: "color-mix(in srgb, var(--danger) 20%, transparent)" }}>
                <div className="flex items-center gap-2.5">
                  <InitialsAvatar name={s.fullName} size={34} />
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-bold">{titleCaseName(s.fullName)}</p>
                    <p className="op-num text-[10px] font-bold" style={{ color: "var(--danger)" }}>{s.attendanceRate}% att.</p>
                  </div>
                </div>
                <button
                  onClick={() => setDialogFor({ id: s.id, name: s.fullName, guardian: s.guardianName ?? "the guardian" })}
                  className="op-btn mt-2.5 w-full py-2 text-[11px]"
                >
                  <Phone className="h-3 w-3" strokeWidth={2.5} /> Log call
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <button
        onClick={() => setShowRecent((v) => !v)}
        className="op-chip mt-3 py-1.5 px-3 text-[10.5px] font-bold"
        aria-expanded={showRecent}
      >
        <Megaphone className="h-3.5 w-3.5" strokeWidth={2.25} />
        {showRecent ? "Hide" : "Recent"} ({desk.recent.length})
        <ChevronRight className={cn("h-3 w-3 transition-transform", showRecent && "rotate-90")} strokeWidth={2.5} />
      </button>
      {showRecent && (
        desk.recent.length === 0 ? (
          <p className="mt-2 text-[12px] text-muted-foreground">No outreach yet.</p>
        ) : (
          <div className="op-card mt-2 max-h-64 overflow-y-auto p-0 scroll-slim">
            <ul>
              {desk.recent.map((o) => <OutreachRow key={o.id} entry={o} timeAgoFn={timeAgo} />)}
            </ul>
          </div>
        )
      )}

      {dialogFor && (
        <OutreachDialog
          open
          onOpenChange={(v) => { if (!v) setDialogFor(null); }}
          studentId={dialogFor.id}
          studentName={titleCaseName(dialogFor.name)}
          guardianName={dialogFor.guardian}
          onLogged={() => queryClient.invalidateQueries({ queryKey: ["teacher-outreach"] })}
        />
      )}
    </motion.section>
  );
}

/* ---------- skeleton ---------- */
function HomeSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-8 pt-6" aria-busy="true" aria-label="Loading your day">
      <div className="space-y-2.5">
        <SkeletonBlock className="h-6 w-36 rounded-full" />
        <SkeletonBlock className="h-10 w-48 rounded-2xl" />
        <SkeletonBlock className="h-3.5 w-56 rounded-full" />
      </div>
      <SkeletonBlock className="mt-4 h-36 rounded-[1.75rem]" />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <SkeletonBlock className="h-16 rounded-[1.25rem]" />
        <SkeletonBlock className="h-16 rounded-[1.25rem]" />
      </div>
      <div className="mt-5 flex gap-3.5">
        {[...Array(4)].map((_, i) => <SkeletonBlock key={i} className="h-24 w-[150px] shrink-0 rounded-[1.5rem]" />)}
      </div>
      <SkeletonBlock className="mt-5 h-40 rounded-[1.5rem]" />
    </div>
  );
}
