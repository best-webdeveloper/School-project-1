"use client";

import { useQuery } from "@tanstack/react-query";
import { Crown, Medal, RefreshCw, Trophy } from "lucide-react";
import { api, useNav } from "@/lib/store";
import { ErrorState, InitialsAvatar } from "@/components/school/atoms";
import { DimMotes, SparkleStar } from "@/components/spatial/dimension";

type Row = { rank: number; studentId: string; fullName: string; sectionLabel: string; average: number | null; avatarColor: string | null };

type Data = { academicYear: string; updatedAt: string; rows: Row[] };

/** podium medal rails — metallic gold / silver / bronze */
const RAIL_BG = [
  "linear-gradient(180deg, #fde68a, #b45309)",
  "linear-gradient(180deg, #e2e8f0, #94a3b8)",
  "linear-gradient(180deg, #f0b48a, #8a4b23)",
];
const RAIL_GLOW = ["rgba(245, 158, 11, .55)", "rgba(148, 163, 184, .5)", "rgba(196, 118, 42, .55)"];

export function StudentTop50() {
  const nav = useNav();
  const { data, isLoading, error, refetch, isFetching } = useQuery<Data>({ queryKey: ["student-top50"], queryFn: () => api<Data>("/api/rankings/top50"), staleTime: 2_000, refetchInterval: 5_000 });
  if (isLoading) return <div className="mx-auto max-w-xl p-5 space-y-3"><div className="h-52 rounded-[30px] bg-muted animate-pulse" /><div className="h-80 rounded-[30px] bg-muted animate-pulse" /></div>;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;
  const top = data.rows.slice(0, 3);
  return <div className="top50-screen op-acc-gold mx-auto max-w-xl px-4 pb-8 pt-5">
    {/* ===== the hero zone — the podium ===== */}
    <div className="relative">
      {/* dimensional hero decor — the champions' grid floor, gold dust, twin stars */}
      <span aria-hidden className="dim-floor" style={{ zIndex: -10, "--acc": "#f59e0b" } as React.CSSProperties} />
      <DimMotes count={10} color="rgba(245,158,11,.9)" />
      <SparkleStar color="#fcd34d" size={14} className="left-[13%] top-[22%]" delay={0.2} />
      <SparkleStar color="#fcd34d" size={10} className="right-[26%] top-[12%]" delay={1.3} />
      <header className="flex items-end justify-between op-rise"><div><p className="control-kicker">Live school ranking · {data.academicYear}</p><h1 className="font-bricolage text-[clamp(1.9rem,7vw,2.5rem)] font-extrabold leading-none">Top <span className="dim-holo" style={{ "--acc": "#f59e0b", "--acc-2": "#fcd34d" } as React.CSSProperties}>50</span></h1></div><button onClick={() => refetch()} className="control-icon" aria-label="Refresh ranking"><RefreshCw size={16} className={isFetching ? "animate-spin" : ""} /></button></header>
      <section className="top50-podium op-rise op-rise-2">
        {top.map((r, i) => <div key={r.studentId} className={`podium-card p${i + 1}${i === 0 ? " dim-glow dim-tilt op-deck" : ""}`} style={i === 0 ? ({ "--acc": "#f59e0b", "--acc-2": "#fcd34d", "--acc-deep": "#b45309" } as React.CSSProperties) : undefined}>
          <span aria-hidden className="pointer-events-none absolute inset-y-3 left-0 w-[4.5px] rounded-r-full" style={{ background: RAIL_BG[i], boxShadow: `0 0 9px -1px ${RAIL_GLOW[i]}, inset 0 1px 0 rgba(255,255,255,.55)` }} />
          <div className="podium-crown">{i === 0 ? <Crown size={18} /> : <Medal size={17} />}</div><InitialsAvatar name={r.fullName} color={r.avatarColor} size={50} rounded="xl" /><strong>{r.fullName}</strong><span>{r.sectionLabel}</span><b>{r.average == null ? "—" : `${r.average}%`}</b><small>#{r.rank}</small></div>)}
      </section>
    </div>
    <section className="control-panel mt-4 op-rise op-rise-3"><div className="flex items-center justify-between"><div><p className="control-kicker">50 live positions</p><h2 className="control-title">School-wide</h2></div><span className="op-gem-sm dim-glow" aria-hidden style={{ "--acc": "#f59e0b", "--acc-2": "#fcd34d", "--acc-deep": "#b45309" } as React.CSSProperties}><Trophy size={18} className="text-[#B4842E]" /></span></div><div className="mt-3 space-y-1.5">{data.rows.slice(3).map((r) => {
      /* ranks 4–10 carry a subtle top-tier tint; everyone gets a base row */
      const tier = r.rank <= 10;
      return (
        <div key={r.studentId} className="rank-row op-lift group relative rounded-2xl px-2.5 -mx-1 transition-all duration-200 hover:translate-x-1" style={tier ? { background: "linear-gradient(90deg, rgba(245,158,11,.13), rgba(252,211,77,.05) 55%, transparent)" } : undefined}>
          <span className="rank-num">{String(r.rank).padStart(2, "0")}</span>
          <span className="relative shrink-0">
            <InitialsAvatar name={r.fullName} color={r.avatarColor} size={30} rounded="lg" />
          </span>
          <span className="min-w-0 flex-1"><strong className="block truncate text-[12px]">{r.fullName}</strong><small className="text-[10px] text-muted-foreground">{r.sectionLabel}</small></span>
          {tier && <span aria-hidden className="hidden sm:block h-1 w-8 rounded-full" style={{ background: "rgba(252,211,77,.55)" }} />}
          <b className="text-[13px] tabular-nums">{r.average == null ? "—" : `${r.average}%`}</b>
        </div>
      );
    })}</div></section>
    <button onClick={() => nav.navigate("home")} className="op-btn op-btn-gold op-rise op-rise-4 mt-4 w-full py-3 text-[11px]">Back to my school</button>
  </div>;
}
