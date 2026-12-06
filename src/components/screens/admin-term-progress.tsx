"use client";
import { useMemo } from "react";
import type { CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { Check, CalendarRange, ListChecks, Loader2 } from "lucide-react";
import { api } from "@/lib/store";
import { ErrorState, SkeletonBlock, SubjectIcon } from "@/components/school/atoms";

/* ==================================================================
   U3G · SEMESTER PROGRESS — the director's finish checklist (teal).
   Every class+subject as a scannable grid of colored ticks grouped
   by grade and section, with a per-section "N/8 done" chip that
   flips to a green READY state when every subject is finished.
   ================================================================== */

type ProgressAssignment = {
  assignmentId: string;
  sectionId: string;
  sectionLabel: string;
  gradeLevel: number;
  subject: { id: string; name: string; code: string; color: string; icon: string };
  teacher: string | null;
  teacherId: string | null;
  finished: boolean;
  finishedAt: string | null;
  hasPublishedResults: boolean;
};
type ProgressData = { termId: string; assignments: ProgressAssignment[] };

const tint = (color: string, pct: number, base: string) => `color-mix(in srgb, ${color} ${pct}%, ${base})`;
const ink = (color: string, pct = 72) => tint(color, pct, "var(--foreground)");
const shortCode = (code: string) => code.split("-")[0] ?? code;
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

const CORAL = "#f43f5e";

type GradeGroup = { grade: number; sections: { label: string; items: ProgressAssignment[] }[] };

export function AdminTermProgress() {
  const reduce = useReducedMotion();
  const { data, isLoading, error, refetch } = useQuery<ProgressData>({
    queryKey: ["admin-term-progress"],
    queryFn: () => api<ProgressData>("/api/admin/term-completion"),
  });

  const grades = useMemo<GradeGroup[]>(() => {
    const byGrade = new Map<number, Map<string, { label: string; items: ProgressAssignment[] }>>();
    for (const a of data?.assignments ?? []) {
      let sections = byGrade.get(a.gradeLevel);
      if (!sections) {
        sections = new Map();
        byGrade.set(a.gradeLevel, sections);
      }
      let sec = sections.get(a.sectionId);
      if (!sec) {
        sec = { label: a.sectionLabel, items: [] };
        sections.set(a.sectionId, sec);
      }
      sec.items.push(a);
    }
    return [...byGrade.entries()]
      .sort((x, y) => x[0] - y[0])
      .map(([grade, sections]) => ({
        grade,
        sections: [...sections.values()].sort((x, y) => x.label.localeCompare(y.label)),
      }));
  }, [data]);

  if (isLoading) return <ProgressSkeleton />;
  if (error) {
    return (
      <div className="op-acc-teal mx-auto w-full max-w-xl px-4 pb-6 pt-7">
        <ErrorState message={error instanceof Error ? error.message : "The semester checklist could not be reached."} onRetry={refetch} />
      </div>
    );
  }

  const assignments = data?.assignments ?? [];
  const termId = data?.termId ?? "";
  const total = assignments.length;
  const done = assignments.filter((a) => a.finished).length;
  const sectionsAll = grades.flatMap((g) => g.sections);
  const readyCount = sectionsAll.filter((s) => s.items.length > 0 && s.items.every((a) => a.finished)).length;
  const pct = total > 0 ? (done / total) * 100 : 0;

  /* ---------- empty state ---------- */
  if (total === 0) {
    return (
      <div className="op-acc-teal mx-auto w-full max-w-xl px-4 pb-6 pt-7">
        <motion.section
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 26 }}
          className="op-card op-wash p-4"
        >
          <div className="flex flex-col items-center gap-3.5 py-10 text-center">
            <span className="op-gem op-pop">
              <ListChecks className="h-[18px] w-[18px]" strokeWidth={2.1} />
            </span>
            <p className="text-[13.5px] font-semibold text-muted-foreground">
              Nothing to check yet — class-subject assignments appear once timetables are set.
            </p>
          </div>
        </motion.section>
      </div>
    );
  }

  return (
    <div className="op-acc-teal relative mx-auto w-full max-w-xl px-4 pb-6 pt-7">
      {/* ============ cover — the term at a glance ============ */}
      <motion.header
        initial={reduce ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 340, damping: 26 }}
        className="op-card op-wash op-card-e2 p-5"
      >
        <div className="flex items-center gap-4">
          <span className="op-gem">
            <ListChecks className="h-[18px] w-[18px]" strokeWidth={2.1} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="op-rail-sub">Semester progress</p>
            <h1 className="font-bricolage truncate text-[20px] font-extrabold leading-tight">Finish checklist</h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {/* term spot — one real term for now, options land with the API */}
              <span className="op-chip text-[10.5px]" title="Current semester">
                <CalendarRange className="h-3 w-3" strokeWidth={2.25} />
                {termId}
              </span>
              <span className="op-chip text-[10.5px]" title="Sections with every subject finished">
                {readyCount}/{sectionsAll.length} ready
              </span>
            </div>
          </div>
          <div className="shrink-0 text-center" aria-label={`${done} of ${total} assignments finished`}>
            <p className="op-num text-[26px] font-extrabold leading-none" style={{ color: "var(--acc-deep)" }}>
              {done}
              <span className="text-[15px] font-bold text-muted-foreground">/{total}</span>
            </p>
            <p className="mt-1 text-[8.5px] font-bold uppercase tracking-[0.16em] text-muted-foreground">finished</p>
          </div>
        </div>
        {/* the term's progress bar */}
        <div className="mt-4 h-1.5 overflow-hidden rounded-full" style={{ background: "var(--acc-soft)" }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${Math.round(pct)}% of the term finished`}>
          <motion.div
            className="h-full rounded-full"
            style={{ background: "var(--acc)" }}
            initial={reduce ? false : { width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={{ type: "spring", stiffness: 90, damping: 20 }}
          />
        </div>
      </motion.header>

      {/* ============ legend ============ */}
      <div className="op-rise-1 mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-1">
        <span className="flex items-center gap-1.5">
          <span className="grid h-4 w-4 place-items-center rounded-full" style={{ background: "#047857" }} aria-hidden>
            <Check className="h-2.5 w-2.5 text-white" strokeWidth={3.5} />
          </span>
          <span className="text-[10px] font-semibold text-muted-foreground">finished</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: CORAL }} aria-hidden />
          <span className="text-[10px] font-semibold text-muted-foreground">still open</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-dashed" style={{ borderColor: "var(--muted-foreground)" }} aria-hidden />
          <span className="text-[10px] font-semibold text-muted-foreground">no results yet</span>
        </span>
      </div>

      {/* ============ grades → sections → ticks ============ */}
      {grades.map((g, gi) => {
        const gradeTotal = g.sections.reduce((n, s) => n + s.items.length, 0);
        const gradeDone = g.sections.reduce((n, s) => n + s.items.filter((a) => a.finished).length, 0);
        return (
          <section key={g.grade} className={`mt-5 ${gi === 0 ? "op-rise-2" : "op-rise"}`} aria-label={`Grade ${g.grade}`}>
            <div className="op-rail px-1">
              <p className="op-rail-sub">Grade {g.grade}</p>
              <p className="op-num text-[10.5px] font-semibold text-muted-foreground">
                {gradeDone}/{gradeTotal} · {g.sections.length} {g.sections.length === 1 ? "class" : "classes"}
              </p>
            </div>
            <div className="mt-2.5 space-y-3">
              {g.sections.map((sec, si) => (
                <SectionCard key={sec.label} label={sec.label} items={sec.items} index={si} reduce={reduce} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/* ============ one section — summary chip + tick grid ============ */
function SectionCard({
  label, items, index, reduce,
}: { label: string; items: ProgressAssignment[]; index: number; reduce: boolean | null }) {
  const done = items.filter((a) => a.finished).length;
  const ready = items.length > 0 && done === items.length;
  const short = label.replace("Grade ", "");
  const chipStyle: CSSProperties = ready
    ? { background: "#047857", color: "#fff" }
    : { background: tint(CORAL, 11, "transparent"), color: ink(CORAL), border: `1px solid ${tint(CORAL, 24, "transparent")}` };

  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.05, 0.25), type: "spring", stiffness: 340, damping: 28 }}
      className="op-card p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bricolage text-[15px] font-extrabold leading-none">{short}</h3>
        <span className="rounded-full px-2.5 py-1 text-[10px] font-bold" style={chipStyle} aria-label={`${done} of ${items.length} subjects finished${ready ? " — section ready" : ""}`}>
          {done}/{items.length} {ready ? "· READY" : "done"}
        </span>
      </div>
      <div className="mt-2.5 grid grid-cols-4 gap-1.5">
        {items.map((a) => (
          <SubjectTick key={a.assignmentId} a={a} />
        ))}
      </div>
    </motion.section>
  );
}

/* ============ one class+subject tick ============ */
function SubjectTick({ a }: { a: ProgressAssignment }) {
  const c = a.subject.color;
  const state = a.finished
    ? `finished${a.finishedAt ? ` ${fmtDay(a.finishedAt)}` : ""}`
    : a.hasPublishedResults
      ? "still open — results entered"
      : "no results yet";
  const tip = `${a.subject.name} · ${a.teacher ?? "Unassigned"} · ${state}`;
  return (
    <div
      className="flex h-11 items-center gap-1.5 rounded-xl px-2"
      title={tip}
      aria-label={`${a.subject.name}: ${state}`}
      style={{ background: tint(c, 9, "transparent"), border: `1px solid ${tint(c, 22, "transparent")}` }}
    >
      <SubjectIcon icon={a.subject.icon} className="h-4 w-4 shrink-0" style={{ color: c }} />
      <span className="op-num truncate text-[10px] font-bold" style={{ color: ink(c, 80) }}>
        {shortCode(a.subject.code)}
      </span>
      <span className="ml-auto shrink-0">
        {a.finished ? (
          <span
            className="grid h-[18px] w-[18px] place-items-center rounded-full"
            style={{ background: "#047857" }}
          >
            <Check className="h-3 w-3 text-white" strokeWidth={3.5} />
          </span>
        ) : a.hasPublishedResults ? (
          <span className="block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: CORAL }} />
        ) : (
          <span className="block h-2.5 w-2.5 rounded-full border-2 border-dashed" style={{ borderColor: "var(--muted-foreground)" }} />
        )}
      </span>
    </div>
  );
}

/* ============ skeleton ============ */
function ProgressSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-6 pt-7" aria-busy="true" aria-label="Opening the semester checklist">
      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Opening the semester checklist…
      </div>
      <SkeletonBlock className="mt-4 h-28 rounded-[1.5rem]" />
      <SkeletonBlock className="mt-4 h-2 rounded-full" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="mt-4">
          <SkeletonBlock className="h-3 w-24 rounded-full" />
          <SkeletonBlock className="mt-2.5 h-28 rounded-[1.5rem]" />
        </div>
      ))}
    </div>
  );
}
