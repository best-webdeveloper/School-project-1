"use client";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft, Mail, Phone, Crown, BookOpen, Users, CalendarClock, PenSquare,
  ClipboardCheck, FileQuestion, ShieldCheck, ArrowRight, ArrowUpDown, Lock,
  GraduationCap, DoorOpen, Sparkles, ChevronRight, Camera, Newspaper, KeyRound,
  Eye, EyeOff, Copy, Check, Loader2, X, ShieldAlert, type LucideIcon,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { useSchoolYear } from "@/lib/use-school-year";
import type { LessonSlot } from "@/lib/compute";
import {
  InitialsAvatar, Ring, StatusPill, SubjectIcon, SkeletonBlock, ErrorState, EmptyState,
  fmtClock, titleCaseName, DAY_LABELS,
} from "@/components/school/atoms";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { PermRow, useTeacherPerms, useCanManage, type TeachersData } from "./admin-teachers";

/* ---------------- types (mirror /api/admin/teachers/[id]) ---------------- */
type Dossier = {
  teacher: {
    id: string; fullName: string; title: string; subjectTaught: string;
    email: string; phone: string; avatarColor: string | null; role: string; memberSince: string;
  };
  portfolio: {
    assignmentId: string;
    subject: { id: string; name: string; code: string; color: string; icon: string };
    section: {
      id: string; label: string; gradeLevel: number; stream: string; room: string;
      roster: number; classTeacher: { id: string; fullName: string } | null;
    };
    lessonsPerWeek: number;
    pipeline: { drafts: number; review: number; published: number };
    recentAssessments: { id: string; name: string; type: string; status: string; maxScore: number; date: string; entered: number }[];
  }[];
  timetable: LessonSlot[];
  perDay: number[];
  homeroom: {
    sectionId: string; label: string; room: string; rosterSize: number; classAverage: number | null;
    students: { id: string; fullName: string; rollNumber: number; status: string }[];
  }[];
  corrections: {
    id: string; student: { id: string; fullName: string }; subject: string; sectionLabel: string;
    assessmentName: string; original: number | null; corrected: number; max: number;
    reason: string | null; at: string | null;
  }[];
  requestsHandled: { id: string; student: { id: string; fullName: string }; type: string; status: string; at: string | null }[];
  requestTally: { approved: number; rejected: number };
  attendance: { present: number; absent: number; late: number; excused: number; total: number; rate: number; sessions: number };
  recentAssessments: { id: string; name: string; type: string; status: string; date: string; entered: number; subject: string; sectionLabel: string }[];
  audit: { id: string; action: string; entityType: string; detail: string; createdAt: string }[];
  totals: {
    sections: number; subjects: number; studentsReached: number; weeklyLessons: number;
    assessments: number; published: number; corrections: number; requestsHandled: number;
  };
};

const ROLE_LABEL: Record<string, string> = {
  TEACHER: "Teacher", CLASS_TEACHER: "Class teacher", ACADEMIC_ADMIN: "Academic admin", SUPER_ADMIN: "Principal",
};

const AUDIT_COLOR: Record<string, string> = {
  RESULT_PUBLISH: "var(--success)", RESULT_ENTER: "var(--acc)", ASSESSMENT_CREATE: "var(--info)",
  ATTENDANCE_EDIT: "var(--warning)", REQUEST_UPDATE: "var(--warning)", ANNOUNCEMENT_PUBLISH: "var(--gold-600)",
};

const TAN_GRAD = "var(--acc-deep, #b45309)";
const TAN_INK = "var(--acc-deep, #b45309)";

function timeAgo(iso: string | null): string {
  if (!iso) return "—";
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/* ================================================================== */
export function AdminTeacherWorkspace({ teacherId }: { teacherId: string }) {
  const year = useSchoolYear();
  const nav = useNav();
  const { data, isLoading, error, refetch } = useQuery<Dossier>({
    queryKey: ["admin-teacher", teacherId],
    queryFn: () => api<Dossier>(`/api/admin/teachers/${teacherId}`),
    enabled: !!teacherId,
  });
  /* U3C/U3D consoles are director-side — a teacher may still open their own file read-only */
  const canManage = useCanManage();
  const listQ = useQuery<TeachersData>({
    queryKey: ["admin-teachers"],
    queryFn: () => api<TeachersData>("/api/admin/teachers"),
    enabled: canManage,
  });

  if (error) {
    return (
      <div className="mx-auto max-w-[1180px] px-4 sm:px-6 py-6">
        <div className="rounded-3xl bg-card p-4"><ErrorState message={error.message} onRetry={refetch} /></div>
      </div>
    );
  }
  if (isLoading || !data) return <DossierSkeleton />;
  if (!data.teacher) {
    return (
      <div className="mx-auto max-w-[1180px] px-4 sm:px-6 py-6">
        <div className="rounded-3xl bg-card">
          <EmptyState icon={GraduationCap} title="Teacher not found" hint="This faculty file does not exist." />
        </div>
      </div>
    );
  }

  const { teacher, portfolio, homeroom, totals } = data;

  return (
    <div className="op-acc-gold pb-10">
      {/* ================= masthead — gold accent ================= */}
      <header className="relative overflow-hidden" style={{ background: TAN_GRAD }}>
        <div className="relative mx-auto max-w-[1180px] px-4 sm:px-6 pt-5 pb-0">
          {/* file header row */}
          <div className="flex items-center justify-between gap-3 pb-4">
            <button
              onClick={() => nav.navigate("admin-teachers")}
              className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold text-white/90 animate-micro hover:bg-white/20"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={2} /> Faculty
            </button>
            <p className="font-data text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">Faculty file · {teacher.id}</p>
          </div>

          {/* identity row — arch portrait */}
          <div className="flex flex-col sm:flex-row sm:items-end gap-5 pb-6">
            <div className="relative shrink-0 mx-auto sm:mx-0">
              <div className="op-glass flex h-[124px] w-[100px] items-end justify-center overflow-hidden p-2">
                <InitialsAvatar name={teacher.fullName} color={teacher.avatarColor ?? "#f59e0b"} size={80} />
              </div>
              <span className="absolute -bottom-2 -right-2 flex h-8 w-8 items-center justify-center rounded-full bg-white" style={{ color: TAN_INK, boxShadow: "var(--op-e2)" }}>
                <BookOpen className="h-4 w-4" strokeWidth={2.2} />
              </span>
            </div>
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <h1 className="font-bricolage font-extrabold text-white truncate leading-[1.04]" style={{ fontSize: "clamp(1.5rem, 4.5vw, 2rem)" }}>
                {titleCaseName(teacher.fullName)}
              </h1>
              <p className="type-body mt-1 text-white/85">
                {ROLE_LABEL[teacher.role] ?? teacher.role} of {teacher.subjectTaught}
                <span className="mx-2 text-white/40">·</span>
                <span className="font-data">since {new Date(teacher.memberSince).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}</span>
              </p>
              <div className="mt-3 flex flex-wrap justify-center sm:justify-start items-center gap-2">
                {homeroom.map((h) => (
                  <span key={h.sectionId} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold bg-white text-white" style={{ background: "rgba(255,255,255,0.92)", color: "var(--acc-deep)" }}>
                    <Crown className="h-3.5 w-3.5" strokeWidth={2} /> Class teacher · {h.label}
                  </span>
                ))}
                {portfolio.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium bg-white/20 text-white/90">
                    <BookOpen className="h-3.5 w-3.5" strokeWidth={1.9} /> {totals.subjects} subject{totals.subjects === 1 ? "" : "s"} · {totals.sections} section{totals.sections === 1 ? "" : "s"}
                  </span>
                )}
              </div>
            </div>
            {/* contact card */}
            <div className="flex flex-col gap-1.5 op-glass px-4 py-3 sm:min-w-[240px]">
              <a href={`mailto:${teacher.email}`} className="flex items-center gap-2.5 text-[13px] animate-micro hover:opacity-75" style={{ color: "var(--foreground)" }}>
                <Mail className="h-3.5 w-3.5 shrink-0" style={{ color: TAN_INK }} strokeWidth={1.9} />
                <span className="truncate">{teacher.email}</span>
              </a>
              <span className="flex items-center gap-2.5 text-[13px]" style={{ color: "var(--foreground)" }}>
                <Phone className="h-3.5 w-3.5 shrink-0" style={{ color: TAN_INK }} strokeWidth={1.9} />
                {teacher.phone}
              </span>
            </div>
          </div>

          {/* stat strip — white medallion row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 bg-white/15 rounded-t-3xl">
            <MastStat value={totals.studentsReached} label="students reached" icon={Users} />
            <MastStat value={totals.weeklyLessons} label="lessons / week" icon={CalendarClock} />
            <MastStat value={totals.published} label={`of ${totals.assessments} published`} icon={PenSquare} />
            <MastStat value={totals.corrections + totals.requestsHandled} label="corrections + requests" icon={ShieldCheck} />
          </div>
        </div>
        <div className="h-5 w-full bg-background rounded-t-[1.5rem]" aria-hidden />
      </header>

      {/* ================= body — asymmetric ledger ================= */}
      <div className="mx-auto max-w-[1180px] px-4 sm:px-6 mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        {/* ---------- left: homeroom + teaching portfolio ---------- */}
        <div className="space-y-6 min-w-0">
          {homeroom.map((h) => (
            <HomeroomCard key={h.sectionId} homeroom={h} />
          ))}

          <section aria-label="Teaching portfolio">
            <div className="flex items-baseline justify-between gap-3 mb-3">
              <h2 className="type-h2 font-bricolage">Teaching portfolio</h2>
              <p className="type-caption font-data type-num">{portfolio.length} assignment{portfolio.length === 1 ? "" : "s"} · {year.yearId}</p>
            </div>
            {portfolio.length === 0 ? (
              <div className="rounded-3xl bg-card">
                <EmptyState icon={BookOpen} title="No teaching assignments" hint="This teacher has no subject-section combinations for the current year." />
              </div>
            ) : (
              <div className="space-y-3">
                {portfolio.map((p) => <PortfolioBand key={p.assignmentId} band={p} />)}
              </div>
            )}
          </section>
        </div>

        {/* ---------- right rail ---------- */}
        <aside className="space-y-5 lg:sticky lg:top-4">
          {canManage && (
            <AccessCard
              teacher={listQ.data?.teachers.find((t) => t.id === teacherId) ?? { id: teacher.id }}
            />
          )}
          {canManage && <ResetPasswordCard userId={`U-${teacher.id}`} displayName={teacher.fullName} email={teacher.email} />}
          <WeeklyRhythm perDay={data.perDay} timetable={data.timetable} />
          <DisciplineCard attendance={data.attendance} requestTally={data.requestTally} />
          <ActivityLedger data={data} />
        </aside>
      </div>
    </div>
  );
}

/* ================= masthead stat ================= */
function MastStat({ value, label, icon: Icon }: { value: number; label: string; icon: LucideIcon }) {
  return (
    <div className="flex items-center gap-3 px-2 py-4 sm:py-5 sm:px-4 text-center sm:text-left justify-center">
      <Icon className="hidden sm:block h-[18px] w-[18px] shrink-0" strokeWidth={1.75} style={{ color: "#fff" }} />
      <div className="min-w-0">
        <p className="font-data font-bold tabular-nums text-xl sm:text-2xl text-white leading-none type-num">{value}</p>
        <p className="type-caption text-white/80 mt-1 truncate">{label}</p>
      </div>
    </div>
  );
}

/* ================= homeroom card (gold-tinted) ================= */
function HomeroomCard({ homeroom: h }: { homeroom: Dossier["homeroom"][number] }) {
  const nav = useNav();
  const shown = h.students.slice(0, 8);
  const hidden = h.students.length - shown.length;
  return (
    <section
      className="op-card relative overflow-hidden"
      style={{ borderColor: "color-mix(in srgb, var(--gold-500) 30%, var(--border))" }}
      aria-label={`Homeroom ${h.label}`}
    >
      <div className="absolute inset-0 crest-watermark opacity-[0.05] [background-size:280px] [background-position:right_-60px_center]" aria-hidden />
      <div className="relative p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="op-gem-sm shrink-0" style={{ width: "2.75rem", height: "2.75rem" }}>
              <Crown className="h-5 w-5" strokeWidth={1.9} />
            </div>
            <div>
              <p className="type-overline">Homeroom responsibility</p>
              <h3 className="type-h2 mt-0.5 font-bricolage">{h.label}</h3>
              <p className="type-body-sm mt-1 flex items-center gap-1.5 font-data type-num" style={{ color: "var(--muted-foreground)" }}>
                <DoorOpen className="h-3.5 w-3.5" strokeWidth={1.75} /> Room {h.room}
                <span className="mx-1 opacity-40">·</span> {h.rosterSize} students
              </p>
            </div>
          </div>
          {h.classAverage !== null && (
            <Ring value={h.classAverage} size={76} stroke={8} color="var(--gold-600)" label={`${h.classAverage}`} sublabel="class avg" />
          )}
        </div>

        <div className="mt-4 rounded-2xl border border-border bg-card overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-border">
            <p className="type-caption font-semibold" style={{ color: "var(--foreground)" }}>Class register — first seats</p>
            <button
              onClick={() => nav.navigate("admin-students", { section: h.sectionId })}
              className="inline-flex items-center gap-1 text-[12px] font-semibold animate-micro hover:gap-1.5"
              style={{ color: "var(--acc-deep)" }}
            >
              Open class list <ChevronRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
          <ul className="divide-y divide-border">
            {shown.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => nav.navigate("admin-student", { studentId: s.id })}
                  className="w-full flex items-center gap-3 px-3.5 py-2 text-left animate-micro hover:bg-[color-mix(in_srgb,var(--acc)_6%,transparent)]"
                >
                  <span className="font-data text-[11px] font-bold w-7 shrink-0 text-center rounded-full py-0.5 type-num" style={{ background: "color-mix(in srgb, var(--acc) 10%, transparent)", color: "var(--acc-deep)" }}>
                    {String(s.rollNumber).padStart(2, "0")}
                  </span>
                  <span className="type-body-sm truncate flex-1" style={{ color: "var(--foreground)" }}>{titleCaseName(s.fullName)}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity duration-150" strokeWidth={1.9} style={{ color: "var(--acc-deep)" }} />
                </button>
              </li>
            ))}
          </ul>
          {hidden > 0 && (
            <button
              onClick={() => nav.navigate("admin-students", { section: h.sectionId })}
              className="w-full px-3.5 py-2 type-caption text-left animate-micro hover:bg-[color-mix(in_srgb,var(--acc)_6%,transparent)]"
              style={{ color: "var(--acc-deep)" }}
            >
              + {hidden} more students in {h.label} →
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/* ================= portfolio band ================= */
function PortfolioBand({ band }: { band: Dossier["portfolio"][number] }) {
  const total = band.pipeline.drafts + band.pipeline.review + band.pipeline.published;
  const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);
  return (
    <article className="relative overflow-hidden op-card">
      {/* subject color rail */}
      <div className="absolute inset-y-0 left-0 w-1.5 rounded-l-3xl" style={{ background: band.subject.color }} aria-hidden />
      <div className="p-4 pl-5 sm:p-5 sm:pl-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
              style={{ background: `color-mix(in srgb, ${band.subject.color} 14%, transparent)`, color: band.subject.color }}
            >
              <SubjectIcon icon={band.subject.icon} className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="type-h3">{band.subject.name}</h3>
                <span className="font-data type-caption px-1.5 py-0.5 rounded-full" style={{ background: "color-mix(in srgb, var(--acc) 9%, transparent)", color: "var(--acc-deep)" }}>{band.subject.code}</span>
              </div>
              <p className="type-body-sm mt-0.5 font-data type-num" style={{ color: "var(--muted-foreground)" }}>
                {band.section.label}
                <span className="mx-1.5 opacity-40">·</span>{band.section.stream}
                <span className="mx-1.5 opacity-40">·</span>Room {band.section.room}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <p className="font-data font-bold tabular-nums text-lg leading-none type-num">{band.section.roster}</p>
              <p className="type-caption mt-0.5">students</p>
            </div>
            <div className="w-px h-8" style={{ background: "var(--border)" }} />
            <div className="text-right">
              <p className="font-data font-bold tabular-nums text-lg leading-none type-num">{band.lessonsPerWeek}</p>
              <p className="type-caption mt-0.5">lessons/wk</p>
            </div>
          </div>
        </div>

        {/* pipeline flow */}
        <div className="mt-4">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <p className="type-caption font-semibold" style={{ color: "var(--foreground)" }}>Assessment pipeline</p>
            <p className="type-caption font-data type-num">{total} assessment{total === 1 ? "" : "s"} this year</p>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full" style={{ background: "var(--surface-flat)" }} role="img" aria-label={`${band.pipeline.published} published, ${band.pipeline.review} in review, ${band.pipeline.drafts} drafts`}>
            <div className="animate-standard" style={{ width: `${pct(band.pipeline.published)}%`, background: "var(--success)" }} />
            <div className="animate-standard" style={{ width: `${pct(band.pipeline.review)}%`, background: "var(--warning)" }} />
            <div className="animate-standard" style={{ width: `${pct(band.pipeline.drafts)}%`, background: "color-mix(in srgb, var(--muted-foreground) 45%, transparent)" }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            <PipelineLegend n={band.pipeline.published} label="published" color="var(--success)" />
            <PipelineLegend n={band.pipeline.review} label="in review" color="var(--warning)" />
            <PipelineLegend n={band.pipeline.drafts} label="drafts" color="color-mix(in srgb, var(--muted-foreground) 45%, transparent)" />
          </div>
        </div>

        {/* recent assessments */}
        {band.recentAssessments.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3.5">
            {band.recentAssessments.map((a) => (
              <span
                key={a.id}
                className="inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-[12px]"
                style={{ background: "var(--surface-flat)" }}
                title={`${a.name} · ${a.type} · max ${a.maxScore} · ${a.entered} entered`}
              >
                <StatusPill status={a.status} size="sm" />
                <span className="font-medium" style={{ color: "var(--foreground)" }}>{a.name}</span>
                <span className="type-caption font-data">{new Date(a.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

function PipelineLegend({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 type-caption">
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
      <span className="font-data font-semibold type-num" style={{ color: "var(--foreground)" }}>{n}</span> {label}
    </span>
  );
}

/* ================= weekly rhythm ================= */
function WeeklyRhythm({ perDay, timetable }: { perDay: number[]; timetable: LessonSlot[] }) {
  const max = Math.max(1, ...perDay);
  const busiest = perDay.indexOf(max);
  const first = timetable[0];
  return (
    <section className="op-card p-5" aria-label="Weekly rhythm">
      <div className="flex items-center justify-between">
        <h3 className="type-h3 font-bricolage">Weekly rhythm</h3>
        {first && <span className="type-caption font-data type-num">{fmtClock(first.startMinutes)}</span>}
      </div>
      <div className="mt-4 flex items-end justify-between gap-2 h-24" role="img" aria-label={perDay.map((n, i) => `${DAY_LABELS[i + 1]} ${n} lessons`).join(", ")}>
        {perDay.map((n, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
            <span className="font-data type-caption font-bold type-num">{n}</span>
            <div
              className="w-full rounded-t-lg animate-standard"
              style={{
                height: `${Math.max(6, (n / max) * 100)}%`,
                background: i === busiest
                  ? "var(--acc)"
                  : "color-mix(in srgb, var(--acc) 45%, var(--card))",
              }}
            />
            <span className="type-caption font-data" style={{ color: i === busiest ? "var(--acc-deep)" : undefined, fontWeight: i === busiest ? 700 : undefined }}>
              {DAY_LABELS[i + 1]}
            </span>
          </div>
        ))}
      </div>
      <p className="type-caption mt-3 pt-3 border-t border-border flex items-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: "var(--acc-deep)" }} />
        Busiest on {["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays"][busiest]} — {max} lessons
      </p>
    </section>
  );
}

/* ================= discipline card ================= */
function DisciplineCard({ attendance, requestTally }: { attendance: Dossier["attendance"]; requestTally: Dossier["requestTally"] }) {
  return (
    <section className="op-card p-5" aria-label="Discipline">
      <h3 className="type-h3 font-bricolage">Record keeping</h3>
      <div className="mt-4 flex items-center gap-5">
        <Ring value={attendance.rate} size={88} stroke={9} color="var(--acc)" label={`${attendance.rate}%`} sublabel="present rate" />
        <div className="flex-1 space-y-2 min-w-0">
          <DisciplineRow icon={ClipboardCheck} value={`${attendance.sessions}`} label="daily registers recorded" />
          <DisciplineRow icon={PenSquare} value={`${attendance.total}`} label="attendance marks taken" />
          <DisciplineRow icon={FileQuestion} value={`${requestTally.approved + requestTally.rejected}`} label={`requests resolved (${requestTally.approved}✓ ${requestTally.rejected}✗)`} />
        </div>
      </div>
    </section>
  );
}

function DisciplineRow({ icon: Icon, value, label }: { icon: LucideIcon; value: string; label: string }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ background: "color-mix(in srgb, var(--acc) 10%, transparent)", color: "var(--acc-deep)" }}>
        <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
      </span>
      <p className="type-body-sm truncate"><span className="font-data font-semibold type-num">{value}</span> <span style={{ color: "var(--muted-foreground)" }}>{label}</span></p>
    </div>
  );
}

/* ================= activity ledger ================= */
function ActivityLedger({ data }: { data: Dossier }) {
  type Entry = { key: string; icon: LucideIcon; color: string; title: string; sub: string; at: string | null };
  const entries: Entry[] = useMemo(() => {
    const list: Entry[] = [];
    for (const a of data.recentAssessments) {
      list.push({
        key: `as-${a.id}`, icon: PenSquare, color: a.status === "PUBLISHED" ? "var(--success)" : "var(--acc)",
        title: `${a.name} — ${a.subject}`, sub: `${a.sectionLabel} · ${a.entered} marks entered`, at: a.date,
      });
    }
    for (const c of data.corrections) {
      list.push({
        key: `co-${c.id}`, icon: ArrowUpDown, color: "var(--warning)",
        title: `Corrected ${c.student.fullName.split(" ").slice(-1)[0]}'s ${c.assessmentName}`,
        sub: `${c.original ?? "?"} → ${c.corrected} of ${c.max} · ${c.sectionLabel}`, at: c.at,
      });
    }
    for (const r of data.requestsHandled) {
      list.push({
        key: `rq-${r.id}`, icon: FileQuestion, color: r.status === "APPROVED" ? "var(--success)" : "var(--danger)",
        title: `${r.status === "APPROVED" ? "Approved" : "Rejected"} ${r.type.replace(/_/g, " ").toLowerCase()}`,
        sub: `for ${r.student.fullName}`, at: r.at,
      });
    }
    return list.sort((x, y) => new Date(y.at ?? 0).getTime() - new Date(x.at ?? 0).getTime()).slice(0, 9);
  }, [data]);

  return (
    <section className="op-card" aria-label="Activity ledger">
      <div className="px-5 pt-5 pb-3 flex items-center justify-between">
        <h3 className="type-h3 font-bricolage">Activity ledger</h3>
        <span className="type-caption font-data type-num">{entries.length} recent</span>
      </div>
      {entries.length === 0 ? (
        <div className="px-5 pb-5"><p className="type-body-sm" style={{ color: "var(--muted-foreground)" }}>No recorded activity yet this year.</p></div>
      ) : (
        <ol className="relative px-5 pb-4">
          <div className="absolute left-[30px] top-1 bottom-4 w-[3px] rounded-full" style={{ background: "color-mix(in srgb, var(--acc) 30%, transparent)" }} aria-hidden />
          {entries.map((e) => (
            <li key={e.key} className="relative flex items-start gap-3 py-2">
              <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card ring-4 ring-[color:var(--card)]" style={{ color: e.color, boxShadow: `inset 0 0 0 2px ${e.color}` }}>
                <e.icon className="h-3.5 w-3.5" strokeWidth={1.9} />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="type-body-sm font-medium truncate" style={{ color: "var(--foreground)" }}>{e.title}</p>
                <p className="type-caption truncate">{e.sub}</p>
              </div>
              <span className="type-caption font-data shrink-0 pt-1 type-num">{timeAgo(e.at)}</span>
            </li>
          ))}
        </ol>
      )}
      {data.audit.length > 0 && (
        <div className="border-t border-border px-5 py-4">
          <p className="type-overline mb-2 flex items-center gap-1.5"><Lock className="h-3 w-3" strokeWidth={2} /> Audit trail</p>
          <ul className="space-y-1.5 max-h-40 overflow-y-auto scroll-slim pr-1">
            {data.audit.map((a) => (
              <li key={a.id} className="flex items-center gap-2 type-caption">
                <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: AUDIT_COLOR[a.action] ?? "var(--muted-foreground)" }} />
                <span className="truncate" title={a.detail}>{a.detail}</span>
                <span className="ml-auto shrink-0 opacity-70 font-data type-num">{timeAgo(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/* ================= skeleton ================= */
function DossierSkeleton() {
  return (
    <div className="op-acc-gold pb-10" aria-busy>
      <div className="h-56 rounded-b-[40px]" style={{ background: TAN_GRAD }}>
        <div className="mx-auto max-w-[1180px] px-4 sm:px-6 pt-16 pb-8 flex gap-5 items-end">
          <SkeletonBlock className="h-[100px] w-[80px] rounded-[1.5rem]" />
          <div className="flex-1 space-y-3">
            <SkeletonBlock className="h-8 w-64 rounded-xl" />
            <SkeletonBlock className="h-4 w-96 rounded-lg" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1180px] px-4 sm:px-6 mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <SkeletonBlock className="h-64 rounded-3xl" />
          <SkeletonBlock className="h-40 rounded-3xl" />
          <SkeletonBlock className="h-40 rounded-3xl" />
        </div>
        <div className="space-y-4">
          <SkeletonBlock className="h-52 rounded-3xl" />
          <SkeletonBlock className="h-44 rounded-3xl" />
        </div>
      </div>
    </div>
  );
}

/* ==================================================================== */
/* U3C — ACCESS & POSTING card (dossier side of the permission toggles)  */
/* ==================================================================== */
function AccessCard({ teacher }: { teacher: { id: string; canPostGallery?: boolean; canPostNews?: boolean } }) {
  const { perms, setPerm } = useTeacherPerms(teacher);
  return (
    <section className="op-card p-5" aria-label="Publishing permissions">
      <div className="flex items-center justify-between gap-3">
        <h3 className="type-h3 font-bricolage">Access &amp; posting</h3>
        <span className="op-acc-fuchsia op-gem-sm shrink-0" style={{ width: "2.25rem", height: "2.25rem" }}>
          <KeyRound className="h-[17px] w-[17px]" strokeWidth={1.9} />
        </span>
      </div>
      <p className="type-caption mt-1.5">What this teacher can publish on their own.</p>
      <div className="mt-3.5 space-y-2">
        <PermRow
          icon={Camera}
          label="Gallery"
          hint="Post albums to the school gallery"
          on={perms.canPostGallery}
          onToggle={() => setPerm("canPostGallery", !perms.canPostGallery)}
        />
        <PermRow
          icon={Newspaper}
          label="News"
          hint="Publish news stories to the feed"
          on={perms.canPostNews}
          onToggle={() => setPerm("canPostNews", !perms.canPostNews)}
        />
      </div>
      <p className="type-caption mt-3 pt-3 border-t border-border">Flips take effect immediately — no save step.</p>
    </section>
  );
}

/* ==================================================================== */
/* U3D — DIRECTOR-ISSUED PASSWORD RESET (teacher + student dossiers)     */
/* POST /api/admin/reset-password { userId } → one-time css-xxxxxx code  */
/* shown exactly once in a portaled reveal sheet (CredRow pattern from   */
/* admin-intake). The User id is derived via the school's `U-<id>`       */
/* convention — the same one the intake route generates.                 */
/* ==================================================================== */
export function ResetPasswordCard({ userId, displayName, email }: {
  userId: string; displayName: string; email: string | null;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cred, setCred] = useState<{ displayName: string; email: string; password: string } | null>(null);
  const first = firstNameOf(displayName);

  async function reset() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ userId: string; displayName: string; email: string; password: string }>(
        "/api/admin/reset-password",
        { method: "POST", body: JSON.stringify({ userId }) },
      );
      setCred({ displayName: r.displayName, email: r.email, password: r.password });
      setConfirming(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reset the password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="op-card p-5 op-acc-coral" aria-label="Reset password">
        <div className="flex items-center gap-3">
          <div className="op-gem-sm shrink-0">
            <KeyRound className="h-[17px] w-[17px]" strokeWidth={1.9} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="type-h3 font-bricolage">Account access</h3>
            <p className="type-caption mt-0.5 truncate">
              {email ? <span className="font-data">{email}</span> : "School-issued sign-in"}
            </p>
          </div>
        </div>
        {!confirming ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={() => { setConfirming(true); setError(null); }}
            className="op-press mt-3.5 flex w-full items-center gap-3 min-h-[48px] rounded-2xl px-3.5 py-2.5 text-left"
            style={{
              background: "var(--acc-soft)",
              color: "var(--acc-deep)",
              boxShadow: "inset 0 0 0 1.5px color-mix(in srgb, var(--acc) 30%, transparent)",
            }}
          >
            <ShieldAlert className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
            <span className="flex-1 text-[13.5px] font-bold">Reset password…</span>
          </motion.button>
        ) : (
          <div
            className="mt-3.5 rounded-2xl p-3.5"
            role="alertdialog"
            aria-label="Confirm password reset"
            style={{
              background: "color-mix(in srgb, var(--acc) 10%, var(--card))",
              boxShadow: "inset 0 0 0 1.5px color-mix(in srgb, var(--acc) 36%, transparent)",
            }}
          >
            <p className="text-[13.5px] font-bold" style={{ color: "var(--acc-deep)" }}>Reset {first}&apos;s password?</p>
            <p className="type-caption mt-0.5">This signs them out everywhere — the new one-time password shows once.</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={reset} disabled={busy} className="op-btn flex-1 gap-2 py-2.5 text-[12.5px] disabled:opacity-60">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.2} /> : <KeyRound className="h-4 w-4" strokeWidth={2} />}
                {busy ? "Issuing…" : "Reset & issue"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="op-btn op-btn-soft flex-1 py-2.5 text-[12.5px]">
                Keep
              </button>
            </div>
            {error && <p className="type-caption mt-2" style={{ color: "var(--danger)" }} role="alert">{error}</p>}
          </div>
        )}
      </section>
      {cred && <RevealSheet cred={cred} onClose={() => setCred(null)} />}
    </>
  );
}

/* ---------- the one-time reveal sheet (portaled — 33px clip fix, worklog 4-c) ---------- */
function RevealSheet({ cred, onClose }: { cred: { displayName: string; email: string; password: string }; onClose: () => void }) {
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const first = firstNameOf(cred.displayName);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (typeof document === "undefined") return null;

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${what} copied`, description: text.length > 60 ? text.slice(0, 57) + "…" : text });
    } catch {
      toast({ title: "Copy failed", description: "Select the text and copy manually.", variant: "destructive" });
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <motion.div
        className="absolute inset-0"
        style={{ background: "color-mix(in srgb, #0f1214 45%, transparent)" }}
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        aria-hidden
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="New one-time password"
        className="op-sheet relative z-10 mx-auto w-full max-w-xl"
        initial={reduce ? false : { y: 160 }}
        animate={{ y: 0 }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 36 }}
        style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="op-acc-coral p-5 pt-4 space-y-4">
          <button
            onClick={onClose}
            className="absolute top-3.5 right-3.5 h-11 w-11 grid place-items-center rounded-full op-press"
            style={{ background: "color-mix(in srgb, var(--foreground) 6%, transparent)" }}
            aria-label="Close"
          >
            <X className="h-5 w-5" style={{ color: "var(--muted-foreground)" }} />
          </button>

          <div className="pr-12 flex items-center gap-3">
            <div className="op-gem-sm shrink-0">
              <KeyRound className="h-[17px] w-[17px]" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <p className="op-rail-sub">Password reset</p>
              <h3 className="font-bricolage font-bold text-[17px] truncate">{cred.displayName}</h3>
            </div>
          </div>

          <div className="space-y-2">
            <CredRow icon={Mail} label="sign-in email" value={cred.email} onCopy={() => copy(cred.email, "Email")} />
            <CredRow icon={KeyRound} label="one-time password" value={cred.password} onCopy={() => copy(cred.password, "Password")} mono secret />
          </div>

          <p className="type-caption flex items-start gap-2" style={{ color: "var(--acc-deep)" }}>
            <ShieldAlert className="h-4 w-4 shrink-0 mt-px" strokeWidth={2} />
            <span>Shown only here — hand it to {first} now. The old password and every open session were closed.</span>
          </p>

          <button type="button" onClick={onClose} className="op-btn w-full py-3 text-[13.5px] gap-2">
            <Check className="h-4 w-4" strokeWidth={2.2} /> Done
          </button>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}

/* ---------- credential row — the exact admin-intake pattern ---------- */
function CredRow({ icon: Icon, label, value, onCopy, mono, secret }: {
  icon: LucideIcon; label: string; value: string; onCopy: () => void; mono?: boolean; secret?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="flex items-center gap-2.5 rounded-xl px-2.5 py-2" style={{ background: "var(--surface-flat)" }}>
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} style={{ color: "var(--muted-foreground)" }} />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] text-muted-foreground leading-none">{label}</p>
        <p className={cn("text-[13px] font-semibold truncate mt-0.5", mono && "op-num tracking-wide")}>
          {secret && !revealed ? "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" : value}
        </p>
      </div>
      {secret && (
        <button
          onClick={() => setRevealed((r) => !r)}
          className="rounded-lg p-1.5"
          aria-label={revealed ? `Hide ${label}` : `Reveal ${label}`}
        >
          {revealed
            ? <EyeOff className="h-3.5 w-3.5" strokeWidth={1.9} style={{ color: "var(--muted-foreground)" }} />
            : <Eye className="h-3.5 w-3.5" strokeWidth={1.9} style={{ color: "var(--muted-foreground)" }} />}
        </button>
      )}
      <button
        onClick={() => { onCopy(); setCopied(true); setTimeout(() => setCopied(false), 1600); }}
        className="rounded-lg p-1.5"
        aria-label={`Copy ${label}`}
      >
        {copied
          ? <Check className="h-3.5 w-3.5" strokeWidth={2.4} style={{ color: "var(--success)" }} />
          : <Copy className="h-3.5 w-3.5" strokeWidth={1.9} style={{ color: "var(--muted-foreground)" }} />}
      </button>
    </div>
  );
}

/* ---------- helpers ---------- */
function firstNameOf(displayName: string): string {
  const parts = displayName.trim().split(/\s+/);
  if (parts.length > 1 && /^(mr|mrs|ms|dr|sr|fr|prof)$/i.test(parts[0].replace(/\./g, ""))) return parts[1];
  return parts[0] ?? displayName;
}
