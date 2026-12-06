"use client";
import { useMemo } from "react";
import type { CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  Armchair, BookOpen, CalendarRange, Check, CheckCheck, ClipboardList, Loader2,
  MoveHorizontal, Users,
} from "lucide-react";
import { api } from "@/lib/store";
import { ErrorState, SkeletonBlock, SubjectIcon, titleCaseName } from "@/components/school/atoms";

/* ==================================================================
   U2F · SECTION RESULTS — the homeroom class matrix (violet).
   Students as rows in roll order, every subject as a column with a
   Finish-Semester status mark, cells tinted by performance tier.
   The name column is FROZEN (sticky left) inside a horizontal
   scroll; header row + class-average footer row are sticky too.
   ================================================================== */

type SubjectCol = {
  assignmentId: string;
  subject: { id: string; name: string; code: string; color: string; icon: string };
  teacher: string | null;
  classAverage: number | null;
  finished: boolean;
  finishedAt: string | null;
  finishedBy: string | null;
};
type RowStudent = {
  id: string;
  fullName: string;
  rollNumber: number;
  sex: string;
  scores: (number | null)[];
  average: number | null;
};
type MatrixData = {
  section: { id: string; label: string; room: string | null; studentCount: number } | null;
  termId: string;
  subjects: SubjectCol[];
  students: RowStudent[];
};

/* ---------- performance tiers (op-acc palette; inks mixed with the
   theme foreground so they stay readable in light AND dark) ---------- */
const TIERS = [
  { min: 85, color: "#10b981", label: "85+" },
  { min: 70, color: "#14b8a6", label: "70+" },
  { min: 60, color: "#f59e0b", label: "60+" },
  { min: 50, color: "#f43f5e", label: "50+" },
  { min: 0, color: "#fb7185", label: "<50" },
];
const tierFor = (v: number) => TIERS.find((t) => v >= t.min) ?? TIERS[TIERS.length - 1];
const tint = (color: string, pct: number, base: string) => `color-mix(in srgb, ${color} ${pct}%, ${base})`;
const ink = (color: string, pct = 62) => tint(color, pct, "var(--foreground)");
const scoreStyle = (v: number): CSSProperties => {
  const t = tierFor(v);
  return { background: tint(t.color, 13, "transparent"), color: ink(t.color) };
};

const fmtNum = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const pad2 = (n: number) => String(n).padStart(2, "0");
const shortCode = (code: string) => code.split("-")[0] ?? code;
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

const NAME_W = 150;
const COL_W = 56;
const AVG_W = 62;
const HAIR = "1px solid var(--op-edge)";
const EDGE = "1px solid var(--op-edge-strong)";
const ACC_WASH = tint("var(--acc)", 8, "transparent");

/** accent vars for a data-colored gem (dark-safe, color-mix based) */
function gemVars(color: string): CSSProperties {
  return {
    "--acc": color,
    "--acc-2": color,
    "--acc-deep": color,
    "--acc-soft": tint(color, 11, "transparent"),
  } as CSSProperties;
}

export function TeacherSectionResults() {
  const reduce = useReducedMotion();
  const { data, isLoading, error, refetch } = useQuery<MatrixData>({
    queryKey: ["teacher-section-results"],
    queryFn: () => api<MatrixData>("/api/teacher/section-results"),
  });

  const classAverage = useMemo(() => {
    const vals = (data?.students ?? []).map((s) => s.average).filter((v): v is number => v !== null);
    return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
  }, [data]);

  if (isLoading) return <MatrixSkeleton />;
  if (error) {
    return (
      <div className="op-acc-violet mx-auto w-full max-w-xl px-4 pb-6 pt-7">
        <ErrorState message={error instanceof Error ? error.message : "The class matrix could not be reached."} onRetry={refetch} />
      </div>
    );
  }

  /* ---------- friendly empty state: no homeroom this year ---------- */
  if (!data?.section) {
    return (
      <div className="op-acc-violet mx-auto w-full max-w-xl px-4 pb-6 pt-7">
        <motion.section
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 26 }}
          className="op-card op-wash flex flex-col items-center gap-3.5 px-6 py-16 text-center"
        >
          <span className="op-gem op-pop">
            <Armchair className="h-[18px] w-[18px]" strokeWidth={2.1} />
          </span>
          <p className="text-[13.5px] font-semibold text-muted-foreground">
            The homeroom desk appears when you lead a class.
          </p>
        </motion.section>
      </div>
    );
  }

  const section = data.section;
  const subjects = data.subjects;
  const students = data.students;
  const finishedCount = subjects.filter((s) => s.finished).length;
  const allFinished = subjects.length > 0 && finishedCount === subjects.length;
  const overflows = NAME_W + subjects.length * COL_W + AVG_W > 544; // inside max-w-xl content box

  return (
    <div className="op-acc-violet relative mx-auto w-full max-w-xl px-4 pb-6 pt-7">
      {/* ============ cover — the desk card ============ */}
      <motion.header
        initial={reduce ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 340, damping: 26 }}
        className="op-card op-wash op-card-e2 p-5"
      >
        <div className="flex items-center gap-4">
          <span className="op-gem">
            <ClipboardList className="h-[18px] w-[18px]" strokeWidth={2.1} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="op-rail-sub">Section results</p>
            <h1 className="font-bricolage truncate text-[20px] font-extrabold leading-tight">{section.label}</h1>
            <p className="op-num mt-0.5 text-[10px] font-semibold text-muted-foreground">
              {section.studentCount} students · room {section.room ?? "—"}
            </p>
            {/* term spot — one real term for now, options land with the API */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="op-chip text-[10.5px]" title="Current semester">
                <CalendarRange className="h-3 w-3" strokeWidth={2.25} />
                {data.termId}
              </span>
            </div>
          </div>
          <div className="shrink-0 text-center" aria-label={`Class average ${classAverage ?? "no results"}`}>
            <p className="op-num text-[26px] font-extrabold leading-none" style={{ color: "var(--acc-deep)" }}>
              {classAverage == null ? "—" : fmtNum(classAverage)}
            </p>
            <p className="mt-1 text-[8.5px] font-bold uppercase tracking-[0.16em] text-muted-foreground">class avg</p>
          </div>
        </div>
      </motion.header>

      {/* ============ census tiles ============ */}
      <div className="op-rise-1 mt-4 grid grid-cols-3 gap-3">
        <StatTile icon={Users} value={String(section.studentCount)} label="students" tone="var(--acc)" />
        <StatTile icon={BookOpen} value={String(subjects.length)} label="subjects" tone="var(--acc)" />
        <StatTile
          icon={CheckCheck}
          value={`${finishedCount}/${subjects.length}`}
          label="finished"
          tone={allFinished ? "#10b981" : finishedCount > 0 ? "#f59e0b" : "#f43f5e"}
        />
      </div>

      {/* ============ THE MATRIX — frozen name column, sticky header + footer ============ */}
      <motion.section
        initial={reduce ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08, type: "spring", stiffness: 340, damping: 28 }}
        className="op-card op-card-e2 mt-4 overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 pb-2.5 pt-3.5">
          <p className="op-rail-sub">Results matrix</p>
          {overflows ? (
            <p className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              <MoveHorizontal className="h-3.5 w-3.5" strokeWidth={2.25} /> swipe
            </p>
          ) : (
            <p className="op-num text-[10px] font-semibold text-muted-foreground">
              {students.length} × {subjects.length}
            </p>
          )}
        </div>

        <div className="max-h-[62vh] overflow-auto scroll-slim" role="region" aria-label={`${section.label} results matrix`}>
          <table className="w-max border-separate" style={{ borderSpacing: 0 }}>
            <thead>
              <tr>
                {/* frozen corner */}
                <th
                  scope="col"
                  className="sticky left-0 top-0 z-30 px-3 pb-2.5 pt-3 text-left align-bottom"
                  style={{ background: "var(--card)", width: NAME_W, minWidth: NAME_W, maxWidth: NAME_W, borderRight: HAIR, borderBottom: EDGE }}
                >
                  <p className="op-rail-sub" style={{ fontSize: 9 }}>Student</p>
                </th>
                {/* subject columns — icon + short code + finish mark */}
                {subjects.map((s) => (
                  <th
                    key={s.assignmentId}
                    scope="col"
                    className="sticky top-0 z-20 px-1 pb-2.5 pt-3 text-center align-bottom"
                    style={{ background: "var(--card)", width: COL_W, minWidth: COL_W, maxWidth: COL_W, borderBottom: EDGE }}
                    title={`${s.subject.name} · ${s.teacher ?? "Unassigned"}${s.finishedAt ? ` · finished ${fmtDay(s.finishedAt)}` : " · open"}`}
                    aria-label={`${s.subject.name} — ${s.finished ? "finished" : "open"}`}
                  >
                    <span className="absolute right-1 top-2" aria-hidden>
                      {s.finished ? (
                        <Check className="h-3 w-3" strokeWidth={3.5} style={{ color: "#10b981" }} />
                      ) : (
                        <span className="block h-2 w-2 rounded-full border-[1.5px]" style={{ borderColor: "#f43f5e" }} />
                      )}
                    </span>
                    <span className="flex flex-col items-center gap-1">
                      <SubjectIcon icon={s.subject.icon} className="h-4 w-4" style={{ color: s.subject.color }} />
                      <span className="op-num text-[10px] font-bold" style={{ color: ink(s.subject.color, 80) }}>
                        {shortCode(s.subject.code)}
                      </span>
                    </span>
                  </th>
                ))}
                {/* highlighted trailing column */}
                <th
                  scope="col"
                  className="sticky top-0 z-20 px-1 pb-2.5 pt-3 text-center align-bottom"
                  style={{ background: tint("var(--acc)", 10, "var(--card)"), width: AVG_W, minWidth: AVG_W, borderBottom: EDGE, borderLeft: EDGE }}
                >
                  <p className="op-rail-sub" style={{ fontSize: 9, color: "var(--acc-deep)" }}>Avg</p>
                </th>
              </tr>
            </thead>
            <tbody>
              {students.map((st) => (
                <tr key={st.id}>
                  {/* frozen name column — solid bg so rows slide under it */}
                  <th
                    scope="row"
                    className="sticky left-0 z-10 px-3 py-1.5 text-left align-middle"
                    style={{ background: "var(--card)", width: NAME_W, minWidth: NAME_W, maxWidth: NAME_W, borderRight: HAIR, borderBottom: HAIR }}
                  >
                    <div className="flex items-baseline gap-1.5">
                      <span className="op-num shrink-0 text-[9.5px] font-semibold text-muted-foreground">#{pad2(st.rollNumber)}</span>
                      <span className="truncate text-[12px] font-semibold leading-tight" style={{ maxWidth: NAME_W - 46 }}>
                        {titleCaseName(st.fullName)}
                      </span>
                    </div>
                  </th>
                  {st.scores.map((v, i) => (
                    <td
                      key={i}
                      className="op-num px-1 py-1.5 text-center align-middle text-[12px] font-bold"
                      style={
                        v == null
                          ? { color: "var(--muted-foreground)", opacity: 0.55, borderBottom: HAIR, width: COL_W, minWidth: COL_W }
                          : { ...scoreStyle(v), borderBottom: HAIR, width: COL_W, minWidth: COL_W }
                      }
                    >
                      {v == null ? "—" : fmtNum(v)}
                    </td>
                  ))}
                  <td
                    className="op-num px-1 py-1.5 text-center align-middle text-[12.5px] font-extrabold"
                    style={
                      st.average == null
                        ? { color: "var(--muted-foreground)", opacity: 0.55, background: ACC_WASH, borderBottom: HAIR, borderLeft: EDGE, width: AVG_W, minWidth: AVG_W }
                        : { background: ACC_WASH, color: ink(tierFor(st.average).color, 72), borderBottom: HAIR, borderLeft: EDGE, width: AVG_W, minWidth: AVG_W }
                    }
                  >
                    {st.average == null ? "—" : fmtNum(st.average)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {/* highlighted bottom row — each subject's class average */}
              <tr>
                <th
                  scope="row"
                  className="sticky bottom-0 left-0 z-30 px-3 py-2 text-left align-middle"
                  style={{ background: tint("var(--acc)", 12, "var(--card)"), width: NAME_W, minWidth: NAME_W, borderRight: HAIR, borderTop: EDGE }}
                >
                  <p className="op-rail-sub" style={{ fontSize: 9 }}>Class avg</p>
                </th>
                {subjects.map((s) => (
                  <td
                    key={s.assignmentId}
                    className="op-num sticky bottom-0 z-20 px-1 py-2 text-center align-middle text-[12px] font-bold"
                    style={
                      s.classAverage == null
                        ? { color: "var(--muted-foreground)", background: tint("var(--acc)", 12, "var(--card)"), borderTop: EDGE }
                        : { background: tint(tierFor(s.classAverage).color, 16, "var(--card)"), color: ink(tierFor(s.classAverage).color, 68), borderTop: EDGE }
                    }
                  >
                    {s.classAverage == null ? "—" : fmtNum(s.classAverage)}
                  </td>
                ))}
                <td
                  className="op-num sticky bottom-0 z-20 px-1 py-2 text-center align-middle text-[13px] font-extrabold"
                  style={{ background: tint("var(--acc)", 18, "var(--card)"), color: ink("var(--acc)", 78), borderTop: EDGE, borderLeft: EDGE }}
                >
                  {classAverage == null ? "—" : fmtNum(classAverage)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* tier legend */}
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-4 pb-3 pt-2.5" style={{ borderTop: HAIR }}>
          {TIERS.map((t) => (
            <span key={t.label} className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: tint(t.color, 28, "transparent"), border: `1.5px solid ${t.color}` }}
                aria-hidden
              />
              <span className="op-num text-[9.5px] font-semibold text-muted-foreground">{t.label}</span>
            </span>
          ))}
          <span className="op-num text-[9.5px] font-semibold text-muted-foreground">— no result</span>
        </div>
      </motion.section>
    </div>
  );
}

/* ============ census tile — big number beside a gem ============ */
function StatTile({
  icon: Icon, value, label, tone,
}: { icon: typeof Users; value: string; label: string; tone: string }) {
  return (
    <div className="op-card flex items-center gap-3 p-3">
      <span className="op-gem-sm" style={gemVars(tone)}>
        <Icon className="h-4 w-4" strokeWidth={2.25} />
      </span>
      <div className="min-w-0">
        <p className="op-num text-[19px] font-extrabold leading-none">{value}</p>
        <p className="mt-1 truncate text-[10px] font-semibold text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

/* ============ skeleton ============ */
function MatrixSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-6 pt-7" aria-busy="true" aria-label="Opening the class matrix">
      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Opening the class matrix…
      </div>
      <SkeletonBlock className="mt-4 h-28 rounded-[1.5rem]" />
      <div className="mt-4 grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <SkeletonBlock key={i} className="h-16 rounded-[1.5rem]" />
        ))}
      </div>
      <SkeletonBlock className="mt-4 h-[420px] rounded-[1.5rem]" />
    </div>
  );
}
