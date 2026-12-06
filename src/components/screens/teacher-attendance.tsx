"use client";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  CalendarClock, Check, CheckCheck, ChevronLeft, ChevronRight, ClipboardCheck,
  Loader2, Send, StickyNote, X,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { EmptyState, ErrorState, InitialsAvatar, SkeletonBlock } from "@/components/school/atoms";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ==================================================================
   TEACHER ATTENDANCE — v2 · THE MORNING REGISTER.
   Attendance is a DAILY register, taken once each morning by the
   homeroom (class) teacher — one record per student per day, never
   per lesson. Every student starts PRESENT; the teacher taps only
   the exceptions (one tap = Absent, another = Late), with a small
   note / excused control for the rare cases. One big Send commits
   the day; re-opening shows what was saved and re-sending edits the
   same records — never duplicates.
   ================================================================== */

type HomeroomSection = { sectionId: string; label: string; room: string | null; taken: boolean };
type HomeData = { homeroomAttendance: HomeroomSection[] | null };

type RegisterStudent = {
  studentId: string; rollNumber: number; fullName: string; sex: string;
  photo: string | null; status: string | null; note: string | null;
};
type RegisterData = {
  section: { id: string; label: string; room: string | null; classTeacher: { fullName: string } | null };
  taken: boolean;
  students: RegisterStudent[];
};

type Mark = { status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED"; note: string };

const STATUS_META: Record<string, { label: string; color: string; soft: string }> = {
  PRESENT: { label: "Present", color: "#10b981", soft: "rgba(16,185,129,.12)" },
  ABSENT: { label: "Absent", color: "#f43f5e", soft: "rgba(244,63,94,.12)" },
  LATE: { label: "Late", color: "#f59e0b", soft: "rgba(245,158,11,.14)" },
  EXCUSED: { label: "Excused", color: "#8b5cf6", soft: "rgba(139,92,246,.12)" },
};
/** one tap = Absent, another tap = Late, then back to Present */
const CYCLE: Record<string, "ABSENT" | "LATE" | "PRESENT"> = {
  PRESENT: "ABSENT", ABSENT: "LATE", LATE: "PRESENT", EXCUSED: "PRESENT",
};

const todayKey = () => new Date().toISOString().slice(0, 10);
const fmtDate = (k: string) =>
  new Date(`${k}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const shiftDay = (k: string, delta: number) => {
  const d = new Date(`${k}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

export function TeacherAttendance() {
  const homeQ = useQuery<HomeData>({
    queryKey: ["teacher-home"],
    queryFn: () => api<HomeData>("/api/teacher/home"),
  });
  const sections = homeQ.data?.homeroomAttendance ?? null;
  const [picked, setPicked] = useState<string | null>(null);

  if (homeQ.isLoading) return <RegisterSkeleton />;
  if (homeQ.error) return <div className="p-6"><ErrorState message="Could not load your homeroom." onRetry={() => void homeQ.refetch()} /></div>;

  /* teachers without a homeroom never see this screen's entry —
     this is just the belt-and-braces landing */
  if (!sections || sections.length === 0) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 pb-8 pt-16">
        <EmptyState icon={ClipboardCheck} title="No homeroom class" hint="Only homeroom teachers take the daily register." />
      </div>
    );
  }

  /* one section → straight into the register; more → one-tap picker */
  if (sections.length === 1) {
    return <DailyRegister sectionId={sections[0].sectionId} />;
  }
  if (!picked) {
    return <SectionPicker sections={sections} onPick={setPicked} />;
  }
  return <DailyRegister sectionId={picked} onBack={() => setPicked(null)} />;
}

/* ---------- the one-tap picker for rare multi-section teachers ---------- */
function SectionPicker({ sections, onPick }: { sections: HomeroomSection[]; onPick: (id: string) => void }) {
  const reduce = useReducedMotion();
  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-8 pt-6">
      <header className="op-rise px-1">
        <p className="op-rail-sub">Homeroom</p>
        <h1 className="font-bricolage mt-1 text-[clamp(1.5rem,6vw,1.9rem)] font-extrabold leading-tight">Pick a class</h1>
      </header>
      <div className="mt-4 space-y-2.5">
        {sections.map((s, i) => (
          <motion.button
            key={s.sectionId}
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 + i * 0.05, type: "spring", stiffness: 340, damping: 27 }}
            onClick={() => onPick(s.sectionId)}
            className="op-card op-acc-green op-press flex w-full items-center gap-3.5 p-4 text-left"
            aria-label={`Open the register for ${s.label}${s.taken ? " — done today" : " — not taken yet"}`}
          >
            <span className="op-gem-sm shrink-0"><ClipboardCheck className="h-[17px] w-[17px]" strokeWidth={2.1} /></span>
            <span className="min-w-0 flex-1">
              <span className="font-bricolage block text-[16px] font-bold leading-tight">{s.label}</span>
              {s.room && <span className="op-num mt-0.5 block text-[10px] font-semibold text-muted-foreground">Room {s.room}</span>}
            </span>
            <span
              className="op-num shrink-0 rounded-full py-1 px-2.5 text-[9.5px] font-extrabold uppercase tracking-[0.08em]"
              style={s.taken
                ? { background: "var(--success-soft)", color: "var(--success)" }
                : { background: "rgba(245,158,11,.14)", color: "#b45309" }}
            >
              {s.taken ? "Done" : "Pending"}
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </motion.button>
        ))}
      </div>
    </div>
  );
}

/* ================================================================
   THE REGISTER — the whole day for one section: date small and
   pre-filled (earlier dates fixable, future impossible), everyone
   already Present, tap only the exceptions, one big Send. The same
   component serves the homeroom teacher (default) and the director
   / admin correction view (admin mode → the role-guarded routes).
   ================================================================ */
export function DailyRegister({ sectionId, onBack, admin = false }: { sectionId: string; onBack?: () => void; admin?: boolean }) {
  const nav = useNav();
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [date, setDate] = useState(todayKey());
  const [marksState, setMarksState] = useState<{ key: string | null; marks: Map<string, Mark> }>({ key: null, marks: new Map() });
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const base = admin ? "/api/admin/attendance" : "/api/teacher/attendance";
  const regQ = useQuery<RegisterData>({
    queryKey: [admin ? "admin-daily-register" : "daily-register", sectionId, date],
    queryFn: () => api<RegisterData>(`${base}?sectionId=${sectionId}&date=${date}`),
  });

  /* the saved day becomes the working marks; unsaved students are
     Present. Derived during render (the React-sanctioned pattern) so
     a refetch of the same saved day never clobbers in-progress taps. */
  const marksKey = regQ.data
    ? `${date}|${regQ.data.students.map((s) => `${s.studentId}:${s.status ?? "P"}:${s.note ?? ""}`).join("|")}`
    : null;
  if (regQ.data && marksState.key !== marksKey) {
    const m = new Map<string, Mark>();
    regQ.data.students.forEach((s) => {
      m.set(s.studentId, { status: (s.status as Mark["status"]) ?? "PRESENT", note: s.note ?? "" });
    });
    setMarksState({ key: marksKey, marks: m });
  }
  const marks = marksState.marks.size > 0 || !regQ.data ? marksState.marks : marksState.marks;

  const students = useMemo(() => regQ.data?.students ?? [], [regQ.data]);
  const counts = useMemo(() => {
    const c = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
    marks.forEach((m) => { c[m.status]++; });
    return c;
  }, [marks]);

  const dirty = useMemo(() => {
    if (!regQ.data || marksState.key === null) return false;
    return regQ.data.students.some((s) => {
      const m = marks.get(s.studentId);
      return (m?.status ?? "PRESENT") !== (s.status ?? "PRESENT") || (m?.note ?? "") !== (s.note ?? "");
    });
  }, [marks, regQ.data]);

  function cycle(studentId: string) {
    setMarksState((prev) => {
      const m = prev.marks.get(studentId);
      if (!m) return prev;
      const next = CYCLE[m.status];
      return { ...prev, marks: new Map(prev.marks).set(studentId, { ...m, status: next, note: next === "PRESENT" ? "" : m.note }) };
    });
  }
  function setExcused(studentId: string, on: boolean) {
    setMarksState((prev) => {
      const m = prev.marks.get(studentId);
      if (!m) return prev;
      return { ...prev, marks: new Map(prev.marks).set(studentId, { ...m, status: on ? "EXCUSED" : "PRESENT", note: on ? m.note || "Excused" : m.note }) };
    });
  }
  function setNote(studentId: string, note: string) {
    setMarksState((prev) => {
      const m = prev.marks.get(studentId);
      if (!m) return prev;
      return { ...prev, marks: new Map(prev.marks).set(studentId, { ...m, note }) };
    });
  }

  const saveM = useMutation({
    mutationFn: async () => {
      const records = students.map((s) => {
        const m = marks.get(s.studentId);
        return { studentId: s.studentId, status: m?.status ?? "PRESENT", note: m?.note?.trim() || null };
      });
      return api(`${base}?sectionId=${sectionId}&date=${date}`, {
        method: "POST",
        body: JSON.stringify({ records }),
      });
    },
    onSuccess: () => {
      toast(admin ? { title: "Register corrected", description: `${fmtDate(date)} · ${counts.ABSENT} absent · ${counts.LATE} late` } : { title: "Register sent", description: `${fmtDate(date)} · ${counts.ABSENT} absent · ${counts.LATE} late` });
      void qc.invalidateQueries({ queryKey: [admin ? "admin-daily-register" : "daily-register", sectionId, date] });
      void qc.invalidateQueries({ queryKey: ["admin-attendance-board"] });
      if (!admin) void qc.invalidateQueries({ queryKey: ["teacher-home"] });
      void qc.invalidateQueries({ queryKey: ["bootstrap"] });
    },
    onError: (e: Error) => toast({ title: "Could not send", description: e.message, variant: "destructive" }),
  });

  const taken = regQ.data?.taken ?? false;
  const isToday = date === todayKey();
  const canGoBack = date < todayKey();

  if (regQ.error) return <div className="p-6"><ErrorState message="Could not load the register." onRetry={() => void regQ.refetch()} /></div>;

  return (
    <div className="op-acc-green relative mx-auto w-full max-w-xl px-4 pb-[max(6.5rem,calc(env(safe-area-inset-bottom)+5.5rem))] pt-5">
      {/* ============ the header — class, teacher, the day ============ */}
      <header className="op-rise px-1">
        <div className="flex items-center gap-2.5">
          {onBack && (
            <button onClick={onBack} className="op-press grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-card" style={{ border: "1px solid var(--op-edge)" }} aria-label="Back to class picker">
              <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="op-rail-sub">{admin ? "Correcting the day" : regQ.data?.section.classTeacher ? regQ.data.section.classTeacher.fullName : "Homeroom"}</p>
            <h1 className="font-bricolage truncate text-[clamp(1.35rem,5.5vw,1.7rem)] font-extrabold leading-tight">
              {regQ.data?.section.label ?? "Register"}
              {regQ.data?.section.room ? <span className="op-num ml-2 text-[11px] font-bold text-muted-foreground">Rm {regQ.data.section.room}</span> : null}
            </h1>
          </div>
        </div>

        {/* the day — small, pre-filled; earlier days fixable, future impossible */}
        <div className="mt-3 flex items-center gap-2">
          <button
            onClick={() => canGoBack && setDate(shiftDay(date, -1))}
            disabled={!canGoBack}
            aria-label="Previous day"
            className="op-press grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-card disabled:opacity-35"
            style={{ border: "1px solid var(--op-edge)" }}
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.3} />
          </button>
          <div className="op-card flex items-center gap-2 px-3 py-1.5" style={{ minWidth: 0 }}>
            <CalendarClock className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} style={{ color: "var(--acc-deep)" }} aria-hidden />
            <input
              type="date"
              value={date}
              max={todayKey()}
              onChange={(e) => { if (e.target.value && e.target.value <= todayKey()) setDate(e.target.value); }}
              aria-label="Register date"
              className="op-num bg-transparent text-[12.5px] font-bold outline-none"
              style={{ color: "var(--foreground)" }}
            />
            {!isToday && (
              <button onClick={() => setDate(todayKey())} className="op-press op-chip-ghost op-num shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em]" aria-label="Back to today">
                Today
              </button>
            )}
          </div>
          <button
            onClick={() => setDate(shiftDay(date, 1))}
            disabled={isToday}
            aria-label="Next day"
            className="op-press grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-card disabled:opacity-35"
            style={{ border: "1px solid var(--op-edge)" }}
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2.3} />
          </button>

          {/* the day's state — never forget the morning check */}
          <span
            className="op-num ml-auto flex shrink-0 items-center gap-1.5 rounded-full py-1.5 px-2.5 text-[9.5px] font-extrabold uppercase tracking-[0.08em]"
            style={taken
              ? { background: "var(--success-soft)", color: "var(--success)" }
              : { background: "rgba(245,158,11,.15)", color: "#b45309" }}
          >
            {taken ? <CheckCheck className="h-3 w-3" strokeWidth={2.4} /> : <CalendarClock className="h-3 w-3" strokeWidth={2.4} />}
            {taken ? "Done" : "Not taken"}
          </span>
        </div>
      </header>

      {/* ============ the roster — everyone Present, tap the exceptions ============ */}
      {regQ.isLoading || marksState.key === null ? (
        <RegisterSkeleton />
      ) : (
        <div className="mt-4 space-y-2" role="list" aria-label={`Roster for ${regQ.data?.section.label}`}>
          {students.map((s, i) => {
            const m = marks.get(s.studentId) ?? { status: "PRESENT" as const, note: "" };
            const meta = STATUS_META[m.status];
            return (
              <div key={s.studentId} role="listitem">
                <motion.div
                  initial={reduce ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(0.04 + i * 0.022, 0.5), type: "spring", stiffness: 350, damping: 28 }}
                  role="button"
                  tabIndex={0}
                  onClick={() => cycle(s.studentId)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cycle(s.studentId); } }}
                  aria-label={`${s.fullName}, roll ${s.rollNumber} — ${meta.label}. Tap to change: one tap absent, another late.`}
                  className="op-press op-lift relative flex w-full cursor-pointer items-center gap-3 overflow-hidden rounded-2xl p-2.5 text-left"
                  style={{
                    background: meta.soft,
                    border: `1.5px solid color-mix(in srgb, ${meta.color} ${m.status === "PRESENT" ? 22 : 45}%, var(--op-edge))`,
                    boxShadow: "var(--op-e1)",
                  }}
                >
                  {/* the roll number — the register's spine */}
                  <span className="relative grid shrink-0 place-items-center">
                    <span className="op-num grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[13px] font-extrabold" style={{ background: "color-mix(in srgb, var(--foreground) 6%, transparent)", color: "var(--muted-foreground)" }}>
                      {s.rollNumber}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-bold leading-tight">{s.fullName}</span>
                    {m.note && <span className="mt-0.5 block truncate text-[10px] font-semibold text-muted-foreground">{m.note}</span>}
                  </span>

                  {/* the status — solid tinted key, colored by the day's truth */}
                  <span
                    aria-hidden
                    className="op-num op-chip-on grid h-9 min-w-[4.4rem] shrink-0 place-items-center rounded-xl text-[9.5px] font-extrabold uppercase tracking-[0.1em]"
                    style={{
                      "--acc": meta.color,
                      "--acc-deep": `color-mix(in srgb, ${meta.color} 62%, #000 38%)`,
                    } as React.CSSProperties}
                  >
                    {meta.label}
                  </span>

                  {/* the small note / excused control */}
                  <Popover open={noteFor === s.studentId} onOpenChange={(o) => setNoteFor(o ? s.studentId : null)}>
                    <PopoverTrigger asChild>
                      <button
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Note or excused for ${s.fullName}`}
                        className="op-press grid h-9 w-9 shrink-0 place-items-center rounded-xl"
                        style={{
                          background: m.status === "EXCUSED" ? "rgba(139,92,246,.16)" : "color-mix(in srgb, var(--foreground) 5%, transparent)",
                          border: `1px solid ${m.status === "EXCUSED" ? "rgba(139,92,246,.4)" : "var(--op-edge)"}`,
                          color: m.status === "EXCUSED" ? "#8b5cf6" : "var(--muted-foreground)",
                        }}
                      >
                        <StickyNote className="h-[15px] w-[15px]" strokeWidth={2.1} />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-72 p-3" onClick={(e) => e.stopPropagation()}>
                      <p className="text-[12.5px] font-bold leading-tight">{s.fullName}</p>
                      <Textarea
                        value={m.note}
                        onChange={(e) => setNote(s.studentId, e.target.value.slice(0, 120))}
                        placeholder="A short note (optional)"
                        className="mt-2 resize-none text-[12px]"
                        rows={2}
                        aria-label={`Note for ${s.fullName}`}
                      />
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <button
                          onClick={() => setExcused(s.studentId, m.status !== "EXCUSED")}
                          role="switch"
                          aria-checked={m.status === "EXCUSED"}
                          className="op-press flex items-center gap-2 rounded-full py-1.5 pl-2.5 pr-3 text-[11px] font-bold"
                          style={{
                            background: m.status === "EXCUSED" ? "rgba(139,92,246,.14)" : "color-mix(in srgb, var(--foreground) 5%, transparent)",
                            border: `1px solid ${m.status === "EXCUSED" ? "rgba(139,92,246,.4)" : "var(--op-edge)"}`,
                            color: m.status === "EXCUSED" ? "#8b5cf6" : "var(--muted-foreground)",
                          }}
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={2.6} /> Excused
                        </button>
                        <button onClick={() => setNoteFor(null)} className="op-press op-chip-ghost rounded-full px-3 py-1.5 text-[11px] font-bold">
                          Done
                        </button>
                      </div>
                    </PopoverContent>
                  </Popover>
                </motion.div>
              </div>
            );
          })}
        </div>
      )}

      {/* ============ THE SEND BAR — one big button, a light confirmation ============ */}
      {marksState.key !== null && students.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-2" style={{ background: "var(--background)", pointerEvents: "none" }}>
          <div className="op-bar mx-auto flex max-w-xl items-center gap-3 rounded-[1.4rem] p-2.5" style={{ pointerEvents: "auto" }}>
            <div className="op-card flex shrink-0 items-center gap-2 px-3 py-2" aria-live="polite">
              <span className="op-num text-[10px] font-extrabold" style={{ color: "#f43f5e" }}>{counts.ABSENT} A</span>
              <span aria-hidden className="h-3 w-px" style={{ background: "var(--op-edge)" }} />
              <span className="op-num text-[10px] font-extrabold" style={{ color: "#b45309" }}>{counts.LATE} L</span>
              <span aria-hidden className="h-3 w-px" style={{ background: "var(--op-edge)" }} />
              <span className="op-num text-[10px] font-extrabold" style={{ color: "#8b5cf6" }}>{counts.EXCUSED} E</span>
            </div>
            <motion.button
              whileTap={reduce ? undefined : { scale: 0.97 }}
              onClick={() => setConfirmOpen(true)}
              disabled={saveM.isPending}
              className="op-btn h-[52px] flex-1 text-[15.5px]"
              style={{ background: "#047857", opacity: saveM.isPending ? 0.7 : 1 }}
              aria-label={`Send the register for ${regQ.data?.section.label}`}
            >
              {saveM.isPending ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <Send className="h-[18px] w-[18px]" strokeWidth={2.3} />}
              {saveM.isPending ? "Sending…" : "Send"}
            </motion.button>
          </div>
        </div>
      )}

      {/* the light confirmation — edits update the same records, never duplicates */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send the morning register?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-[12.5px] leading-relaxed">
                {fmtDate(date)} · {counts.PRESENT} present · {counts.ABSENT} absent · {counts.LATE} late{counts.EXCUSED > 0 ? ` · ${counts.EXCUSED} excused` : ""}.
                {taken ? " This day is already saved — sending again updates the same records." : " Everyone not tapped is marked present."}
                {counts.ABSENT > 0 && " Absent students are notified."}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not yet</AlertDialogCancel>
            <AlertDialogAction onClick={() => saveM.mutate()} className="op-btn op-acc-green h-11 text-[14px]" style={{ background: "#047857" }}>
              <Send className="h-4 w-4" strokeWidth={2.3} /> Send register
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* a whisper of guidance, only until the first save */}
      {!taken && !regQ.isLoading && marksState.key !== null && students.length > 0 && (
        <p className="mt-4 px-1 text-center text-[11px] font-semibold leading-relaxed text-muted-foreground">
          Everyone starts <span style={{ color: STATUS_META.PRESENT.color }}>Present</span> — tap a student once for <span style={{ color: STATUS_META.ABSENT.color }}>Absent</span>, twice for <span style={{ color: STATUS_META.LATE.color }}>Late</span>.
        </p>
      )}
    </div>
  );
}

/* ---------- skeleton ---------- */
function RegisterSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-6" aria-busy>
      <div className="flex items-center gap-2.5">
        <SkeletonBlock className="h-11 w-11 rounded-xl" />
        <div className="flex-1">
          <SkeletonBlock className="h-3 w-24 rounded-md" />
          <SkeletonBlock className="mt-1.5 h-6 w-40 rounded-lg" />
        </div>
      </div>
      <SkeletonBlock className="mt-3 h-11 w-full rounded-2xl" />
      <div className="mt-4 space-y-2">
        {[...Array(9)].map((_, i) => (
          <SkeletonBlock key={i} className="h-[68px] w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
