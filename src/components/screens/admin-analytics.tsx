"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useNav } from "@/lib/store";
import { api } from "@/lib/store";
import {
  Activity, Users, GraduationCap, Landmark, CalendarCheck, Gauge, CheckCircle2,
  AlertTriangle, Trophy, Medal, ChevronRight, Layers, TrendingUp, TrendingDown, Flame, HeartPulse, MousePointerClick, Star,
  type LucideIcon,
} from "lucide-react";
import { SkeletonBlock, ErrorState, EmptyState, InitialsAvatar, titleCaseName, Ring, CrestMark } from "@/components/school/atoms";
import { CellDossier, bandTone, type CellTarget } from "@/components/school/cell-dossier";

/* ---------- exact API payload shape (verified against route) ---------- */
type Kpis = { students: number; teachers: number; sections: number; attendanceRate: number; schoolAverage: number; publishedAssessments: number; atRisk: number };
type HeatCell = { avg: number; count: number };
type AnalyticsData = {
  year: string;
  kpis: Kpis;
  heatmap: {
    subjects: { id: string; name: string; code: string; color: string }[];
    grades: { id: string; level: number; stream: string }[];
    cells: Record<string, HeatCell>;
  };
  gradeAverages: { id: string; level: number; label: string; average: number | null }[];
  attendanceTrend: { date: string; rate: number; present: number; absent: number; total: number }[];
  pipeline: {
    draft: number; review: number; published: number;
    inReview: { id: string; name: string; type: string; section: string; subject: string; subjectColor: string }[];
  };
  honourRoll: { id: string; name: string; section: string; avatarColor: string | null; average: number; results: number }[];
  subjectsRanked: { id: string; name: string; code: string; color: string; average: number; results: number }[];
};

/* ---------- heatmap band → tone (imported from the dossier module) ---------- */
function bandDepth(p: number): number {
  // 12%–30% ink depth — readable on white
  return Math.round(12 + Math.min(Math.max((p - 55) / 45, 0), 1) * 18);
}

/* ============================================================
   THE PULSE — fuchsia accent world.
   op-card chart panels, gem rails, numbers that speak.
   ============================================================ */
export function AdminAnalytics() {
  const nav = useNav();
  const [dossier, setDossier] = useState<CellTarget | null>(null);
  const { data, isLoading, error, refetch } = useQuery<AnalyticsData>({
    queryKey: ["admin-analytics"],
    queryFn: () => api<AnalyticsData>("/api/admin/analytics"),
  });

  const trend = useMemo(() => {
    if (!data) return [] as { date: string; label: string; rate: number; present: number; absent: number; total: number }[];
    return data.attendanceTrend.map((d) => ({ ...d, label: shortDay(d.date) }));
  }, [data]);

  if (isLoading) return <PulseSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  const k = data.kpis;
  const hasMatrix = data.heatmap.grades.some((g) => Object.keys(data.heatmap.cells).some((key) => key.startsWith(`${g.id}:`)));
  const attDelta = trend.length >= 2 ? Math.round((trend[trend.length - 1].rate - trend[0].rate) * 10) / 10 : null;

  return (
    <div className="op-acc-fuchsia pb-6">
      <CellDossier open={dossier !== null} onOpenChange={(v) => { if (!v) setDossier(null); }} target={dossier} />

      <div className="mx-auto max-w-5xl px-4 sm:px-6 pt-6 space-y-5">

        {/* ============ header — the pulse scope ============ */}
        <header className="op-card op-card-e2 op-wash p-5 op-rise">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <CrestMark size={44} />
              <div className="min-w-0">
                <p className="op-rail-sub flex items-center gap-1.5" style={{ color: "var(--acc-deep)" }}>
                  <HeartPulse className="h-3 w-3" strokeWidth={2.2} /> The pulse · {data.year}
                </p>
                <h1 className="font-bricolage font-extrabold mt-1 leading-[1.05]" style={{ fontSize: "clamp(1.6rem,5vw,2.2rem)" }}>
                  School <span className="op-text-grad">Pulse</span>
                </h1>
                <p className="text-[10.5px] text-muted-foreground mt-1">Attendance · performance · pipeline — live.</p>
              </div>
            </div>
            {/* school average as a gem gauge */}
            <div className="shrink-0 flex items-center gap-3 rounded-[1.5rem] px-4 py-2.5" style={{ background: "var(--acc-soft)" }}>
              <Ring value={k.schoolAverage} size={62} stroke={6} color="var(--acc)" />
              <div>
                <p className="op-num font-extrabold text-[27px] leading-none">{k.schoolAverage}</p>
                <p className="text-[8px] font-bold tracking-[0.2em] uppercase text-muted-foreground mt-1">SCHOOL AVG</p>
              </div>
            </div>
          </div>
        </header>

        {/* ============ hero stat row — big numbers with live deltas ============ */}
        <section className="grid grid-cols-2 xl:grid-cols-4 gap-3" aria-label="Key figures">
          <StatPlate icon={Gauge} mono="School average" value={`${k.schoolAverage}`} unit="%" sub="published results" />
          <StatPlate
            icon={CalendarCheck} mono="Attendance" value={`${k.attendanceRate}`} unit="%"
            sub={`last ${data.attendanceTrend.length} school days`} delta={attDelta}
          />
          <StatPlate icon={CheckCircle2} mono="Published" value={String(k.publishedAssessments)} sub="live with students" />
          <StatPlate
            icon={k.atRisk > 0 ? AlertTriangle : Flame} mono="At risk" value={String(k.atRisk)}
            sub="below 85% attendance" danger={k.atRisk > 0}
          />
        </section>

        {/* ============ ticker chips ============ */}
        <div
          className="flex gap-2.5 overflow-x-auto pb-1 -mx-1 px-1 scroll-x-hidden"
          role="list" aria-label="Key figures ticker"
        >
          <TickerChip icon={Users} value={String(k.students)} label="students" dot="#8b5cf6" />
          <TickerChip icon={GraduationCap} value={String(k.teachers)} label="teachers" dot="#f59e0b" />
          <TickerChip icon={Landmark} value={String(k.sections)} label="classes" dot="#14b8a6" />
          <TickerChip icon={CalendarCheck} value={`${k.attendanceRate}%`} label="attendance" dot="var(--success)" />
          {k.atRisk > 0
            ? <TickerChip icon={AlertTriangle} value={String(k.atRisk)} label="attendance at-risk" dot="var(--danger)" danger />
            : <TickerChip icon={Flame} value="0" label="attendance at-risk" dot="var(--success)" />}
        </div>

        {/* ============ the attendance constellation — inline SVG area chart ============ */}
        <motion.section
          initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}
          className="op-card overflow-hidden" aria-label="Attendance trend"
        >
          <div className="px-5 pt-4 pb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="op-rail-sub">Attendance trend — {data.attendanceTrend.length} days</p>
              <h2 className="font-bricolage font-bold text-[17px] mt-1">The daily heartbeat</h2>
            </div>
            <span className="op-chip py-1 px-2.5 text-[9px]" style={{ color: "#0f766e" }}>
              <span className="h-0.5 w-5 rounded-full" style={{ background: "#0f766e" }} aria-hidden /> 90% line
            </span>
          </div>
          {trend.length > 1 ? (
            <ConstellationArea data={trend} />
          ) : (
            <div className="p-5"><EmptyState icon={CalendarCheck} title="Attendance just started" hint="The curve appears as teachers mark their lessons." /></div>
          )}
          <div className="px-5 py-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Star className="h-3 w-3" style={{ color: "var(--acc)" }} aria-hidden />
              Fuchsia trace · school rate
            </span>
            <span className="op-num text-[10px] font-bold">{data.attendanceTrend.length} DAYS RECORDED</span>
          </div>
        </motion.section>

        {/* ============ grade distribution — horizontal bars ============ */}
        <motion.section
          initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}
          className="op-card p-5" aria-label="Grade distribution"
        >
          <header className="op-rail mb-4">
            <div>
              <p className="op-rail-sub">Grade distribution</p>
              <h2 className="font-bricolage font-bold text-[17px] mt-1">Averages per grade</h2>
            </div>
            <Layers className="h-4 w-4" strokeWidth={2} style={{ color: "var(--acc-deep)" }} aria-hidden />
          </header>
          <div className="space-y-3">
            {data.gradeAverages.map((g, i) => (
              <div key={g.id} className="flex items-center gap-3">
                <span className="op-num text-[12px] font-bold w-16 shrink-0" style={{ color: "var(--acc-deep)" }}>{g.label}</span>
                <span className="flex-1 h-8 rounded-full relative overflow-hidden min-w-0" style={{ background: "var(--surface-flat)" }} role="img" aria-label={`${g.label} average ${g.average ?? "—"}%`}>
                  {g.average !== null && (
                    <span
                      className="absolute inset-y-0 left-0 rounded-full flex items-center justify-end pr-2"
                      style={{
                        width: `${Math.min(g.average, 100)}%`,
                        background: i % 2 === 0
                          ? "var(--acc)"
                          : "var(--acc-deep)",
                      }}
                    >
                      <span className="op-num text-[11px] font-bold text-white">{g.average}</span>
                    </span>
                  )}
                </span>
                {g.average === null && <span className="text-[11px] text-muted-foreground w-10 text-right">—</span>}
              </div>
            ))}
          </div>
          {/* at-risk watch */}
          <div className="op-divider my-4" />
          <div className="flex flex-wrap items-center gap-2">
            <p className="op-rail-sub">Watch list</p>
            <span className="op-chip py-1.5 px-3 text-[10.5px]" style={{ color: "var(--danger)" }}>
              <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2.2} />
              {k.atRisk} student{k.atRisk === 1 ? "" : "s"} under 85%
            </span>
            <span className="op-chip py-1.5 px-3 text-[10.5px]" style={{ color: "var(--success)" }}>
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.2} />
              {k.students - k.atRisk} on track
            </span>
          </div>
        </motion.section>

        {/* ============ the wall: matrix + rail ============ */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">

          {/* ---- grade × subject matrix (centrepiece, spans 7) ---- */}
          <motion.section
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16 }}
            className="xl:col-span-7 op-card overflow-hidden" aria-label="Grade by subject performance"
          >
            <div className="px-5 pt-4 pb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="op-rail-sub flex items-center gap-1.5">
                  <Layers className="h-3 w-3" strokeWidth={2.2} /> Performance matrix — grade × subject
                </p>
                <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1">
                  <MousePointerClick className="h-3 w-3" style={{ color: "var(--acc-deep)" }} strokeWidth={2.2} aria-hidden />
                  <span>Tap any cell for its dossier.</span>
                </p>
              </div>
              <MatrixLegend />
            </div>
            {hasMatrix ? (
              <div className="p-4 sm:p-5 overflow-x-auto">
                <table className="border-separate" style={{ borderSpacing: "0 5px" }}>
                  <thead>
                    <tr>
                      <th className="op-num text-[9px] uppercase tracking-[0.16em] text-left pr-2 pb-1 text-muted-foreground">Grade</th>
                      {data.heatmap.subjects.map((s) => (
                        <th key={s.id} className="pb-1 px-[3px]">
                          <div className="flex flex-col items-center gap-1" title={s.name}>
                            <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} aria-hidden />
                            <span className="op-num text-[10.5px] font-bold tracking-wide whitespace-nowrap">{s.code.replace(/-\d+$/, "")}</span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.heatmap.grades.map((g) => (
                      <tr key={g.id}>
                        <th scope="row" className="pr-2 text-left">
                          <span className="inline-flex items-baseline gap-1.5 op-num text-[13px] font-bold whitespace-nowrap">
                            {g.level}
                            <span className="text-[10px] font-medium text-muted-foreground">{g.stream === "NATURAL" ? "NS" : "SS"}</span>
                          </span>
                        </th>
                        {data.heatmap.subjects.map((s) => {
                          const cell = data.heatmap.cells[`${g.id}:${s.id}`];
                          const tone = cell ? bandTone(cell.avg) : null;
                          const depth = cell ? bandDepth(cell.avg) : 12;
                          const label = `${g.stream === "NATURAL" ? "Natural" : "Social"} Grade ${g.level} · ${s.name}`;
                          return (
                            <td key={s.id} className="px-[3px]">
                              <button
                                type="button"
                                disabled={!cell}
                                onClick={() => cell && setDossier({
                                  gradeId: g.id, subjectId: s.id,
                                  gradeLevel: g.level, stream: g.stream,
                                  subjectName: s.name, subjectColor: s.color,
                                  cellAvg: cell.avg, cellCount: cell.count,
                                })}
                                className={[
                                  "flex items-center justify-center h-9 w-9 op-num text-[11.5px] font-bold rounded-xl transition-transform duration-150",
                                  cell ? "cursor-pointer hover:scale-110 hover:z-10 relative focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)] active:scale-95"
                                       : "cursor-default",
                                ].join(" ")}
                                style={cell
                                  ? { background: `color-mix(in srgb, ${tone!.color} ${depth}%, var(--card))`, color: tone!.color, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${tone!.color} 38%, transparent)` }
                                  : { background: "var(--surface-flat)", color: "var(--muted-foreground)" }
                                }
                                title={cell ? `${label}: ${cell.avg}% over ${cell.count} results (${tone!.label}) — open the dossier` : `${label}: no published results yet`}
                                aria-label={cell ? `${label}: ${cell.avg} percent, open dossier` : `${label}: no results`}
                              >
                                {cell ? Math.round(cell.avg) : "·"}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-5"><EmptyState icon={Layers} title="No published results yet" hint="The matrix fills in as assessments are published." /></div>
            )}
          </motion.section>

          {/* ---- right rail: funnel + honour roll (spans 5) ---- */}
          <div className="xl:col-span-5 space-y-5 min-w-0">

            {/* results pipeline funnel */}
            <motion.section
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
              className="op-card overflow-hidden" aria-label="Results pipeline"
            >
              <div className="px-5 pt-4 pb-3">
                <p className="op-rail-sub flex items-center gap-1.5">
                  <Activity className="h-3 w-3" strokeWidth={2.2} /> Results flow — draft → review → live
                </p>
                <p className="text-[11px] text-muted-foreground mt-1">From teacher&apos;s desk to student&apos;s hands.</p>
              </div>
              <div className="p-5 space-y-4">
                <Funnel draft={data.pipeline.draft} review={data.pipeline.review} published={data.pipeline.published} />
                {data.pipeline.inReview.length > 0 && (
                  <div className="pt-3 space-y-1.5">
                    <div className="op-divider mb-3" />
                    <p className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5 pb-1">
                      <TrendingUp className="h-3.5 w-3.5" strokeWidth={2.2} /> Waiting on your review
                    </p>
                    {data.pipeline.inReview.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => nav.navigate("admin-results")}
                        className="w-full flex items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left op-press"
                      >
                        <span className="h-6 w-1.5 rounded-full shrink-0" style={{ background: a.subjectColor }} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[12.5px] font-semibold truncate">{a.name}</span>
                          <span className="block text-[10.5px] text-muted-foreground truncate">{a.section} · {a.subject}</span>
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={2} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.section>

            {/* honour roll ledger */}
            <motion.section
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.24 }}
              className="op-card overflow-hidden" aria-label="Honour roll"
            >
              <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="op-rail-sub flex items-center gap-1.5">
                    <Trophy className="h-3 w-3" strokeWidth={2.2} /> Honour roll — top 10
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1">Top 10 published averages.</p>
                </div>
                <Medal className="h-5 w-5" style={{ color: "#f59e0b" }} strokeWidth={1.8} aria-hidden />
              </div>
              {data.honourRoll.length > 0 ? (
                <ol>
                  {data.honourRoll.map((s, i) => (
                    <li key={s.id}>
                      {i > 0 && <div className="op-divider mx-4" />}
                      <button
                        onClick={() => nav.navigate("admin-student", { studentId: s.id })}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left op-press"
                        aria-label={`Open ${s.name}'s record`}
                      >
                        <RankMedal rank={i + 1} />
                        <InitialsAvatar name={s.name} color={s.avatarColor} size={32} rounded="lg" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold truncate">{titleCaseName(s.name)}</span>
                          <span className="block text-[10.5px] text-muted-foreground truncate">{s.section} · {s.results} results</span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="h-1.5 w-10 rounded-full overflow-hidden hidden sm:block" style={{ background: "var(--surface-flat)" }} aria-hidden>
                            <span className="block h-full rounded-full" style={{ width: `${s.average}%`, background: "var(--acc)" }} />
                          </span>
                          <span className="op-num text-[14px] font-bold" style={{ color: s.average >= 85 ? "var(--success)" : "var(--acc-deep)" }}>{s.average}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="p-5"><EmptyState icon={Trophy} title="No standings yet" hint="The honour roll forms once students have at least five published results." /></div>
              )}
            </motion.section>
          </div>
        </div>

        {/* ============ subject standing — full-width rails ============ */}
        <motion.section
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.28 }}
          className="op-card overflow-hidden" aria-label="Subject standing"
        >
          <div className="px-5 pt-4 pb-3">
            <p className="op-rail-sub flex items-center gap-1.5">
              <Gauge className="h-3 w-3" strokeWidth={2.2} /> Subject standing — school-wide
            </p>
            <p className="text-[11px] text-muted-foreground mt-1">Strongest to weakest — rail length is the average.</p>
          </div>
          <div className="p-5 space-y-3.5">
            {data.subjectsRanked.map((s, i) => {
              const tone = bandTone(s.average);
              return (
                <div key={s.id} className="flex items-center gap-3">
                  <span className="op-num text-[10px] font-bold w-5 text-right shrink-0 text-muted-foreground">{i + 1}</span>
                  <span className="w-[118px] sm:w-[150px] shrink-0 flex items-center gap-2 min-w-0">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: s.color }} aria-hidden />
                    <span className="text-[12.5px] font-semibold truncate">{s.name}</span>
                  </span>
                  <span className="flex-1 h-7 rounded-full relative overflow-hidden min-w-0" style={{ background: "var(--surface-flat)" }} role="img" aria-label={`${s.name} average ${s.average}%`}>
                    <span
                      className="absolute inset-y-0 left-0 rounded-full flex items-center justify-end pr-2 transition-all duration-500"
                      style={{ width: `${Math.min(s.average, 100)}%`, background: s.color }}
                    >
                      <span className="op-num text-[10px] font-bold text-white">{s.average}</span>
                    </span>
                  </span>
                  <span className="text-[10.5px] text-muted-foreground op-num shrink-0 w-16 text-right">{s.results} results</span>
                </div>
              );
            })}
          </div>
        </motion.section>
      </div>
    </div>
  );
}

/* ============ inline SVG area chart — the fuchsia constellation ============ */
function ConstellationArea({ data }: { data: { date: string; label: string; rate: number; present: number; absent: number; total: number }[] }) {
  const W = 640;
  const H = 190;
  const PAD = { top: 12, right: 14, bottom: 22, left: 38 };
  const yMin = 80;
  const yMax = 100;
  const n = data.length;
  const x = (i: number) => PAD.left + (n > 1 ? (i / (n - 1)) * (W - PAD.left - PAD.right) : (W - PAD.left - PAD.right) / 2);
  const y = (v: number) => PAD.top + (1 - (Math.min(Math.max(v, yMin), yMax) - yMin) / (yMax - yMin)) * (H - PAD.top - PAD.bottom);

  // smooth-ish polyline with soft curve (quadratic midpoints)
  const pts = data.map((d, i) => ({ x: x(i), y: y(d.rate) }));
  let line = "";
  pts.forEach((p, i) => {
    if (i === 0) line = `M ${p.x} ${p.y}`;
    else {
      const prev = pts[i - 1];
      const cx = (prev.x + p.x) / 2;
      line += ` Q ${cx} ${prev.y} ${cx} ${(prev.y + p.y) / 2} T ${p.x} ${p.y}`;
    }
  });
  const area = `${line} L ${pts[pts.length - 1].x} ${H - PAD.bottom} L ${pts[0].x} ${H - PAD.bottom} Z`;

  return (
    <div className="px-2 sm:px-4 pb-2 pt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[190px]" role="img" aria-label={`Attendance trend, ${n} days, from ${data[0].rate}% to ${data[n - 1].rate}%`}>
        <defs>
          <linearGradient id="pulseAttFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--acc)" stopOpacity={0.4} />
            <stop offset="60%" stopColor="var(--acc-2)" stopOpacity={0.1} />
            <stop offset="100%" stopColor="var(--acc-2)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        {/* grid */}
        {[80, 85, 90, 95, 100].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="color-mix(in srgb, var(--muted-foreground) 18%, transparent)" strokeWidth="1" strokeDasharray="2 8" />
            <text x={PAD.left - 6} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="var(--muted-foreground)" className="op-num">{v}%</text>
          </g>
        ))}
        {/* 90% reference */}
        <line x1={PAD.left} x2={W - PAD.right} y1={y(90)} y2={y(90)} stroke="#0f766e" strokeWidth="1.4" strokeDasharray="6 6" />
        {/* area + line */}
        <path d={area} fill="url(#pulseAttFill)" />
        <path d={line} fill="none" stroke="var(--acc)" strokeWidth="2.8" strokeLinecap="round" />
        {/* the constellation: star dots on each point */}
        {pts.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="10" fill="transparent">
              <title>{`${data[i].date} · ${data[i].rate}% · ${data[i].present} present · ${data[i].absent} absent`}</title>
            </circle>
            <circle
              cx={p.x} cy={p.y}
              r={i === n - 1 ? 5.5 : 3.5}
              fill={i === n - 1 ? "var(--acc-2)" : "var(--card)"}
              stroke="var(--acc)"
              strokeWidth="2"
            />
            {i === n - 1 && <circle cx={p.x} cy={p.y} r="9" fill="none" stroke="var(--acc-2)" strokeWidth="1.2" opacity="0.6" />}
          </g>
        ))}
        {/* x labels */}
        {data.map((d, i) => (
          (n <= 8 || i % 2 === 0) && (
            <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="9.5" fill="var(--muted-foreground)" className="op-num">{d.label}</text>
          )
        ))}
      </svg>
    </div>
  );
}

/* ============ hero stat plate (op-num big number + delta) ============ */
function StatPlate({
  icon: Icon, mono, value, unit, sub, delta, danger,
}: {
  icon: LucideIcon; mono: string; value: string; unit?: string; sub: string;
  delta?: number | null; danger?: boolean;
}) {
  const up = (delta ?? 0) >= 0;
  return (
    <div className="op-card p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[9px] font-bold tracking-[0.2em] uppercase" style={{ color: "var(--acc-deep)" }}>{mono}</span>
        <Icon className="h-3.5 w-3.5" strokeWidth={2} style={{ color: danger ? "var(--danger)" : "var(--acc)" }} aria-hidden />
      </div>
      <p className="op-num mt-2.5 flex items-baseline gap-1 leading-none" style={{ fontSize: 30, fontWeight: 700, color: danger ? "var(--danger)" : "var(--foreground)" }}>
        {value}
        {unit && <span className="text-[14px]">{unit}</span>}
        {delta !== null && delta !== undefined && (
          <span
            className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] font-semibold leading-none"
            style={{ color: up ? "var(--success)" : "var(--danger)" }}
          >
            {up ? <TrendingUp className="h-3 w-3" strokeWidth={2.4} /> : <TrendingDown className="h-3 w-3" strokeWidth={2.4} />}
            {up ? "+" : ""}{delta}
          </span>
        )}
      </p>
      <p className="text-[10.5px] text-muted-foreground mt-1.5">{sub}</p>
    </div>
  );
}

/* ============ pulse ticker chip ============ */
function TickerChip({ icon: Icon, value, label, dot, danger }: { icon: LucideIcon; value: string; label: string; dot: string; danger?: boolean }) {
  return (
    <div
      role="listitem"
      className="op-chip shrink-0 py-2.5 pl-3.5 pr-4"
      style={danger ? { color: "var(--danger)", borderColor: "color-mix(in srgb, var(--danger) 30%, transparent)" } : undefined}
    >
      <Icon className="h-4 w-4" style={{ color: danger ? "var(--danger)" : dot }} strokeWidth={2} aria-hidden />
      <span className="op-num text-[15px] font-bold leading-none" style={{ color: danger ? "var(--danger)" : "var(--foreground)" }}>{value}</span>
      <span className="text-[9px] font-semibold uppercase tracking-[0.14em] leading-none text-muted-foreground">{label}</span>
    </div>
  );
}

/* ============ funnel — proportional pipeline segments ============ */
function Funnel({ draft, review, published }: { draft: number; review: number; published: number }) {
  const total = Math.max(draft + review + published, 1);
  const stages = [
    { key: "draft", label: "Draft", count: draft, color: "var(--muted-foreground)", note: "with teachers" },
    { key: "review", label: "In review", count: review, color: "#f59e0b", note: "your call" },
    { key: "published", label: "Published", count: published, color: "#14b8a6", note: "with students" },
  ];
  return (
    <div>
      <div className="flex h-3.5 rounded-full overflow-hidden" style={{ boxShadow: "inset 0 0 0 1.5px color-mix(in srgb, var(--acc) 15%, transparent)" }} role="img" aria-label={`Pipeline: ${draft} draft, ${review} in review, ${published} published`}>
        {stages.map((s) => (
          <div
            key={s.key}
            className="h-full transition-all duration-500"
            style={{ width: `${(s.count / total) * 100}%`, background: `color-mix(in srgb, ${s.color} ${s.key === "draft" ? 45 : 75}%, transparent)` }}
            title={`${s.label}: ${s.count}`}
          />
        ))}
      </div>
      <div className="mt-3.5 grid grid-cols-3 gap-2">
        {stages.map((s) => (
          <div key={s.key} className="rounded-2xl p-2.5 text-center min-w-0" style={{ background: `color-mix(in srgb, ${s.color} 10%, var(--card))` }}>
            <span className="h-2 w-2 rounded-full mx-auto mb-1.5 block" style={{ background: s.color }} aria-hidden />
            <p className="op-num text-[17px] font-bold leading-none">{s.count}</p>
            <p className="text-[11px] font-semibold mt-1 leading-tight">{s.label}</p>
            <p className="text-[10px] text-muted-foreground leading-tight">{s.note}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============ rank medal ============ */
function RankMedal({ rank }: { rank: number }) {
  const medal = rank === 1 ? { bg: "#f59e0b", fg: "#78350f", label: "1st" }
    : rank === 2 ? { bg: "#cbd5e1", fg: "#334155", label: "2nd" }
    : rank === 3 ? { bg: "#fb923c", fg: "#7c2d12", label: "3rd" }
    : { bg: "var(--surface-flat)", fg: "var(--muted-foreground)", label: String(rank) };
  return (
    <span
      className="inline-flex items-center justify-center rounded-full h-6 min-w-6 px-1.5 op-num text-[10px] font-bold shrink-0"
      style={{ background: medal.bg, color: medal.fg }}
      aria-label={`Rank ${rank}`}
    >
      {medal.label}
    </span>
  );
}

/* ============ matrix legend ============ */
function MatrixLegend() {
  const bands = [
    { label: "80+", tone: "var(--success)" },
    { label: "70–79", tone: "#8b5cf6" },
    { label: "60–69", tone: "var(--warning)" },
    { label: "<60", tone: "var(--danger)" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {bands.map((b) => (
        <span key={b.label} className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="h-3 w-3 rounded-lg" style={{ background: `color-mix(in srgb, ${b.tone} 22%, var(--card))`, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${b.tone} 40%, transparent)` }} aria-hidden />
          {b.label}
        </span>
      ))}
    </div>
  );
}

function shortDay(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/* ============ skeleton ============ */
function PulseSkeleton() {
  return (
    <div className="op-acc-fuchsia mx-auto max-w-5xl px-4 sm:px-6 pt-6 pb-6 space-y-5">
      <SkeletonBlock className="h-32 rounded-[1.5rem]" />
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => <SkeletonBlock key={i} className="h-[124px] rounded-[1.5rem]" />)}
      </div>
      <div className="flex gap-2.5">
        {Array.from({ length: 5 }).map((_, i) => <SkeletonBlock key={i} className="h-11 rounded-full w-32" />)}
      </div>
      <SkeletonBlock className="h-64 rounded-[1.5rem]" />
      <SkeletonBlock className="h-48 rounded-[1.5rem]" />
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <SkeletonBlock className="xl:col-span-7 h-[340px] rounded-[1.5rem]" />
        <div className="xl:col-span-5 space-y-5">
          <SkeletonBlock className="h-52 rounded-[1.5rem]" />
          <SkeletonBlock className="h-56 rounded-[1.5rem]" />
        </div>
      </div>
      <SkeletonBlock className="h-72 rounded-[1.5rem]" />
    </div>
  );
}
