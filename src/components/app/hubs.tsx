"use client";
import { useEffect, useState } from "react";
import {
  motion, AnimatePresence, useReducedMotion,
} from "framer-motion";
import {
  CalendarClock, BookOpen, Newspaper, PenSquare, ClipboardCheck, BookUser, FileQuestion,
  UserPlus, Landmark, Activity, Flag, ScrollText, CalendarCheck, ChartSpline, Grid3x3,
  Settings, LogOut, Bell, ChevronRight, X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useNav, api, type Module, type NavParams } from "@/lib/store";
import { CrestMark, InitialsAvatar } from "@/components/school/atoms";
import { ChatScreen } from "@/components/screens/chat";
import { NotificationsScreen } from "@/components/screens/notifications";
import type { SessionUser } from "@/lib/auth";
import { cn } from "@/lib/utils";

/* ============================================================
   OPALINE v4 HUBS — five signature compositions, one accent
   world per hub:
   · SchoolHub  — "The Schoolyard": zigzag stepping stones on
     a dashed footpath (petal / arch / row / photo-deck shapes)
   · ClassHub   — "My Classes": asymmetric bento (mesh hero +
     gradient marks tile + four organic squares)
   · ManageHub  — "Run the School": three cluster islands
     (avatars / squircle tiles / pill rows) around an orbit
   · InboxScreen— chat-first rail + rose bell + notif sheet
   · MeHub      — gold passport card (guilloche, tilt) + rows
   ============================================================ */

type NavIcon = React.ComponentType<{ className?: string; strokeWidth?: number }>;
type Acc = "green" | "gold" | "violet" | "coral" | "teal" | "fuchsia" | "rose";

const SPRING = { type: "spring", stiffness: 380, damping: 30 } as const;

/* ---------- dashed zigzag connector — the schoolyard footpath ---------- */
function Zig({ x, tilt }: { x: number; tilt: number }) {
  const rad = (tilt * Math.PI) / 180;
  const dx = Math.sin(rad) * 22;
  const dy = Math.cos(rad) * 22;
  return (
    <div aria-hidden className="relative h-12">
      <span
        className="op-dash-v absolute"
        style={{ left: `${x}%`, top: "50%", height: 44, transform: `translate(-50%, -50%) rotate(${tilt}deg)` }}
      />
      <span
        className="op-step-dot absolute"
        style={{ left: `calc(${x}% + ${dx.toFixed(1)}px)`, top: `calc(50% - ${dy.toFixed(1)}px)`, transform: "translate(-50%, -50%)" }}
      />
      <span
        className="op-step-dot absolute"
        style={{ left: `calc(${x}% - ${dx.toFixed(1)}px)`, top: `calc(50% + ${dy.toFixed(1)}px)`, transform: "translate(-50%, -50%)" }}
      />
    </div>
  );
}

/* ============================================================
   SCHOOL HUB — The Schoolyard: four stepping stones zigzagging
   down a dashed trail. Left · right · left · right, each stone
   a different shape and size. No captions — icons and numbers.
   ============================================================ */
export function SchoolHub() {
  const nav = useNav();
  const todayIdx = (new Date().getDay() + 6) % 7;

  return (
    <div className="relative op-acc-teal px-4 pt-7 pb-10 max-w-xl mx-auto">
      <header className="px-2 pb-4 op-rise">
        <p className="op-rail-sub">School life</p>
        <h1 className="font-bricolage text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02] mt-1">
          The Schoolyard
        </h1>
      </header>

      {/* trail head — the dotted path begins */}
      <div aria-hidden className="flex items-center gap-1.5 px-3 pb-4">
        <span className="op-step-dot op-step-dot-on" />
        <span className="op-dash-h w-9" />
        <span className="op-step-dot" />
        <span className="op-dash-h w-9" />
        <span className="op-step-dot" />
      </div>

      {/* the stones */}
      <div className="flex flex-col">
        {/* 1 — News · petal stone, left */}
        <motion.button
          onClick={() => nav.navigate("feed")}
          aria-label="News"
          initial={{ opacity: 0, y: 26, rotate: -2 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ delay: 0.05, ...SPRING }}
          whileTap={{ scale: 0.96 }}
          className="op-acc-gold shape-petal op-press relative flex min-h-[118px] w-[74%] flex-col self-start p-5 text-left"
          style={{ background: "var(--card)", border: "1px solid var(--op-edge)", boxShadow: "var(--op-e2)", borderRadius: "64px 14px 64px 14px" }}
        >
          <span className="op-gem"><Newspaper className="h-6 w-6" strokeWidth={2} /></span>
          <span className="mt-auto pt-4 font-bricolage text-[17px] font-extrabold leading-none">News</span>
        </motion.button>

        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }}>
          <Zig x={57} tilt={-16} />
        </motion.div>

        {/* 2 — Timetable · arch stone, right, week dots */}
        <motion.button
          onClick={() => nav.navigate("timetable")}
          aria-label="Timetable"
          initial={{ opacity: 0, y: 26, rotate: 2 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ delay: 0.11, ...SPRING }}
          whileTap={{ scale: 0.96 }}
          className="op-acc-teal shape-arch op-press relative flex min-h-[158px] w-[64%] flex-col self-end p-5 pt-7 text-left"
          style={{ background: "var(--card)", border: "1px solid var(--op-edge)", boxShadow: "var(--op-e2)", borderRadius: "999px 999px 26px 26px" }}
        >
          <span className="op-gem"><CalendarClock className="h-6 w-6" strokeWidth={2} /></span>
          <span className="mt-auto pt-4 font-bricolage text-[17px] font-extrabold leading-none">Timetable</span>
          <span className="mt-2.5 flex items-center gap-1.5" aria-hidden>
            {Array.from({ length: 7 }).map((_, d) => (
              <span key={d} className={cn("op-step-dot", d === todayIdx && "op-step-dot-on")} />
            ))}
          </span>
        </motion.button>

        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.16 }}>
          <Zig x={52} tilt={16} />
        </motion.div>

        {/* 3 — Subjects · squircle row stone, left, count chip */}
        <motion.button
          onClick={() => nav.navigate("subjects")}
          aria-label="Subjects, 8 courses"
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.17, ...SPRING }}
          whileTap={{ scale: 0.96 }}
          className="op-acc-violet op-card op-card-e2 op-press relative flex w-[70%] items-center gap-4 self-start p-4 text-left"
          style={{ minHeight: 86 }}
        >
          <span className="op-gem shrink-0"><BookOpen className="h-6 w-6" strokeWidth={2} /></span>
          <span className="flex-1 font-bricolage text-[17px] font-extrabold leading-none">Subjects</span>
          <span className="op-chip shrink-0"><span className="op-num text-[13px] font-extrabold leading-none">8</span></span>
        </motion.button>

        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.22 }}>
          <Zig x={57} tilt={-16} />
        </motion.div>

        {/* 4 — Gallery · photo deck stone, right */}
        <motion.button
          onClick={() => nav.navigate("gallery")}
          aria-label="Gallery, 57 photos"
          initial={{ opacity: 0, y: 26, rotate: 1.5 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ delay: 0.23, ...SPRING }}
          whileTap={{ scale: 0.97 }}
          className="op-deck op-acc-rose op-press relative h-[172px] w-[82%] self-end text-left"
          style={{ borderRadius: "1.5rem" }}
        >
          <img
            src="/school/gallery-31.jpg" alt="" draggable={false}
            className="absolute inset-0 h-full w-full rounded-[1.4rem] object-cover"
            style={{ transform: "rotate(-6deg) translate(-10px, 7px)" }}
          />
          <img
            src="/school/gallery-12.jpg" alt="" draggable={false}
            className="absolute inset-0 h-full w-full rounded-[1.4rem] object-cover"
            style={{ transform: "rotate(5deg) translate(9px, 9px)" }}
          />
          <img src="/school/gallery-20.jpg" alt="" draggable={false} className="absolute inset-0 h-full w-full rounded-[1.5rem] object-cover" />
          <span
            className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 rounded-b-[1.5rem] p-3.5"
            style={{ background: "rgba(0,0,0,0.55)" }}
          >
            <span className="font-bricolage text-[16px] font-extrabold leading-none text-white">Gallery</span>
            <span
              className="op-num rounded-full px-2.5 py-1 text-[12px] font-extrabold leading-none"
              style={{ background: "rgba(255,255,255,0.94)", color: "var(--acc-deep)" }}
            >
              57
            </span>
          </span>
        </motion.button>
      </div>
    </div>
  );
}

/* ============================================================
   CLASS HUB — My Classes: the teacher bento. Mesh-sky hero
   (Attendance), a bold gradient marks bar, then four organic
   squares — each internally different.
   ============================================================ */
export function ClassHub() {
  const nav = useNav();
  const weekBars = [14, 24, 34, 22, 13];
  /* shared bootstrap cache — homeroom gate for the Section Results room */
  const { data: boot } = useQuery<{ user: SessionUser }>({
    queryKey: ["bootstrap"],
    queryFn: () => api<{ user: SessionUser }>("/api/bootstrap"),
  });
  const homeroom = boot?.user.teacher?.homeroomSectionId ?? null;

  return (
    <div className="relative op-acc-gold px-4 pt-7 pb-8 max-w-xl mx-auto">
      <header className="px-2 pb-6 op-rise">
        <p className="op-rail-sub">Teaching deck</p>
        <h1 className="font-bricolage text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02] mt-1">
          My Classes
        </h1>
      </header>

      <div className="grid grid-cols-2 gap-3.5">
        {/* HERO — Attendance (the daily register, homeroom teachers only):
            mesh sky + bevel, gem-lg, one chip. Hidden — never disabled —
            for teachers without a homeroom. */}
        {homeroom && (
        <motion.button
          onClick={() => nav.navigate("teacher-attendance")}
          aria-label="Attendance, daily register"
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.04, ...SPRING }}
          whileTap={{ scale: 0.98 }}
          className="op-acc-green op-bevel op-mesh op-sheen op-press-flat relative col-span-2 flex min-h-[204px] flex-col p-5 text-left"
        >
          <ClipboardCheck aria-hidden className="pointer-events-none absolute -bottom-9 -right-7 h-44 w-44 opacity-[0.05]" strokeWidth={1.1} />
          <span className="op-gem-lg"><ClipboardCheck className="h-7 w-7" strokeWidth={1.9} /></span>
          <div className="mt-auto flex items-end justify-between gap-3 pt-5">
            <span className="font-bricolage text-[26px] font-extrabold leading-none">Attendance</span>
            <span className="op-chip shrink-0">Takes 30s</span>
          </div>
        </motion.button>
        )}

        {/* ADD MARKS — the bold deep-gold bar → quick mode */}
        <motion.button
          onClick={() => nav.navigate("teacher-results", { quick: 1 })}
          aria-label="Add marks"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, ...SPRING }}
          whileTap={{ scale: 0.97 }}
          className="op-press-flat relative col-span-2 flex min-h-[92px] items-center gap-4 p-4 text-left"
          style={{
            borderRadius: "1.75rem",
            background: "#a16207",
            color: "#fff",
          }}
        >
          <span
            className="grid h-14 w-14 shrink-0 place-items-center rounded-[38%] border"
            style={{ background: "rgba(255,255,255,0.16)", borderColor: "rgba(255,255,255,0.28)" }}
          >
            <PenSquare className="h-7 w-7" strokeWidth={1.9} />
          </span>
          <span className="flex-1 font-bricolage text-[19px] font-extrabold leading-tight">Add Marks</span>
          <ChevronRight className="h-5 w-5 shrink-0 opacity-75" strokeWidth={2.25} />
        </motion.button>

        {/* MY SECTION — homeroom class matrix (omitted entirely for non-homeroom teachers) */}
        {homeroom && (
          <motion.button
            onClick={() => nav.navigate("teacher-section-results")}
            aria-label={`Section results, homeroom ${homeroom}`}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.13, ...SPRING }}
            whileTap={{ scale: 0.97 }}
            className="op-acc-teal op-card op-card-e2 op-press relative col-span-2 flex min-h-[84px] items-center gap-4 p-4 text-left"
          >
            <span className="op-gem shrink-0"><Grid3x3 className="h-[21px] w-[21px]" strokeWidth={2} /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-bricolage text-[16px] font-bold leading-tight">Section Results</span>
              <span className="mt-0.5 block text-[10.5px] font-semibold text-muted-foreground">Homeroom · every subject, one matrix</span>
            </span>
            <span className="op-chip shrink-0">{homeroom}</span>
          </motion.button>
        )}

        {/* families — row style */}
        <motion.button
          onClick={() => nav.navigate("teacher-family")}
          aria-label="Families"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16, ...SPRING }}
          whileTap={{ scale: 0.95 }}
          className="op-acc-teal op-card op-card-e2 op-press relative flex min-h-[128px] items-center gap-3.5 p-4 text-left"
        >
          <span className="op-gem shrink-0"><BookUser className="h-6 w-6" strokeWidth={2} /></span>
          <span className="flex-1 font-bricolage text-[15px] font-bold leading-tight">Families</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </motion.button>

        {/* timetables — week-bar visual */}
        <motion.button
          onClick={() => nav.navigate("timetables")}
          aria-label="Timetables"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.19, ...SPRING }}
          whileTap={{ scale: 0.95 }}
          className="op-acc-fuchsia op-card op-card-e2 op-press relative flex min-h-[128px] flex-col p-4 text-left"
        >
          <span className="font-bricolage text-[15px] font-bold leading-none">Timetables</span>
          <span className="mt-auto flex items-end gap-1.5 pt-3" aria-hidden>
            {weekBars.map((h, i) => (
              <span
                key={i}
                className="flex-1 rounded-full"
                style={{
                  height: h,
                  background:
                    i === 2
                      ? "var(--acc)"
                      : "color-mix(in srgb, var(--acc) 24%, transparent)",
                }}
              />
            ))}
          </span>
        </motion.button>
      </div>
    </div>
  );
}

/* ============================================================
   MANAGE HUB — Run the School: mission control as three
   cluster islands. People (avatars + counts) · Academics
   (squircle tiles) · Operations (compact pills). An orbit ring
   sweeps behind the People cluster.
   ============================================================ */
export function ManageHub() {
  const nav = useNav();
  const reduce = useReducedMotion();

  const people: { key: Module; label: string; name: string; count?: number }[] = [
    { key: "admin-students", label: "Students", name: "Student Body", count: 412 },
    { key: "admin-teachers", label: "Teachers", name: "The Faculty" },
    { key: "admin-intake", label: "Admissions", name: "" },
  ];

  const academics: { key: Module; label: string; icon: NavIcon; tile?: boolean }[] = [
    { key: "admin-results", label: "Results", icon: PenSquare, tile: true },
    { key: "admin-term-progress", label: "Semester", icon: ChartSpline },
    { key: "admin-sections", label: "Classes", icon: Landmark },
    { key: "admin-timetable", label: "Timetable", icon: CalendarClock },
  ];

  const ops: { key: Module; label: string; icon: NavIcon }[] = [
    { key: "admin-analytics", label: "Pulse", icon: Activity },
    { key: "admin-promotion", label: "Year End", icon: Flag },
    { key: "admin-audit", label: "Audit", icon: ScrollText },
  ];

  return (
    <div className="relative op-acc-violet px-4 pt-7 pb-9 max-w-xl mx-auto">
      <header className="px-2 pb-6 op-rise">
        <p className="op-rail-sub">Control room</p>
        <h1 className="font-bricolage text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02] mt-1 op-text-grad">
          Run the School
        </h1>
      </header>

      <div className="space-y-5">
        {/* ---- island: People (avatar-forward) ---- */}
        <motion.section
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05, ...SPRING }}
          className="relative"
        >
          <motion.span
            aria-hidden
            className="op-orbit-ring pointer-events-none absolute -top-8 -right-8 h-40 w-40"
            animate={reduce ? undefined : { rotate: 360 }}
            transition={reduce ? undefined : { duration: 90, ease: "linear", repeat: Infinity }}
          />
          <div className="op-bevel op-acc-gold p-4">
            <p className="op-rail-sub">People</p>
            <div className="op-dash-h mt-2 w-16" />
            <div className="mt-2">
              {people.map((r, i) => (
                <button
                  key={r.key}
                  onClick={() => nav.navigate(r.key)}
                  aria-label={r.label}
                  className="op-press flex w-full items-center gap-4 rounded-2xl p-2.5 text-left"
                  style={{ minHeight: 62, borderBottom: i < people.length - 1 ? "1px solid var(--op-edge)" : undefined }}
                >
                  {r.key === "admin-intake" ? (
                    <span
                      className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full text-white"
                      style={{ background: "var(--acc)" }}
                    >
                      <UserPlus className="h-6 w-6" strokeWidth={1.9} />
                    </span>
                  ) : (
                    <InitialsAvatar name={r.name} color="var(--acc)" size={52} />
                  )}
                  <span className="flex-1 font-bricolage text-[16px] font-bold leading-tight">{r.label}</span>
                  {r.count !== undefined && (
                    <span className="op-num text-[26px] font-extrabold leading-none" style={{ color: "var(--acc-deep)" }}>
                      {r.count}
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
          </div>
        </motion.section>

        {/* ---- island: Academics (tile-forward) ---- */}
        <motion.section
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12, ...SPRING }}
          className="relative"
        >
          <div className="op-bevel op-acc-teal p-4">
            <p className="op-rail-sub">Academics</p>
            <div className="op-dash-h mt-2 w-16" />
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {academics.map((t, i) => (
                <motion.button
                  key={t.key}
                  onClick={() => nav.navigate(t.key)}
                  aria-label={t.label}
                  initial={{ opacity: 0, scale: 0.82 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.16 + 0.05 * i, ...SPRING }}
                  whileTap={{ scale: 0.94 }}
                  className={
                    t.tile
                      ? "op-tile gap-2"
                      : "op-card op-press flex min-h-[96px] flex-col items-center justify-center gap-2.5 p-3"
                  }
                  style={t.tile ? { minHeight: 96 } : undefined}
                >
                  {t.tile ? (
                    <>
                      <t.icon className="h-6 w-6" strokeWidth={1.9} />
                      <span className="text-[11.5px] font-bold tracking-wide">{t.label}</span>
                    </>
                  ) : (
                    <>
                      <span className="op-gem-sm"><t.icon className="h-[18px] w-[18px]" strokeWidth={2} /></span>
                      <span className="font-bricolage text-[11.5px] font-bold">{t.label}</span>
                    </>
                  )}
                </motion.button>
              ))}
            </div>
          </div>
        </motion.section>

        {/* ---- island: Operations (icon-forward pills) ---- */}
        <motion.section
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.19, ...SPRING }}
          className="relative"
        >
          <div className="op-bevel op-acc-fuchsia p-4">
            <p className="op-rail-sub">Operations</p>
            <div className="op-dash-h mt-2 w-16" />
            <div className="mt-3 space-y-2">
              {ops.map((o) => (
                <button
                  key={o.key}
                  onClick={() => nav.navigate(o.key)}
                  aria-label={o.label}
                  className="op-card op-press flex w-full items-center gap-3 px-4 py-3 text-left"
                  style={{ borderRadius: 999, minHeight: 52 }}
                >
                  <span className="op-gem-sm"><o.icon className="h-[17px] w-[17px]" strokeWidth={2} /></span>
                  <span className="flex-1 font-bricolage text-[13.5px] font-bold leading-tight">{o.label}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
          </div>
        </motion.section>
      </div>
    </div>
  );
}

/* ============================================================
   INBOX — the Chat tab: compact gradient rail + rose bell
   (unread from the shared bootstrap query), ChatScreen as the
   body, notifications as a slide-over bottom sheet.
   ============================================================ */
export function InboxScreen() {
  const params = useNav((s) => s.params);

  const { data: boot } = useQuery<{ unreadNotifications: number }>({
    queryKey: ["bootstrap"],
    queryFn: () => api<{ unreadNotifications: number }>("/api/bootstrap"),
  });
  const unread = boot?.unreadNotifications ?? 0;

  /* sheet-open state is derived, never set in an effect: the topbar bell
     arrives as { focus: "notifications" } — every navigate() mints a fresh
     params object, so a NEW params with focus opens the sheet, while
     `closedAt` remembers the exact params object the user dismissed (so a
     stale focus param doesn't re-open). The in-screen bell uses bellOpened. */
  const [bellOpened, setBellOpened] = useState(false);
  const [closedAt, setClosedAt] = useState<NavParams | null>(null);
  const focusNotifs = params?.focus === "notifications";
  const sheet = (focusNotifs && params !== closedAt) || bellOpened;

  function closeSheet() {
    setBellOpened(false);
    if (focusNotifs) setClosedAt(params);
  }

  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSheet();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet]);

  return (
    <div className="relative op-acc-green">
      <div className="px-4 pt-6 pb-2 max-w-xl mx-auto">
        <header className="op-rise flex items-center justify-between gap-3 px-1 pb-2">
          <div className="min-w-0">
            <p className="op-rail-sub">Messages</p>
            <h1 className="font-bricolage text-[clamp(1.8rem,7vw,2.3rem)] font-extrabold leading-none mt-1 op-text-grad">
              Chat
            </h1>
          </div>
          <button
            onClick={() => setBellOpened(true)}
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
            className="op-acc-rose relative shrink-0 rounded-2xl p-1.5 animate-micro active:scale-90"
          >
            <span className="op-gem-sm"><Bell className="h-[18px] w-[18px]" strokeWidth={2} /></span>
            {unread > 0 && <span className="op-dot">{unread > 9 ? "9+" : unread}</span>}
          </button>
        </header>
      </div>

      <ChatScreen embedded />

      <AnimatePresence>
        {sheet && (
          <>
            <motion.div
              key="notif-backdrop"
              className="fixed inset-0 z-[60] bg-black/45"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeSheet}
              aria-hidden
            />
            <motion.div
              key="notif-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Notifications"
              className="fixed inset-x-0 bottom-0 z-[70] mx-auto w-full max-w-xl"
              initial={{ y: "104%" }}
              animate={{ y: 0 }}
              exit={{ y: "104%" }}
              transition={{ type: "spring", stiffness: 380, damping: 40 }}
            >
              <div className="op-sheet flex max-h-[70dvh] flex-col">
                <div className="flex items-center justify-between px-5 pt-3.5 pb-1.5">
                  <p className="op-rail-sub">Notifications</p>
                  <button
                    onClick={closeSheet}
                    aria-label="Close notifications"
                    className="grid h-9 w-9 place-items-center rounded-full animate-micro active:scale-90"
                    style={{ background: "var(--acc-soft)", color: "var(--acc-deep)" }}
                  >
                    <X className="h-[18px] w-[18px]" strokeWidth={2.25} />
                  </button>
                </div>
                <div className="scroll-slim flex-1 overflow-y-auto overscroll-contain pb-2">
                  <NotificationsScreen />
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ============================================================
   ME HUB — the passport: crest watermark + gold hairline edge,
   hairline destination rows and the coral sign-out.
   ============================================================ */
export function MeHub({ user, onLogout }: { user: SessionUser; onLogout: () => void }) {
  const nav = useNav();
  const reduce = useReducedMotion();
  const isStudent = user.role === "STUDENT";
  const detail = user.student
    ? `Grade ${user.student.gradeId}${user.student.sectionId.slice(-1)} · Roll ${String(user.student.rollNumber).padStart(2, "0")}`
    : user.guardian
      ? `Guardian · ${user.guardian.children.length} ${user.guardian.children.length === 1 ? "child" : "children"}`
      : user.role.replace("_", " ");
  const roleWord = user.role.replace("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());

  const rows: { key: Module; label: string; icon: NavIcon; acc: Acc }[] = isStudent
    ? [
        { key: "attendance", label: "Attendance", icon: CalendarCheck, acc: "green" },
        { key: "progress", label: "Progress", icon: ChartSpline, acc: "violet" },
        { key: "requests", label: "Requests", icon: FileQuestion, acc: "coral" },
        { key: "settings", label: "Settings", icon: Settings, acc: "teal" },
      ]
    : [{ key: "settings", label: "Settings", icon: Settings, acc: "teal" }];

  return (
    <div className="relative op-acc-gold px-4 pt-7 pb-8 max-w-xl mx-auto">
      <header className="px-2 pb-5 op-rise">
        <p className="op-rail-sub">Personal</p>
        <h1 className="font-bricolage text-[clamp(1.8rem,7vw,2.3rem)] font-extrabold mt-1 op-text-grad">Me</h1>
      </header>

      {/* the passport */}
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: 0.05, ...SPRING }}
        whileHover={reduce ? undefined : { scale: 1.015, transition: SPRING }}
        className="op-card op-passport-edge relative"
      >
        <div aria-hidden className="guilloche pointer-events-none absolute inset-0 rounded-[1.5rem] opacity-80" />
        <div aria-hidden className="crest-watermark pointer-events-none absolute inset-0 rounded-[1.5rem]" />
        <div className="relative p-5">
          <div className="flex items-center justify-between gap-3 pb-4">
            <p className="text-[9.5px] font-bold tracking-[0.3em] uppercase text-muted-foreground">School Passport</p>
            <p className="op-num text-[10px] font-bold tracking-[0.22em]" style={{ color: "var(--acc-deep)" }}>EST. 1991</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <InitialsAvatar name={user.displayName} color={user.avatarColor} size={70} rounded="xl" className="ring-2 ring-white" />
              <span
                className="absolute -bottom-1.5 -right-1.5 grid h-7 w-7 place-items-center rounded-full bg-card"
                style={{ border: "1px solid var(--op-edge)" }}
              >
                <CrestMark size={14} />
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-bricolage text-[19px] font-extrabold leading-tight truncate">{user.displayName}</p>
              <p className="op-num mt-1 text-[11px] font-semibold tracking-[0.06em] truncate" style={{ color: "var(--acc-deep)" }}>
                {detail}
              </p>
              <p className="mt-0.5 text-[11px] truncate text-muted-foreground">{user.email}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-4">
            <span className="op-chip">{roleWord}</span>
            <span className="op-chip">CSSS</span>
          </div>
          <div className="op-divider mt-4" />
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[9px] font-bold tracking-[0.26em] uppercase text-muted-foreground">Hawassa · Sidama · Ethiopia</p>
            <span className="op-dash-h w-10" aria-hidden />
          </div>
        </div>
      </motion.div>

      {/* destination rows — hairline list */}
      <div className="op-card mt-5 overflow-hidden">
        {rows.map((r, i) => (
          <motion.button
            key={r.key}
            onClick={() => nav.navigate(r.key)}
            aria-label={r.label}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.08 * i + 0.12, ...SPRING }}
            whileTap={{ scale: 0.99 }}
            className="op-press-flat flex w-full items-center gap-3.5 px-4 py-3.5 text-left"
            style={{ minHeight: 58, borderBottom: i < rows.length - 1 ? "1px solid var(--op-edge)" : undefined }}
          >
            <span className={cn("op-gem-sm", "op-acc-" + r.acc)}>
              <r.icon className="h-[17px] w-[17px]" strokeWidth={2} />
            </span>
            <span className="flex-1 font-bricolage text-[14px] font-bold leading-tight">{r.label}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </motion.button>
        ))}
      </div>

      {/* sign out */}
      <button onClick={onLogout} className="op-acc-coral op-btn op-btn-soft mt-5 w-full">
        <LogOut className="h-4 w-4" /> Sign out
      </button>
    </div>
  );
}
