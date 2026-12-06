"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  PenSquare, CheckCircle2, FileEdit, ExternalLink, CalendarDays, ClipboardCheck, Hourglass,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { useSchoolYear } from "@/lib/use-school-year";
import { SubjectIcon, SkeletonBlock, ErrorState, EmptyState } from "@/components/school/atoms";
import { cn } from "@/lib/utils";

/* ---------------- types ---------------- */
type AssessmentCard = {
  id: string; name: string; type: string; maxScore: number; date: string; status: string;
  subject: { id: string; name: string; color: string; icon: string };
  sectionLabel: string;
  teacher: { id: string; fullName: string; title: string } | null;
  completed: number;
  roster: number;
};
type ResultsData = { assessments: AssessmentCard[] };

const TYPE_META: Record<string, { label: string; color: string }> = {
  TEST: { label: "Test", color: "var(--info)" },
  EXAM: { label: "Exam", color: "var(--danger)" },
  ASSIGNMENT: { label: "Assignment", color: "#8b5cf6" },
  QUIZ: { label: "Quiz", color: "var(--gold-600)" },
  LAB: { label: "Lab", color: "var(--success)" },
  PROJECT: { label: "Project", color: "var(--chart-5)" },
};

const TABS = [
  { key: "REVIEW", label: "In review", icon: Hourglass, color: "var(--warning)", hint: "Teacher submitted these for publication — verify and release to students." },
  { key: "DRAFT", label: "Drafts", icon: FileEdit, color: "var(--muted-foreground)", hint: "Teachers are still entering marks. Nothing is visible to students yet." },
  { key: "PUBLISHED", label: "Published", icon: CheckCircle2, color: "var(--success)", hint: "Results already live — visible to students and parents instantly." },
] as const;

/* ================================================================== */
/* OPALINE PUBLICATIONS — violet accent world. op-card medallion rows. */
/* ================================================================== */
export function AdminResults() {
  const year = useSchoolYear();
  const nav = useNav();
  const [tab, setTab] = useState<"REVIEW" | "DRAFT" | "PUBLISHED">("REVIEW");

  const queries = {
    REVIEW: useQuery<ResultsData>({
      queryKey: ["admin-results", "REVIEW"],
      queryFn: () => api<ResultsData>("/api/admin/results?status=REVIEW"),
    }),
    DRAFT: useQuery<ResultsData>({
      queryKey: ["admin-results", "DRAFT"],
      queryFn: () => api<ResultsData>("/api/admin/results?status=DRAFT"),
    }),
    PUBLISHED: useQuery<ResultsData>({
      queryKey: ["admin-results", "PUBLISHED"],
      queryFn: () => api<ResultsData>("/api/admin/results?status=PUBLISHED"),
    }),
  };

  const counts = {
    REVIEW: queries.REVIEW.data?.assessments.length ?? 0,
    DRAFT: queries.DRAFT.data?.assessments.length ?? 0,
    PUBLISHED: queries.PUBLISHED.data?.assessments.length ?? 0,
  };
  const activeMeta = TABS.find((t) => t.key === tab)!;

  return (
    <div className="op-acc-violet pb-8">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 space-y-5">

        {/* ============ masthead — the ledger desk ============ */}
        <header className="op-card op-card-e2 op-wash p-5 op-rise">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <p className="op-rail-sub">
                The ledger · results pipeline · {year.yearId}
              </p>
              <h1 className="font-bricolage font-extrabold leading-[1.04] mt-1.5" style={{ fontSize: "clamp(1.8rem,5vw,2.3rem)" }}>
                <span className="op-text-grad">Publications</span>
              </h1>
              <p className="text-[12px] text-muted-foreground mt-1.5 max-w-xl">{activeMeta.hint}</p>
            </div>
            {/* drawer tallies — one chip per status */}
            <div className="flex flex-wrap gap-2">
              {TABS.map((t) => {
                const on = tab === t.key;
                return (
                  <button
                    key={t.key}
                    onClick={() => setTab(t.key)}
                    className={cn("op-chip flex-col gap-0! py-2 px-3.5 text-left", on ? "op-chip-on" : "op-chip-ghost")}
                    aria-pressed={on}
                  >
                    <p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.14em]">
                      <t.icon className="h-3 w-3" strokeWidth={2} />
                      {t.label}
                    </p>
                    <p className="op-num font-extrabold text-[1.55rem] leading-none mt-1">
                      {queries[t.key].isLoading ? "…" : counts[t.key]}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* ============ tabbed medallion ledger ============ */}
        <div className="op-rise-1">
          {TABS.map((t) => (
            <div key={t.key} className={tab === t.key ? "block" : "hidden"}>
              <ResultsList
                data={queries[t.key].data}
                isLoading={queries[t.key].isLoading}
                error={queries[t.key].error}
                refetch={queries[t.key].refetch}
                status={t.key}
                onOpen={(id) => nav.navigate("teacher-results", { assessmentId: id })}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------------- medallion ledger list ---------------- */
function ResultsList({ data, isLoading, error, refetch, status, onOpen }: {
  data: ResultsData | undefined; isLoading: boolean; error: unknown;
  refetch: () => void; status: "REVIEW" | "DRAFT" | "PUBLISHED"; onOpen: (id: string) => void;
}) {
  if (error) {
    return <div className="op-card p-4"><ErrorState message={error instanceof Error ? error.message : "Could not load results."} onRetry={refetch} /></div>;
  }
  if (isLoading) {
    return (
      <div className="op-card p-3 space-y-2">
        {[...Array(5)].map((_, i) => <SkeletonBlock key={i} className="h-20 rounded-2xl" />)}
      </div>
    );
  }
  const list = data?.assessments ?? [];
  if (list.length === 0) {
    return (
      <div className="op-card">
        <EmptyState
          icon={status === "REVIEW" ? ClipboardCheck : status === "DRAFT" ? PenSquare : CheckCircle2}
          title={
            status === "REVIEW" ? "Nothing waiting for review"
              : status === "DRAFT" ? "No drafts in progress"
                : "Nothing published yet"
          }
          hint={
            status === "REVIEW" ? "When teachers submit marks for checking, they land here for a final look."
              : status === "DRAFT" ? "Drafts appear while teachers are still entering marks."
                : "Published assessments build the permanent record students see."
          }
        />
      </div>
    );
  }
  return (
    <ol className="op-card overflow-hidden">
      {list.map((a, idx) => (
        <MedallionRow key={a.id} a={a} status={status} onOpen={onOpen} last={idx === list.length - 1} />
      ))}
    </ol>
  );
}

/* ---------------- one medallion ledger row ---------------- */
function MedallionRow({ a, status, onOpen, last }: { a: AssessmentCard; status: string; onOpen: (id: string) => void; last: boolean }) {
  const type = TYPE_META[a.type] ?? { label: a.type, color: "var(--muted-foreground)" };
  const pctv = a.roster > 0 ? Math.round((a.completed / a.roster) * 100) : 0;
  const complete = a.completed >= a.roster && a.roster > 0;
  // status ring colour
  const ringColor = status === "PUBLISHED" ? "var(--success)" : status === "REVIEW" ? "var(--warning)" : "var(--muted-foreground)";

  const r = 21;
  const c = 2 * Math.PI * r;
  return (
    <motion.li
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("relative flex items-center gap-4 px-4 sm:px-5 py-3.5")}
    >
      {!last && <div className="absolute left-4 right-4 bottom-0 op-divider" aria-hidden />}
      {/* the medallion — status ring around the subject icon */}
      <button
        onClick={() => onOpen(a.id)}
        className="relative shrink-0 flex h-[56px] w-[56px] items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)] rounded-full"
        aria-label={`${a.name} — ${pctv}% entered, open workspace`}
      >
        <svg width="56" height="56" viewBox="0 0 56 56" className="-rotate-90 absolute inset-0" aria-hidden>
          <circle cx="28" cy="28" r={r} fill="none" stroke="color-mix(in srgb, var(--muted-foreground) 16%, transparent)" strokeWidth="4" />
          <circle
            cx="28" cy="28" r={r} fill="none" stroke={ringColor} strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c - (pctv / 100) * c}
          />
        </svg>
        <span
          className="flex h-10 w-10 items-center justify-center rounded-full"
          style={{ background: `color-mix(in srgb, ${a.subject.color} 15%, var(--card))`, color: a.subject.color, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${a.subject.color} 32%, transparent)` }}
        >
          <SubjectIcon icon={a.subject.icon} className="h-[18px] w-[18px]" />
        </span>
      </button>

      {/* ledger line */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="font-bricolage text-[15px] font-bold truncate">{a.name}</p>
          <span className="op-chip shrink-0 py-0.5 px-2 text-[8.5px] font-bold uppercase tracking-[0.14em]" style={{ color: a.subject.color }}>
            {a.sectionLabel}
          </span>
        </div>
        <p className="text-[10.5px] text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="rounded-full px-1.5 py-0.5 font-semibold uppercase tracking-wider" style={{ background: `color-mix(in srgb, ${type.color} 11%, transparent)`, color: type.color }}>
            {type.label}
          </span>
          <span className="op-num">{a.maxScore} marks</span>
          <span className="flex items-center gap-1 op-num"><CalendarDays className="h-3 w-3" strokeWidth={1.75} /> {new Date(a.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
          {a.teacher && <span className="truncate">{a.teacher.fullName}</span>}
        </p>
        {/* completion bar */}
        <div className="mt-2 flex items-center gap-2.5">
          <span className="h-1.5 flex-1 rounded-full overflow-hidden min-w-16" style={{ background: "var(--surface-flat)" }} aria-hidden>
            <span
              className="block h-full rounded-full"
              style={{ width: `${pctv}%`, background: complete ? "var(--success)" : a.subject.color }}
            />
          </span>
          <span className="op-num text-[11px] font-bold shrink-0" style={{ color: complete ? "var(--success)" : "var(--acc-deep)" }}>
            {a.completed}/{a.roster}
          </span>
        </div>
      </div>

      {/* entry percentage + action */}
      <div className="flex flex-col items-end gap-2 shrink-0">
        <span className="op-num text-[18px] font-extrabold" style={{ color: complete ? "var(--success)" : "var(--muted-foreground)" }}>
          {pctv}<span className="text-[10px]">%</span>
        </span>
        {status === "REVIEW" ? (
          <button onClick={() => onOpen(a.id)} className="op-btn py-1.5 px-3.5 text-[12px]">
            <PenSquare className="h-3.5 w-3.5" strokeWidth={2} /> Review
          </button>
        ) : (
          <button onClick={() => onOpen(a.id)} className="op-btn op-btn-soft py-1.5 px-3.5 text-[12px]">
            <ExternalLink className="h-3.5 w-3.5" strokeWidth={2} /> Open
          </button>
        )}
      </div>
    </motion.li>
  );
}
