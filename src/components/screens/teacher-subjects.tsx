"use client";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { BookOpen, ChevronRight, ClipboardCheck, Layers, Sparkles } from "lucide-react";
import { api, useNav } from "@/lib/store";
import { useSchoolYear } from "@/lib/use-school-year";
import { EmptyState, ErrorState, SkeletonBlock, StatusPill, SubjectIcon } from "@/components/school/atoms";
import { cn } from "@/lib/utils";

/* ---------- exact API payload shape (verified against route) ---------- */
type AssessmentRow = {
  id: string; name: string; type: string; maxScore: number; date: string; status: string;
  publishedAt: string | null;
  subject: { id: string; name: string; color: string; icon: string; code: string; description: string | null };
  sectionLabel: string; sectionId: string;
  completed: number; roster: number;
};

type SubjectsData = {
  assessments: AssessmentRow[];
  assignments: { id: string; subject: { id: string; name: string; color: string; icon: string; code: string; description: string | null }; sectionLabel: string; sectionId: string }[];
};

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

// ============================================================
// SCREEN — teal accent · floating subject cards with 3D gems
// ============================================================
export function TeacherSubjects() {
  const year = useSchoolYear();
  const nav = useNav();
  const { data, isLoading, error, refetch } = useQuery<SubjectsData>({
    queryKey: ["teacher-subjects"],
    queryFn: () => api<SubjectsData>("/api/teacher/assessments"),
  });

  const groups = useMemo(() => {
    if (!data) return [];
    // group assignments by subject
    const bySubject = new Map<string, { subject: typeof data.assignments[0]["subject"]; classes: typeof data.assignments; assessments: AssessmentRow[] }>();
    for (const a of data.assignments) {
      if (!bySubject.has(a.subject.id)) {
        bySubject.set(a.subject.id, { subject: a.subject, classes: [], assessments: [] });
      }
      bySubject.get(a.subject.id)!.classes.push(a);
    }
    for (const a of data.assessments) {
      const g = bySubject.get(a.subject.id);
      if (g) g.assessments.push(a);
    }
    return [...bySubject.values()].sort((a, b) => b.classes.length - a.classes.length || a.subject.name.localeCompare(b.subject.name));
  }, [data]);

  if (isLoading) return <SubjectsSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data || groups.length === 0) {
    return (
      <div className="op-acc-teal mx-auto w-full max-w-xl px-4 pb-6 pt-7">
        <div className="op-card p-6">
          <EmptyState icon={BookOpen} title="No subjects assigned yet" hint="When the academic office assigns you to classes, they appear here." />
        </div>
      </div>
    );
  }

  const totalClasses = groups.reduce((n, g) => n + g.classes.length, 0);
  const totalAssessments = data.assessments.length;
  const totalStudents = groups.reduce((n, g) => n + g.classes.reduce((m, c) => m + cRoster(data, c.sectionId), 0), 0);
  const draftCount = data.assessments.filter((a) => a.status === "DRAFT").length;
  const reviewCount = data.assessments.filter((a) => a.status === "REVIEW").length;

  return (
    <div className="op-acc-teal relative mx-auto w-full max-w-xl px-4 pb-8 pt-7">
      {/* ---------- header: stat quartet — numbers speak ---------- */}
      <header className="op-rise px-1 pb-5">
        <div className="op-rail">
          <div>
            <p className="op-rail-sub">Portfolio · {year.yearId}</p>
            <h1 className="font-bricolage mt-1 text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02]">My subjects</h1>
          </div>
          <span className="op-gem-sm">
            <BookOpen className="h-4 w-4" strokeWidth={2.2} />
          </span>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2">
          {[
            { value: groups.length, label: "subjects" },
            { value: totalClasses, label: "classes" },
            { value: `~${totalStudents}`, label: "students" },
            { value: totalAssessments, label: "tests" },
          ].map((s, i) => (
            <div key={s.label} className={cn("op-card p-2.5 text-center", i === 0 && "op-wash")}>
              <p className="op-num text-[20px] font-extrabold leading-none">{s.value}</p>
              <p className="mt-1 text-[8.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{s.label}</p>
            </div>
          ))}
        </div>
        {(draftCount > 0 || reviewCount > 0) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {draftCount > 0 && (
              <button onClick={() => nav.navigate("teacher-results")} className="op-chip py-1.5 px-3 text-[10.5px] font-bold">
                <ClipboardCheck className="h-3 w-3" strokeWidth={2.4} />
                <span className="op-num">{draftCount}</span> drafts
              </button>
            )}
            {reviewCount > 0 && (
              <button onClick={() => nav.navigate("teacher-results")} className="op-chip py-1.5 px-3 text-[10.5px] font-bold">
                <Sparkles className="h-3 w-3" strokeWidth={2.4} />
                <span className="op-num">{reviewCount}</span> in review
              </button>
            )}
          </div>
        )}
      </header>

      {/* ---------- the subject cards ---------- */}
      <section aria-label="Subject cards" className="space-y-4">
        {groups.map((g, i) => {
          const published = g.assessments.filter((a) => a.status === "PUBLISHED");
          const latest = g.assessments[0];
          const students = g.classes.reduce((n, c) => n + cRoster(data, c.sectionId), 0);
          return (
            <motion.article
              key={g.subject.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.06, 0.3), type: "spring", stiffness: 340, damping: 28 }}
              className="op-card overflow-hidden"
            >
              {/* ---- gem head: 3D subject gem + name ---- */}
              <div className="flex items-center gap-3.5 p-4">
                <span
                  className="op-gem shrink-0"
                  style={{
                    "--acc": g.subject.color,
                    "--acc-2": g.subject.color,
                    "--acc-deep": g.subject.color,
                    "--acc-soft": `color-mix(in srgb, ${g.subject.color} 11%, transparent)`,
                  } as React.CSSProperties}
                >
                  <SubjectIcon icon={g.subject.icon} className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-bricolage truncate text-[16.5px] font-extrabold leading-tight">{g.subject.name}</h2>
                  <p className="op-num mt-0.5 text-[9.5px] font-bold uppercase tracking-[0.18em]" style={{ color: g.subject.color }}>
                    {g.subject.code}
                  </p>
                </div>
              </div>

              {/* ---- big numbers: classes / assessments / published ---- */}
              <div className="grid grid-cols-3 gap-2 px-4 pb-3 text-center">
                {[
                  { value: g.classes.length, label: "classes", color: g.subject.color },
                  { value: g.assessments.length, label: "tests", color: "var(--acc-deep)" },
                  { value: published.length, label: "published", color: "var(--success)" },
                ].map((n) => (
                  <div key={n.label} className="rounded-2xl py-2.5" style={{ background: "var(--acc-soft)" }}>
                    <p className="op-num text-[22px] font-extrabold leading-none" style={{ color: n.color }}>{n.value}</p>
                    <p className="mt-1 text-[8px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{n.label}</p>
                  </div>
                ))}
              </div>

              {/* ---- section chips ---- */}
              <div className="flex flex-wrap items-center gap-1.5 px-4 pb-4">
                {g.classes.map((c) => {
                  const roster = cRoster(data, c.sectionId);
                  const classAssessments = g.assessments.filter((a) => a.sectionId === c.sectionId);
                  const openEntry = classAssessments.find((a) => a.status === "DRAFT" || a.status === "REVIEW");
                  return (
                    <button
                      key={c.id}
                      onClick={() => nav.navigate("teacher-results")}
                      className="op-chip op-press py-1.5 px-3 text-[11px] font-bold"
                      style={openEntry
                        ? { background: `color-mix(in srgb, ${g.subject.color} 20%, transparent)`, color: g.subject.color, borderColor: `color-mix(in srgb, ${g.subject.color} 55%, transparent)` }
                        : { background: `color-mix(in srgb, ${g.subject.color} 12%, transparent)`, color: g.subject.color, borderColor: `color-mix(in srgb, ${g.subject.color} 28%, transparent)` }}
                      aria-label={`${c.sectionLabel}, ${roster} students${openEntry ? `, ${openEntry.name} awaiting action` : ""}`}
                    >
                      {c.sectionLabel.replace("Grade ", "")}
                      <span className="op-num ml-0.5 opacity-70">{roster}</span>
                      {openEntry && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: openEntry.status === "DRAFT" ? "var(--foreground)" : "var(--warning)" }} />}
                    </button>
                  );
                })}
                <span className="op-num inline-flex items-center px-2 text-[10px] font-semibold text-muted-foreground">~{students} students</span>
              </div>

              {/* ---- assessment feed ---- */}
              {g.assessments.length > 0 && (
                <ul className="border-t" style={{ borderColor: "var(--op-edge)" }}>
                  {g.assessments.slice(0, 5).map((a) => {
                    const progress = a.roster > 0 ? Math.round((a.completed / a.roster) * 100) : 0;
                    return (
                      <li key={a.id} className="border-b last:border-b-0" style={{ borderColor: "var(--op-edge)" }}>
                        <button
                          onClick={() => nav.navigate("teacher-results", { assessmentId: a.id })}
                          className="group flex w-full items-center gap-2.5 px-4 py-2.5 text-left op-press"
                          aria-label={`Open ${a.name} for ${a.sectionLabel}`}
                        >
                          <span className="op-num w-11 shrink-0 text-[10px] text-muted-foreground">{fmtDate(a.date)}</span>
                          <span className="h-7 w-[3px] shrink-0 rounded-full" style={{ background: `color-mix(in srgb, ${g.subject.color} ${a.status === "PUBLISHED" ? "35%" : "85%"}, transparent)` }} aria-hidden />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2">
                              <p className="truncate text-[12.5px] font-semibold">{a.name}</p>
                              <span className="op-num text-[10px] text-muted-foreground">{a.sectionLabel.replace("Grade ", "")}</span>
                            </div>
                            <div className="mt-1 flex items-center gap-2">
                              <div className="h-1 w-20 overflow-hidden rounded-full" style={{ background: "var(--op-edge)" }} aria-hidden>
                                <div className="h-full rounded-full" style={{ width: `${progress}%`, background: "var(--acc)" }} />
                              </div>
                              <span className="op-num text-[10px] text-muted-foreground">{a.completed}/{a.roster}</span>
                            </div>
                          </div>
                          <StatusPill status={a.status} size="sm" />
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={2.25} />
                        </button>
                      </li>
                    );
                  })}
                  {g.assessments.length > 5 && (
                    <li className="border-t" style={{ borderColor: "var(--op-edge)" }}>
                      <button
                        onClick={() => nav.navigate("teacher-results")}
                        className="op-chip-ghost op-chip w-full justify-center py-2.5 text-[11px] font-bold"
                      >
                        + {g.assessments.length - 5} more
                      </button>
                    </li>
                  )}
                </ul>
              )}

              {latest && (
                <p className="op-num flex items-center gap-1.5 px-4 py-2.5 text-[9.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  <Layers className="h-3 w-3" strokeWidth={2} />
                  latest {fmtDate(latest.date)}
                </p>
              )}
            </motion.article>
          );
        })}
      </section>

      {/* ---------- minimal colophon ---------- */}
      <footer className="mt-5 flex items-center gap-2.5 px-2 pb-2">
        <span className="op-gem-sm">
          <ClipboardCheck className="h-4 w-4" strokeWidth={2.25} />
        </span>
        <p className="text-[12px] text-muted-foreground">Publishing updates student averages &amp; rankings instantly.</p>
      </footer>
    </div>
  );
}

function cRoster(data: SubjectsData, sectionId: string): number {
  const a = data.assessments.find((x) => x.sectionId === sectionId);
  return a?.roster ?? 0;
}

// ---------- skeleton ----------
function SubjectsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-8 pt-7" aria-busy="true" aria-label="Loading subjects">
      <SkeletonBlock className="h-14 rounded-[1.5rem]" />
      <div className="mt-4 grid grid-cols-4 gap-2">
        {[...Array(4)].map((_, i) => <SkeletonBlock key={i} className="h-16 rounded-[1.5rem]" />)}
      </div>
      <div className="mt-5 space-y-4">
        {[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-48 rounded-[1.5rem]" />)}
      </div>
    </div>
  );
}
