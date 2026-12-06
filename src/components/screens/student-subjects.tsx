"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive, BookOpen, ChevronRight, ExternalLink, FileText, Link2,
  MessageCircleQuestion, Presentation, Video, X, ClipboardList,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { useSchoolYear } from "@/lib/use-school-year";
import { cn } from "@/lib/utils";
import {
  EmptyState, ErrorState, InitialsAvatar, SkeletonBlock, SubjectIcon,
} from "@/components/school/atoms";
import { DimMotes, SparkleStar } from "@/components/spatial/dimension";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

// ---------- API payload types ----------
type ScoreItem = { score: number; max: number; name: string; date: string; assessmentId: string };

type SubjectEntry = {
  assignmentId: string;
  subject: { id: string; name: string; code: string; color: string; icon: string };
  teacher: { id: string; fullName: string; title: string; email: string; phone: string } | null;
  items: ScoreItem[];
  average: number | null;
  latest: ScoreItem | null;
};

type Resource = {
  id: string; title: string; description: string; type: string; url: string;
  subjectAssignmentId: string | null; createdAt: string;
};

type SubjectsData = { subjects: SubjectEntry[]; resources: Resource[] };

/** Year switcher entries from the report-card endpoint (never modified here). */
type RcYear = { id: string; enrollmentId: string | null; isCurrent: boolean; label: string };

type RcSubject = {
  subject: { id: string; name: string; code: string; color: string; icon: string };
  teacher: { fullName: string } | null;
  assessments: { name: string; score: number; max: number; date: string }[];
  average: number | null;
  band: string | null;
};

type RcData = {
  years?: RcYear[];
  subjects: RcSubject[];
  average?: number | null;
  enrollment?: { academicYear?: string; term?: string; sectionLabel?: string };
  archived?: { isArchived: boolean; archivedOn: string | null };
};

type AskTarget = {
  assessmentId: string; name: string; score: number; max: number; date: string;
  subjectName: string; color: string; teacherName: string;
};

/** The one shape the spine list + sheet render, whichever year is active. */
type SpineEntry = {
  key: string;
  subject: { id: string; name: string; code: string; color: string; icon: string };
  teacher: { fullName: string; title: string } | null;
  items: ScoreItem[];
  average: number | null;
  band: string | null;
  archived: boolean;
};

// ---------- helpers ----------
const RESOURCE_ICONS: Record<string, typeof FileText> = {
  PDF: FileText, SLIDES: Presentation, VIDEO: Video, LINK: Link2, WORKSHEET: ClipboardList,
};

function pct(score: number, max: number): number {
  return max > 0 ? Math.round((score / max) * 100) : 0;
}

/** heat ramp: emerald when strong, amber mid, rose when struggling */
function heatColor(pctVal: number): string {
  if (pctVal >= 75) return "#10b981";
  if (pctVal >= 50) return "#f59e0b";
  return "#fb7185";
}

/** same thresholds the report-card API grades with */
function gradeBand(p: number): string {
  if (p >= 90) return "A — Excellent";
  if (p >= 80) return "B — Very good";
  if (p >= 70) return "C — Good";
  if (p >= 60) return "D — Satisfactory";
  if (p >= 50) return "E — Pass";
  return "F — Needs support";
}

// ============================================================
// SCREEN — SUBJECTS · THE TINTED SHELF.
// A two-column staggered mosaic of subject tiles — each card
// softly tinted in its subject's colour (flat tint fill, no thin
// bar), an icon socket, a ring gauge for the average, and a
// filled area sparkline for the recent trend. Odd tiles sink
// 26px for a brick rhythm, never a list. The year selector
// chips and the dossier sheet (solid header + one scroller +
// safe tail room) are untouched.
// ============================================================
export function StudentSubjects() {
  const nav = useNav();
  const reduce = useReducedMotion();
  const { yearId: bootYearId } = useSchoolYear();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [ask, setAsk] = useState<AskTarget | null>(null);
  const [yearSel, setYearSel] = useState<string | null>(null); // null → current year

  const { data, isLoading, error, refetch } = useQuery<SubjectsData>({
    queryKey: ["student-subjects"],
    queryFn: () => api<SubjectsData>("/api/student/subjects"),
  });

  // Year history — reuses the report-card endpoint's years switcher (identical
  // query key to the report-card screen, so the cache is shared, no extra fetch).
  const metaQ = useQuery<RcData>({
    queryKey: ["report-card", "self", "current", "live"],
    queryFn: () => api<RcData>("/api/student/report-card"),
    staleTime: 30_000,
  });

  const years = metaQ.data?.years ?? [];
  const currentYear = years.find((y) => y.isCurrent) ?? null;
  const activeYear = (yearSel ? years.find((y) => y.id === yearSel) : undefined) ?? currentYear;
  const archivedEnrollmentId = activeYear && !activeYear.isCurrent ? activeYear.enrollmentId : null;
  const isArchived = archivedEnrollmentId !== null;

  const archivedQ = useQuery<RcData>({
    queryKey: ["report-card", "self", "current", archivedEnrollmentId ?? "none"],
    queryFn: () => api<RcData>(`/api/student/report-card?enrollmentId=${archivedEnrollmentId}`),
    enabled: archivedEnrollmentId !== null,
    staleTime: 30_000,
  });

  const entries = useMemo<SpineEntry[]>(() => {
    if (archivedEnrollmentId) {
      return (archivedQ.data?.subjects ?? []).map((s) => ({
        key: `arc:${s.subject.id}`,
        subject: s.subject,
        teacher: null,
        items: [],
        average: s.average ?? null,
        band: s.band ?? null,
        archived: true,
      }));
    }
    return (data?.subjects ?? []).map((s) => ({
      key: s.assignmentId,
      subject: s.subject,
      teacher: s.teacher ? { fullName: s.teacher.fullName, title: s.teacher.title } : null,
      items: s.items,
      average: s.average,
      band: s.average !== null ? gradeBand(s.average) : null,
      archived: false,
    }));
  }, [archivedEnrollmentId, archivedQ.data, data]);

  const sorted = useMemo(() => [...entries].sort((a, b) => (b.average ?? -1) - (a.average ?? -1)), [entries]);

  const overall = useMemo(() => {
    if (isArchived) return archivedQ.data?.average ?? null;
    const vals = (data?.subjects ?? []).map((s) => s.average).filter((v): v is number => v !== null);
    if (!vals.length) return null;
    return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
  }, [isArchived, archivedQ.data, data]);

  function switchYear(y: RcYear) {
    setYearSel(y.isCurrent ? null : y.id);
    setSelectedKey(null);
  }

  if (isLoading) return <SubjectsSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  const selected = sorted.find((s) => s.key === selectedKey) ?? null;
  const selectedResources = selected && !selected.archived
    ? data.resources.filter((r) => r.subjectAssignmentId === selected.key)
    : [];

  // Year selector visibility: prominent chip rail only for students with real
  // multi-year history; a single small label (at most) for first-year students.
  const multiYear = years.length > 1;
  const singleYearLabel = years.length === 1
    ? currentYear?.id ?? null
    : years.length === 0
      ? bootYearId || null
      : null;

  let listBody: React.ReactNode;
  const shelf = (
    <div className="grid grid-cols-2 items-start gap-x-3 gap-y-7">
      {sorted.map((s, i) => (
        <SubjectTile
          key={s.key}
          entry={s}
          index={i}
          selected={s.key === selectedKey}
          reduce={!!reduce}
          onSelect={(k) => setSelectedKey(k)}
        />
      ))}
    </div>
  );

  if (isArchived) {
    if (archivedQ.isLoading) {
      listBody = (
        <div className="grid grid-cols-2 items-start gap-x-3 gap-y-7">
          {[...Array(6)].map((_, i) => (
            <SkeletonBlock key={i} className={cn("h-[9.6rem] rounded-[1.35rem]", i % 2 === 1 && "translate-y-6")} />
          ))}
        </div>
      );
    } else if (archivedQ.error) {
      listBody = (
        <div className="op-card p-2">
          <ErrorState
            message={`Could not load the ${activeYear?.id ?? "archived"} record`}
            onRetry={() => void archivedQ.refetch()}
          />
        </div>
      );
    } else if (sorted.length === 0) {
      listBody = (
        <div className="op-card p-2">
          <EmptyState icon={BookOpen} title="No records for that year" hint="Nothing was archived for this academic year" />
        </div>
      );
    } else {
      listBody = shelf;
    }
  } else if (data.subjects.length === 0) {
    listBody = (
      <div className="op-card p-2">
        <EmptyState icon={BookOpen} title="No subjects yet" hint="Subjects appear once published" />
      </div>
    );
  } else {
    listBody = shelf;
  }

  return (
    <div className="op-acc-violet px-4 pt-7 pb-6 max-w-xl mx-auto">
      {/* ---------- header rail + overall medallion + year selector ---------- */}
      <header className="op-rise relative px-2 pb-5">
        {/* the dimensional hero — violet constellation floor, drifting motes, twin stars */}
        <span aria-hidden className="dim-floor" style={{ zIndex: -10, "--acc": "#8b5cf6" } as React.CSSProperties} />
        <DimMotes count={10} color="rgba(139,92,246,.85)" />
        <SparkleStar color="#c4b5fd" size={13} className="left-[55%] top-[20%]" delay={0.4} />
        <SparkleStar color="#c4b5fd" size={9} className="right-[9%] bottom-[12%]" delay={1.6} />
        <div className="op-rail">
          <div>
            <p className="op-rail-sub">Courses · results</p>
            <h1
              className="font-bricolage dim-holo mt-1 text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02]"
              style={{ "--acc": "#8b5cf6", "--acc-2": "#c4b5fd" } as React.CSSProperties}
            >My Subjects</h1>
          </div>
          <button
            onClick={() => nav.navigate("progress")}
            className="op-card op-press dim-tilt dim-glow flex h-[62px] w-[62px] shrink-0 flex-col items-center justify-center"
            aria-label={`Overall average ${overall ?? "—"} percent — open progress`}
          >
            <span className="op-num text-[20px] font-extrabold leading-none" style={{ color: "var(--acc-deep)" }}>
              {overall !== null ? Math.round(overall) : "—"}
            </span>
            <span className="mt-1 text-[8px] font-bold tracking-[0.22em] uppercase text-muted-foreground">AVG</span>
          </button>
        </div>

        {/* the year selector — chips only when the student has history */}
        {multiYear ? (
          <div className="op-rail-x scroll-x-hidden mt-3.5" role="group" aria-label="Academic year">
            {years.map((y) => {
              const active = y.id === (activeYear?.id ?? "");
              const gradePart = y.label.split("·")[1]?.trim().replace("Grade ", "") ?? "";
              return (
                <button
                  key={y.id}
                  onClick={() => switchYear(y)}
                  title={y.label}
                  aria-pressed={active}
                  className={`op-chip op-press py-1.5 px-3.5 ${active ? "op-chip-on" : "op-chip-ghost"}`}
                >
                  <span className="op-num text-[11px] font-bold">{y.id}</span>
                  {gradePart && <span className="text-[9px] font-bold tracking-[0.08em] uppercase opacity-60">{gradePart}</span>}
                </button>
              );
            })}
          </div>
        ) : singleYearLabel ? (
          <div className="mt-3">
            <span className="op-chip-ghost op-num inline-flex py-0.5 px-2.5 text-[10px]">{singleYearLabel}</span>
          </div>
        ) : null}
      </header>

      {/* ---------- the spine — one flowing column ---------- */}
      {listBody}

      {/* the detail sheet — dossier rises from the bottom */}
      {selected && (
        <SubjectSheet
          entry={selected}
          resources={selectedResources}
          yearLabel={activeYear?.id ?? bootYearId ?? ""}
          onClose={() => setSelectedKey(null)}
          onAsk={(t) => setAsk(t)}
          onOpenReportCard={() => { setSelectedKey(null); nav.navigate("report-card"); }}
        />
      )}

      {/* ---------- ask dialog ---------- */}
      <AskDialog target={ask} onClose={() => setAsk(null)} onSent={() => { setAsk(null); nav.navigate("chat"); }} />
    </div>
  );
}

// ============================================================
// ONE SUBJECT TILE — a crystal on a bevel pedestal, built
// as three nested physics layers: the motion.div owns the
// entrance flight (offsets + rotation, resting on the odd-
// tile 26px sink), the plain dim-tilt div owns the pure-CSS
// 3D hover tilt on an op-bevel pedestal with the subject's
// accent vars (never fights framer inline transforms), and
// the motion.button owns tap physics + the tile content. A
// radial accent bloom glows behind the faceted gem socket.
// ============================================================
function SubjectTile({ entry, index, selected, reduce, onSelect }: {
  entry: SpineEntry; index: number; selected: boolean; reduce: boolean; onSelect: (key: string) => void;
}) {
  const { subject, teacher, average, band, archived } = entry;
  const recent = useMemo(
    () => [...entry.items].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()).slice(-5),
    [entry.items],
  );
  const odd = index % 2 === 1;
  const color = subject.color;
  const bandShort = band ? band.split(" —")[0] : null;

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, x: odd ? 26 : -26, y: (odd ? 26 : 0) + 12, rotate: odd ? 2 : -2 }}
      animate={{ opacity: 1, x: 0, y: odd ? 26 : 0, rotate: 0 }}
      transition={reduce ? { duration: 0 } : { delay: Math.min(0.05 * index, 0.4), type: "spring", stiffness: 360, damping: 30 }}
    >
      {/* pedestal layer — pure-CSS 3D hover tilt on the bevel slab; no
          framer transform ever lands here, so the tilt can never freeze */}
      <div
        className="dim-tilt op-bevel"
        style={{
          borderRadius: "1.35rem",
          "--acc": color,
          "--acc-2": color,
          "--acc-deep": color,
          "--acc-soft": `color-mix(in srgb, ${color} 12%, transparent)`,
        } as React.CSSProperties}
      >
        <motion.button
          whileTap={reduce ? undefined : { scale: 0.96 }}
          onClick={() => onSelect(entry.key)}
          aria-pressed={selected}
          aria-label={`${subject.name}${teacher ? ` · ${teacher.fullName}` : ""}${average !== null ? ` · average ${average}%` : ""} — open details`}
          className="relative flex w-full flex-col p-3 text-left"
          style={{
            borderRadius: "1.35rem",
            minHeight: "9.6rem",
            background: `color-mix(in srgb, ${color} 8%, var(--card))`,
            border: `1px solid color-mix(in srgb, ${color} 34%, transparent)`,
            boxShadow: selected ? `0 0 0 2px color-mix(in srgb, ${color} 55%, transparent)` : "none",
          }}
        >
          {/* accent bloom — crystal light bleeding out behind the gem socket */}
          <span
            aria-hidden
            className="pointer-events-none absolute -left-2.5 -top-3 h-20 w-20 rounded-full blur-2xl"
            style={{ background: `radial-gradient(circle, color-mix(in srgb, ${color} 52%, transparent), transparent 70%)` }}
          />
          <div className="relative z-10 flex w-full flex-1 flex-col">
            {/* icon socket — faceted subject gem + ring gauge */}
            <div className="flex items-start justify-between gap-2">
              <span
                aria-hidden
                className="op-gem"
                style={{ "--acc": color, "--acc-2": color, "--acc-deep": color } as React.CSSProperties}
              >
                <SubjectIcon icon={subject.icon} className="h-5 w-5" />
              </span>
              <TileGauge average={average} color={color} reduce={reduce} delay={0.22 + Math.min(0.05 * index, 0.4)} />
            </div>

            {/* name + teacher */}
            <p className="font-bricolage mt-2.5 truncate pr-1 text-[14px] font-bold leading-tight">{subject.name}</p>
            <p className="mt-0.5 truncate text-[9.5px] font-medium text-muted-foreground">
              {archived
                ? `Year-end${bandShort ? ` · ${bandShort}` : ""}`
                : teacher
                  ? teacher.fullName
                  : "Teacher to be assigned"}
            </p>

            {/* trend — filled area sparkline, or the quiet empty state */}
            <div className="mt-auto pt-2">
              {recent.length > 0 ? (
                <TileSpark items={recent} color={color} reduce={reduce} delay={0.3 + Math.min(0.05 * index, 0.4)} />
              ) : (
                <span className="op-num block text-[8px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {archived ? "Archived year" : "No results yet"}
                </span>
              )}
            </div>
          </div>
        </motion.button>
      </div>
    </motion.div>
  );
}

// ---------- the ring gauge — average at a glance ----------
function TileGauge({ average, color, reduce, delay }: {
  average: number | null; color: string; reduce: boolean; delay: number;
}) {
  const size = 46;
  const stroke = 5.5;
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  const v = average !== null ? Math.min(100, Math.max(0, average)) : 0;
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} aria-hidden>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`color-mix(in srgb, ${color} 16%, transparent)`} strokeWidth={stroke} />
        {average !== null && (
          <motion.circle
            cx={size / 2} cy={size / 2} r={r} fill="none"
            stroke={color} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={c}
            initial={reduce ? false : { strokeDashoffset: c }}
            animate={{ strokeDashoffset: c - (v / 100) * c }}
            transition={{ duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </svg>
      <span className="absolute inset-0 grid place-items-center">
        <span className="op-num text-[14px] font-extrabold leading-none" style={{ color: average !== null ? color : "var(--muted-foreground)" }}>
          {average ?? "—"}
        </span>
      </span>
    </span>
  );
}

// ---------- filled area sparkline — the recent trajectory ----------
function TileSpark({ items, color, reduce, delay }: {
  items: ScoreItem[]; color: string; reduce: boolean; delay: number;
}) {
  const W = 130;
  const H = 28;
  const pts = items.map((it, i) => ({
    x: 3 + (i * (W - 6)) / Math.max(items.length - 1, 1),
    y: 23 - (pct(it.score, it.max) / 100) * 18,
  }));
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const area = pts.length > 1 ? `${line} L${pts[pts.length - 1].x.toFixed(1)} 27 L${pts[0].x.toFixed(1)} 27 Z` : "";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-[28px] w-full" preserveAspectRatio="none" aria-hidden>
      {area && <path d={area} fill={color} fillOpacity="0.16" />}
      <motion.path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduce || pts.length < 2 ? undefined : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.7, delay, ease: "easeOut" }}
      />
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={i === pts.length - 1 ? 2.6 : 1.8} fill={color} />
      ))}
    </svg>
  );
}

// ============================================================
// THE SHEET — subject dossier.
// Architecture of the scroll fix (three layers of defense):
// 1. PORTAL to document.body — the shell's screen container
//    retains a transform from its entrance animation, which
//    makes it the containing block for fixed children; a sheet
//    anchored there hangs below the viewport and clips its last
//    rows. Portaling restores true viewport-fixed positioning.
// 2. The sheet is a flex column — a SOLID (never translucent)
//    header that never scrolls, and exactly ONE scrolling body.
// 3. The body content always ends in real breathing room:
//    calc(24px + env(safe-area-inset-bottom)) under the last
//    row, so nothing is ever clipped by the sheet edge or the
//    home-indicator zone.
// ============================================================
function SubjectSheet({ entry, resources, yearLabel, onClose, onAsk, onOpenReportCard }: {
  entry: SpineEntry;
  resources: Resource[];
  yearLabel: string;
  onClose: () => void;
  onAsk: (t: AskTarget) => void;
  onOpenReportCard: () => void;
}) {
  const reduce = useReducedMotion();
  const color = entry.subject.color;
  const chrono = useMemo(() => [...entry.items].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()), [entry.items]);
  const sorted = useMemo(() => [...entry.items].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()), [entry.items]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // portal host — document.body on the client; the sheet only ever mounts
  // after user interaction, so SSR/hydration never renders it (no effect, no
  // cascading setState)
  const [host] = useState<HTMLElement | null>(() => (typeof document === "undefined" ? null : document.body));

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // fresh sheet, fresh scroll position
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [entry.key]);

  if (!host) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center"
      style={{ background: "rgba(0,0,0,0.45)" }}
      onClick={onClose}
    >
      <motion.div
        initial={reduce ? false : { y: "100%" }}
        animate={{ y: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 38 }}
        className="op-sheet mx-auto flex max-h-[84dvh] w-full max-w-xl flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`${entry.subject.name} details`}
        style={{
          "--acc": color,
          "--acc-2": color,
          "--acc-deep": color,
          "--acc-soft": `color-mix(in srgb, ${color} 12%, transparent)`,
        } as React.CSSProperties}
      >
        {/* ===== header — SOLID background, never scrolls, content can never collide ===== */}
        <div
          className="relative shrink-0 overflow-hidden rounded-t-[1.75rem] px-5 pb-3.5 pt-2.5"
          style={{ background: "var(--card)", borderBottom: "1px solid var(--op-edge)" }}
        >
          <div aria-hidden className="op-wash pointer-events-none absolute inset-0" />
          <button
            onClick={onClose}
            className="absolute right-3.5 top-3.5 z-10 grid h-8 w-8 place-items-center rounded-full"
            style={{ background: "color-mix(in srgb, var(--foreground) 8%, transparent)" }}
            aria-label="Close"
          >
            <X className="h-4 w-4" strokeWidth={2.2} />
          </button>

          <div aria-hidden className="relative mx-auto mb-2.5 h-1 w-10 rounded-full" style={{ background: "color-mix(in srgb, var(--foreground) 18%, transparent)" }} />

          <div className="relative flex items-center gap-3.5">
            <span className="op-gem" aria-hidden>
              <SubjectIcon icon={entry.subject.icon} className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-bricolage truncate text-[20px] font-extrabold leading-tight">{entry.subject.name}</h2>
              <p className="op-rail-sub mt-0.5">
                {entry.archived
                  ? `${entry.subject.code.toUpperCase()} · ${yearLabel} year-end`
                  : `${entry.subject.code.toUpperCase()} · ${entry.items.length} published`}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="op-num text-[28px] font-extrabold leading-none" style={{ color }}>
                {entry.average ?? "—"}{entry.average !== null && <span className="text-[13px]">%</span>}
              </p>
              <p className="mt-1 text-[8px] font-bold tracking-[0.2em] uppercase text-muted-foreground">Average</p>
            </div>
          </div>

          <div className="relative mt-3.5 flex items-center justify-between gap-3">
            {entry.teacher ? (
              <div className="flex min-w-0 items-center gap-2.5">
                <InitialsAvatar name={entry.teacher.fullName} color={color} size={30} />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold">{`${entry.teacher.title} ${entry.teacher.fullName.replace(entry.teacher.title + " ", "")}`}</p>
                  <p className="text-[8.5px] font-bold tracking-[0.16em] uppercase text-muted-foreground">Subject teacher</p>
                </div>
              </div>
            ) : (
              <p className="text-[12.5px] font-medium text-muted-foreground">
                {entry.archived ? "Archived year — teacher records on the report card" : "Teacher to be assigned"}
              </p>
            )}
            {entry.archived ? (
              entry.band && <span className="op-chip shrink-0 py-1 px-2.5 text-[10px]"><span className="op-num">{entry.band}</span></span>
            ) : (
              entry.items.length > 0 && (
                <span className="op-chip shrink-0 py-1 px-2.5 text-[10px]">
                  <span className="op-num">{sorted[0] ? `Latest ${sorted[0].score}/${sorted[0].max}` : ""}</span>
                </span>
              )
            )}
          </div>
        </div>

        {/* ===== body — the ONLY scroller, with guaranteed tail room ===== */}
        <div ref={scrollRef} className="scroll-slim min-h-0 flex-1 overscroll-contain overflow-y-auto">
          <div className="px-5 pb-[calc(24px+env(safe-area-inset-bottom))]">
            {/* sparkline — the recent trajectory */}
            {chrono.length >= 2 && (
              <div className="pt-4">
                <p className="op-rail-sub">Recent trend</p>
                <Sparkline items={chrono} color={color} />
              </div>
            )}

            {entry.archived ? (
              /* archived year — the frozen snapshot */
              <div className="pt-4">
                <div className="rounded-2xl p-5 text-center" style={{ border: "1.5px dashed var(--op-edge-strong)" }}>
                  <span
                    className="mx-auto grid h-11 w-11 place-items-center rounded-[14px]"
                    style={{ background: `color-mix(in srgb, ${color} 12%, transparent)`, color }}
                    aria-hidden
                  >
                    <Archive className="h-5 w-5" strokeWidth={1.75} />
                  </span>
                  <p className="font-bricolage mt-3 text-[14px] font-bold">{`Year-end record · ${yearLabel}`}</p>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                    {entry.average !== null
                      ? `Finished at ${entry.average}%${entry.band ? ` — grade band ${entry.band}` : ""}.`
                      : "No results were recorded for this subject."}
                    {" Assessment-by-assessment history lives on the report card."}
                  </p>
                  <button
                    onClick={onOpenReportCard}
                    className="op-btn op-press mt-4 inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-[12px]"
                  >
                    Open report card
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.25} />
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* assessment history — timeline on a subject-colored thread */}
                <div className="pt-4">
                  <p className="op-rail-sub mb-3">History</p>
                  {sorted.length === 0 ? (
                    <div className="rounded-2xl p-5 text-center" style={{ border: "1.5px dashed var(--op-edge-strong)" }}>
                      <p className="text-[13px] font-semibold">No results yet</p>
                      <p className="mt-1.5 text-[8.5px] font-bold tracking-[0.14em] uppercase text-muted-foreground">Results appear once published</p>
                    </div>
                  ) : (
                    <ol className="relative space-y-3 pl-5">
                      {/* the thread */}
                      <span
                        aria-hidden
                        className="absolute bottom-3 left-[5px] top-2 w-[2px] rounded-full"
                        style={{ background: `color-mix(in srgb, ${color} 40%, transparent)` }}
                      />
                      {sorted.map((it) => {
                        const p = pct(it.score, it.max);
                        const heat = heatColor(p);
                        return (
                          <li key={it.assessmentId} className="relative">
                            {/* timeline dot */}
                            <span
                              aria-hidden
                              className="absolute -left-5 top-4 h-[9px] w-[9px] rounded-full"
                              style={{ background: heat, boxShadow: `0 0 0 3px var(--card)` }}
                            />
                            <div
                              className="op-card op-press flex items-center gap-3 p-3"
                              style={{ background: `color-mix(in srgb, ${heat} 7%, var(--card))` }}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[12.5px] font-semibold">{it.name}</p>
                                <p className="op-num mt-0.5 text-[8.5px] font-semibold tracking-[0.12em] uppercase text-muted-foreground">
                                  {new Date(it.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                                </p>
                                {/* score bar */}
                                <div className="mt-2 h-[6px] w-full overflow-hidden rounded-full" style={{ background: "color-mix(in srgb, var(--muted-foreground) 15%, transparent)" }}>
                                  <div className="h-full rounded-full" style={{ width: `${p}%`, background: heat }} />
                                </div>
                              </div>
                              <p className="op-num shrink-0 text-[16px] font-bold" style={{ color: heat }}>
                                {it.score}<span className="text-[10px] font-semibold text-muted-foreground">/{it.max}</span>
                              </p>
                              {entry.teacher && (
                                <button
                                  onClick={() => onAsk({
                                    assessmentId: it.assessmentId, name: it.name, score: it.score, max: it.max, date: it.date,
                                    subjectName: entry.subject.name, color: entry.subject.color, teacherName: entry.teacher!.fullName,
                                  })}
                                  className="op-press grid h-8 w-8 shrink-0 place-items-center rounded-full"
                                  style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
                                  aria-label={`Ask about ${it.name}`}
                                  title="Ask the teacher"
                                >
                                  <MessageCircleQuestion className="h-4 w-4" strokeWidth={2} />
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>

                {/* resources from the teacher */}
                {resources.length > 0 && (
                  <div className="pt-3">
                    <div className="op-divider mb-4" />
                    <p className="op-rail-sub mb-2.5">Teacher resources</p>
                    <ul className="space-y-2">
                      {resources.map((r) => {
                        const RIcon = RESOURCE_ICONS[r.type] ?? FileText;
                        return (
                          <li key={r.id}>
                            <a
                              href={r.url}
                              target="_blank"
                              rel="noreferrer"
                              className="op-card op-lift group flex items-center gap-3 p-3"
                              title={r.description}
                            >
                              <span
                                className="grid h-8 w-8 shrink-0 place-items-center rounded-xl"
                                style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
                              >
                                <RIcon className="h-4 w-4" strokeWidth={2} />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[12.5px] font-semibold">{r.title}</p>
                                <p className="op-num mt-0.5 text-[8px] font-semibold tracking-[0.12em] uppercase text-muted-foreground">
                                  {`${r.type} · ${new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`}
                                </p>
                              </div>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:scale-110" strokeWidth={2} />
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </motion.div>
    </div>,
    host,
  );
}

// ---------- full sparkline of the score trajectory (sheet) ----------
function Sparkline({ items, color }: { items: ScoreItem[]; color: string }) {
  const W = 160;
  const H = 34;
  const pts = items.map((it, i) => ({
    x: 5 + (i * (W - 10)) / Math.max(items.length - 1, 1),
    y: 28 - (pct(it.score, it.max) / 100) * 20,
    v: pct(it.score, it.max),
  }));
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts[pts.length - 1].x.toFixed(1)} 32 L${pts[0].x.toFixed(1)} 32 Z`;
  return (
    <div className="mt-2 flex items-end gap-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[34px] w-[160px] shrink-0" aria-hidden>
        <path d={area} fill={color} fillOpacity="0.14" />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="2" fill={color} />)}
      </svg>
      <div className="min-w-0 flex-1">
        <p className="op-num text-[8.5px] font-semibold text-muted-foreground">
          {`${new Date(items[0].date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} → ${new Date(items[items.length - 1].date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`}
        </p>
        <p className="op-num mt-0.5 text-[8.5px] font-semibold text-muted-foreground">
          {`First ${pts[0].v}% · Latest ${pts[pts.length - 1].v}%`}
        </p>
      </div>
    </div>
  );
}

// ---------- ask dialog ----------
function AskDialog({ target, onClose, onSent }: { target: AskTarget | null; onClose: () => void; onSent: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  function reset() {
    setMessage("");
    setSendError(null);
    setSending(false);
  }

  async function submit() {
    if (!target || !message.trim() || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await api("/api/student/ask-result", { method: "POST", body: JSON.stringify({ assessmentId: target.assessmentId, message: message.trim() }) });
      void queryClient.invalidateQueries({ queryKey: ["chat"] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      toast({
        title: "Question sent",
        description: `Your question was sent to ${target.teacherName}.`,
      });
      reset();
      onSent();
    } catch (e) {
      setSendError(e instanceof Error ? e.message : "Could not send your question");
      setSending(false);
    }
  }

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => { if (!open) { reset(); onClose(); } }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ask about this result</DialogTitle>
          <DialogDescription>Straight to the subject teacher.</DialogDescription>
        </DialogHeader>

        {target && (
          <>
            <div className="rounded-2xl border border-border p-3.5" style={{ background: `color-mix(in srgb, ${target.color} 7%, var(--card))`, boxShadow: `inset 3px 0 0 ${target.color}` }}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="type-body-sm font-semibold">{target.subjectName} · {target.name}</p>
                  <p className="type-caption">{new Date(target.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
                </div>
                <p className="type-num font-data text-lg font-bold tabular-nums shrink-0" style={{ color: target.color }}>
                  {target.score}<span className="type-caption font-semibold" style={{ color: "var(--muted-foreground)" }}>/{target.max}</span>
                </p>
              </div>
              <p className="type-caption mt-2 italic">Auto-attached to your message · goes to {target.teacherName}</p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ask-message" className="type-body-sm font-semibold">Your question</label>
              <Textarea
                id="ask-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="e.g. I'd like to understand where I lost marks on question 3…"
                rows={4}
                disabled={sending}
                autoFocus
              />
              {sendError && <p className="type-caption font-semibold" style={{ color: "var(--danger)" }}>{sendError}</p>}
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => { reset(); onClose(); }} disabled={sending} className="animate-micro">Cancel</Button>
              <Button onClick={submit} disabled={!message.trim() || sending} className="animate-micro gap-1.5">
                {sending ? "Sending…" : (
                  <><MessageCircleQuestion className="h-4 w-4" strokeWidth={1.75} /> Send question</>
                )}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------- skeleton — shelf-shaped ----------
function SubjectsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-7 pb-6">
      <div className="flex items-end justify-between">
        <SkeletonBlock className="h-10 w-48 rounded-2xl" />
        <SkeletonBlock className="h-[62px] w-[62px] rounded-[1.5rem]" />
      </div>
      <div className="mt-4 flex gap-2">
        {[...Array(3)].map((_, i) => <SkeletonBlock key={i} className="h-7 w-24 rounded-full" />)}
      </div>
      <div className="mt-4 grid grid-cols-2 items-start gap-x-3 gap-y-7">
        {[...Array(8)].map((_, i) => (
          <SkeletonBlock key={i} className={cn("h-[9.6rem] rounded-[1.35rem]", i % 2 === 1 && "translate-y-6")} />
        ))}
      </div>
    </div>
  );
}
