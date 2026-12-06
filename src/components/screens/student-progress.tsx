"use client";
import { useMemo } from "react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import {
  TrendingUp, TrendingDown, Minus, Trophy, CalendarCheck, ChartSpline,
  FlameKindling, Sprout, type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/store";
import {
  SkeletonBlock, ErrorState, EmptyState, Ring, InitialsAvatar, SubjectIcon, titleCaseName,
} from "@/components/school/atoms";
import { DimMotes, SparkleStar } from "@/components/spatial/dimension";

/* ---------- exact API payload shape (verified against route) ---------- */
type Point = { id: string; name: string; date: string; pct: number; score: number; max: number };
type SubjectSeries = {
  subject: { id: string; name: string; code: string; color: string; icon: string };
  points: Point[];
  average: number | null;
  classAverage: number | null;
  delta: number | null;
};
type ProgressData = {
  student: { id: string; fullName: string; avatarColor: string | null; sectionLabel: string; year: string };
  subjects: SubjectSeries[];
  overall: { average: number | null; trajectory: number | null; totalAssessments: number; classAverage: number | null };
  attendance: {
    days: { date: string; present: number; late: number; absent: number; excused: number; level: number }[];
    monthly: { key: string; label: string; rate: number; total: number }[];
    summary: { present: number; absent: number; late: number; excused: number; total: number; rate: number };
  };
  highlights: {
    best: { name: string; average: number | null; color: string } | null;
    improved: { name: string; delta: number; color: string } | null;
  };
};

const VIOLET = "#8b5cf6";
const MAGENTA = "#ec4899";
const GOLD = "#f59e0b";

const ATT_LEVEL_COLORS = ["#fb7185", "#f59e0b", "#94a3b8", "#84cc16"]; // level 0..3

/* ============================================================
   SPARKLINE — the violet trajectory of the overall average
   ============================================================ */
const SW = 300;
const SH = 84;

function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function TrendSparkline({ rows }: { rows: { date: string; v: number; label: string }[] }) {
  if (rows.length === 0) {
    return <p className="py-6 text-center text-[12.5px] italic text-muted-foreground">No assessment points yet.</p>;
  }
  const n = rows.length;
  const xAt = (i: number) => (n === 1 ? SW / 2 : 8 + (i / (n - 1)) * (SW - 16));
  const yAt = (v: number) => SH - 12 - (Math.min(100, Math.max(0, v)) / 100) * (SH - 26);
  const pts = rows.map((r, i) => ({ x: xAt(i), y: yAt(r.v) }));
  const line = smoothPath(pts);
  const area = `${line} L ${pts[n - 1].x.toFixed(1)} ${SH - 6} L ${pts[0].x.toFixed(1)} ${SH - 6} Z`;
  const last = pts[n - 1];

  return (
    <div className="relative w-full" style={{ aspectRatio: `${SW} / ${SH}` }} role="img" aria-label="Overall average over time">
      <svg viewBox={`0 0 ${SW} ${SH}`} className="absolute inset-0 h-full w-full">
        {[50, 100].map((v) => (
          <line key={v} x1={8} y1={yAt(v)} x2={SW - 8} y2={yAt(v)} stroke="color-mix(in srgb, var(--foreground) 10%, transparent)" strokeWidth="0.7" strokeDasharray="3 4" />
        ))}
        <path d={area} fill={VIOLET} fillOpacity="0.12" />
        <motion.path
          d={line}
          fill="none"
          stroke={VIOLET}
          strokeWidth="2.6"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.05, ease: "easeOut" }}
        />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={i === n - 1 ? 4 : 2.2} fill={i === n - 1 ? MAGENTA : VIOLET} />
        ))}
      </svg>
      {/* date whispers at both ends */}
      <span className="op-num absolute bottom-0 left-1 text-[8px] font-semibold tracking-[0.1em] uppercase text-muted-foreground">{rows[0].label}</span>
      <span className="op-num absolute bottom-0 right-1 text-[8px] font-semibold tracking-[0.1em] uppercase text-muted-foreground">{rows[n - 1].label}</span>
      {/* the latest reading floats above the last point */}
      {n > 0 && (
        <span
          className="op-num absolute -translate-x-1/2 rounded-full px-2.5 py-1 text-[10px] font-bold text-white"
          style={{ left: `${(last.x / SW) * 100}%`, top: `${(last.y / SH) * 100}%`, transform: "translate(-50%, -135%)", background: VIOLET }}
        >
          {rows[n - 1].v.toFixed(1)}
        </span>
      )}
    </div>
  );
}

/* ============================================================
   MEDAL CHIP — gold / silver highlights as gem rows
   ============================================================ */
function MedalChip({ icon: Icon, tone, label, value }: { icon: LucideIcon; tone: string; label: string; value: string }) {
  return (
    <div
      className="op-card op-press dim-tilt op-lift flex items-center gap-3 p-3"
      style={{
        "--acc": tone,
        "--acc-2": tone,
        "--acc-deep": tone,
        "--acc-soft": `color-mix(in srgb, ${tone} 12%, transparent)`,
      } as React.CSSProperties}
    >
      <span className="op-gem-sm" aria-hidden>
        <Icon className="h-4 w-4" strokeWidth={1.9} />
      </span>
      <div className="min-w-0">
        <p className="text-[7.5px] font-bold tracking-[0.2em] uppercase text-muted-foreground">{label}</p>
        <p className="truncate text-[13px] font-bold">{value}</p>
      </div>
    </div>
  );
}

/* ============================================================
   SCREEN — THE TRAJECTORY ROOM (PRISM v6 · violet world).
   Dimensional hero: perspective floor grid, drifting motes,
   twin sparkles, glowing tilt-slab medallion card with a
   floating sparkline; lifting subject rows + gem medal chips.
   ============================================================ */
export function StudentProgress({ studentId }: { studentId?: string }) {
  const { data, isLoading, error, refetch } = useQuery<ProgressData>({
    queryKey: ["student-progress", studentId ?? "self"],
    queryFn: () => api<ProgressData>(`/api/student/progress${studentId ? `?studentId=${studentId}` : ""}`),
  });

  // overall per-date average across ALL subjects (for the violet sparkline)
  const rows = useMemo(() => {
    if (!data) return [] as { date: string; v: number; label: string }[];
    const map = new Map<string, number[]>();
    for (const s of data.subjects) {
      for (const p of s.points) {
        const list = map.get(p.date) ?? [];
        list.push(p.pct);
        map.set(p.date, list);
      }
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, vals]) => ({
        date,
        v: vals.reduce((a, b) => a + b, 0) / vals.length,
        label: new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
      }));
  }, [data]);

  // recent school days as tiny rhythm dots
  const rhythm = useMemo(() => (data?.attendance.days ?? []).slice(-14), [data]);

  if (isLoading) return <ProgressSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  const trajectory = data.overall.trajectory;
  const vsClass = data.overall.average !== null && data.overall.classAverage !== null
    ? Math.round((data.overall.average - data.overall.classAverage) * 10) / 10
    : null;
  const avg = data.overall.average;
  const TrendIcon: LucideIcon = trajectory === null ? Minus : trajectory > 0.5 ? TrendingUp : trajectory < -0.5 ? TrendingDown : Minus;
  const trendColor = trajectory === null ? "var(--muted-foreground)" : trajectory > 0.5 ? "var(--success)" : trajectory < -0.5 ? "var(--danger)" : "var(--muted-foreground)";

  if (data.subjects.length === 0) {
    return (
      <div className="op-acc-violet px-4 pt-7 pb-6 max-w-xl mx-auto">
        <header className="px-2 pb-4 op-rise">
          <p className="op-rail-sub">Garden · results</p>
          <h1 className="font-bricolage dim-holo mt-1 text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02]" style={{ "--acc": VIOLET, "--acc-2": "#c4b5fd" } as React.CSSProperties}>Progress</h1>
        </header>
        <EmptyState icon={ChartSpline} title="No published results yet" hint="Fills in as results publish" />
      </div>
    );
  }

  return (
    <div className="op-acc-violet px-4 pt-7 pb-6 max-w-xl mx-auto">
      {/* ============ hero zone: header + ring card ============ */}
      <div className="relative">
        {/* trajectory-room floor grid + drifting violet dust + twin stars (decor) */}
        <span aria-hidden className="dim-floor" style={{ "--acc": VIOLET, zIndex: -10 } as React.CSSProperties} />
        <DimMotes count={10} color="rgba(139,92,246,.85)" />
        <SparkleStar color="#c4b5fd" size={13} className="right-[9%] top-2" delay={0.5} />
        <SparkleStar color="#c4b5fd" size={9} className="left-[7%] top-[172px]" delay={1.3} />
        {/* ============ header rail ============ */}
        <header className="px-2 pb-4 op-rise">
          <p className="op-rail-sub">Results · trajectory</p>
          <h1 className="font-bricolage dim-holo mt-1 text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02]" style={{ "--acc": VIOLET, "--acc-2": "#c4b5fd" } as React.CSSProperties}>Progress</h1>
        </header>

        {/* ============ hero: the ring medallion + sparkline chart card ============
            the slab + wash + hover tilt + hero glow live on this plain wrapper;
            the op-rise entrance lives on the inner section so the animation's
            fill-mode can never freeze the CSS hover transform. */}
        <div className="op-card op-card-e2 op-wash dim-tilt dim-glow">
          <section className="op-rise op-rise-1 p-5" aria-label="Overall average and trend">
        <div className="relative flex items-center gap-5">
          {/* the medallion — big accent ring */}
          <div className="shrink-0" role="img" aria-label={`Current average ${avg ?? "—"}`}>
            <Ring
              value={avg ?? 0}
              size={116}
              stroke={11}
              color="var(--acc)"
              label={avg !== null ? avg.toFixed(1) : "—"}
              sublabel="average"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5">
              <InitialsAvatar name={data.student.fullName} color={data.student.avatarColor} size={34} />
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-bold">{titleCaseName(data.student.fullName)}</p>
                <p className="op-num text-[8px] font-semibold tracking-[0.16em] uppercase text-muted-foreground">{`${data.student.sectionLabel} · ${data.overall.totalAssessments} results`}</p>
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {trajectory !== null && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-bold"
                  style={{ background: `color-mix(in srgb, ${trendColor} 12%, transparent)`, color: trendColor }}
                >
                  <TrendIcon className="h-3.5 w-3.5" strokeWidth={2} />
                  <span className="op-num">{`${trajectory > 0 ? "+" : ""}${trajectory}`}</span>
                </span>
              )}
              {vsClass !== null && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-bold"
                  style={{ background: `color-mix(in srgb, ${vsClass >= 0 ? "var(--success)" : "var(--danger)"} 12%, transparent)`, color: vsClass >= 0 ? "var(--success)" : "var(--danger)" }}
                >
                  <span className="op-num">{`${vsClass >= 0 ? "▲" : "▼"} ${Math.abs(vsClass)} vs class`}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* the violet sparkline floats over a soft radial accent wash */}
        <div className="relative mt-5">
          <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(120% 150% at 18% 0%, rgba(139, 92, 246, .16), transparent 62%), radial-gradient(100% 130% at 88% 100%, rgba(196, 181, 253, .13), transparent 58%)", borderRadius: "1rem" }} />
          <p className="op-rail-sub relative mb-1.5">Trajectory</p>
          <TrendSparkline rows={rows} />
        </div>
        </section>
        </div>
      </div>

      {/* ============ subjects — op-card rows with mini rings ============ */}
      <section className="op-card op-rise op-rise-2 mt-5 p-4" aria-label="Subject averages">
        <div className="op-rail px-1 pb-3">
          <p className="op-rail-sub">Subjects</p>
          <span className="inline-flex items-center gap-1.5 text-[8px] font-semibold text-muted-foreground">
            <span className="h-[2.5px] w-3 rounded-full" style={{ background: GOLD }} aria-hidden /> class avg
          </span>
        </div>
        <ul className="space-y-2">
          {data.subjects.map((s, i) => {
            const avgS = s.average;
            const cls = s.classAverage;
            const delta = s.delta;
            const DeltaIcon: LucideIcon = delta === null ? Minus : delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus;
            const deltaColor = delta === null ? "var(--muted-foreground)" : delta > 0 ? "var(--success)" : delta < 0 ? "var(--danger)" : "var(--muted-foreground)";
            return (
              <li
                key={s.subject.id}
                title={`${s.subject.name} · ${avgS !== null ? `${avgS}% average` : "no results"}${cls !== null ? ` · class ${Math.round(cls)}%` : ""}`}
                aria-label={`${s.subject.name} average ${avgS ?? "—"}`}
                className="op-lift rounded-2xl"
                style={{ background: `color-mix(in srgb, ${s.subject.color} 6%, transparent)` }}
              >
                {/* hover lift on the li, entrance stagger on the inner div —
                    animation fill-mode never blocks the CSS :hover transform */}
                <div
                  className="flex items-center gap-3.5 p-2.5"
                  style={{
                    animation: `op-rise var(--duration-standard) var(--ease-micro) both`,
                    animationDelay: `${Math.min(i * 0.05, 0.3)}s`,
                  }}
                >
                <Ring value={avgS ?? 0} size={44} stroke={5} color={s.subject.color} trackColor="color-mix(in srgb, var(--foreground) 8%, transparent)" />
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
                  style={{ background: `color-mix(in srgb, ${s.subject.color} 14%, transparent)`, color: s.subject.color }}
                  aria-hidden
                >
                  <SubjectIcon icon={s.subject.icon} className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold">{s.subject.name}</p>
                  <p className="op-num mt-0.5 text-[9.5px] font-semibold text-muted-foreground">
                    {`${avgS !== null ? `${avgS}%` : "—"}${cls !== null ? ` · class ${Math.round(cls)}%` : ""}`}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {delta !== null && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold"
                      style={{ background: `color-mix(in srgb, ${deltaColor} 12%, transparent)`, color: deltaColor }}
                    >
                      <DeltaIcon className="h-3 w-3" strokeWidth={2.2} />
                      <span className="op-num">{`${delta > 0 ? "+" : ""}${delta}`}</span>
                    </span>
                  )}
                  <p className="op-num mt-1 text-[15px] font-extrabold leading-none" style={{ color: avgS !== null ? s.subject.color : "var(--muted-foreground)" }}>
                    {avgS !== null ? Math.round(avgS) : "—"}
                  </p>
                </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ============ medals — best & fastest ============ */}
      <section className="op-rise op-rise-3 mt-5 space-y-2.5" aria-label="Highlights">
        {data.highlights.best && (
          <MedalChip icon={Trophy} tone={GOLD} label="Best subject" value={`${data.highlights.best.name} · ${data.highlights.best.average?.toFixed(1) ?? "—"}%`} />
        )}
        {data.highlights.improved && (
          <MedalChip icon={FlameKindling} tone="#94a3b8" label="Fastest climb" value={`${data.highlights.improved.name} +${data.highlights.improved.delta}`} />
        )}
        {data.attendance.monthly.length > 0 && (
          <MedalChip
            icon={CalendarCheck}
            tone={data.attendance.summary.rate >= 90 ? "#10b981" : "#f59e0b"}
            label="Attendance"
            value={`${data.attendance.summary.rate.toFixed(1)}% · ${data.attendance.summary.absent} abs`}
          />
        )}
      </section>

      {/* ============ attendance rhythm — a whisper of dots ============ */}
      {rhythm.length > 0 && (
        <section className="op-card op-rise op-rise-4 mt-5 p-4" aria-label="Recent attendance rhythm">
          <div className="op-rail px-1 pb-2.5">
            <p className="op-rail-sub">Rhythm</p>
            <div className="flex items-center gap-1.5">
              {data.attendance.monthly.slice(-3).map((m) => (
                <span
                  key={m.key}
                  className="op-chip py-0.5 px-2 text-[9px]"
                  style={{
                    background: `color-mix(in srgb, ${m.rate >= 90 ? "var(--success)" : m.rate >= 85 ? "var(--warning)" : "var(--danger)"} 10%, transparent)`,
                    color: m.rate >= 90 ? "var(--success)" : m.rate >= 85 ? "var(--warning)" : "var(--danger)",
                  }}
                >
                  <span className="op-num">{`${m.label} ${m.rate}%`}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-center gap-1.5" title="Last 14 school days">
            {rhythm.map((day) => (
              <span
                key={day.date}
                title={`${day.date} · ${day.present > 0 ? `${day.present} present` : ""}${day.absent > 0 ? ` · ${day.absent} absent` : ""}${day.late > 0 ? ` · ${day.late} late` : ""}`}
                className="h-2.5 w-2.5 rounded-full"
                style={{
                  background: ATT_LEVEL_COLORS[Math.min(3, Math.max(0, day.level))],
                  opacity: 0.45 + (day.level / 3) * 0.55,
                }}
              />
            ))}
          </div>
        </section>
      )}

      {/* ============ one tiny line ============ */}
      <p className="op-rise op-rise-4 mt-5 flex items-center justify-center gap-1.5 text-[9px] font-semibold tracking-[0.18em] uppercase text-muted-foreground">
        <Sprout className="h-3.5 w-3.5" style={{ color: "var(--acc-deep)" }} strokeWidth={2} aria-hidden />
        Grow daily · always more, always better
      </p>
    </div>
  );
}

/* ============ skeleton ============ */
function ProgressSkeleton() {
  return (
    <div className="mx-auto max-w-xl px-4 pt-7 pb-6 space-y-5" aria-busy="true" aria-label="Loading progress">
      <SkeletonBlock className="h-12 w-40 rounded-2xl" />
      <SkeletonBlock className="h-60 rounded-[1.5rem]" />
      <SkeletonBlock className="h-56 rounded-[1.5rem]" />
      <SkeletonBlock className="h-14 rounded-full" />
    </div>
  );
}
