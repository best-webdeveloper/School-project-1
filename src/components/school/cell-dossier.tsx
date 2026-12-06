"use client";
import { useQuery } from "@tanstack/react-query";
import { useNav } from "@/lib/store";
import { api } from "@/lib/store";
import {
  BookOpenCheck, GraduationCap, Layers, Loader2, TrendingDown, TrendingUp,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { InitialsAvatar, SkeletonBlock, titleCaseName, ErrorState } from "@/components/school/atoms";

/* ============ band → tone (shared with the pulse wall) ============ */
export function bandTone(p: number): { color: string; label: string } {
  if (p >= 80) return { color: "var(--success)", label: "Excellent" };
  if (p >= 70) return { color: "var(--brand-600)", label: "Good" };
  if (p >= 60) return { color: "var(--warning)", label: "Fair" };
  return { color: "var(--danger)", label: "Needs attention" };
}

/* ---------- exact API payload shape (verified against route) ---------- */
export type CellTarget = {
  gradeId: string; subjectId: string;
  gradeLevel: number; stream: string;
  subjectName: string; subjectColor: string;
  cellAvg?: number; cellCount?: number;
};
type CellData = {
  grade: { id: string; level: number; stream: string };
  subject: { id: string; name: string; code: string; color: string };
  cell: { average: number | null; results: number };
  sections: { name: string; label: string; average: number; results: number }[];
  bands: { from: number; to: number; count: number }[];
  top: { id: string; name: string; section: string; avatarColor: string | null; average: number; results: number }[];
  support: { id: string; name: string; section: string; avatarColor: string | null; average: number; results: number }[];
  assessments: { name: string; type: string; maxScore: number; average: number; count: number; section: string; teacher: string }[];
  teachers: string[];
};

/* ============================================================
   CELL DOSSIER — the drill-down behind one heatmap cell.
   Distinct signature: subject-colored spine + distribution histogram.
   ============================================================ */
export function CellDossier({ open, onOpenChange, target }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  target: CellTarget | null;
}) {
  const nav = useNav();
  const { data, isLoading, error, refetch } = useQuery<CellData>({
    queryKey: ["analytics-cell", target?.gradeId, target?.subjectId],
    queryFn: () => api<CellData>(`/api/admin/analytics/cell?gradeId=${target!.gradeId}&subjectId=${target!.subjectId}`),
    enabled: open && !!target,
  });

  const streamLabel = target?.stream === "NATURAL" ? "Natural Science" : "Social Science";
  const avg = data?.cell.average ?? target?.cellAvg ?? null;
  const tone = avg !== null ? bandTone(avg) : null;

  function openStudent(id: string) {
    onOpenChange(false);
    nav.navigate("admin-student", { studentId: id });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[88vh] overflow-y-auto scroll-slim p-0 gap-0">
        {/* ---- dossier spine: subject color header ---- */}
        <div className="relative overflow-hidden rounded-t-lg">
          <div className="absolute inset-y-0 left-0 w-1.5" style={{ background: target?.subjectColor ?? "var(--brand-600)" }} aria-hidden />
          <div
            className="absolute inset-0"
            style={{ background: `color-mix(in srgb, ${target?.subjectColor ?? "var(--brand-600)"} 6%, transparent)` }}
            aria-hidden
          />
          <div className="relative px-5 sm:px-6 pt-5 pb-4 border-b border-dashed" style={{ borderColor: "var(--border)" }}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border" style={{ background: `color-mix(in srgb, ${target?.subjectColor ?? "var(--brand-600)"} 12%, transparent)`, borderColor: `color-mix(in srgb, ${target?.subjectColor ?? "var(--brand-600)"} 32%, var(--border))`, color: target?.subjectColor ?? "var(--brand-600)" }}>
                  <BookOpenCheck className="h-5 w-5" strokeWidth={1.8} />
                </span>
                <div className="min-w-0">
                  <p className="type-overline flex items-center gap-1.5">
                    <Layers className="h-3 w-3" strokeWidth={2.2} /> Cell dossier · {streamLabel}
                  </p>
                  <DialogTitle className="type-h2 mt-0.5 truncate">
                    Grade {target?.gradeLevel} · {target?.subjectName}
                  </DialogTitle>
                  <DialogDescription className="type-caption mt-0.5">
                    {data?.teachers.length
                      ? `Taught by ${data.teachers.map((t) => t.split(",")[0]).join(" & ")}`
                      : "Grade × subject deep dive"}
                    {" · "}{data?.cell.results ?? target?.cellCount ?? 0} published results
                  </DialogDescription>
                </div>
              </div>
              {avg !== null && tone && (
                <div className="flex items-center gap-2.5 rounded-xl border px-3.5 py-2" style={{ background: `color-mix(in srgb, ${tone.color} 9%, var(--card))`, borderColor: `color-mix(in srgb, ${tone.color} 30%, var(--border))` }}>
                  <span className="type-num text-[24px] font-bold leading-none" style={{ color: tone.color }}>{avg}</span>
                  <span className="type-caption font-bold leading-tight" style={{ color: tone.color }}>{tone.label}<br />average</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ---- body ---- */}
        <div className="px-5 sm:px-6 py-5 space-y-5">
          {isLoading ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 type-caption" style={{ color: "var(--muted-foreground)" }}>
                <Loader2 className="h-4 w-4 animate-spin" /> Compiling the dossier…
              </div>
              <SkeletonBlock className="h-36 rounded-xl" />
              <div className="grid sm:grid-cols-2 gap-4">
                <SkeletonBlock className="h-44 rounded-xl" />
                <SkeletonBlock className="h-44 rounded-xl" />
              </div>
            </div>
          ) : error ? (
            <ErrorState message={error.message} onRetry={refetch} />
          ) : data ? (
            <>
              {/* ---- distribution histogram ---- */}
              <section aria-label="Score distribution">
                <p className="type-overline mb-2">How the {data.cell.results} results spread</p>
                <div className="rounded-xl border border-border p-4" style={{ background: "var(--surface-flat)" }}>
                  <div className="flex items-end gap-1.5 h-28" role="img" aria-label="Distribution of result percentages in ten bands">
                    {data.bands.map((b) => {
                      const max = Math.max(...data.bands.map((x) => x.count), 1);
                      const mid = (b.from + b.to) / 2;
                      const t = bandTone(mid);
                      return (
                        <div key={b.from} className="flex-1 flex flex-col items-center gap-1 min-w-0" title={`${b.from}–${b.to}%: ${b.count} results`}>
                          {b.count > 0 && <span className="type-num text-[10.5px] font-bold" style={{ color: t.color }}>{b.count}</span>}
                          <div
                            className="w-full rounded-t-[5px] transition-all duration-500"
                            style={{
                              height: `${Math.max((b.count / max) * 76, b.count > 0 ? 6 : 2)}px`,
                              background: b.count > 0
                                ? `color-mix(in srgb, ${t.color} 60%, transparent)`
                                : "var(--border)",
                            }}
                          />
                          <span className="type-caption font-bold" style={{ color: "var(--muted-foreground)" }}>{b.from}</span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="type-caption mt-2 text-center font-medium" style={{ color: "var(--muted-foreground)" }}>
                    bands of 10 · the tallest band is the class&apos;s centre of gravity
                  </p>
                </div>
              </section>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {/* ---- left: sections + assessments ---- */}
                <div className="space-y-5 min-w-0">
                  {data.sections.length > 1 && (
                    <section aria-label="Section comparison">
                      <p className="type-overline mb-2">Section by section</p>
                      <div className="space-y-2.5">
                        {data.sections.map((s) => {
                          const t = bandTone(s.average);
                          return (
                            <div key={s.name} className="flex items-center gap-2.5">
                              <span className="text-[12px] font-bold w-8 shrink-0">{s.name}</span>
                              <span className="flex-1 h-5 rounded-lg relative overflow-hidden" style={{ background: "var(--surface-flat)", boxShadow: "inset 0 0 0 1px var(--border)" }} role="img" aria-label={`${s.label}: ${s.average}%`}>
                                <span className="absolute inset-y-0 left-0 rounded-lg" style={{ width: `${Math.min(s.average, 100)}%`, background: `color-mix(in srgb, ${t.color} 70%, var(--card))` }} />
                              </span>
                              <span className="type-num text-[12px] font-bold w-9 text-right shrink-0" style={{ color: t.color }}>{s.average}</span>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  <section aria-label="Assessments behind the cell">
                    <p className="type-overline mb-2">The papers behind the number</p>
                    <ul className="space-y-1.5">
                      {data.assessments.map((a) => {
                        const t = bandTone(a.average);
                        const detail = `${a.section} · ${a.type.toLowerCase()} · ${a.count} scores · ${a.teacher}`;
                        return (
                          <li key={a.name + a.section} className="flex items-center gap-2.5 rounded-xl border border-border px-3 py-2" title={`${a.name} — ${detail}`}>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[12.5px] font-semibold truncate">{a.name}</span>
                              <span className="block type-caption truncate" style={{ color: "var(--muted-foreground)" }}>
                                {detail}
                              </span>
                            </span>
                            <span className="type-num text-[13px] font-bold shrink-0" style={{ color: t.color }}>{a.average}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                </div>

                {/* ---- right: top + support (deep-link) ---- */}
                <div className="space-y-5 min-w-0">
                  <section aria-label="Top performers">
                    <p className="type-overline mb-2 flex items-center gap-1.5">
                      <TrendingUp className="h-3 w-3" style={{ color: "var(--success)" }} strokeWidth={2.4} /> Top of the grade
                    </p>
                    <ul className="space-y-1.5">
                      {data.top.map((s) => (
                        <StudentRow key={s.id} s={s} onOpen={() => openStudent(s.id)} tone="var(--success)" />
                      ))}
                    </ul>
                  </section>

                  {data.support.length > 0 && (
                    <section aria-label="Students needing support">
                      <p className="type-overline mb-2 flex items-center gap-1.5">
                        <TrendingDown className="h-3 w-3" style={{ color: "var(--danger)" }} strokeWidth={2.4} /> Needs a conversation
                      </p>
                      <ul className="space-y-1.5">
                        {data.support.map((s) => (
                          <StudentRow key={s.id} s={s} onOpen={() => openStudent(s.id)} tone="var(--danger)" />
                        ))}
                      </ul>
                    </section>
                  )}

                  <p className="type-caption flex items-center gap-1.5" style={{ color: "var(--muted-foreground)" }}>
                    <GraduationCap className="h-3.5 w-3.5" strokeWidth={2} /> Tap a student to open the full record.
                  </p>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ============ one deep-linkable student row ============ */
function StudentRow({ s, onOpen, tone }: {
  s: { id: string; name: string; section: string; avatarColor: string | null; average: number; results: number };
  onOpen: () => void;
  tone: string;
}) {
  return (
    <li>
      <button
        onClick={onOpen}
        className="w-full flex items-center gap-2.5 rounded-xl border border-border px-3 py-2 text-left animate-micro transition-colors hover:bg-[color-mix(in_srgb,var(--brand-600)_5%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--brand-600)]"
        aria-label={`Open ${s.name}'s record`}
      >
        <span className="h-5 w-1 rounded-full shrink-0" style={{ background: tone }} aria-hidden />
        <InitialsAvatar name={s.name} color={s.avatarColor} size={26} rounded="lg" />
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] font-semibold truncate">{titleCaseName(s.name)}</span>
          <span className="block type-caption truncate" style={{ color: "var(--muted-foreground)" }}>{s.section} · {s.results} results</span>
        </span>
        <span className="type-num text-[13px] font-bold shrink-0" style={{ color: tone }}>{s.average}</span>
      </button>
    </li>
  );
}
