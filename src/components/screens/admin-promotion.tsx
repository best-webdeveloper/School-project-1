"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, ArrowRight, AlertTriangle, CheckCircle2, Circle, Lock, Flag, Trophy,
  Users, CalendarClock, BookOpen, PenSquare, GraduationCap, Sparkles, ShieldCheck,
  PartyPopper, ChevronRight, Loader2, Check, type LucideIcon,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { useSchoolYear } from "@/lib/use-school-year";
import {
  StatusPill, SkeletonBlock, ErrorState, EmptyState, titleCaseName, CrestMark,
} from "@/components/school/atoms";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ---------------- types (mirror /api/admin/promotion/*) ---------------- */
type Movement = {
  fromGrade: string; fromLevel: number; toGrade: string | null; toLevel: number | null;
  studentCount: number;
  sections: { from: string; to: string | null; isNew: boolean; roster: number }[];
  newSections: { id: string; room: string; fromSection: string; classTeacherCarried: boolean }[];
};
type PreviewData = {
  currentYear: { id: string; name: string; endDate: string };
  nextYear: { id: string; name: string };
  movements: Movement[];
  graduates: {
    count: number; withDistinction: number;
    top: { id: string; fullName: string; average: number; sectionId: string }[];
  };
  carried: { assignments: number; timetableSlots: number; teachers: number };
  blockers: {
    unpublishedCount: number;
    unpublishedAssessments: { id: string; name: string; status: string; teacher: string; sectionLabel: string; subject: string; date: string }[];
    pendingRequests: number;
  };
  totals: { promoting: number; graduating: number; newSections: string[] };
};
type ExecuteResult = {
  promotedTo: string; promoted: number; graduated: number; archivedOther: number;
  newSections: string[]; snapshotsWritten: number;
};

const STAGES = [
  { key: "readiness", label: "Readiness", hint: "checks before the rollover" },
  { key: "map", label: "The map", hint: "who moves where" },
  { key: "execute", label: "Execute", hint: "the ceremony" },
] as const;

/* ================================================================== */
/* OPALINE YEAR-END CEREMONY — gold accent world.                      */
/* op-chip stepper + op-card step panels + op-btn continue.            */
/* ================================================================== */
export function AdminPromotion() {
  const nav = useNav();
  const year = useSchoolYear();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  const [acknowledge, setAcknowledge] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [executing, setExecuting] = useState(false);
  const [result, setResult] = useState<ExecuteResult | null>(null);

  const { data, isLoading, error, refetch } = useQuery<PreviewData>({
    queryKey: ["promotion-preview"],
    queryFn: () => api<PreviewData>("/api/admin/promotion/preview"),
    enabled: !result,
    retry: 0,
  });

  const blockers = data?.blockers;
  const hardBlocked = !!blockers && blockers.unpublishedCount > 0 && !acknowledge;
  const canExecute = !!data && confirmText.trim().toUpperCase() === "PROMOTE" && !hardBlocked && !executing;

  async function execute() {
    if (!data || !canExecute) return;
    setExecuting(true);
    try {
      const res = await api<ExecuteResult>("/api/admin/promotion/execute", {
        method: "POST",
        body: JSON.stringify({
          confirm: confirmText.trim().toUpperCase(),
          expectedCurrentYear: data.currentYear.id,
          acknowledgeUnpublished: acknowledge || data.blockers.unpublishedCount === 0,
        }),
      });
      setResult(res);
      qc.invalidateQueries();
      toast({
        title: `Welcome to ${res.promotedTo}`,
        description: `${res.promoted} students promoted · ${res.graduated} graduated.`,
      });
    } catch (e) {
      toast({ title: "Promotion failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
      refetch();
    } finally {
      setExecuting(false);
    }
  }

  /* ---------- post-execution celebration ---------- */
  if (result) return <CeremonyDone result={result} onBack={() => { nav.navigate("admin-dashboard"); }} onIntake={() => { nav.navigate("admin-intake"); }} />;

  return (
    <div className="op-acc-gold pb-8">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 space-y-5">

        {/* ============ certificate header ============ */}
        <header className="op-card op-card-e2 op-wash p-5 sm:p-6 op-rise">
          <button
            onClick={() => nav.navigate("admin-dashboard")}
            className="op-chip py-1.5 px-3 -ml-1 text-[12.5px] font-semibold"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.9} /> Dashboard
          </button>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
            <div className="flex items-start gap-4 min-w-0">
              <CrestMark size={44} />
              <div className="min-w-0">
                <p className="op-rail-sub flex items-center gap-1.5" style={{ color: "var(--acc-deep)" }}><Flag className="h-3 w-3" strokeWidth={2.2} /> Year-end ceremony</p>
                <h1 className="font-bricolage font-extrabold mt-1.5 leading-[1.08]" style={{ fontSize: "clamp(1.7rem,5vw,2.3rem)" }}>
                  Promote the school year
                </h1>
                <p className="text-[13px] mt-2 max-w-xl text-muted-foreground">
                  Roll <span className="font-semibold" style={{ color: "var(--foreground)" }}>{data?.currentYear.id ?? year.yearId}</span> into{" "}
                  <span className="font-semibold" style={{ color: "var(--acc-deep)" }}>{data?.nextYear.id ?? "the next year"}</span> — every student, class and record moves together; the year behind is archived as history.
                </p>
              </div>
            </div>
            {data && (
              <div className="flex gap-5 sm:gap-7">
                <HeaderStat value={data.totals.promoting} label="promote" icon={Users} />
                <HeaderStat value={data.totals.graduating} label="graduate" icon={GraduationCap} />
                <HeaderStat value={data.totals.newSections.length} label="new classes" icon={Sparkles} />
              </div>
            )}
          </div>

          {/* wizard stepper — opaline chips */}
          <ol className="mt-6 flex items-center" aria-label="Stages">
            {STAGES.map((s, i) => {
              const active = stage === i;
              const done = stage > i;
              return (
                <li key={s.key} className={cn("flex items-center", i < STAGES.length - 1 && "flex-1")}>
                  <button
                    onClick={() => setStage(i as 0 | 1 | 2)}
                    className="flex flex-col items-center gap-1.5 group"
                    aria-current={active ? "step" : undefined}
                    aria-label={`Stage ${i + 1}: ${s.label}`}
                  >
                    <span
                      className={cn(
                        "flex h-9 min-w-9 items-center justify-center rounded-full op-num text-[12px] font-bold group-hover:scale-110 transition-transform",
                        active ? "op-chip-on" : done ? "op-chip" : "op-chip op-chip-ghost",
                      )}
                      style={done ? { background: "var(--success)", color: "white", border: "none" } : undefined}
                    >
                      {done ? <Check className="h-4 w-4" strokeWidth={2.6} /> : i + 1}
                    </span>
                    <span className={cn("text-[11.5px] font-semibold whitespace-nowrap", active ? "" : done ? "text-[color:var(--success)]" : "text-[color:var(--muted-foreground)]")}>
                      {s.label}
                    </span>
                  </button>
                  {i < STAGES.length - 1 && (
                    <span
                      className="mx-2 h-[3px] flex-1 rounded-full transition-all duration-500"
                      style={{ background: stage > i ? "var(--success)" : "var(--surface-flat)" }}
                      aria-hidden
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </header>

        {/* ============ body ============ */}
        {error ? (
          <div className="op-card p-4">
            {error.message.includes("already exists") ? (
              <EmptyState icon={CheckCircle2} title="The rollover has already run" hint={error.message} />
            ) : (
              <ErrorState message={error.message} onRetry={refetch} />
            )}
          </div>
        ) : isLoading || !data ? (
          <PromotionSkeleton />
        ) : stage === 0 ? (
          <ReadinessStage data={data} acknowledge={acknowledge} setAcknowledge={setAcknowledge} onNext={() => setStage(1)} blocked={hardBlocked} />
        ) : stage === 1 ? (
          <MapStage data={data} onBack={() => setStage(0)} onNext={() => setStage(2)} />
        ) : (
          <ExecuteStage
            data={data}
            confirmText={confirmText} setConfirmText={setConfirmText}
            hardBlocked={hardBlocked} acknowledge={acknowledge}
            onBack={() => setStage(1)} onAcknowledge={() => { setAcknowledge(true); }}
            canExecute={canExecute} executing={executing} onExecute={execute}
          />
        )}
      </div>
    </div>
  );
}

/* ================= header stat ================= */
function HeaderStat({ value, label, icon: Icon }: { value: number; label: string; icon: LucideIcon }) {
  return (
    <div className="text-center">
      <Icon className="h-4 w-4 mx-auto mb-1" strokeWidth={1.9} style={{ color: "var(--acc-deep)" }} />
      <p className="op-num text-2xl font-bold leading-none">{value}</p>
      <p className="text-[10.5px] text-muted-foreground mt-1">{label}</p>
    </div>
  );
}

/* ================= stage 1 — readiness ================= */
function ReadinessStage({ data, acknowledge, setAcknowledge, onNext, blocked }: {
  data: PreviewData; acknowledge: boolean; setAcknowledge: (v: boolean) => void; onNext: () => void; blocked: boolean;
}) {
  const b = data.blockers;
  const ready = b.unpublishedCount === 0 && b.pendingRequests === 0;
  return (
    <div className="space-y-4">
      <section className="op-card p-5 sm:p-6">
        <h2 className="font-bricolage font-bold text-[19px]">Pre-flight checks</h2>
        <p className="text-[12.5px] mt-1 text-muted-foreground">
          The rollover archives every enrollment with a snapshot of the year. Anything unfinished should be closed first.
        </p>
        <ul className="mt-5 space-y-3">
          <CheckRow
            ok={b.unpublishedCount === 0}
            icon={PenSquare}
            title={b.unpublishedCount === 0 ? "All assessments published" : `${b.unpublishedCount} assessments still unpublished`}
            hint={b.unpublishedCount === 0 ? "Every mark of the year is final and visible." : "Drafts and in-review marks will be frozen into history as-is."}
          />
          <CheckRow
            ok={b.pendingRequests === 0}
            icon={Flag}
            title={b.pendingRequests === 0 ? "No pending student requests" : `${b.pendingRequests} student requests still pending`}
            hint={b.pendingRequests === 0 ? "The request queue is clear." : "Pending requests stay open across the rollover — they are not lost."}
          />
          <CheckRow ok icon={CalendarClock} title="Terms & year structure verified" hint={`${data.currentYear.id} closes ${new Date(data.currentYear.endDate).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`} />
          <CheckRow ok icon={BookOpen} title="Structure carries over" hint={`${data.carried.assignments} subject assignments · ${data.carried.timetableSlots} timetable slots · ${data.carried.teachers} teachers.`} />
        </ul>

        {/* unpublished list */}
        {b.unpublishedAssessments.length > 0 && (
          <div className="mt-5 rounded-2xl border overflow-hidden" style={{ borderColor: "color-mix(in srgb, var(--warning) 35%, transparent)" }}>
            <p className="text-[11px] font-semibold px-3.5 py-2" style={{ background: "var(--warning-soft)", color: "var(--warning)" }}>
              Unpublished — showing {Math.min(6, b.unpublishedAssessments.length)} of {b.unpublishedCount}
            </p>
            <ul className="divide-y divide-border max-h-48 overflow-y-auto scroll-slim bg-card">
              {b.unpublishedAssessments.slice(0, 6).map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-3.5 py-2">
                  <StatusPill status={a.status} size="sm" />
                  <span className="text-[12.5px] font-medium truncate flex-1">{a.name} · {a.subject}</span>
                  <span className="text-[10.5px] text-muted-foreground truncate hidden sm:block">{a.sectionLabel} · {a.teacher}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* acknowledge */}
        {b.unpublishedCount > 0 && (
          <label className="mt-5 flex items-start gap-3 rounded-2xl border border-dashed p-3.5 cursor-pointer" style={{ borderColor: "color-mix(in srgb, var(--warning) 45%, transparent)", background: "var(--warning-soft)" }}>
            <input
              type="checkbox"
              checked={acknowledge}
              onChange={(e) => setAcknowledge(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[color:var(--warning)]"
            />
            <span className="text-[13px]">
              <span className="font-semibold">Proceed with unpublished marks.</span>{" "}
              <span className="text-muted-foreground">They stay in history exactly as they are — drafts never become visible to students.</span>
            </span>
          </label>
        )}
      </section>

      <div className="flex justify-end">
        <button onClick={onNext} disabled={blocked} className="op-btn h-11 px-6 gap-2 disabled:opacity-50">
          Review the map <ChevronRight className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
      {blocked && <p className="text-[11px] text-muted-foreground text-right flex items-center justify-end gap-1.5"><AlertTriangle className="h-3.5 w-3.5" style={{ color: "var(--warning)" }} /> Acknowledge the unpublished marks (or publish them) to continue.</p>}
      {ready && <p className="text-[11px] text-muted-foreground text-right flex items-center justify-end gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" style={{ color: "var(--success)" }} /> Everything is clean — the school is ready.</p>}
    </div>
  );
}

function CheckRow({ ok, icon: Icon, title, hint }: { ok: boolean; icon: LucideIcon; title: string; hint: string }) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={cn("shrink-0 flex h-8 w-8 items-center justify-center mt-0.5", ok ? "op-acc-green op-gem-sm" : "op-acc-coral op-gem-sm")}
      >
        {ok ? <CheckCircle2 className="h-4 w-4" strokeWidth={2.2} /> : <AlertTriangle className="h-4 w-4" strokeWidth={2.2} />}
      </span>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold flex items-center gap-2">
          {title}
          <Icon className="h-3.5 w-3.5 opacity-40" strokeWidth={1.75} aria-hidden />
        </p>
        <p className="text-[11px] text-muted-foreground mt-0.5">{hint}</p>
      </div>
    </li>
  );
}

/* ================= stage 2 — the map ================= */
function MapStage({ data, onBack, onNext }: { data: PreviewData; onBack: () => void; onNext: () => void }) {
  const promoting = data.movements.filter((m) => m.toGrade);
  const graduating = data.movements.find((m) => !m.toGrade);
  return (
    <div className="space-y-4">
      {/* movement columns */}
      <section className="op-card p-5 sm:p-6">
        <h2 className="font-bricolage font-bold text-[19px]">The class map</h2>
        <p className="text-[12.5px] mt-1 text-muted-foreground">
          Sections move as a whole — roll numbers, class teachers and rhythms carry with the students.
        </p>
        <div className="mt-5 overflow-x-auto scroll-x-hidden">
          <div className="flex items-stretch gap-2 min-w-max">
            {promoting.map((m, i) => (
              <div key={m.fromGrade} className="flex items-stretch gap-2">
                <GradeCard movement={m} />
                {i < promoting.length - 1 && (
                  <div className="flex items-center" aria-hidden><ArrowRight className="h-4 w-4 opacity-30" strokeWidth={2} /></div>
                )}
              </div>
            ))}
            <div className="flex items-center" aria-hidden><ArrowRight className="h-4 w-4 opacity-30" strokeWidth={2} /></div>
            {/* graduating column — the trophy card */}
            <div className="w-[210px] op-card op-wash p-4 relative overflow-hidden">
              <div className="relative">
                <p className="op-rail-sub flex items-center gap-1.5" style={{ color: "var(--acc-deep)" }}><Trophy className="h-3 w-3" strokeWidth={2.2} /> Graduating</p>
                <p className="op-num text-3xl font-bold mt-1" style={{ color: "var(--acc-deep)" }}>{graduating?.studentCount ?? 0}</p>
                <p className="text-[10.5px] text-muted-foreground mt-0.5">Grade 12 · {data.graduates.withDistinction} with distinction (≥ 85)</p>
                {data.graduates.top.length > 0 && (
                  <ul className="mt-3 space-y-1.5 pt-2.5" style={{ borderTop: "1px solid var(--op-edge)" }}>
                    {data.graduates.top.slice(0, 3).map((t, i) => (
                      <li key={t.id} className="flex items-center gap-2">
                        <span className="op-num text-[11px] font-bold w-4 text-center">{i + 1}</span>
                        <span className="text-[12.5px] truncate flex-1">{titleCaseName(t.fullName)}</span>
                        <span className="op-num text-[11px] font-semibold" style={{ color: "var(--acc-deep)" }}>{t.average}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* new sections + carried structure */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="op-card p-5">
          <h3 className="font-bricolage font-bold text-[16px] flex items-center gap-2"><Sparkles className="h-4 w-4" style={{ color: "var(--acc-deep)" }} strokeWidth={2} /> New sections</h3>
          {data.totals.newSections.length === 0 ? (
            <p className="text-[12.5px] mt-2 text-muted-foreground">No new classes needed — the next grades already have matching sections.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {data.movements.flatMap((m) => m.newSections).map((s) => (
                <li key={s.id} className="flex items-center gap-3 rounded-2xl px-3 py-2.5" style={{ background: "var(--acc-soft)" }}>
                  <span className="op-num text-[18px] font-bold" style={{ color: "var(--acc-deep)" }}>{s.id}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] text-muted-foreground">from {s.fromSection} · room {s.room}</p>
                    <p className="text-[10.5px] text-muted-foreground">{s.classTeacherCarried ? "Class teacher moves up with the class" : "Needs a class teacher"}</p>
                  </div>
                  <span className="op-chip-on op-chip text-[10px] font-bold">NEW</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="op-card p-5">
          <h3 className="font-bricolage font-bold text-[16px] flex items-center gap-2"><ShieldCheck className="h-4 w-4" style={{ color: "var(--success)" }} strokeWidth={2} /> What carries over</h3>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <CarryStat value={data.carried.assignments} label="subject assignments" />
            <CarryStat value={data.carried.timetableSlots} label="timetable slots" />
            <CarryStat value={data.carried.teachers} label="teachers" />
          </div>
          <p className="text-[10.5px] text-muted-foreground mt-3">
            History is preserved too — every archived enrollment gets a snapshot with average, attendance, rank and subject ledger.
          </p>
        </section>
      </div>

      <div className="flex items-center justify-between">
        <button onClick={onBack} className="op-btn op-btn-soft h-11 px-5">Back</button>
        <button onClick={onNext} className="op-btn h-11 px-6 gap-2">To the ceremony <ChevronRight className="h-4 w-4" strokeWidth={2} /></button>
      </div>
    </div>
  );
}

function GradeCard({ movement: m }: { movement: Movement }) {
  return (
    <div className="w-[210px] op-card p-4">
      <p className="op-rail-sub">Grade {m.fromLevel}</p>
      <div className="flex items-baseline gap-1.5 mt-0.5">
        <p className="op-num text-3xl font-bold">{m.studentCount}</p>
        <p className="text-[10.5px] text-muted-foreground">students</p>
      </div>
      <ul className="mt-3 space-y-1">
        {m.sections.map((s) => (
          <li key={s.from} className="flex items-center gap-2 text-[12.5px]">
            {s.isNew ? (
              <Sparkles className="h-3 w-3 shrink-0" style={{ color: "var(--acc-deep)" }} strokeWidth={2.2} />
            ) : (
              <Circle className="h-2.5 w-2.5 shrink-0" fill="currentColor" strokeWidth={0} style={{ color: "#0d9488" }} />
            )}
            <span className="op-num font-bold">{s.from}</span>
            <ArrowRight className="h-3 w-3 opacity-40" strokeWidth={2} />
            <span className="op-num font-bold" style={s.isNew ? { color: "var(--acc-deep)" } : undefined}>{s.to}</span>
            <span className="text-[10.5px] text-muted-foreground ml-auto op-num">{s.roster}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CarryStat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-2xl p-3" style={{ background: "color-mix(in srgb, var(--success) 9%, transparent)" }}>
      <p className="op-num text-xl font-bold" style={{ color: "var(--success)" }}>{value}</p>
      <p className="text-[10.5px] text-muted-foreground mt-0.5 leading-tight">{label}</p>
    </div>
  );
}

/* ================= stage 3 — execute ================= */
function ExecuteStage({
  data, confirmText, setConfirmText, hardBlocked, acknowledge, onBack, onAcknowledge, canExecute, executing, onExecute,
}: {
  data: PreviewData; confirmText: string; setConfirmText: (v: string) => void;
  hardBlocked: boolean; acknowledge: boolean;
  onBack: () => void; onAcknowledge: () => void; canExecute: boolean; executing: boolean; onExecute: () => void;
}) {
  return (
    <div className="space-y-4">
      <section className="op-card op-wash p-5 sm:p-6">
        <div className="flex items-start gap-3.5">
          <span className="op-acc-coral op-gem shrink-0">
            <Lock className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <div>
            <h2 className="font-bricolage font-bold text-[19px]">The ceremony</h2>
            <p className="text-[13.5px] mt-1 text-muted-foreground">
              This step promotes <span className="font-semibold" style={{ color: "var(--foreground)" }}>{data.totals.promoting} students</span>, graduates{" "}
              <span className="font-semibold" style={{ color: "var(--foreground)" }}>{data.totals.graduating}</span>
              {data.totals.newSections.length > 0 && <>, creates <span className="font-semibold" style={{ color: "var(--acc-deep)" }}>{data.totals.newSections.join(", ")}</span></>} and archives{" "}
              <span className="font-semibold" style={{ color: "var(--foreground)" }}>{data.currentYear.id}</span> as history.
              It is permanent and cannot be undone.
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="promote-confirm" className="text-[13px] font-semibold">
              Type <span className="op-acc-coral op-chip py-0.5 px-2 text-[11px] font-bold">PROMOTE</span> to confirm
            </label>
            <input
              id="promote-confirm"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="PROMOTE"
              autoComplete="off"
              spellCheck={false}
              className="op-input max-w-xs op-num font-bold tracking-[0.08em]"
              disabled={hardBlocked}
            />
          </div>

          {hardBlocked && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed p-3.5" style={{ borderColor: "color-mix(in srgb, var(--warning) 45%, transparent)", background: "var(--warning-soft)" }}>
              <p className="text-[13px] flex-1 min-w-[220px]">
                <span className="font-semibold">{data.blockers.unpublishedCount} unpublished assessments.</span>{" "}
                <span className="text-muted-foreground">Resolve or acknowledge them on the Readiness stage first.</span>
              </p>
              <button onClick={onAcknowledge} className="op-btn op-btn-soft py-1.5 px-3.5 text-[12px]">Acknowledge &amp; unlock</button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button onClick={onBack} className="op-btn op-btn-soft h-11 px-5">Back to the map</button>
            <button
              onClick={onExecute}
              disabled={!canExecute}
              className="op-btn h-11 px-6 gap-2 disabled:opacity-50"
            >
              {executing ? <Loader2 className="h-4 w-4 animate-spin" /> : <PartyPopper className="h-4 w-4" />}
              {executing ? "Promoting the school…" : `Promote to ${data.nextYear.id}`}
            </button>
            {acknowledge && !hardBlocked && (
              <span className="text-[11px] text-muted-foreground flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" style={{ color: "var(--warning)" }} /> proceeding with unpublished marks acknowledged</span>
            )}
          </div>
        </div>
      </section>

      <section className="op-card p-5">
        <h3 className="font-bricolage font-bold text-[16px]">What happens, in order</h3>
        <ol className="mt-3 space-y-2.5">
          {[
            `Every enrollment in ${data.currentYear.id} is archived with a full snapshot — average, attendance, class rank, subject ledger.`,
            `Grade 9–11 students receive new enrollments in their next-grade section (roll numbers preserved).`,
            `Grade 12 students graduate — their records stay searchable as alumni history.`,
            data.totals.newSections.length ? `New sections ${data.totals.newSections.join(", ")} open, class teachers carried over.` : `All target sections already exist.`,
            `${data.carried.assignments} subject assignments and ${data.carried.timetableSlots} timetable slots are created for ${data.nextYear.id}.`,
            `The whole school is notified and the event is written to the audit trail.`,
          ].map((step, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="op-gem-sm shrink-0 op-num text-[11px] font-bold">{i + 1}</span>
              <p className="text-[12.5px] pt-1">{step}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

/* ================= done state ================= */
function CeremonyDone({ result, onBack, onIntake }: { result: ExecuteResult; onBack: () => void; onIntake: () => void }) {
  return (
    <div className="op-acc-gold mx-auto max-w-[640px] px-4 sm:px-6 py-10">
      <div className="op-card op-card-e3 op-wash text-center p-8 sm:p-10">
        <div className="absolute top-5 left-5"><CrestMark size={40} /></div>
        <div className="relative">
          <div className="mx-auto op-gem-lg">
            <PartyPopper className="h-9 w-9" strokeWidth={1.75} />
          </div>
          <p className="op-rail-sub mt-5" style={{ color: "var(--acc-deep)" }}>The ceremony is complete</p>
          <h1 className="font-bricolage font-extrabold mt-2" style={{ fontSize: "clamp(1.9rem,3.6vw,2.6rem)" }}>Welcome to {result.promotedTo}</h1>
          <p className="text-[14px] mt-3 max-w-md mx-auto text-muted-foreground">
            The school has been promoted. Always more, always better — for God &amp; our country.
          </p>

          <div className="mt-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <DoneStat value={result.promoted} label="promoted" />
            <DoneStat value={result.graduated} label="graduated" />
            <DoneStat value={result.snapshotsWritten} label="history snapshots" />
            <DoneStat value={result.newSections.length} label="new classes" />
          </div>

          {result.newSections.length > 0 && (
            <p className="text-[11px] text-muted-foreground mt-4 op-num">
              New sections opened: <span className="font-bold">{result.newSections.join(" · ")}</span>
            </p>
          )}

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button onClick={onBack} className="op-btn h-11 px-6 gap-2">
              Go to the new-year dashboard <ChevronRight className="h-4 w-4" strokeWidth={2} />
            </button>
            <button onClick={() => onIntake()} className="op-btn op-btn-soft h-11 px-6 gap-2">
              <GraduationCap className="h-4 w-4" strokeWidth={1.9} style={{ color: "var(--success)" }} />
              Begin Grade 9 intake
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DoneStat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-2xl px-3 py-3.5" style={{ background: "color-mix(in srgb, var(--card) 82%, transparent)", border: "1.5px solid color-mix(in srgb, var(--acc) 28%, transparent)" }}>
      <p className="op-num text-2xl font-bold" style={{ color: "var(--acc-deep)" }}>{value}</p>
      <p className="text-[10.5px] text-muted-foreground mt-0.5">{label}</p>
    </div>
  );
}

/* ================= skeleton ================= */
function PromotionSkeleton() {
  return (
    <div className="space-y-4" aria-busy>
      <SkeletonBlock className="h-52 rounded-[1.5rem]" />
      <div className="grid md:grid-cols-2 gap-4">
        <SkeletonBlock className="h-64 rounded-[1.5rem]" />
        <SkeletonBlock className="h-64 rounded-[1.5rem]" />
      </div>
      <SkeletonBlock className="h-40 rounded-[1.5rem]" />
    </div>
  );
}
