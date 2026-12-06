"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Atom, CalendarClock, CheckCircle2, ChevronRight, ClipboardCheck, Newspaper, PenSquare, Sparkles, Users } from "lucide-react";
import { DimMotes, SparkleStar } from "@/components/spatial/dimension";
import { api, useNav } from "@/lib/store";
import { ErrorState, SubjectChip, SubjectIcon } from "@/components/school/atoms";

type HomeData = {
  teacher: { id: string; fullName: string; subjectTaught: string; email: string };
  today: { dayName: string; lessons: { slotId: string; startMinutes: number; endMinutes: number; room: string; subject: { name: string; color: string; icon: string }; sectionLabel: string }[]; nextLesson: any; inProgress: any; minutesNow: number };
  homeroomAttendance: { sectionId: string; label: string; room: string | null; taken: boolean }[] | null;
  pendingResults: { id: string; name: string; sectionLabel: string; subject: { name: string } }[];
  announcements: { id: string; title: string; publishedAt: string }[];
};
type SectionResults = { section: { id: string; label: string; room: string | null; studentCount: number } | null; subjects: { assignmentId: string; subject: { id: string; name: string; color: string; icon: string }; teacher: string | null; classAverage: number | null; finished: boolean }[] };

export function TeacherCockpit() {
  const nav = useNav();
  const reduce = useReducedMotion();
  const { data, isLoading, error, refetch } = useQuery<HomeData>({ queryKey: ["teacher-cockpit"], queryFn: () => api<HomeData>("/api/teacher/home"), staleTime: 10_000, refetchInterval: 15_000 });
  const { data: section } = useQuery<SectionResults>({ queryKey: ["teacher-home-section-results"], queryFn: () => api<SectionResults>("/api/teacher/section-results"), staleTime: 15_000 });
  const { data: alerts } = useQuery<{ unread: number }>({ queryKey: ["teacher-cockpit-unread"], queryFn: () => api<{ unread: number }>("/api/notifications?unread=1"), staleTime: 5_000, refetchInterval: 10_000 });

  const next = useMemo(() => data?.today.inProgress ?? data?.today.nextLesson ?? data?.today.lessons[0] ?? null, [data]);
  if (isLoading) return <div className="mx-auto max-w-5xl p-6 space-y-4"><div className="h-48 rounded-[30px] bg-muted animate-pulse" /><div className="h-64 rounded-[30px] bg-muted animate-pulse" /></div>;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;
  const first = data.teacher.fullName.replace(/^(Mr\.?|Ms\.?|Mrs\.?|Sr\.?|Dr\.?)\s*/i, "").split(" ")[0];

  return <div className="control-v3 min-h-full px-4 pb-8 pt-5 sm:px-6 lg:px-8">
    <div className="mx-auto max-w-5xl space-y-5">
      {/* TEACHER COMMAND DECK (Task 9-a) — header + hero merged into one chamfered board */}
      <motion.section initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="deck-wrap op-acc-violet relative">
        <span aria-hidden="true" className="deck-shadow-soft" />
        <span aria-hidden="true" className="deck-shadow-slab" />
        <div className="deck-edge relative">
          <div className="deck-panel">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <span className="deck-nebula" />
              <span className="deck-constellation" />
              <span className="deck-orbit">
                <span className="deck-orbit-ring" />
                <span className="deck-orbit-ring deck-orbit-ring-dashed" />
                <span className="deck-orbit-ring" />
                <span className="deck-sweep-arc" />
              </span>
            </div>
            <DimMotes count={6} color="rgba(139, 92, 246, .7)" />
            <SparkleStar size={13} color="#c4b5fd" className="left-[32%] top-[15%]" delay={0.4} />
            <SparkleStar size={9} color="#5eead4" className="right-[8%] top-[27%]" delay={1.3} />
            <SparkleStar size={11} color="#fcd34d" className="left-[9%] bottom-[13%]" delay={2.1} />

            <div className="relative grid gap-6 lg:grid-cols-[1.08fr_.92fr] lg:gap-8">
              <header className="min-w-0 lg:self-center">
                <p className="deck-overline font-mono uppercase tracking-[0.2em]">
                  <span aria-hidden="true" className="deck-live-dot" />
                  Teacher cockpit
                </p>
                <h1 className="deck-greeting font-bricolage">
                  Hello, <span className="deck-name">{first}<svg className="deck-swash" viewBox="0 0 110 12" preserveAspectRatio="none" aria-hidden="true"><path d="M2 8 C 28 2, 60 11.5, 108 4.5" /><path className="deck-swash-echo" d="M16 10 C 42 6.5, 70 10.5, 98 7.5" /></svg></span>.
                </h1>
                <h2 className="deck-tagline">Your day, without the digging.</h2>
                <p className="deck-plate font-mono"><Atom aria-hidden="true" size={12} className="deck-plate-icon" />{data.teacher.subjectTaught}</p>
              </header>

              <div className="deck-rail min-w-0" role="group" aria-label="Quick actions">
                <DeckKey index="01" icon={PenSquare} label="Add marks" caption="grades & assessments" onClick={() => nav.navigate("teacher-results", { quick: 1 })} acc="#8b5cf6" acc2="#c4b5fd" accDeep="#6d28d9" />
                <DeckKey index="02" icon={CalendarClock} label="My timetable" caption="week at a glance" onClick={() => nav.navigate("timetable")} acc="#14b8a6" acc2="#5eead4" accDeep="#0f766e" />
                {data.homeroomAttendance?.length ? <DeckKey index="03" icon={ClipboardCheck} label={data.homeroomAttendance[0]?.taken ? "Attendance saved" : "Take attendance"} caption={data.homeroomAttendance[0]?.taken ? "register complete" : "daily register"} onClick={() => nav.navigate("teacher-attendance")} acc="#10b981" acc2="#6ee7b7" accDeep="#047857" /> : <DeckKey index="03" icon={Users} label="My classes" caption="rosters & sections" onClick={() => nav.navigate("class-hub")} acc="#10b981" acc2="#6ee7b7" accDeep="#047857" />}
                <DeckKey index="04" icon={Newspaper} label="Post news" caption="school feed" onClick={() => nav.navigate("news-compose")} acc="#f59e0b" acc2="#fcd34d" accDeep="#b45309" />
                <DeckKey index="05" icon={Sparkles} label="Ask MENTOR AI" caption="marks, rosters, anything" onClick={() => nav.navigate("teacher-ai")} acc="#8b5cf6" acc2="#d946ef" accDeep="#7c3aed" crown />
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      <section className="op-rise op-rise-1 grid gap-3 sm:grid-cols-3"><MetricIcon icon={Users} label="My classes" value={data.today.lessons.length} gem={{ "--acc": "#14b8a6", "--acc-2": "#5eead4", "--acc-deep": "#0f766e" } as React.CSSProperties} /><MetricIcon icon={PenSquare} label="Needs marks" value={data.pendingResults.length} gem={{ "--acc": "#8b5cf6", "--acc-2": "#c4b5fd", "--acc-deep": "#6d28d9" } as React.CSSProperties} /><MetricIcon icon={CheckCircle2} label="Homeroom" value={data.homeroomAttendance?.filter((x) => x.taken).length ?? 0} gem={{ "--acc": "#10b981", "--acc-2": "#6ee7b7", "--acc-deep": "#047857" } as React.CSSProperties} /></section>

      {section?.section && <section className="op-card op-card-e2 dim-tilt op-rise op-rise-2 rounded-[26px] p-4"><div className="flex items-center justify-between"><div><p className="control-kicker">Homeroom pulse</p><h3 className="control-title">{section.section.label}</h3></div><button onClick={() => nav.navigate("teacher-section-results")} className="control-small-button">Full matrix <ArrowRight size={14} /></button></div><div className="mt-4 grid gap-2 sm:grid-cols-2">{section.subjects.slice(0, 8).map((s, i) => <div key={s.assignmentId} className={"subject-pulse op-rise" + (i % 4 === 1 ? " op-rise-1" : i % 4 === 2 ? " op-rise-2" : i % 4 === 3 ? " op-rise-3" : " op-rise-4")}><SubjectChip subject={s.subject} size="sm" /><span className="ml-auto text-[15px] font-extrabold tabular-nums">{s.classAverage == null ? "—" : `${s.classAverage}%`}</span><span className="text-[9px] uppercase tracking-[.12em] text-muted-foreground">class avg</span></div>)}</div><p className="mt-3 text-[10px] text-muted-foreground">Only your homeroom’s subject averages appear here. Individual marks stay with the subject workflow.</p></section>}

      <section className="op-rise op-rise-3 grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
        <div className="op-card op-card-e2 dim-tilt rounded-[26px] p-4"><div className="flex items-center justify-between"><div><p className="control-kicker">Your classes</p><h3 className="control-title">Teach → act</h3></div><Sparkles size={17} className="text-[#8B7C5A]" /></div><div className="mt-4 grid gap-2">{data.today.lessons.slice(0, 6).map((l) => { const live = next?.slotId === l.slotId; return <button key={l.slotId} onClick={() => nav.navigate("teacher-results", { quick: 1 })} className={"op-card op-lift relative flex w-full items-center gap-3 overflow-hidden rounded-[16px] p-2.5 pl-3.5 text-left" + (live ? " dim-glow" : "")} style={{ "--acc": l.subject.color, "--acc-2": l.subject.color, "--acc-deep": l.subject.color } as React.CSSProperties}><span aria-hidden className="pointer-events-none absolute inset-y-2 left-0 w-[3px] rounded-full" style={{ background: l.subject.color }} /><span className="op-gem-sm shrink-0" style={{ "--acc": l.subject.color, "--acc-2": l.subject.color, "--acc-deep": l.subject.color } as React.CSSProperties}><SubjectIcon icon={l.subject.icon} className="h-4 w-4" /></span><span className="min-w-0 flex-1"><strong className="block truncate text-[12px] leading-tight">{l.sectionLabel} · {l.subject.name}</strong><small className="mt-0.5 block text-[10px] leading-tight text-muted-foreground">Room {l.room ?? "—"}</small></span><ArrowRight size={15} /></button>; })}</div></div>
        <div className="op-card op-card-e2 dim-tilt rounded-[26px] p-4"><div className="flex items-center justify-between"><div><p className="control-kicker">Updates</p><h3 className="control-title">New things only</h3></div>{(alerts?.unread ?? 0) > 0 && <span className="control-unread-dot" />}</div><div className="mt-4 space-y-2">{data.announcements.slice(0, 5).map((n) => <button key={n.id} onClick={() => nav.navigate("notifications")} className="news-mini"><span className="control-unread-dot" /><span className="truncate">{n.title}</span><ArrowRight size={14} className="ml-auto" /></button>)}</div></div>
      </section>
    </div>
  </div>;
}

function DeckKey({ index, icon: Icon, label, caption, onClick, acc, acc2, accDeep, crown }: { index: string; icon: React.ComponentType<{ size?: number }>; label: string; caption: string; onClick: () => void; acc: string; acc2: string; accDeep: string; crown?: boolean }) {
  return (
    <button onClick={onClick} aria-label={`${label} — ${caption}`} className={"deck-key" + (crown ? " deck-key-ai dim-sheen" : "")} style={{ "--acc": acc, "--acc-2": acc2, "--acc-deep": accDeep } as React.CSSProperties}>
      <span aria-hidden="true" className="deck-key-rail" />
      <span aria-hidden="true" className="deck-rail-num font-mono">{index}</span>
      <span aria-hidden="true" className="deck-socket">
        <span className="deck-socket-bloom" />
        <span className="deck-socket-diamond"><Icon size={16} /></span>
      </span>
      <span className="deck-key-text">
        <strong className="truncate">{label}</strong>
        <small className="truncate">{caption}</small>
      </span>
      <span aria-hidden="true" className="deck-key-chevron"><ChevronRight size={15} /></span>
      {crown && <span aria-hidden="true" className="deck-ai-tag font-mono">AI</span>}
    </button>
  );
}
function MetricIcon({ icon: Icon, label, value, gem }: { icon: React.ComponentType<{ size?: number }>; label: string; value: number; gem: React.CSSProperties }) { return <div className="op-card op-card-e2 dim-tilt flex items-center gap-3 rounded-[20px] p-3.5" style={gem}><span className="op-gem-sm"><Icon size={16} /></span><strong className="op-num text-[21px] font-extrabold leading-none">{value}</strong><small className="ml-auto text-[9px] font-semibold uppercase tracking-[.12em] text-muted-foreground">{label}</small></div>; }
