"use client";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  CalendarClock, Loader2, Plus, Trash2, X, Check, AlertTriangle, DoorOpen, Wand2, Save, Minus,
} from "lucide-react";
import { api } from "@/lib/store";
import { SubjectIcon } from "@/components/school/atoms";
import { TimetableBrowser, fmt } from "@/components/school/timetable-browser";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Directory = { yearId: string; grades: { id: string; level: number; sections: { id: string; name: string; slots: number; students: number; subjects: number }[] }[] };
type Lesson = {
  slotId: string; dayOfWeek: number; startMinutes: number; endMinutes: number; room: string;
  subject: { id: string; name: string; color: string; icon: string };
  teacher: { id: string; fullName: string; title: string } | null;
};
type ManagerData = {
  section: { id: string; label: string };
  lessons: Lesson[];
  assignments: { id: string; subject: { id: string; name: string; color: string; icon: string }; teacher: { fullName: string; title: string } | null }[];
};

const DAYS = [
  { n: 1, label: "Mon" }, { n: 2, label: "Tue" }, { n: 3, label: "Wed" }, { n: 4, label: "Thu" }, { n: 5, label: "Fri" },
];

/** Standard period grid — one tap fills a whole day. */
const STANDARD_PERIODS = [
  { start: 450, end: 500 }, // 07:30 – 08:20
  { start: 505, end: 555 },
  { start: 560, end: 610 },
  { start: 655, end: 705 }, // after break
  { start: 710, end: 760 },
  { start: 850, end: 900 }, // after lunch
  { start: 905, end: 955 },
];

/* ---------- time helpers (the school day is 6:00–18:00, 30-min steps) ---------- */
const MIN_T = 6 * 60;
const MAX_T = 18 * 60;
const STEP = 30;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const defaultDay = () => {
  const d = new Date().getDay();
  return d >= 1 && d <= 5 ? d : 1;
};

/** A tappable hole in a day: the free window + the time the editor opens with. */
type Ghost = { key: string; from: number; to: number; start: number; end: number };
function ghostGaps(lessons: Lesson[]): Ghost[] {
  const ls = [...lessons].sort((a, b) => a.startMinutes - b.startMinutes);
  if (ls.length === 0) return [];
  const out: Ghost[] = [];
  let prev = ls[0].endMinutes;
  for (let i = 1; i < ls.length; i++) {
    const from = prev;
    const to = ls[i].startMinutes;
    if (to - from >= STEP) out.push({ key: `g${from}-${i}`, from, to, start: from, end: Math.min(from + 50, to) });
    prev = ls[i].endMinutes;
  }
  if (MAX_T - prev >= STEP) out.push({ key: `g${prev}-end`, from: prev, to: MAX_T, start: prev, end: Math.min(prev + 50, MAX_T) });
  return out;
}

/* ================================================================== */
/* OPALINE TIMETABLE BUILDER — teal accent world.                      */
/* Tap a colored tile to edit · tap a dashed ghost tile to add.        */
/* ================================================================== */
export function AdminTimetable() {
  const [gradeLevel, setGradeLevel] = useState<number | null>(null);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ lesson: Lesson } | null>(null); // edit existing slot
  const [creating, setCreating] = useState(false);
  const [prefill, setPrefill] = useState<{ day: number; start: number; end: number } | null>(null); // seeded by a ghost tap
  const [confirmId, setConfirmId] = useState<string | null>(null); // inline delete confirm (no dialog)
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data: dir } = useQuery<Directory>({
    queryKey: ["timetable-dir"],
    queryFn: () => api<Directory>("/api/timetable"),
  });

  const grade = dir?.grades.find((g) => g.level === gradeLevel);
  const { data: mgr, isFetching } = useQuery<ManagerData>({
    queryKey: ["timetable-mgr", sectionId],
    queryFn: () => api<ManagerData>(`/api/admin/timetable?section=${encodeURIComponent(sectionId ?? "")}`),
    enabled: !!sectionId,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["timetable-mgr", sectionId] });
    qc.invalidateQueries({ queryKey: ["timetable-dir"] });
    qc.invalidateQueries({ queryKey: ["timetable-lookup"] });
    qc.invalidateQueries({ queryKey: ["timetable"] });
  };

  const del = useMutation({
    mutationFn: (id: string) => api(`/api/admin/timetable?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: () => { invalidate(); toast({ title: "Lesson removed" }); },
    onError: (e: Error) => toast({ title: "Cannot remove", description: e.message, variant: "destructive" }),
  });

  const weekByDay = useMemo(() => {
    const map: Record<number, Lesson[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    for (const l of mgr?.lessons ?? []) (map[l.dayOfWeek] ??= []).push(l);
    for (const d of Object.keys(map)) map[+d].sort((a, b) => a.startMinutes - b.startMinutes);
    return map;
  }, [mgr]);

  const openEdit = (l: Lesson) => { setCreating(false); setPrefill(null); setConfirmId(null); setEditing({ lesson: l }); };
  const openGhost = (day: number, start: number, end: number) => {
    setEditing(null); setConfirmId(null);
    setPrefill({ day, start, end });
    setCreating(true);
  };

  return (
    <div className="op-acc-teal pb-6">
      <div className="mx-auto max-w-xl px-4 py-6 space-y-4">

        {/* ============ header ============ */}
        <header className="op-card op-card-e2 op-wash p-5 text-center op-rise">
          <span className="mx-auto op-gem">
            <CalendarClock className="h-5 w-5" strokeWidth={2} />
          </span>
          <p className="op-rail-sub mt-3">Director&apos;s desk · {dir?.yearId}</p>
          <h1 className="font-bricolage font-extrabold mt-1" style={{ fontSize: "clamp(1.6rem,5vw,2.1rem)" }}>
            Timetable <span className="op-text-grad">Builder</span>
          </h1>
          <p className="text-[11px] text-muted-foreground mt-1.5">Pick a class, then tap any tile — filled or free — to shape its week</p>
        </header>

        {/* ============ grade + section pickers — op-chip pills ============ */}
        <div className="op-card p-4 space-y-3 op-rise-1">
          <div className="flex flex-wrap justify-center gap-2">
            {dir?.grades.map((g) => {
              const active = g.level === gradeLevel;
              return (
                <button
                  key={g.id}
                  onClick={() => { setGradeLevel(g.level); setSectionId(null); setConfirmId(null); }}
                  className={cn("op-chip min-h-[44px] px-4 text-[13px] font-bold", active ? "op-chip-on" : "op-chip-ghost")}
                  aria-pressed={active}
                >
                  Grade {g.level}
                </button>
              );
            })}
          </div>
          {grade && (
            <div className="flex flex-wrap justify-center gap-2">
              {grade.sections.map((s) => {
                const active = s.id === sectionId;
                return (
                  <button
                    key={s.id}
                    onClick={() => { setSectionId(s.id); setEditing(null); setCreating(false); setPrefill(null); setConfirmId(null); }}
                    className={cn("op-chip min-h-[44px] px-4 text-[13px] font-bold", active ? "op-chip-on" : "op-chip-ghost")}
                    aria-pressed={active}
                  >
                    {grade.level}{s.name}
                    <span className={cn("op-num text-[9px] font-bold", active ? "text-white/80" : "text-muted-foreground")}>{s.slots}p</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {sectionId && (
          isFetching ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" style={{ color: "var(--acc-deep)" }} /></div>
          ) : mgr ? (
            <>
              {/* section header row */}
              <div className="flex items-center justify-between gap-2 px-1 op-rise-2">
                <div className="min-w-0">
                  <p className="font-bricolage font-extrabold text-[16px] truncate">{mgr.section.label}</p>
                  <p className="op-num text-[11px] text-muted-foreground">{mgr.lessons.length} lessons · {mgr.assignments.length} subjects</p>
                </div>
                <button
                  onClick={() => { setPrefill(null); setCreating(true); setEditing(null); }}
                  disabled={mgr.assignments.length === 0}
                  className="op-btn py-2.5 px-4 gap-1.5 text-[12px] disabled:opacity-50 shrink-0"
                >
                  <Plus className="h-4 w-4" /> Add lesson
                </button>
              </div>
              {mgr.assignments.length === 0 && (
                <p className="text-[11px] font-semibold flex items-center gap-1.5 px-1" style={{ color: "var(--warning)" }}>
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> No subjects assigned to this class yet — assign teachers first.
                </p>
              )}

              {/* ============ the week — tap tiles to edit, ghosts to add ============ */}
              <div className="grid gap-2.5 op-rise-2">
                {DAYS.map((d) => (
                  <DayCard
                    key={d.n}
                    dayN={d.n}
                    label={d.label}
                    lessons={weekByDay[d.n] ?? []}
                    canAdd={mgr.assignments.length > 0}
                    confirmId={confirmId}
                    delPending={del.isPending}
                    onEdit={openEdit}
                    onGhost={openGhost}
                    onAskDelete={(id) => setConfirmId((prev) => (prev === id ? null : id))}
                    onConfirmDelete={(id) => del.mutate(id, { onSettled: () => setConfirmId(null) })}
                    onCancelDelete={() => setConfirmId(null)}
                  />
                ))}
              </div>

              {/* smart fill: whole day from subject rotation */}
              {mgr.assignments.length > 0 && (
                <SmartFill
                  assignments={mgr.assignments}
                  onDone={invalidate}
                  disabled={mgr.lessons.length > 0}
                />
              )}
            </>
          ) : null
        )}

        {!sectionId && (
          <div className="op-card p-8 text-center flex flex-col items-center gap-3 op-pop">
            <span className="op-gem">
              <CalendarClock className="h-7 w-7" strokeWidth={1.8} />
            </span>
            <p className="text-[13.5px] font-bricolage font-semibold">Pick a grade and section to build its timetable.</p>
          </div>
        )}

        {/* create / edit sheet — portaled to document.body (see worklog 4-c) */}
        {(creating || editing) && mgr && (
          <SlotEditor
            sectionLabel={mgr.section.label}
            assignments={mgr.assignments}
            lesson={editing?.lesson ?? null}
            prefill={creating ? prefill : null}
            onClose={() => { setCreating(false); setEditing(null); setPrefill(null); }}
            onSaved={invalidate}
          />
        )}

        {/* live preview of what students see */}
        {sectionId && (
          <details className="op-card p-4">
            <summary className="cursor-pointer op-num text-[12px] font-bold tracking-[0.12em] text-center" style={{ color: "var(--acc-deep)" }}>
              STUDENT VIEW PREVIEW
            </summary>
            <div className="mt-4">
              <TimetableBrowser preselectedSection={sectionId} />
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

/* ---------------- one day of the week: colored tiles + ghost holes ---------------- */
function DayCard({
  dayN, label, lessons, canAdd, confirmId, delPending, onEdit, onGhost, onAskDelete, onConfirmDelete, onCancelDelete,
}: {
  dayN: number;
  label: string;
  lessons: Lesson[];
  canAdd: boolean;
  confirmId: string | null;
  delPending: boolean;
  onEdit: (l: Lesson) => void;
  onGhost: (day: number, start: number, end: number) => void;
  onAskDelete: (id: string) => void;
  onConfirmDelete: (id: string) => void;
  onCancelDelete: () => void;
}) {
  const reduce = useReducedMotion();
  const today = dayN === new Date().getDay();

  // interleave lessons and free-time ghosts in strict time order
  const rows: ({ kind: "lesson"; l: Lesson; i: number } | { kind: "ghost"; g: Ghost; i: number } | { kind: "empty"; i: number })[] = [];
  if (lessons.length === 0) {
    rows.push({ kind: "empty", i: 0 });
  } else {
    const items: { t: number; row: { kind: "lesson"; l: Lesson } | { kind: "ghost"; g: Ghost } }[] = [
      ...lessons.map((l) => ({ t: l.startMinutes, row: { kind: "lesson" as const, l } })),
      ...(canAdd ? ghostGaps(lessons).map((g) => ({ t: g.from, row: { kind: "ghost" as const, g } })) : []),
    ].sort((a, b) => a.t - b.t);
    items.forEach((it, i) => rows.push({ ...it.row, i }));
  }

  return (
    <div className="op-card p-3">
      <div className="flex items-center justify-between mb-2.5 px-0.5">
        <p className="op-num text-[11px] font-bold tracking-[0.18em]" style={{ color: today ? "var(--acc-deep)" : "var(--muted-foreground)" }}>
          {label.toUpperCase()}
        </p>
        <div className="flex items-center gap-1.5">
          {today && (
            <span className="op-chip-on op-chip py-0.5 px-2 text-[9px] font-bold tracking-[0.1em]">TODAY</span>
          )}
          <span className="op-num text-[10px] text-muted-foreground">{lessons.length > 0 ? `${lessons.length}` : "free"}</span>
        </div>
      </div>

      <div className="space-y-1.5">
        {rows.map((r) => {
          if (r.kind === "empty") {
            return (
              <motion.button
                key={`empty-${dayN}`}
                onClick={() => onGhost(dayN, 450, 500)}
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(r.i * 0.04, 0.24), type: "spring", stiffness: 420, damping: 34 }}
                className="op-press w-full min-h-[84px] rounded-2xl flex flex-col items-center justify-center gap-1.5 py-3"
                style={{
                  border: "1.5px dashed color-mix(in srgb, var(--acc) 40%, transparent)",
                  background: "color-mix(in srgb, var(--acc) 5%, transparent)",
                }}
                aria-label={`Add the first lesson on ${label}`}
              >
                <span className="h-9 w-9 grid place-items-center rounded-full" style={{ background: "var(--acc-soft)", color: "var(--acc-deep)" }}>
                  <Plus className="h-5 w-5" strokeWidth={2.25} />
                </span>
                <span className="text-[12.5px] font-bold" style={{ color: "var(--acc-deep)" }}>Add the first lesson</span>
                <span className="text-[10px] text-muted-foreground">This day is completely free — tap to plan it</span>
              </motion.button>
            );
          }
          if (r.kind === "ghost") {
            const g = r.g;
            return (
              <motion.button
                key={`${dayN}-${g.key}`}
                onClick={() => onGhost(dayN, g.start, g.end)}
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(r.i * 0.04, 0.24), type: "spring", stiffness: 420, damping: 34 }}
                className="op-press w-full min-h-[52px] rounded-2xl px-3 py-2.5 flex items-center justify-center gap-2"
                style={{
                  border: "1.5px dashed color-mix(in srgb, var(--acc) 38%, transparent)",
                  background: "color-mix(in srgb, var(--acc) 4%, transparent)",
                }}
                aria-label={`Add a lesson in the free window ${fmt(g.from)} to ${fmt(g.to)}`}
              >
                <span className="h-6 w-6 grid place-items-center rounded-full shrink-0" style={{ background: "var(--acc-soft)", color: "var(--acc-deep)" }}>
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                </span>
                <span className="op-num text-[10.5px] font-bold text-muted-foreground truncate">
                  Free · {fmt(g.from)} – {fmt(g.to)}
                </span>
              </motion.button>
            );
          }

          const l = r.l;
          /* inline delete confirm — the tile morphs, no dialog */
          if (confirmId === l.slotId) {
            return (
              <motion.div
                key={l.slotId}
                initial={reduce ? false : { opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: "spring", stiffness: 500, damping: 32 }}
                className="rounded-2xl p-2.5 flex items-center gap-2.5"
                style={{ background: "var(--danger-soft)", boxShadow: "inset 0 0 0 1.5px color-mix(in srgb, var(--danger) 35%, transparent)" }}
                role="alertdialog"
                aria-label={`Confirm removing ${l.subject.name}`}
              >
                <div className="h-10 w-10 grid place-items-center rounded-xl shrink-0" style={{ background: "color-mix(in srgb, var(--danger) 14%, transparent)", color: "var(--danger)" }}>
                  {delPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-bold truncate" style={{ color: "var(--danger)" }}>Remove {l.subject.name}?</p>
                  <p className="op-num text-[10px] tabular-nums text-muted-foreground truncate">
                    {fmt(l.startMinutes)}–{fmt(l.endMinutes)}{l.room ? ` · ${l.room}` : ""}
                  </p>
                </div>
                <button
                  onClick={() => onConfirmDelete(l.slotId)}
                  disabled={delPending}
                  className="h-10 px-4 rounded-full text-[12px] font-bold shrink-0 disabled:opacity-60 op-press"
                  style={{ background: "var(--danger)", color: "var(--danger-foreground)" }}
                >
                  {delPending ? "…" : "Remove"}
                </button>
                <button
                  onClick={onCancelDelete}
                  className="h-10 w-10 rounded-full grid place-items-center shrink-0 op-press"
                  style={{ background: "color-mix(in srgb, var(--foreground) 7%, transparent)" }}
                  aria-label="Keep this lesson"
                >
                  <X className="h-4 w-4" style={{ color: "var(--muted-foreground)" }} />
                </button>
              </motion.div>
            );
          }

          /* the lesson tile — tap anywhere to edit it */
          return (
            <motion.div
              key={l.slotId}
              role="button"
              tabIndex={0}
              onClick={() => onEdit(l)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onEdit(l); } }}
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(r.i * 0.04, 0.24), type: "spring", stiffness: 420, damping: 34 }}
              aria-label={`Edit ${l.subject.name}, ${fmt(l.startMinutes)} to ${fmt(l.endMinutes)}${l.room ? `, room ${l.room}` : ""}`}
              className="op-press rounded-2xl p-2.5 flex items-center gap-2.5 cursor-pointer"
              style={{
                background: `color-mix(in srgb, ${l.subject.color} 8%, var(--card))`,
                boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${l.subject.color} 26%, transparent)`,
              }}
            >
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ background: `color-mix(in srgb, ${l.subject.color} 18%, var(--card))` }}
              >
                <SubjectIcon icon={l.subject.icon} style={{ color: l.subject.color, width: 19, height: 19 }} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[12.5px] font-semibold truncate">{l.subject.name}</p>
                <p className="op-num text-[10.5px] tabular-nums text-muted-foreground truncate">
                  {fmt(l.startMinutes)}–{fmt(l.endMinutes)}{l.room ? ` · ${l.room}` : ""}
                </p>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); onAskDelete(l.slotId); }}
                disabled={delPending}
                className="h-10 w-10 grid place-items-center rounded-xl shrink-0 disabled:opacity-40"
                style={{ color: "var(--danger)", background: "color-mix(in srgb, var(--danger) 8%, transparent)" }}
                aria-label={`Remove ${l.subject.name}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- slot editor — portaled glass bottom sheet ---------------- */
function SlotEditor({
  sectionLabel, assignments, lesson, prefill, onClose, onSaved,
}: {
  sectionLabel: string;
  assignments: ManagerData["assignments"];
  lesson: Lesson | null;
  prefill: { day: number; start: number; end: number } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const [assignmentId, setAssignmentId] = useState(lesson ? assignments.find((a) => a.subject.id === lesson.subject.id)?.id ?? assignments[0]?.id ?? "" : assignments[0]?.id ?? "");
  const [day, setDay] = useState(lesson?.dayOfWeek ?? prefill?.day ?? defaultDay());
  const [start, setStart] = useState(lesson?.startMinutes ?? prefill?.start ?? 450);
  const [end, setEnd] = useState(lesson?.endMinutes ?? prefill?.end ?? 500);
  const [room, setRoom] = useState(lesson?.room ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const payload = { id: lesson?.slotId, assignmentId, dayOfWeek: day, startMinutes: start, endMinutes: end, room };
      await api("/api/admin/timetable", { method: lesson ? "PUT" : "POST", body: JSON.stringify(payload) });
      toast({ title: lesson ? "Lesson updated" : "Lesson added", description: `${sectionLabel} — visible to the class instantly.` });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  /* ± steppers: 30-min steps, kept inside 6:00–18:00 and start < end */
  const startMax = Math.min(MAX_T - STEP, end - STEP);
  const endMin = Math.max(MIN_T + STEP, start + STEP);
  const bumpStart = (d: number) => setStart((s) => clamp(s + d, MIN_T, startMax));
  const bumpEnd = (d: number) => setEnd((e) => clamp(e + d, endMin, MAX_T));
  const duration = end - start;

  if (typeof document === "undefined") return null;

  /* PORTAL — the shell's animated <main> keeps a transform after the screen-enter
     animation, making it the containing block for fixed children: in-tree sheets
     hang ~33px below the viewport and clip their last rows. Rendering into
     document.body restores true viewport anchoring (see worklog 4-c). */
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <motion.div
        className="absolute inset-0"
        style={{ background: "color-mix(in srgb, #0f1214 45%, transparent)" }}
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        aria-hidden
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={lesson ? "Edit lesson" : "Add lesson"}
        className="op-sheet relative z-10 mx-auto w-full max-w-xl max-h-[88dvh] overflow-y-auto scroll-slim"
        initial={reduce ? false : { y: 160 }}
        animate={{ y: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 36 }}
        style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="p-5 pt-4 space-y-4">
          <div className="sm:hidden absolute top-2.5 left-1/2 -translate-x-1/2 h-1 w-10 rounded-full" style={{ background: "var(--border)" }} aria-hidden />
          <button
            onClick={onClose}
            className="absolute top-3.5 right-3.5 h-11 w-11 grid place-items-center rounded-full op-press"
            style={{ background: "color-mix(in srgb, var(--foreground) 6%, transparent)" }}
            aria-label="Close"
          >
            <X className="h-5 w-5" style={{ color: "var(--muted-foreground)" }} />
          </button>

          <div className="text-center pr-12">
            <h2 className="font-bricolage font-extrabold text-[18px]" style={{ color: "var(--acc-deep)" }}>
              {lesson ? "Edit lesson" : "Add lesson"}
            </h2>
            <p className="text-[11px] text-muted-foreground truncate">
              {sectionLabel}{lesson ? ` · ${lesson.subject.name}` : ""}
            </p>
          </div>

          {/* subject — only this class's actual assignments (server-enforced) */}
          <div>
            <p className="op-rail-sub mb-2 text-center">Subject &amp; teacher</p>
            <div className="grid grid-cols-2 gap-2">
              {assignments.map((a) => {
                const active = a.id === assignmentId;
                return (
                  <button
                    key={a.id}
                    onClick={() => setAssignmentId(a.id)}
                    aria-pressed={active}
                    className={cn("op-press rounded-2xl p-2.5 flex items-center gap-2.5 text-left min-h-[54px]", active && "op-card-e2")}
                    style={{
                      background: `color-mix(in srgb, ${a.subject.color} ${active ? 16 : 7}%, var(--card))`,
                      boxShadow: `inset 0 0 0 ${active ? 2.5 : 1.5}px color-mix(in srgb, ${a.subject.color} ${active ? 60 : 25}%, transparent)`,
                    }}
                  >
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                      style={{ background: `color-mix(in srgb, ${a.subject.color} 18%, var(--card))` }}
                    >
                      <SubjectIcon icon={a.subject.icon} style={{ color: a.subject.color, width: 17, height: 17 }} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11.5px] font-semibold truncate">{a.subject.name}</p>
                      {a.teacher && <p className="text-[9.5px] truncate text-muted-foreground">{a.teacher.fullName.split(" ").slice(-1)}</p>}
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0" style={{ color: a.subject.color }} />}
                  </button>
                );
              })}
              {assignments.length === 0 && (
                <p className="col-span-2 text-[11px] text-center py-3" style={{ color: "var(--warning)" }}>
                  No subjects assigned to this class yet.
                </p>
              )}
            </div>
          </div>

          {/* day — big chips */}
          <div>
            <p className="op-rail-sub mb-2 text-center">Day</p>
            <div className="flex gap-1.5">
              {DAYS.map((d) => {
                const active = d.n === day;
                return (
                  <button
                    key={d.n}
                    onClick={() => setDay(d.n)}
                    aria-pressed={active}
                    className={cn("flex-1 rounded-full op-chip min-h-[44px] justify-center", active ? "op-chip-on" : "op-chip-ghost")}
                  >
                    <span className="op-num text-[12px] font-bold">{d.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* time — large ± steppers, 30-min steps inside 6:00–18:00 */}
          <div>
            <div className="flex items-center justify-between mb-2 px-1">
              <p className="op-rail-sub">Time</p>
              <span className="op-chip py-0.5 px-2 op-num text-[10px] font-bold">{duration} min</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <TimeStepper
                label="Start"
                value={start}
                onMinusDisabled={start <= MIN_T}
                onPlusDisabled={start >= startMax}
                onMinus={() => bumpStart(-STEP)}
                onPlus={() => bumpStart(STEP)}
              />
              <TimeStepper
                label="End"
                value={end}
                onMinusDisabled={end <= endMin}
                onPlusDisabled={end >= MAX_T}
                onMinus={() => bumpEnd(-STEP)}
                onPlus={() => bumpEnd(STEP)}
              />
            </div>
            <p className="text-[9.5px] text-center text-muted-foreground mt-1.5">30-minute steps · school day 6 AM – 6 PM</p>
          </div>

          {/* room */}
          <div>
            <p className="op-rail-sub mb-2 text-center">Room</p>
            <div className="op-input flex items-center gap-2.5">
              <DoorOpen className="h-[18px] w-[18px] shrink-0" style={{ color: "var(--acc-deep)" }} />
              <input
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="e.g. B-12"
                maxLength={12}
                className="w-full bg-transparent outline-none text-[14px]"
                aria-label="Room"
              />
            </div>
          </div>

          {/* server rejection lands here, verbatim and clean */}
          {error && (
            <motion.p
              initial={reduce ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-[12.5px] rounded-xl px-3 py-2.5 flex items-start gap-2"
              style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
              role="alert"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" /> {error}
            </motion.p>
          )}

          <button
            onClick={save}
            disabled={saving || !assignmentId || start >= end}
            className="op-btn w-full py-4 gap-2 text-[15px] disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : lesson ? <Save className="h-5 w-5" /> : <Check className="h-5 w-5" />}
            {lesson ? "Save changes" : "Add to timetable"}
          </button>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}

/* ---------------- large ± time stepper ---------------- */
function TimeStepper({
  label, value, onMinus, onPlus, onMinusDisabled, onPlusDisabled,
}: {
  label: string;
  value: number;
  onMinus: () => void;
  onPlus: () => void;
  onMinusDisabled: boolean;
  onPlusDisabled: boolean;
}) {
  return (
    <div
      className="rounded-2xl px-2 py-2.5 flex flex-col items-center gap-1.5"
      style={{ background: "color-mix(in srgb, var(--acc) 6%, var(--card))", boxShadow: "inset 0 0 0 1.5px var(--op-edge)" }}
    >
      <p className="op-rail-sub">{label}</p>
      <p className="op-num text-[19px] font-bold tabular-nums">{fmt(value)}</p>
      <div className="flex gap-2 w-full">
        <button
          onClick={onMinus}
          disabled={onMinusDisabled}
          aria-label={`Earlier ${label.toLowerCase()}`}
          className="flex-1 h-11 rounded-full grid place-items-center op-press disabled:opacity-35"
          style={{ background: "var(--acc-soft)", color: "var(--acc-deep)", border: "1px solid color-mix(in srgb, var(--acc) 25%, transparent)" }}
        >
          <Minus className="h-5 w-5" strokeWidth={2.5} />
        </button>
        <button
          onClick={onPlus}
          disabled={onPlusDisabled}
          aria-label={`Later ${label.toLowerCase()}`}
          className="flex-1 h-11 rounded-full grid place-items-center op-press disabled:opacity-35"
          style={{ background: "var(--acc-soft)", color: "var(--acc-deep)", border: "1px solid color-mix(in srgb, var(--acc) 25%, transparent)" }}
        >
          <Plus className="h-5 w-5" strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}

/* ---------------- smart fill: a full day in one tap ---------------- */
function SmartFill({ assignments, onDone, disabled }: {
  assignments: ManagerData["assignments"];
  onDone: () => void;
  disabled: boolean;
}) {
  const { toast } = useToast();
  const [day, setDay] = useState(() => {
    const d = new Date().getDay();
    return d >= 1 && d <= 5 ? d : 1;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fill() {
    setBusy(true);
    setError(null);
    let added = 0;
    let skipped = 0;
    try {
      // rotate subjects across the standard periods
      for (let i = 0; i < STANDARD_PERIODS.length; i++) {
        const a = assignments[i % assignments.length];
        const p = STANDARD_PERIODS[i];
        try {
          await api("/api/admin/timetable", {
            method: "POST",
            body: JSON.stringify({ assignmentId: a.id, dayOfWeek: day, startMinutes: p.start, endMinutes: p.end, room: "" }),
          });
          added++;
        } catch {
          skipped++;
        }
      }
      toast({ title: `Auto-filled ${added} lessons`, description: skipped ? `${skipped} slots skipped (time conflicts).` : "Standard period grid applied." });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not fill day");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="op-card p-4">
      <div className="flex items-center gap-2.5 mb-3">
        <span className="op-gem-sm">
          <Wand2 className="h-4 w-4" strokeWidth={2} />
        </span>
        <div>
          <p className="font-bricolage text-[13px] font-bold">Smart fill</p>
          <p className="text-[10px] text-muted-foreground">One tap lays a full day from the subject rotation</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex gap-1.5 flex-1">
          {DAYS.map((d) => {
            const active = d.n === day;
            return (
              <button
                key={d.n}
                onClick={() => setDay(d.n)}
                className={cn("flex-1 rounded-full op-chip min-h-[44px] justify-center", active ? "op-chip-on" : "op-chip-ghost")}
                aria-pressed={active}
              >
                <span className="op-num text-[11px] font-bold">{d.label}</span>
              </button>
            );
          })}
        </div>
        <button
          onClick={fill}
          disabled={busy || disabled}
          className="op-btn py-3 px-4 gap-2 text-[12px] disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
          Fill
        </button>
      </div>
      {disabled && <p className="text-[11px] text-muted-foreground mt-2 text-center" style={{ color: "var(--warning)" }}>This class already has lessons — add or edit them individually.</p>}
      {error && <p className="text-[11px] mt-2 text-center" style={{ color: "var(--danger)" }}>{error}</p>}
    </div>
  );
}
