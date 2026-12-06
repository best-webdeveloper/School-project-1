"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft, Award, CalendarCheck, CalendarX, ChevronLeft, ChevronRight, FolderOpen,
  MessageSquare, ScrollText, UserRound, AlertTriangle, type LucideIcon,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { EmptyState, ErrorState, InitialsAvatar, Ring, SkeletonBlock, SubjectIcon, titleCaseName } from "@/components/school/atoms";
import { cn } from "@/lib/utils";

/* ---------- exact API payload shape (verified against route) ---------- */
type ChildFile = {
  child: {
    id: string; fullName: string; sex: string; relation: string; avatarColor: string | null;
    sectionLabel: string; stream: string | null; room: string | null; rollNumber: number;
    classTeacher: { fullName: string; subjectTaught: string } | null;
  };
  attendance: {
    summary: { present: number; absent: number; late: number; excused: number; total: number; rate: number };
    days: { date: string; present: number; late: number; absent: number; excused: number; level: number }[];
    recentDays: { date: string; status: string; note: string | null; teacher: string | null }[];
  };
  subjects: {
    subject: { id: string; name: string; color: string; icon: string };
    teacher: string | null;
    count: number;
    average: number | null;
    latest: { name: string; pct: number } | null;
  }[];
  average: number | null;
  rank: { position: number; total: number; percentile: number } | null;
  recentResults: { subject: string; color: string; assessment: string; type: string; score: number; max: number; pct: number; publishedAt: string | null }[];
  achievements: { title: string; tier: string; date: string }[];
};

/* ---------- tab defs ---------- */
type FolderTab = "overview" | "attendance" | "subjects";
const TABS: { key: FolderTab; label: string; icon: LucideIcon }[] = [
  { key: "overview", label: "Overview", icon: FolderOpen },
  { key: "attendance", label: "Attendance", icon: CalendarCheck },
  { key: "subjects", label: "Subjects", icon: ScrollText },
];

/* attendance cell tones (bright, readable on light) */
const LEVEL_STYLE: { bg: string; ring: string; title: string }[] = [
  { bg: "color-mix(in srgb, #10b981 26%, var(--card))", ring: "color-mix(in srgb, #10b981 45%, transparent)", title: "all present" },
  { bg: "color-mix(in srgb, #14b8a6 24%, var(--card))", ring: "color-mix(in srgb, #14b8a6 40%, transparent)", title: "excused" },
  { bg: "color-mix(in srgb, #f59e0b 30%, var(--card))", ring: "color-mix(in srgb, #f59e0b 45%, transparent)", title: "late" },
  { bg: "color-mix(in srgb, #e11d48 26%, var(--card))", ring: "color-mix(in srgb, #e11d48 45%, transparent)", title: "absent" },
];

const STATUS_TONE: Record<string, { fg: string; bg: string; label: string }> = {
  PRESENT: { fg: "var(--success)", bg: "var(--success-soft)", label: "Present" },
  LATE: { fg: "var(--warning)", bg: "var(--warning-soft)", label: "Late" },
  ABSENT: { fg: "var(--danger)", bg: "var(--danger-soft)", label: "Absent" },
  EXCUSED: { fg: "var(--info)", bg: "var(--info-soft)", label: "Excused" },
};

function pctTone(p: number | null) {
  if (p === null) return "var(--muted-foreground)";
  if (p >= 80) return "var(--success)";
  if (p >= 65) return "color-mix(in srgb, var(--warning) 70%, #3a2c0a)";
  return "var(--danger)";
}

// ============================================================
// SCREEN — the take-home file (one child, in depth)
// OPALINE · rose: op-chip pill tabs + op-card stat tiles.
// ============================================================
export function GuardianChild({ studentId }: { studentId: string }) {
  const nav = useNav();
  const [tab, setTab] = useState<FolderTab>("overview");
  const { data, isLoading, error, refetch } = useQuery<ChildFile>({
    queryKey: ["guardian-child", studentId],
    queryFn: () => api<ChildFile>(`/api/guardian/child?studentId=${encodeURIComponent(studentId)}`),
    retry: 1,
  });

  if (isLoading) return <FileSkeleton />;
  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <ErrorState message={error.message} onRetry={refetch} />
        <div className="mt-4 text-center">
          <button onClick={() => nav.navigate("home")} className="op-btn op-btn-soft gap-2" style={{ padding: "0.6rem 1.2rem", fontSize: "13px" }}>
            <ArrowLeft className="h-4 w-4" /> Back to my children
          </button>
        </div>
      </div>
    );
  }
  if (!data) return null;

  const { child } = data;
  const atRisk = data.attendance.summary.total >= 10 && data.attendance.summary.rate < 85;
  const attTone = data.attendance.summary.rate >= 90 ? "var(--success)" : data.attendance.summary.rate >= 85 ? "var(--warning)" : "var(--danger)";

  return (
    <div className="op-acc-rose mx-auto w-full max-w-4xl px-3 pb-8 sm:px-6">
      {/* ---------- back rail ---------- */}
      <button
        onClick={() => nav.navigate("home")}
        className="op-chip op-chip-ghost op-rise mt-4"
        style={{ fontSize: "12.5px" }}
      >
        <ArrowLeft className="h-4 w-4" /> Back to my children
      </button>

      {/* ================= the file ================= */}
      <div className="mt-4">
        {/* ---- pill tabs ---- */}
        <div className="op-rise op-rise-1 flex items-center gap-2 overflow-x-auto scroll-x-hidden px-1 sm:px-2" role="tablist" aria-label="Sections of the file">
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.key)}
                className={cn(
                  "op-chip shrink-0",
                  active ? "op-chip-on" : "op-chip-ghost",
                )}
                style={{ fontSize: "12.5px", padding: "0.55rem 1.1rem" }}
              >
                <t.icon className="h-4 w-4" strokeWidth={2} />
                <span className="hidden xs:inline sm:inline">{t.label}</span>
              </button>
            );
          })}
          <div className="flex-1" />
          <div className="hidden gap-2 sm:flex">
            <button onClick={() => nav.navigate("report-card", { studentId: child.id })} className="op-btn dim-sheen gap-2" style={{ padding: "0.55rem 1rem", fontSize: "12.5px" }}>
              <ScrollText className="h-4 w-4" /> Report card
            </button>
            <button onClick={() => useNav.getState().navigate("chat")} className="op-btn op-btn-soft gap-2" style={{ padding: "0.55rem 1rem", fontSize: "12.5px" }}>
              <MessageSquare className="h-4 w-4" /> Message teacher
            </button>
          </div>
        </div>

        {/* ---- file body ---- */}
        <div className="op-card op-card-e2 op-rise op-rise-2 mt-4 overflow-hidden">
          <div className="relative p-5 sm:p-7">
            <div
              className="op-wash pointer-events-none absolute inset-x-0 top-0 h-40"
              aria-hidden
            />

            {/* ---------- identity block ---------- */}
            <IdentityBlock data={data} atRisk={atRisk} attTone={attTone} />

            {/* ---------- tab content ---------- */}
            {tab === "overview" && <OverviewTab data={data} attTone={attTone} />}
            {tab === "attendance" && <AttendanceTab data={data} />}
            {tab === "subjects" && <SubjectsTab data={data} />}
          </div>
        </div>

        {/* mobile action rail */}
        <div className="op-rise op-rise-3 mt-4 grid grid-cols-2 gap-2.5 sm:hidden">
          <button onClick={() => nav.navigate("report-card", { studentId: child.id })} className="op-btn dim-sheen gap-2" style={{ padding: "0.6rem 1rem", fontSize: "12.5px" }}>
            <ScrollText className="h-4 w-4" /> Report card
          </button>
          <button onClick={() => useNav.getState().navigate("chat")} className="op-btn op-btn-soft gap-2" style={{ padding: "0.6rem 1rem", fontSize: "12.5px" }}>
            <MessageSquare className="h-4 w-4" /> Message teacher
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================== identity block ============================== */
function IdentityBlock({ data, atRisk, attTone }: { data: ChildFile; atRisk: boolean; attTone: string }) {
  const { child } = data;
  return (
    <div className="relative flex flex-wrap items-start gap-5">
      {/* avatar in a rose frame */}
      <div className="relative shrink-0">
        <div
          className="op-deck rounded-[1.5rem] p-1.5"
          style={{ background: "var(--acc-deep)" }}
        >
          <div className="rounded-[1.15rem] bg-card px-2.5 pb-2.5 pt-2.5">
            <InitialsAvatar name={child.fullName} color={child.avatarColor ?? "#fb7185"} size={78} rounded="xl" />
          </div>
        </div>
      </div>

      <div className="min-w-[220px] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-bricolage font-extrabold text-[clamp(1.5rem,5vw,2rem)] leading-none">{titleCaseName(child.fullName)}</h1>
          <span className="op-chip" style={{ fontSize: "10px", padding: "0.25rem 0.65rem" }}>
            your {child.relation.toLowerCase()}
          </span>
          {atRisk && (
            <span className="op-chip op-acc-coral" style={{ fontSize: "10px", padding: "0.25rem 0.65rem" }}>
              <AlertTriangle className="h-3 w-3" /> attendance needs attention
            </span>
          )}
        </div>
        <p className="op-num type-body-sm mt-1.5" style={{ color: "var(--muted-foreground)" }}>
          {child.sectionLabel}{child.stream ? ` · ${child.stream}` : ""} · Roll {String(child.rollNumber).padStart(2, "0")}
          {child.room ? ` · Room ${child.room}` : ""}
        </p>
        {child.classTeacher && (
          <p className="type-caption mt-2 inline-flex items-center gap-2">
            <UserRound className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--acc-deep)" }} />
            Class teacher: <span className="font-semibold">{child.classTeacher.fullName}</span>
            <span style={{ color: "var(--muted-foreground)" }}>· {child.classTeacher.subjectTaught}</span>
          </p>
        )}
        {/* quick chips */}
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="op-chip op-chip-ghost" style={{ fontSize: "11px" }}>
            <CalendarCheck className="h-3.5 w-3.5" style={{ color: attTone }} />
            <span className="op-num">{data.attendance.summary.rate}%</span> attendance
          </span>
          {data.average !== null && (
            <span className="op-chip op-chip-ghost" style={{ fontSize: "11px" }}>
              <ScrollText className="h-3.5 w-3.5" style={{ color: pctTone(data.average) }} />
              <span className="op-num">{data.average}%</span> average
            </span>
          )}
          {data.rank && (
            <span className="op-chip op-chip-ghost" style={{ fontSize: "11px" }}>
              <Award className="h-3.5 w-3.5" />
              Rank <span className="op-num">{data.rank.position}</span> of <span className="op-num">{data.rank.total}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================== overview tab ============================== */
function OverviewTab({ data, attTone }: { data: ChildFile; attTone: string }) {
  return (
    <div className="mt-7 space-y-6">
      {/* stat tiles — washed op-cards that lift on hover */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="op-card op-lift op-wash flex items-center gap-4 p-5">
          <Ring value={data.attendance.summary.rate} size={72} stroke={7} color={attTone} label={`${Math.round(data.attendance.summary.rate)}`} sublabel="ATT %" />
          <div>
            <p className="type-overline">Attendance</p>
            <p className="type-body-sm mt-1 font-semibold" style={{ color: "var(--muted-foreground)" }}>
              {data.attendance.summary.present} present · {data.attendance.summary.absent} absent · {data.attendance.summary.late} late
            </p>
          </div>
        </div>
        <div className="op-acc-violet op-card op-lift op-wash flex flex-col justify-center p-5">
          <p className="type-overline">Average</p>
          <p className="op-num mt-1.5 text-[34px] font-bold leading-none" style={{ color: pctTone(data.average) }}>
            {data.average !== null ? data.average.toFixed(1) : "—"}
            <span className="text-[14px] font-semibold" style={{ color: "var(--muted-foreground)" }}>%</span>
          </p>
        </div>
        <div className="op-acc-gold op-card op-lift op-wash flex flex-col justify-center p-5">
          <p className="type-overline">Class rank</p>
          <p className="op-num mt-1.5 text-[34px] font-bold leading-none" style={{ color: "#d97706" }}>
            {data.rank ? data.rank.position : "—"}
            {data.rank && <span className="text-[14px] font-semibold" style={{ color: "var(--muted-foreground)" }}> / {data.rank.total}</span>}
          </p>
          {data.rank && <p className="type-caption mt-1.5">top {100 - data.rank.percentile} of the class</p>}
        </div>
      </div>

      {/* latest results — the timeline */}
      <section aria-label="Latest results">
        <div className="op-rail">
          <div>
            <p className="type-overline">The latest results</p>
            <h2 className="font-bricolage type-h3 mt-1">Every published mark, newest first</h2>
          </div>
          <span className="op-num type-caption" style={{ color: "var(--muted-foreground)" }}>{data.recentResults.length} shown</span>
        </div>
        {data.recentResults.length === 0 ? (
          <div className="mt-3 rounded-[1rem] border border-dashed border-border p-6 text-center">
            <p className="type-body-sm" style={{ color: "var(--muted-foreground)" }}>
              No published results yet — they appear the moment a teacher publishes.
            </p>
          </div>
        ) : (
          <ol className="relative mt-3.5">
            {/* timeline spine */}
            <span className="absolute bottom-2 left-[13px] top-2 w-px" style={{ background: "color-mix(in srgb, var(--acc) 35%, transparent)" }} aria-hidden />
            {data.recentResults.map((r, i) => (
              <li key={i} className={cn("relative pb-3.5 pl-10 last:pb-0", "op-rise", i % 4 === 0 ? "op-rise-1" : i % 4 === 1 ? "op-rise-2" : i % 4 === 2 ? "op-rise-3" : "op-rise-4")}>
                <span
                  className="absolute left-0 top-0.5 flex h-[26px] w-[26px] items-center justify-center rounded-full border-2"
                  style={{ borderColor: `color-mix(in srgb, ${r.color} 45%, transparent)`, background: `color-mix(in srgb, ${r.color} 12%, var(--card))` }}
                  aria-hidden
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />
                </span>
                <div className="op-card op-lift flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[1rem] px-4 py-3">
                  <p className="text-[13px] font-bold">{r.subject}</p>
                  <p className="type-caption flex-1 truncate min-w-[120px]">{r.assessment} · {r.type.toLowerCase()}</p>
                  <p className="op-num text-[14px] font-bold">{r.score}<span className="opacity-50">/{r.max}</span></p>
                  <span
                    className="op-num rounded px-1.5 py-0.5 text-[10.5px] font-bold"
                    style={{ background: r.pct >= 60 ? "var(--success-soft)" : r.pct >= 50 ? "var(--warning-soft)" : "var(--danger-soft)", color: r.pct >= 60 ? "var(--success)" : r.pct >= 50 ? "color-mix(in srgb, var(--warning) 75%, #3a2c0a)" : "var(--danger)" }}
                  >
                    {r.pct}%
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* commendations */}
      {data.achievements.length > 0 && (
        <section aria-label="Commendations">
          <p className="type-overline">Commendations</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {data.achievements.map((a, i) => (
              <span key={i} className="op-acc-gold op-chip" style={{ fontSize: "11px" }}>
                <Award className="h-3.5 w-3.5" /> {a.title}
                <span className="font-bold uppercase tracking-wide opacity-70">· {a.tier}</span>
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ============================== attendance tab ============================== */
function AttendanceTab({ data }: { data: ChildFile }) {
  const days = data.attendance.days;
  const months = useMemo(() => {
    const set = new Set(days.map((d) => d.date.slice(0, 7)));
    return [...set].sort();
  }, [days]);
  const [monthIdx, setMonthIdx] = useState(months.length - 1);
  const month = months[monthIdx];

  // month grid: weeks × Mon–Fri (weekends skipped, same rule as the student calendar)
  const grid = useMemo(() => {
    if (!month) return [] as (number | null)[][];
    const [y, m] = month.split("-").map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const weeks: (number | null)[][] = [];
    let week: (number | null)[] = [null, null, null, null, null];
    for (let day = 1; day <= daysInMonth; day++) {
      const dow = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
      if (dow === 0 || dow === 6) continue;
      week[dow - 1] = day;
      if (dow === 5) { weeks.push(week); week = [null, null, null, null, null]; }
    }
    if (week.some((d) => d !== null)) weeks.push(week);
    return weeks;
  }, [month]);

  const dayMap = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const monthLabel = month
    ? new Date(month + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })
    : "";

  // per-month rate (day-weighted, same scale as the yearly rate)
  const monthRate = useMemo(() => {
    if (!month) return null;
    const rows = days.filter((d) => d.date.startsWith(month));
    const points = rows.reduce((a, d) => a + d.present + d.late * 0.5 + d.excused, 0);
    const lessons = rows.reduce((a, d) => a + d.present + d.late + d.absent + d.excused, 0);
    return lessons > 0 ? Math.round((points / lessons) * 1000) / 10 : null;
  }, [days, month]);

  return (
    <div className="mt-7 space-y-6">
      {/* month calendar */}
      <section aria-label="Attendance calendar">
        <div className="op-rail">
          <div>
            <p className="type-overline">Day by day</p>
            <h2 className="font-bricolage type-h3 mt-1">{monthLabel || "No records yet"}</h2>
          </div>
          {months.length > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setMonthIdx(Math.max(0, monthIdx - 1))}
                disabled={monthIdx === 0}
                className="op-chip op-chip-ghost animate-micro active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
                style={{ padding: "0.45rem 0.55rem" }}
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.9} />
              </button>
              <button
                onClick={() => setMonthIdx(Math.min(months.length - 1, monthIdx + 1))}
                disabled={monthIdx === months.length - 1}
                className="op-chip op-chip-ghost animate-micro active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
                style={{ padding: "0.45rem 0.55rem" }}
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={1.9} />
              </button>
            </div>
          )}
        </div>

        {month ? (
          <div className="op-card mt-3.5 p-4 sm:p-5">
            <div className="grid grid-cols-5 gap-1.5 max-w-md sm:gap-2.5">
              {["Mon", "Tue", "Wed", "Thu", "Fri"].map((l) => (
                <p key={l} className="type-overline text-center">{l}</p>
              ))}
              {grid.flat().map((day, i) => {
                if (day === null) return <div key={`e${i}`} aria-hidden />;
                const key = `${month}-${String(day).padStart(2, "0")}`;
                const rec = dayMap.get(key);
                return (
                  <div
                    key={key}
                    title={rec ? `${key} — ${LEVEL_STYLE[rec.level].title} (${rec.present}P ${rec.late}L ${rec.absent}A ${rec.excused}E)` : `${key} — no records`}
                    className="op-num flex aspect-square items-center justify-center rounded-lg border text-[11px] font-bold animate-micro transition-transform hover:scale-105"
                    style={{
                      background: rec ? LEVEL_STYLE[rec.level].bg : "var(--surface-flat)",
                      borderColor: rec ? LEVEL_STYLE[rec.level].ring : "var(--border)",
                      color: rec ? "var(--foreground)" : "var(--muted-foreground)",
                      opacity: rec ? 1 : 0.5,
                    }}
                  >
                    {Number(day)}
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex max-w-md flex-wrap items-center gap-x-4 gap-y-2">
              {[
                { l: "present", s: LEVEL_STYLE[0] },
                { l: "excused", s: LEVEL_STYLE[1] },
                { l: "late", s: LEVEL_STYLE[2] },
                { l: "absent", s: LEVEL_STYLE[3] },
              ].map((x) => (
                <span key={x.l} className="type-caption inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded" style={{ background: x.s.bg, border: `1px solid ${x.s.ring}` }} /> {x.l}
                </span>
              ))}
              {monthRate !== null && (
                <span className="type-caption ml-auto font-bold">
                  {monthLabel.split(" ")[0]} rate: <span style={{ color: monthRate >= 90 ? "var(--success)" : monthRate >= 85 ? "var(--warning)" : "var(--danger)" }}>{monthRate}%</span>
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-3.5 rounded-[1rem] border border-dashed border-border p-6 text-center">
            <p className="type-body-sm" style={{ color: "var(--muted-foreground)" }}>No attendance recorded yet this year.</p>
          </div>
        )}
      </section>

      {/* recent daily register records */}
      {data.attendance.recentDays.length > 0 && (
        <section aria-label="Recent school days">
          <p className="type-overline">The last school days</p>
          <div className="op-card mt-2.5 overflow-hidden">
            <ul className="divide-y divide-border max-h-72 overflow-y-auto scroll-slim">
              {data.attendance.recentDays.map((d, i) => {
                const tone = STATUS_TONE[d.status] ?? STATUS_TONE.PRESENT;
                const when = new Date(d.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
                return (
                  <li key={i} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tone.fg }} aria-hidden />
                    <p className="flex-1 truncate text-[12.5px] font-semibold">
                      {when}
                      {d.note || d.teacher ? (
                        <span className="font-normal" style={{ color: "var(--muted-foreground)" }}>
                          {" — "}{d.note ?? `recorded by ${d.teacher}`}
                        </span>
                      ) : null}
                    </p>
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider" style={{ background: tone.bg, color: tone.fg }}>
                      {tone.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}

/* ============================== subjects tab ============================== */
function SubjectsTab({ data }: { data: ChildFile }) {
  if (data.subjects.length === 0) {
    return (
      <div className="mt-7">
        <EmptyState
          icon={ScrollText}
          title="No published results yet"
          hint="When teachers publish marks, each subject appears here with its average and latest result."
        />
      </div>
    );
  }
  return (
    <div className="mt-7 space-y-3">
      <p className="type-overline">Subject by subject</p>
      <ul className="space-y-3">
        {data.subjects.map((s, i) => (
          <li
            key={s.subject.id}
            className={cn("op-rise", i % 4 === 0 ? "op-rise-1" : i % 4 === 1 ? "op-rise-2" : i % 4 === 2 ? "op-rise-3" : "op-rise-4")}
          >
            {/* the card itself rides on its own element so the entrance's
                animation fill-mode never freezes the op-lift hover */}
            <div className="op-card op-lift relative overflow-hidden p-4">
            <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: s.subject.color }} aria-hidden />
            <div className="flex flex-wrap items-center gap-3">
              <span className="relative shrink-0">
                <span
                  className="op-gem-sm"
                  style={{ "--acc": s.subject.color, "--acc-2": `color-mix(in srgb, ${s.subject.color} 55%, #ffffff)`, "--acc-deep": `color-mix(in srgb, ${s.subject.color} 72%, #000000)` } as React.CSSProperties}
                >
                  <SubjectIcon icon={s.subject.icon} className="h-[17px] w-[17px]" />
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold">{s.subject.name}</p>
                <p className="type-caption truncate">
                  {s.teacher ?? "—"} · <span className="op-num">{s.count}</span> published {s.count === 1 ? "result" : "results"}
                </p>
              </div>
              <div className="text-right">
                <p className="op-num text-[22px] font-bold leading-none" style={{ color: pctTone(s.average) }}>
                  {s.average !== null ? `${s.average.toFixed(1)}%` : "—"}
                </p>
                {s.latest && (
                  <p className="type-caption mt-1 max-w-[180px] truncate" title={`${s.latest.name} — ${s.latest.pct}%`}>
                    latest: {s.latest.name} · <span className="op-num">{s.latest.pct}%</span>
                  </p>
                )}
              </div>
            </div>
            {/* average bar */}
            <div className="mt-3 h-1.5 overflow-hidden rounded-full" style={{ background: "var(--surface-flat)" }} aria-hidden>
              <span
                className="block h-full rounded-full transition-[width]"
                style={{ width: `${s.average ?? 0}%`, background: s.subject.color }}
              />
            </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="type-caption pt-1" style={{ color: "var(--muted-foreground)" }}>
        Averages are over every published result this year — the “Message teacher” button reaches the class teacher directly.
      </p>
    </div>
  );
}

/* ============================== skeleton ============================== */
function FileSkeleton() {
  return (
    <div className="op-acc-rose mx-auto w-full max-w-4xl px-3 pb-8 sm:px-6" aria-busy="true" aria-label="Loading the child's file">
      <SkeletonBlock className="mt-4 h-9 w-44 rounded-full" />
      <div className="mt-4 flex gap-2">
        <SkeletonBlock className="h-10 w-28 rounded-full" />
        <SkeletonBlock className="h-10 w-32 rounded-full" />
      </div>
      <div className="op-card mt-4 space-y-5 p-7">
        <div className="flex gap-5">
          <SkeletonBlock className="h-[104px] w-[104px] rounded-[1.5rem]" />
          <div className="flex-1 space-y-2.5">
            <SkeletonBlock className="h-8 w-64 rounded-lg" />
            <SkeletonBlock className="h-4 w-80 rounded" />
            <SkeletonBlock className="h-4 w-52 rounded" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SkeletonBlock className="h-28 rounded-[1.5rem]" />
          <SkeletonBlock className="h-28 rounded-[1.5rem]" />
          <SkeletonBlock className="h-28 rounded-[1.5rem]" />
        </div>
        <SkeletonBlock className="h-44 rounded-[1.5rem]" />
      </div>
    </div>
  );
}
