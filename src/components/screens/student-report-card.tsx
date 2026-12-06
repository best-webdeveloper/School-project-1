"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, BadgeCheck, Printer, ShieldCheck, CalendarDays, Archive, Landmark } from "lucide-react";
import { api, useNav } from "@/lib/store";
import type { SessionUser } from "@/lib/auth";
import { CrestMark, ErrorState, SkeletonBlock, titleCaseName } from "@/components/school/atoms";
import { HoloRing, SparkleStar } from "@/components/spatial/dimension";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/* ---------- exact API payload shape (verified against route) ---------- */
type ReportData = {
  school: { name: string; short: string; city: string; motto: string; principal: string };
  student: { id: string; fullName: string; sex: string; guardianName: string | null; avatarColor: string | null };
  enrollment: {
    academicYear: string; term: string; sectionLabel: string; stream: string | null;
    rollNumber: number; room: string | null;
    classTeacher: { fullName: string; subjectTaught: string } | null;
  };
  subjects: {
    subject: { id: string; name: string; code: string; color: string; icon: string };
    teacher: { fullName: string } | null;
    assessments: { name: string; score: number; max: number; date: string }[];
    average: number | null;
    band: string | null;
  }[];
  average: number | null;
  band: string | null;
  rank: { position: number; total: number; percentile: number } | null;
  attendance: { present: number; absent: number; late: number; excused: number; total: number; rate: number };
  achievements: { title: string; tier: string; date: string }[];
  terms: { id: string; name: string; isCurrent: boolean }[];
  activeTermId: string | null;
  archived: { isArchived: boolean; archivedOn: string | null; teachers: string[] };
  years: { id: string; enrollmentId: string | null; isCurrent: boolean; label: string }[];
  remark: string;
  generatedAt: string;
};

// document palette — a certificate is printed on paper, light always
const INK = "#2d2440";
const VIOLET_DOC = "#6d28d9";
const GOLD_DOC = "#b47f33";
const RULE = "#e5ddc9";

// ============================================================
// THE SEAL — gold wax seal with a static text ring
// ============================================================
function SealStamp() {
  return (
    <div className="relative h-[86px] w-[86px]" aria-hidden>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <defs>
          <path id="seal-ring" d="M 50,50 m -36,0 a 36,36 0 1,1 72,0 a 36,36 0 1,1 -72,0" />
        </defs>
        <circle cx="50" cy="50" r="47" fill="none" stroke={GOLD_DOC} strokeWidth="1.6" opacity="0.55" />
        <circle cx="50" cy="50" r="29" fill="none" stroke={GOLD_DOC} strokeWidth="1.2" opacity="0.55" />
        <text fontSize="7.2" fontWeight="700" fill={GOLD_DOC} letterSpacing="1.6" fontFamily="var(--font-data), monospace">
          <textPath href="#seal-ring" startOffset="2%">ST · DANIEL COMBONI · HAWASSA · CSSS ·</textPath>
        </text>
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">
        <CrestMark size={34} />
      </span>
    </div>
  );
}

// ============================================================
// SCREEN — THE CERTIFICATE VAULT (PRISM v6 · gold world).
// Gold arcade chrome around a bright paper certificate:
// passport-edge frame, holographic crest halo, holo big
// stats, gem-socketed commendations. The paper itself stays
// print-clean — every decor layer is print:hidden.
// ============================================================
export function StudentReportCard({ studentId }: { studentId?: string }) {
  const nav = useNav();
  const [termId, setTermId] = useState<string | null>(null);
  const [enrollmentId, setEnrollmentId] = useState<string | null>(null);
  // role-aware back button (shared query cache — no extra fetch in practice)
  const { data: boot } = useQuery<{ user: SessionUser }>({
    queryKey: ["bootstrap"],
    queryFn: () => api<{ user: SessionUser }>("/api/bootstrap"),
    staleTime: 60_000,
  });
  const { data, isLoading, error, refetch } = useQuery<ReportData>({
    queryKey: ["report-card", studentId ?? "self", termId ?? "current", enrollmentId ?? "live"],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (studentId) sp.set("studentId", studentId);
      if (termId && !enrollmentId) sp.set("termId", termId);
      if (enrollmentId) sp.set("enrollmentId", enrollmentId);
      const qs = sp.toString();
      return api<ReportData>(`/api/student/report-card${qs ? `?${qs}` : ""}`);
    },
  });

  if (isLoading) return <ReportSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  const isArchived = data.archived?.isArchived === true;
  const hasResults = data.subjects.some((s) => s.assessments.length > 0 || (isArchived && s.average !== null));
  const viewerRole = boot?.user?.role;
  const isGuardianViewer = viewerRole === "GUARDIAN";

  function switchYear(enrId: string | null) {
    setEnrollmentId(enrId);
    setTermId(null);
  }

  return (
    <div className="op-acc-gold px-4 pt-7 pb-6 max-w-xl mx-auto space-y-4">
      {/* ---------- toolbar (screen only) — the ONE rail ---------- */}
      <div className="print:hidden op-rise px-1">
        <div className="op-rail">
          <div className="min-w-0">
            <p className="op-rail-sub">Academic record · {data.enrollment.academicYear}</p>
            <h1 className="font-bricolage dim-holo mt-1 text-[clamp(1.8rem,7vw,2.3rem)] font-extrabold leading-[1.02]" style={{ "--acc": "#f59e0b", "--acc-2": "#fcd34d" } as React.CSSProperties}>Report card</h1>
          </div>
          <button
            onClick={() => window.print()}
            className="op-btn shrink-0 gap-2 py-2.5 px-4 text-[12.5px]"
          >
            <Printer className="h-4 w-4" strokeWidth={2} />
            Print
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {/* ---- year switcher (current + archived years) ---- */}
          {(data.years?.length ?? 0) > 1 && (
            <Select
              value={enrollmentId ?? "CURRENT"}
              onValueChange={(v) => switchYear(v === "CURRENT" ? null : v)}
            >
              <SelectTrigger
                className="op-chip h-9 w-[200px] rounded-full text-[12px] font-semibold"
                aria-label="Choose academic year"
              >
                <Landmark className="mr-1 h-3.5 w-3.5 shrink-0" strokeWidth={1.9} style={{ color: "var(--acc-deep)" }} />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.years.map((y) => (
                  <SelectItem key={y.id} value={y.enrollmentId ?? "CURRENT"} className="text-[12.5px]">
                    {y.label}
                    {y.isCurrent ? " · current" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {/* ---- term switcher — op-chip pills ---- */}
          {!isArchived && (data.terms?.length ?? 0) > 1 && (
            <div className="flex items-center gap-1.5" role="group" aria-label="Choose semester">
              <CalendarDays className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden />
              {data.terms.map((t) => {
                const active = data.activeTermId === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTermId(t.id)}
                    aria-pressed={active}
                    className={cn("op-chip op-press gap-1.5 py-1.5 px-3 text-[11px]", active ? "op-chip-on" : "op-chip-ghost")}
                  >
                    {t.name}
                    {t.isCurrent && !active && (
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--acc-2)" }} aria-label="current semester" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
          <button
            onClick={() => nav.navigate(isGuardianViewer ? "home" : studentId ? "admin-student" : "me-hub", studentId && !isGuardianViewer ? { studentId } : undefined)}
            className="op-btn op-btn-soft ml-auto shrink-0 py-2 px-3.5 text-[12px]"
          >
            {isGuardianViewer ? "Back" : studentId ? "Back" : "Profile"}
          </button>
        </div>
      </div>

      {/* ============================================================
         THE CERTIFICATE — bright paper, violet ink, gold seal
         ============================================================ */}
      <article
        className="op-passport-edge relative mx-auto w-full overflow-hidden rounded-[10px]"
        style={{
          background: "#fffcf4",
          color: INK,
          /* paper depth + passport-edge inset highlight + gold ambient glow
             + double slab extrusion — the vault pedestal (screen only) */
          boxShadow: "var(--op-e3), inset 0 1px 0 rgba(255, 255, 255, .55), 0 0 26px -6px rgba(180, 127, 51, .42), 0 5px 0 -2px var(--slab), 0 8px 0 -3px var(--slab-deep)",
        }}
      >
        {/* double-rule frame + guilloché */}
        <div className="absolute inset-[9px] border pointer-events-none" style={{ borderColor: VIOLET_DOC }} />
        <div className="absolute inset-[13px] border pointer-events-none" style={{ borderColor: `color-mix(in srgb, ${GOLD_DOC} 55%, transparent)` }} />
        <div className="absolute inset-[9px] guilloche pointer-events-none" style={{ opacity: 0.13 }} />

        <div className="relative px-6 py-9 sm:px-10">

          {/* ---------- letterhead ---------- */}
          <header className="flex items-start justify-between gap-4 pb-5" style={{ borderBottom: `2px solid ${VIOLET_DOC}` }}>
            <div className="flex items-center gap-4">
              {/* the crest seated in a rotating holographic halo — screen chrome only */}
              <span className="relative z-0 inline-grid shrink-0 place-items-center">
                <span aria-hidden className="pointer-events-none absolute inset-0 print:hidden">
                  <HoloRing size={110} className="left-1/2 top-1/2 ml-[7px] -translate-x-1/2 -translate-y-1/2" opacity={0.7} />
                  <SparkleStar color="#fcd34d" size={13} className="-top-1 -right-2" delay={0.9} />
                </span>
                <span className="relative z-10">
                  <CrestMark size={52} />
                </span>
              </span>
              <div className="relative z-10">
                <h2 className="font-fraunces text-[17px] font-bold leading-snug" style={{ color: VIOLET_DOC }}>
                  {data.school.name}
                </h2>
                <p className="font-data mt-1 text-[9.5px] font-semibold uppercase tracking-[0.16em]" style={{ color: GOLD_DOC }}>
                  {data.school.city}
                </p>
                <p className="font-fraunces mt-0.5 text-[10px] italic" style={{ color: "#7a7160" }}>{data.school.motto}</p>
              </div>
            </div>
            <div className="relative z-10 shrink-0 text-right">
              <p className="font-data text-[9px] font-bold uppercase tracking-[0.2em]" style={{ color: VIOLET_DOC }}>Report Card</p>
              <p className="font-data mt-1 text-[11px] font-bold">{data.enrollment.term} · {data.enrollment.academicYear}</p>
              {isArchived ? (
                <p className="mt-1 inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-data text-[8px] font-bold uppercase tracking-[0.12em]" style={{ borderColor: GOLD_DOC, color: GOLD_DOC, background: "#f7f2e6" }}>
                  <Archive className="h-2.5 w-2.5" strokeWidth={2.4} /> Archived
                </p>
              ) : (
                <p className="font-data mt-0.5 text-[8.5px]" style={{ color: "#7a7160" }}>
                  {new Date(data.generatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </p>
              )}
            </div>
          </header>

          {/* ---------- identity ---------- */}
          <section className="mt-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-2" aria-label="Student identity">
            <div className="min-w-0">
              <p className="font-fraunces text-[22px] font-bold leading-tight">{titleCaseName(data.student.fullName)}</p>
              <p className="font-data mt-1.5 text-[10px] font-semibold tracking-[0.08em]" style={{ color: "#545064" }}>
                {data.student.id} · {data.enrollment.sectionLabel}
                {data.enrollment.stream ? ` · ${data.enrollment.stream}` : ""}
              </p>
            </div>
            <dl className="grid grid-cols-3 gap-x-6 self-end">
              {[
                { k: "Roll", v: String(data.enrollment.rollNumber).padStart(2, "0") },
                { k: "Class", v: data.enrollment.sectionLabel.replace("Grade ", "") },
                { k: "Room", v: data.enrollment.room ?? "—" },
              ].map((it) => (
                <div key={it.k} className="text-center">
                  <dt className="font-data text-[7.5px] font-bold uppercase tracking-[0.18em]" style={{ color: GOLD_DOC }}>{it.k}</dt>
                  <dd className="font-data text-[15px] font-bold tabular-nums">{it.v}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* ---------- summary medallions ---------- */}
          <section className="mt-6 grid grid-cols-3 gap-2.5" aria-label="Semester summary">
            <SummaryBlock label="AVERAGE" value={data.average !== null ? data.average.toFixed(1) : "—"} unit="/100" note={data.band ?? "Pending"} />
            <SummaryBlock label="RANK" value={data.rank ? `${data.rank.position}` : "—"} unit={data.rank ? `/${data.rank.total}` : ""} note={data.rank ? `TOP ${100 - data.rank.percentile}%` : "Pending"} />
            <SummaryBlock label="ATTENDANCE" value={isArchived ? (data.attendance.rate ? data.attendance.rate.toFixed(1) : "—") : data.attendance.rate.toFixed(1)} unit="%" note={`${data.attendance.total} DAYS`} />
          </section>

          {/* ---------- subjects — bars + grade chips ---------- */}
          <section className="mt-7" aria-label="Subject results">
            <h3 className="font-data pb-2 text-[9px] font-bold uppercase tracking-[0.22em]" style={{ color: VIOLET_DOC, borderBottom: `1.5px solid ${RULE}` }}>
              {isArchived ? "Subject results — year-end" : "Subject results — continuous assessment"}
            </h3>

            {!hasResults ? (
              <p className="py-6 text-center text-[12px] italic" style={{ color: "#8a8578" }}>
                {isArchived ? "No results were recorded in this year's snapshot." : "No published results this semester yet — the ledger fills in as teachers publish assessments."}
              </p>
            ) : (
              <ul className="mt-1">
                {data.subjects.map((s, i) => (
                  <li
                    key={s.subject.id}
                    className="flex items-center gap-3 py-2.5"
                    style={{ borderTop: i === 0 ? "none" : `1px solid ${RULE}` }}
                  >
                    {/* color comet */}
                    <span className="h-7 w-[4px] shrink-0 rounded-full" style={{ background: s.subject.color }} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-[12.5px] font-bold">{s.subject.name}</p>
                        <p className="font-data shrink-0 text-[13.5px] font-bold tabular-nums" style={{ color: s.subject.color }}>
                          {s.average !== null ? s.average.toFixed(1) : "—"}
                        </p>
                      </div>
                      {/* the score bar — subject color */}
                      <div className="mt-1.5 h-[6px] w-full overflow-hidden rounded-full" style={{ background: "#efeae0" }}>
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.min(100, s.average ?? 0)}%`, background: s.subject.color }}
                        />
                      </div>
                      {/* assessments — tiny score chips (live ledger only) */}
                      {!isArchived && s.assessments.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1">
                          {s.assessments.map((a, ai) => (
                            <span key={ai} className="font-data text-[9px] whitespace-nowrap" style={{ color: "#545064" }}>
                              {a.name} <b>{a.score}</b><span style={{ color: "#8a8578" }}>/{a.max}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    {/* the grade chip */}
                    <span
                      className="hidden w-[64px] shrink-0 rounded-md px-1.5 py-1 text-center font-data text-[9px] font-bold uppercase tracking-[0.08em] sm:inline-block"
                      style={{
                        background: s.band ? `color-mix(in srgb, ${s.subject.color} 13%, white)` : "transparent",
                        color: s.band ? s.subject.color : "#8a8578",
                      }}
                    >
                      {s.band ?? "—"}
                    </span>
                  </li>
                ))}
                {isArchived && data.archived.teachers.length > 0 && (
                  <li className="pt-3 font-data text-[9px] leading-relaxed" style={{ color: "#7a7160", borderTop: `1px solid ${RULE}` }}>
                    <b className="uppercase tracking-[0.14em]" style={{ color: GOLD_DOC }}>Taught by</b>{" "}
                    {data.archived.teachers.map((t) => titleCaseName(t)).join(" · ")}
                  </li>
                )}
              </ul>
            )}
          </section>

          {/* ---------- achievements ---------- */}
          {data.achievements.length > 0 && (
            <section className="mt-6" aria-label="Achievements">
              <h3 className="font-data pb-2 text-[9px] font-bold uppercase tracking-[0.22em]" style={{ color: VIOLET_DOC, borderBottom: `1.5px solid ${RULE}` }}>
                Commendations
              </h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {data.achievements.map((a, i) => (
                  <li key={i} className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5" style={{ borderColor: `color-mix(in srgb, ${GOLD_DOC} 40%, transparent)`, background: "#f9f4e6" }}>
                    {/* gold gem socket on screen; the flat gold icon stays for print */}
                    <span aria-hidden className="print:hidden">
                      <span className="op-gem-sm" style={{ "--acc": "#f59e0b", "--acc-deep": "#b45309" } as React.CSSProperties}>
                        <Award className="h-4 w-4" strokeWidth={2} />
                      </span>
                    </span>
                    <Award className="hidden h-3.5 w-3.5 shrink-0 print:inline-block!" style={{ color: GOLD_DOC }} strokeWidth={2} />
                    <span className="text-[11px] font-semibold">{a.title}</span>
                    <span className="rounded-full px-1.5 py-0.5 font-data text-[8px] font-bold uppercase tracking-wider" style={{ background: "#f3ead8", color: GOLD_DOC }}>
                      {a.tier}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* ---------- remark + seal ---------- */}
          <section className="mt-7" aria-label="Class teacher remark">
            <h3 className="font-data pb-2 text-[9px] font-bold uppercase tracking-[0.22em]" style={{ color: VIOLET_DOC, borderBottom: `1.5px solid ${RULE}` }}>
              Class teacher&apos;s remark
            </h3>
            <div className="mt-4 flex items-end justify-between gap-6">
              <div className="min-w-0">
                <p className="font-fraunces text-[13.5px] italic leading-relaxed" style={{ color: "#3a3450" }}>
                  &ldquo;{data.remark}&rdquo;
                </p>
                <p className="mt-3 font-data text-[10px] font-bold">{data.enrollment.classTeacher ? titleCaseName(data.enrollment.classTeacher.fullName) : "Class teacher"}</p>
                <p className="mt-1 inline-block w-44 border-t pt-1 font-data text-[8.5px] uppercase tracking-[0.14em]" style={{ borderColor: "#9aa39c" }}>
                  Class teacher · {data.enrollment.classTeacher?.subjectTaught ?? ""}
                </p>
              </div>
              <div className="shrink-0 text-center">
                <SealStamp />
                <p className="mt-1 font-data text-[7px] uppercase tracking-[0.2em]" style={{ color: GOLD_DOC }}>School seal</p>
              </div>
            </div>
          </section>

          {/* ---------- footer strip ---------- */}
          <footer className="mt-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-3 font-data text-[8px]" style={{ borderTop: `1.5px solid ${RULE}`, color: "#8a8578" }}>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3 w-3" style={{ color: VIOLET_DOC }} />
              {isArchived
                ? `Sealed ${data.archived.archivedOn ? new Date(data.archived.archivedOn).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "at year-end"} · ${data.student.id}`
                : `Verified record · ${data.student.id}`}
            </span>
            <span>{data.school.principal}</span>
            <span className="inline-flex items-center gap-1.5">
              <BadgeCheck className="h-3 w-3" style={{ color: VIOLET_DOC }} />
              {data.school.short} OS
            </span>
          </footer>
        </div>
      </article>

      {/* screen-only hint */}
      <p className="print:hidden op-rise op-rise-2 text-center text-[11px] text-muted-foreground">
        {isArchived ? "Archived snapshot — frozen exactly as recorded then." : "Every figure traces to a published assessment."}
      </p>
    </div>
  );
}

// ---------- one summary medallion ----------
function SummaryBlock({ label, value, unit, note }: { label: string; value: string; unit?: string; note: string }) {
  return (
    <div
      className="rounded-2xl px-3 py-3 text-center"
      style={{ background: "#f8f3e6", boxShadow: `inset 0 0 0 1px ${RULE}` }}
    >
      <p className="font-data text-[7.5px] font-bold uppercase tracking-[0.2em]" style={{ color: GOLD_DOC }}>{label}</p>
      <p
        className="op-num dim-holo font-fraunces mt-1.5 text-[24px] font-bold leading-none print:text-[#b47f33]!"
        style={{ "--acc": "#f59e0b", "--acc-2": "#fcd34d" } as React.CSSProperties}
      >
        {value}
        {unit && <span className="font-data text-[10px] font-semibold" style={{ color: "#8a8578" }}>{unit}</span>}
      </p>
      <p className="font-data mt-1.5 text-[8px] font-semibold uppercase tracking-[0.1em]" style={{ color: "#7a7160" }}>{note}</p>
    </div>
  );
}

// ---------- skeleton ----------
function ReportSkeleton() {
  return (
    <div className="mx-auto max-w-xl px-4 pt-7 pb-6 space-y-4" aria-busy="true" aria-label="Loading report card">
      <div className="print:hidden flex items-center justify-between">
        <div className="space-y-2">
          <SkeletonBlock className="h-3 w-44 rounded-full" />
          <SkeletonBlock className="h-8 w-48 rounded-xl" />
        </div>
        <SkeletonBlock className="h-9 w-28 rounded-full" />
      </div>
      <SkeletonBlock className="h-[880px] rounded-[10px]" />
    </div>
  );
}
