"use client";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ArrowLeft, BookMarked, BookUser, Check, ChevronRight, CircleDashed,
  Grid3x3, Loader2, Stamp, Users,
} from "lucide-react";
import { api } from "@/lib/store";
import { ErrorState, SubjectIcon } from "@/components/school/atoms";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

/* ---------- exact API payload shapes (verified against routes).
   Legacy gate fields (tests/assign counts, allSubmitted, allTestsSubmitted)
   are still sent by the backend but intentionally omitted here — the UI
   no longer gates on anything. ---------- */
type FinishClass = {
  assignmentId: string;
  sectionLabel: string;
  subject: { id: string; name: string; code: string; color: string; icon: string };
  finished: boolean;
  completedAt: string | null;
};
type FinishTerm = {
  termId: string;
  name: string;
  isCurrent: boolean;
  classes: FinishClass[];
};
type FinishData = {
  teacher: { fullName: string; subjectTaught: string };
  subject: { id: string; name: string; code: string; color: string; icon: string } | null;
  classes: { assignmentId: string; sectionLabel: string }[];
  terms: FinishTerm[];
};
type SectionResultsData = {
  section: { id: string; label: string; room: string | null; studentCount: number } | null;
  termId: string;
  subjects: {
    assignmentId: string;
    subject: { id: string; name: string; code: string; color: string; icon: string };
    teacher: string | null;
    classAverage: number | null;
    finished: boolean;
    finishedAt: string | null;
    finishedBy: string | null;
  }[];
};

const SPRING = { type: "spring", stiffness: 360, damping: 30 } as const;

/** the section API glues title + fullName, and fullName already carries the
 *  title — "Mr. Mr. Yonas Girma". Deduplicate for a clean board row. */
function prettyTeacher(t: string | null): string | null {
  if (!t) return t;
  const m = t.match(/^(Mr\.|Ms\.|Mrs\.|Sr\.|Dr\.|Prof\.)\s+\1\s+/i);
  return m ? t.slice(m[0].length) : t;
}

/* ============================================================
   ROOT — Finish Semester. Opens on a choice of two doors:
   MY SUBJECT (own results sign-off) · MY CLASS SUBJECTS
   (the homeroom class's every-subject submission board).
   ============================================================ */
export function TeacherFinish() {
  const [room, setRoom] = useState<"choice" | "mine" | "class">("choice");
  return (
    <div className="op-acc-violet relative mx-auto w-full max-w-xl px-4 pb-8 pt-7">
      <AnimatePresence mode="wait" initial={false}>
        {room === "choice" ? (
          <motion.div key="choice" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.22 }}>
            <Choice onPick={setRoom} />
          </motion.div>
        ) : room === "mine" ? (
          <motion.div key="mine" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={SPRING}>
            <MySubject onBack={() => setRoom("choice")} />
          </motion.div>
        ) : (
          <motion.div key="class" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={SPRING}>
            <MyClassSubjects onBack={() => setRoom("choice")} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ============================================================
   THE CHOICE — two big doors
   ============================================================ */
function Choice({ onPick }: { onPick: (room: "mine" | "class") => void }) {
  const reduce = useReducedMotion();
  return (
    <>
      <header className="op-rise px-1 pb-6">
        <p className="op-rail-sub">Seal the term</p>
        <h1 className="font-bricolage mt-1 text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02]">
          Finish<br />Semester
        </h1>
      </header>

      <div className="grid gap-3.5">
        <motion.button
          onClick={() => onPick("mine")}
          initial={reduce ? false : { opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05, ...SPRING }}
          whileTap={{ scale: 0.98 }}
          className="op-acc-violet op-bevel op-mesh op-sheen op-press-flat relative flex min-h-[168px] flex-col p-5 text-left"
          aria-label="My subject — submit my own semester results"
        >
          <Stamp aria-hidden className="pointer-events-none absolute -bottom-8 -right-6 h-40 w-40 opacity-[0.05]" strokeWidth={1.1} />
          <span className="op-gem-lg"><BookMarked className="h-7 w-7" strokeWidth={1.9} /></span>
          <span className="mt-auto flex items-end justify-between gap-3 pt-5">
            <span className="font-bricolage text-[24px] font-extrabold leading-none">My subject</span>
            <ChevronRight className="h-5 w-5 shrink-0 opacity-70" strokeWidth={2.25} />
          </span>
          <span className="mt-1.5 block text-[11px] font-semibold text-muted-foreground">Submit my results, semester by semester</span>
        </motion.button>

        <motion.button
          onClick={() => onPick("class")}
          initial={reduce ? false : { opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.11, ...SPRING }}
          whileTap={{ scale: 0.98 }}
          className="op-acc-teal op-bevel op-mesh op-sheen op-press-flat relative flex min-h-[168px] flex-col p-5 text-left"
          aria-label="My class subjects — the homeroom class submission board"
        >
          <Grid3x3 aria-hidden className="pointer-events-none absolute -bottom-8 -right-6 h-40 w-40 opacity-[0.05]" strokeWidth={1.1} />
          <span className="op-gem-lg"><Grid3x3 className="h-7 w-7" strokeWidth={1.9} /></span>
          <span className="mt-auto flex items-end justify-between gap-3 pt-5">
            <span className="font-bricolage text-[24px] font-extrabold leading-none">My class subjects</span>
            <ChevronRight className="h-5 w-5 shrink-0 opacity-70" strokeWidth={2.25} />
          </span>
          <span className="mt-1.5 block text-[11px] font-semibold text-muted-foreground">My homeroom class · every subject&apos;s status</span>
        </motion.button>
      </div>
    </>
  );
}

/* ============================================================
   MY SUBJECT — one row per grade/section, always submittable.
   Semester chips on top (auto-selecting the current term); under
   them exactly one minimal row per class: the grade label + a
   gold Submit key. Once submitted, the row shows a compact green
   status + date + a quiet Reopen undo (and can be resubmitted
   immediately after). Nothing is ever locked — there is no gate,
   no disabled state and no time restriction; duplicate submits
   are absorbed by the backend's idempotent upsert.
   ============================================================ */
function MySubject({ onBack }: { onBack: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isLoading, error, refetch } = useQuery<FinishData>({
    queryKey: ["teacher-semester-finish"],
    queryFn: () => api<FinishData>("/api/teacher/semester-finish"),
  });
  const [pickedTermId, setPickedTermId] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: (v: { termId: string; assignmentId: string }) =>
      api<{ termName: string; sectionLabel: string | null; subjectName: string | null; submittedCount: number }>(
        "/api/teacher/semester-finish",
        { method: "POST", body: JSON.stringify(v) },
      ),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ["teacher-semester-finish"] });
      qc.invalidateQueries({ queryKey: ["teacher-section-results"] });
      qc.invalidateQueries({ queryKey: ["teacher-home-section-results"] });
      toast({
        title: `${d.termName} result submitted ✓`,
        description: d.sectionLabel
          ? `${d.sectionLabel}${d.subjectName ? ` ${d.subjectName}` : ""} is sealed.`
          : undefined,
      });
    },
    onError: (e: Error) => toast({ title: "Cannot submit yet", description: e.message, variant: "destructive" }),
  });

  const reopen = useMutation({
    mutationFn: (v: { termId: string; assignmentId: string }) =>
      api<{ termName: string; sectionLabel: string | null; subjectName: string | null }>(
        `/api/teacher/semester-finish?termId=${encodeURIComponent(v.termId)}&assignmentId=${encodeURIComponent(v.assignmentId)}`,
        { method: "DELETE" },
      ),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ["teacher-semester-finish"] });
      qc.invalidateQueries({ queryKey: ["teacher-section-results"] });
      toast({
        title: "Reopened",
        description: d.sectionLabel
          ? `${d.sectionLabel}${d.subjectName ? ` ${d.subjectName}` : ""} · ${d.termName} can be submitted again.`
          : `${d.termName} result can be submitted again.`,
        action: <ToastAction altText="Close">OK</ToastAction>,
      });
    },
    onError: (e: Error) => toast({ title: "Could not reopen", description: e.message, variant: "destructive" }),
  });

  if (isLoading) return <div className="op-card p-6 text-center text-[12px] text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin inline" /> Loading your subject…</div>;
  if (error) return <div className="p-2"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data || data.terms.length === 0 || !data.subject) {
    return (
      <ScreenShell onBack={onBack} overline="My subject" title="Nothing to finish">
        <div className="op-card op-rise-2 p-2">
          <p className="p-4 text-center text-[13px] text-muted-foreground">No classes are assigned to you this year.</p>
        </div>
      </ScreenShell>
    );
  }

  const currentTermId = data.terms.find((t) => t.isCurrent)?.termId ?? data.terms[0].termId;
  const activeTermId = pickedTermId ?? currentTermId;
  const activeTerm = data.terms.find((t) => t.termId === activeTermId) ?? data.terms[0];
  const doneCount = activeTerm.classes.filter((c) => c.finished).length;

  return (
    <ScreenShell onBack={onBack} overline="My subject" title={data.subject.name}>
      {/* ============ semester chips + quiet per-term counter ============ */}
      <div className="op-rise-1 flex items-center gap-1.5 px-1 pb-3" role="tablist" aria-label="Choose semester">
        {data.terms.map((t) => {
          const active = t.termId === activeTermId;
          return (
            <button
              key={t.termId}
              role="tab"
              aria-selected={active}
              onClick={() => setPickedTermId(t.termId)}
              className={cn("op-chip op-press text-[11.5px] font-bold", active ? "op-chip-on" : "op-chip-ghost")}
            >
              {t.name}
            </button>
          );
        })}
        <span className="op-num ml-auto shrink-0 text-[10px] font-semibold text-muted-foreground">
          {doneCount}/{activeTerm.classes.length} submitted
        </span>
      </div>

      {/* ============ one minimal row per grade/section ============ */}
      <div className="space-y-2">
        {activeTerm.classes.map((c, i) => (
          <FinishRow
            key={c.assignmentId}
            cls={c}
            termName={activeTerm.name}
            index={i}
            pending={
              (submit.isPending && submit.variables?.assignmentId === c.assignmentId)
              || (reopen.isPending && reopen.variables?.assignmentId === c.assignmentId)
            }
            onSubmit={() => submit.mutate({ termId: activeTerm.termId, assignmentId: c.assignmentId })}
            onReopen={() => reopen.mutate({ termId: activeTerm.termId, assignmentId: c.assignmentId })}
          />
        ))}
      </div>
    </ScreenShell>
  );
}

/* ============ one class row — the grade label + a gold Submit
     key, or the submitted state with a quiet Reopen undo ============ */
function FinishRow({ cls, termName, index, pending, onSubmit, onReopen }: {
  cls: FinishClass;
  termName: string;
  index: number;
  pending: boolean;
  onSubmit: () => void;
  onReopen: () => void;
}) {
  const reduce = useReducedMotion();
  const when = cls.completedAt
    ? new Date(cls.completedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
    : null;

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.03 + index * 0.045, ...SPRING }}
      className="op-card op-wash relative flex min-h-[56px] items-center gap-3 overflow-hidden py-2.5 pl-4 pr-2.5"
      style={cls.finished ? {
        borderColor: "color-mix(in srgb, var(--success) 30%, transparent)",
        background: "color-mix(in srgb, var(--success) 5%, var(--card))",
      } : undefined}
      aria-label={`${cls.sectionLabel} ${cls.subject.name}: ${cls.finished ? "submitted" : "not submitted"}`}
    >
      <span className="min-w-0 flex-1 truncate text-[15px] font-extrabold leading-tight">
        {cls.sectionLabel}
      </span>

      {cls.finished ? (
        <>
          {/* submitted — compact green status + date */}
          <span
            className="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5"
            style={{
              color: "var(--success)",
              background: "color-mix(in srgb, var(--success) 14%, transparent)",
              border: "1px solid color-mix(in srgb, var(--success) 45%, transparent)",
            }}
          >
            {pending
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.6} />
              : <Check className="h-3.5 w-3.5" strokeWidth={3} />}
            <span className="text-[10.5px] font-extrabold tracking-[0.06em]">Submitted</span>
            {when && <span className="op-num text-[10px] font-semibold opacity-80">{when}</span>}
          </span>
          {/* quiet undo — not a lock; resubmit is available immediately after */}
          <button
            type="button"
            onClick={onReopen}
            disabled={pending}
            className="shrink-0 px-1.5 py-2 text-[10.5px] font-semibold text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50"
            aria-label={`Reopen ${termName} result for ${cls.sectionLabel} ${cls.subject.name}`}
          >
            Reopen
          </button>
        </>
      ) : (
        /* not submitted — Submit is ALWAYS available, never gated */
        <button
          type="button"
          onClick={onSubmit}
          disabled={pending}
          className="op-acc-gold op-bevel op-press-flat flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-5"
          aria-label={`Submit ${termName} result for ${cls.sectionLabel} ${cls.subject.name}`}
        >
          {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span className="font-bricolage text-[13px] font-extrabold leading-none">Submit</span>
        </button>
      )}
    </motion.div>
  );
}

/* ============================================================
   MY CLASS SUBJECTS — every subject the homeroom class takes,
   each showing SUBMITTED / NOT SUBMITTED — connected live to
   each subject teacher's own sign-off.
   ============================================================ */
function MyClassSubjects({ onBack }: { onBack: () => void }) {
  const { data, isLoading, error, refetch } = useQuery<FinishData>({
    queryKey: ["teacher-semester-finish"],
    queryFn: () => api<FinishData>("/api/teacher/semester-finish"),
  });
  const currentTermId = data?.terms.find((t) => t.isCurrent)?.termId
    ?? data?.terms[0]?.termId ?? null;
  const [termId, setTermId] = useState<string | null>(null);
  const activeTermId = termId ?? currentTermId;

  const { data: board, isLoading: boardLoading, error: boardError, refetch: boardRefetch } = useQuery<SectionResultsData>({
    queryKey: ["teacher-section-results", activeTermId],
    queryFn: () => api<SectionResultsData>(`/api/teacher/section-results${activeTermId ? `?termId=${encodeURIComponent(activeTermId)}` : ""}`),
    enabled: activeTermId != null,
  });

  const submittedCount = useMemo(
    () => (board?.subjects ?? []).filter((s) => s.finished).length,
    [board],
  );

  const shellTitle = board?.section ? board.section.label : "My class";
  return (
    <ScreenShell onBack={onBack} overline="My class subjects" title={shellTitle}>
      {/* ============ semester tabs ============ */}
      {data && data.terms.length > 1 && (
        <div className="op-rise-1 flex gap-1.5 px-1 pb-3" role="tablist" aria-label="Choose semester">
          {data.terms.map((t) => {
            const active = t.termId === activeTermId;
            return (
              <button
                key={t.termId}
                role="tab"
                aria-selected={active}
                onClick={() => setTermId(t.termId)}
                className={cn("op-chip op-press text-[11.5px] font-bold", active ? "op-chip-on" : "op-chip-ghost")}
              >
                {t.name}
              </button>
            );
          })}
        </div>
      )}

      {isLoading || boardLoading ? (
        <div className="op-card p-6 text-center text-[12px] text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin inline" /> Opening the class board…
        </div>
      ) : error ? (
        <div className="p-2"><ErrorState message={error.message} onRetry={refetch} /></div>
      ) : boardError ? (
        <div className="p-2"><ErrorState message={boardError.message} onRetry={boardRefetch} /></div>
      ) : !board?.section ? (
        <div className="op-card op-rise-2 p-2">
          <p className="flex items-center gap-3 p-4 text-[13px] text-muted-foreground">
            <BookUser className="h-5 w-5 shrink-0" strokeWidth={2} />
            You are not a homeroom teacher this year — the class subjects board belongs to class teachers.
          </p>
        </div>
      ) : (
        <>
          {/* ============ headline: how many submitted ============ */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05, ...SPRING }}
            className="op-card op-wash p-4"
            aria-label="Submission progress"
          >
            <div className="flex items-center gap-4">
              <span className="op-gem shrink-0"><Users className="h-[18px] w-[18px]" strokeWidth={2.1} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold leading-tight">
                  {submittedCount} of {board.subjects.length} subjects submitted
                </p>
                <p className="op-num mt-0.5 text-[10px] font-semibold text-muted-foreground">
                  {board.section.label} · {data?.terms.find((t) => t.termId === activeTermId)?.name}
                </p>
              </div>
              {/* progress bar */}
              <div className="h-2 w-24 shrink-0 overflow-hidden rounded-full" aria-hidden style={{ background: "var(--acc-soft)" }}>
                <motion.div className="h-full rounded-full" style={{ background: "var(--acc)" }}
                  initial={{ width: 0 }}
                  animate={{ width: board.subjects.length ? `${(submittedCount / board.subjects.length) * 100}%` : 0 }}
                  transition={{ delay: 0.2, ...SPRING }} />
              </div>
            </div>
          </motion.section>

          {/* ============ the board — one row per subject ============ */}
          <section className="mt-3.5 space-y-2.5" aria-label="Class subjects submission board">
            {board.subjects.map((s, i) => (
              <SubjectBoardRow key={s.assignmentId} subject={s.subject} teacher={s.teacher} finished={s.finished} finishedAt={s.finishedAt} finishedBy={s.finishedBy} index={i} />
            ))}
          </section>
        </>
      )}
    </ScreenShell>
  );
}

/* ============ one subject on the board — the status is the hero ============ */
function SubjectBoardRow({ subject, teacher, finished, finishedAt, finishedBy, index }: {
  subject: { id: string; name: string; code: string; color: string; icon: string };
  teacher: string | null;
  finished: boolean;
  finishedAt: string | null;
  finishedBy: string | null;
  index: number;
}) {
  const reduce = useReducedMotion();
  const when = finishedAt ? new Date(finishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : null;
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.06 + index * 0.045, ...SPRING }}
      className="op-card op-wash relative flex items-center gap-3.5 overflow-hidden p-4"
      style={finished ? {
        borderColor: "color-mix(in srgb, var(--success) 38%, transparent)",
        background: "color-mix(in srgb, var(--success) 7%, var(--card))",
      } : undefined}
      aria-label={`${subject.name}: ${finished ? "submitted" : "not submitted"}`}
    >
      {/* subject color edge */}
      <span aria-hidden className="pointer-events-none absolute inset-y-2 left-0 w-[3px] rounded-full" style={{ background: subject.color }} />
      <span className="op-gem shrink-0" style={{ "--acc": subject.color, "--acc-2": subject.color, "--acc-deep": subject.color } as React.CSSProperties}>
        <SubjectIcon icon={subject.icon} className="h-[19px] w-[19px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-extrabold leading-tight">{subject.name}</span>
        <span className="op-num mt-0.5 block truncate text-[10px] font-semibold text-muted-foreground">
          {teacher ? prettyTeacher(teacher) : "—"}
          {finished && when ? ` · ${when}` : ""}
        </span>
      </span>
      {/* THE status — big, unmissable, designed */}
      {finished ? (
        <motion.span
          initial={reduce ? false : { scale: 0.7 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 18 }}
          className="flex shrink-0 items-center gap-1.5 rounded-[0.9rem] px-3 py-2"
          style={{ color: "var(--success)", background: "color-mix(in srgb, var(--success) 15%, transparent)", border: "1px solid color-mix(in srgb, var(--success) 45%, transparent)", boxShadow: "0 2px 10px color-mix(in srgb, var(--success) 22%, transparent)" }}
        >
          <Check className="h-4 w-4" strokeWidth={3} />
          <span className="text-[11px] font-extrabold tracking-[0.08em]">SUBMITTED</span>
        </motion.span>
      ) : (
        <motion.span
          initial={reduce ? false : { scale: 0.7 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 18 }}
          className="flex shrink-0 items-center gap-1.5 rounded-[0.9rem] px-3 py-2"
          style={{ color: "var(--warning)", background: "var(--warning-soft)", border: "1px solid color-mix(in srgb, var(--warning) 40%, transparent)" }}
        >
          <CircleDashed className="h-4 w-4" strokeWidth={2.6} />
          <span className="text-[11px] font-extrabold tracking-[0.08em]">NOT SUBMITTED</span>
        </motion.span>
      )}
    </motion.div>
  );
}

/* ============ shared screen shell (back button + masthead) ============ */
function ScreenShell({ onBack, overline, title, children }: {
  onBack: () => void; overline: string; title: string; children: React.ReactNode;
}) {
  return (
    <>
      <header className="op-rise relative px-1 pb-5">
        <div className="op-rail">
          <div className="min-w-0">
            <p className="op-rail-sub">{overline}</p>
            <h1 className="font-bricolage mt-1 truncate text-[clamp(1.7rem,6.8vw,2.2rem)] font-extrabold leading-[1.04]">{title}</h1>
          </div>
          <button
            onClick={onBack}
            className="op-chip-ghost op-chip grid shrink-0 place-items-center"
            style={{ width: 36, height: 36, padding: 0 }}
            aria-label="Back to finish semester"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button>
        </div>
      </header>
      {children}
    </>
  );
}
