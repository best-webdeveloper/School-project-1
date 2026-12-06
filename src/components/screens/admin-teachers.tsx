"use client";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  Search, GraduationCap, Mail, Phone, Crown, ClipboardCheck, BookOpen, X, ArrowUpRight,
  Camera, Newspaper, KeyRound, ShieldCheck, type LucideIcon,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { useSchoolYear } from "@/lib/use-school-year";
import { InitialsAvatar, SkeletonBlock, ErrorState, EmptyState, SubjectIcon } from "@/components/school/atoms";
import { useToast } from "@/hooks/use-toast";

/* ---------------- types ---------------- */
type TeacherCard = {
  id: string; fullName: string; title: string; subjectTaught: string; email: string;
  phone: string; avatarColor: string | null; role: string;
  /** publishing flags — carried by the directory GET once the route selects them;
   *  until then the PATCH-observed module cache below bridges the gap */
  canPostGallery?: boolean; canPostNews?: boolean;
  assignments: { id: string; subject: { id: string; name: string; color: string; icon: string }; sectionLabel: string }[];
  classTeacherOf: string[];
  studentCount: number;
  assessmentsMade: number;
};
export type TeachersData = { teachers: TeacherCard[] };

/* ---------------- shared U3C permission state ----------------
   PATCH /api/admin/teacher-permissions is instant and returns the full pair,
   so every flip is written to THREE places: this module cache (survives
   navigation), the ["admin-teachers"] react-query cache (keeps the list dots
   and the dossier mounts in sync), and the local component state. */
export type TeacherPerms = { canPostGallery: boolean; canPostNews: boolean };
export const teacherPermCache = new Map<string, TeacherPerms>();

const ADMIN_ROLES = ["ACADEMIC_ADMIN", "SUPER_ADMIN", "DIRECTOR"];

/** viewer role from the shared bootstrap cache (no extra fetch — shell warmed it) */
export function useCanManage(): boolean {
  const boot = useQuery({
    queryKey: ["bootstrap"],
    queryFn: () => api<{ user: { role: string } }>("/api/bootstrap"),
  });
  return boot.data ? ADMIN_ROLES.includes(boot.data.user.role) : false;
}

export function useTeacherPerms(teacher: { id: string; canPostGallery?: boolean; canPostNews?: boolean }, name?: string) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  // when the directory GET carries the flags it is the freshest truth;
  // while it doesn't, the PATCH-observed module cache bridges the gap
  const get: TeacherPerms = { canPostGallery: !!teacher.canPostGallery, canPostNews: !!teacher.canPostNews };
  const carries = typeof teacher.canPostGallery === "boolean" && typeof teacher.canPostNews === "boolean";
  const target = carries ? get : (teacherPermCache.get(teacher.id) ?? get);
  const [perms, setPerms] = useState<TeacherPerms>(target);
  const [seenSig, setSeenSig] = useState<string | null>(null);
  const sig = `${target.canPostGallery}:${target.canPostNews}`;
  if (sig !== seenSig) { // adjusted during render — mirrors admin-student's tab reset pattern
    setSeenSig(sig);
    setPerms(target);
  }

  async function setPerm(key: "canPostGallery" | "canPostNews", value: boolean) {
    const prev = perms;
    setPerms({ ...prev, [key]: value }); // optimistic — the flip is instant
    try {
      const r = await api<{ teacherId: string; canPostGallery: boolean; canPostNews: boolean }>(
        "/api/admin/teacher-permissions",
        { method: "PATCH", body: JSON.stringify({ teacherId: teacher.id, [key]: value }) },
      );
      const truth: TeacherPerms = { canPostGallery: r.canPostGallery, canPostNews: r.canPostNews };
      teacherPermCache.set(teacher.id, truth);
      queryClient.setQueryData<TeachersData>(["admin-teachers"], (old) =>
        old ? { ...old, teachers: old.teachers.map((t) => (t.id === teacher.id ? { ...t, ...truth } : t)) } : old,
      );
      setPerms(truth);
      toast({
        title: `${key === "canPostGallery" ? "Gallery" : "News"} ${value ? "granted" : "revoked"}`,
        description: name ? `${name} — takes effect immediately.` : "Takes effect immediately.",
      });
    } catch (e) {
      setPerms(prev); // revert on failure
      toast({
        title: "Permission not saved",
        description: e instanceof Error ? e.message : "Try again.",
        variant: "destructive",
      });
    }
  }

  return { perms, setPerm };
}

/* ---------- the big switch row — 52px, instant visual state (U3C) ---------- */
export function PermRow({ icon: Icon, label, hint, on, onToggle }: {
  icon: LucideIcon; label: string; hint: string; on: boolean; onToggle: () => void;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${label} permission`}
      whileTap={reduce ? undefined : { scale: 0.98 }}
      onClick={onToggle}
      className="op-press flex w-full items-center gap-3.5 min-h-[52px] rounded-2xl px-3.5 py-2.5 text-left"
      style={{
        background: on ? "color-mix(in srgb, var(--success) 9%, var(--card))" : "var(--surface-flat)",
        boxShadow: on ? "inset 0 0 0 1.5px color-mix(in srgb, var(--success) 26%, transparent)" : "inset 0 0 0 1.5px var(--op-edge)",
      }}
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
        style={{
          background: on ? "color-mix(in srgb, var(--success) 15%, transparent)" : "color-mix(in srgb, var(--muted-foreground) 10%, transparent)",
          color: on ? "var(--success)" : "var(--muted-foreground)",
        }}
      >
        <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold leading-tight" style={{ color: on ? "var(--foreground)" : "var(--muted-foreground)" }}>{label}</span>
        <span className="block type-caption mt-0.5">{hint}</span>
      </span>
      <span
        className="relative h-[30px] w-[52px] shrink-0 rounded-full transition-colors duration-200"
        aria-hidden
        style={{
          background: on ? "var(--success)" : "color-mix(in srgb, var(--muted-foreground) 30%, transparent)",
        }}
      >
        <span
          className="absolute top-[3px] h-6 w-6 rounded-full bg-white transition-[left] duration-200"
          style={{ left: on ? "calc(100% - 27px)" : "3px", boxShadow: "0 2px 6px rgba(0,0,0,0.3)" }}
        />
      </span>
    </motion.button>
  );
}

/* ================================================================== */
/* OPALINE FACULTY — teal accent world. op-card directory rows.        */
/* ================================================================== */
export function AdminTeachers() {
  const year = useSchoolYear();
  const canManage = useCanManage();
  const { data, isLoading, error, refetch } = useQuery<TeachersData>({
    queryKey: ["admin-teachers"],
    queryFn: () => api<TeachersData>("/api/admin/teachers"),
  });
  const [q, setQ] = useState("");

  const teachers = useMemo(() => {
    const list = data?.teachers ?? [];
    const needle = q.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((t) =>
      t.fullName.toLowerCase().includes(needle) ||
      t.subjectTaught.toLowerCase().includes(needle) ||
      t.assignments.some((a) => a.sectionLabel.toLowerCase().includes(needle) || a.subject.name.toLowerCase().includes(needle)),
    );
  }, [data, q]);

  const totalStudents = useMemo(() => data?.teachers.reduce((n, t) => n + t.studentCount, 0) ?? 0, [data]);
  const hasFilter = q.trim() !== "";
  /* the single-search fast path: one match → their permission toggles surface */
  const focus = canManage && hasFilter && teachers.length === 1 ? teachers[0] : null;

  return (
    <div className="op-acc-teal pb-6">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 py-6 space-y-5">

        {/* ============ header — the faculty rail ============ */}
        <header className="op-card op-card-e2 op-wash p-5 op-rise">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="op-rail-sub">Faculty · {year.yearId}</p>
              <h1 className="font-bricolage font-extrabold mt-1 leading-[1.02]" style={{ fontSize: "clamp(1.7rem,5.5vw,2.3rem)" }}>
                The <span className="op-text-grad">Faculty</span>
              </h1>
              <p className="op-num text-[11px] font-semibold mt-2" style={{ color: "var(--muted-foreground)" }}>
                <span className="font-extrabold text-[15px]" style={{ color: "var(--acc-deep)" }}>{data?.teachers.length ?? "—"}</span> teachers
                {" · reaching "}<span className="font-extrabold text-[15px]" style={{ color: "var(--foreground)" }}>{totalStudents}</span> enrollments
              </p>
              {canManage && (
                <p className="type-caption mt-1.5 flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} style={{ color: "var(--acc-deep)" }} />
                  Search a teacher by name — flip their <span className="font-semibold">Gallery</span> / <span className="font-semibold">News</span> posting right there.
                </p>
              )}
            </div>
            {/* big rounded search */}
            <div className="relative w-full sm:w-[300px]">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px]" strokeWidth={2} style={{ color: "var(--acc-deep)" }} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by name, subject or section…"
                aria-label="Search teachers"
                className="op-input h-12 pl-11! rounded-full!"
              />
              {hasFilter && (
                <button onClick={() => setQ("")} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full" aria-label="Clear search">
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* ============ focused permission card (single search hit) ============ */}
        {focus && <FocusCard teacher={focus} />}

        {/* ============ directory card grid ============ */}
        {error ? (
          <div className="op-card p-4"><ErrorState message={error.message} onRetry={refetch} /></div>
        ) : isLoading ? (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => <SkeletonBlock key={i} className="h-64 rounded-[1.5rem]" />)}
          </div>
        ) : teachers.length === 0 ? (
          <div className="op-card">
            <EmptyState
              icon={GraduationCap}
              title="No teachers match"
              hint={hasFilter ? "Try a different name or subject." : "The faculty list will appear here."}
              action={hasFilter ? (
                <button onClick={() => setQ("")} className="op-btn op-btn-soft px-4 py-2 text-[13px]">
                  <X className="h-4 w-4" strokeWidth={1.75} /> Clear search
                </button>
              ) : undefined}
            />
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {teachers.map((t, i) => (
              <motion.div key={t.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.3) }}>
                <TeacherTile teacher={t} canManage={canManage} />
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============ focused permission card — the search fast path ============ */
function FocusCard({ teacher }: { teacher: TeacherCard }) {
  const nav = useNav();
  const { perms, setPerm } = useTeacherPerms(teacher, teacher.fullName);
  return (
    <section className="op-card op-card-e2 op-rise p-4 sm:p-5" aria-label="Publishing permissions">
      <div className="flex items-center gap-3 mb-3.5">
        <div className="op-gem-sm op-acc-fuchsia shrink-0">
          <KeyRound className="h-[17px] w-[17px]" strokeWidth={1.9} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="op-rail-sub">Publishing permissions</p>
          <p className="text-[14.5px] font-semibold truncate mt-0.5">
            {teacher.fullName} <span className="type-caption font-normal">· {teacher.subjectTaught}</span>
          </p>
        </div>
        <button
          onClick={() => nav.navigate("admin-teacher", { teacherId: teacher.id })}
          className="op-press op-chip op-chip-ghost shrink-0 text-[11px]"
          title="Open the faculty file"
        >
          File
        </button>
      </div>
      <div className="space-y-2">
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
      <p className="type-caption mt-3 flex items-center gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} style={{ color: "var(--success)" }} />
        Takes effect immediately — no save step.
      </p>
    </section>
  );
}

/* ============ teacher tile — op-card with gem portrait ============ */
function TeacherTile({ teacher: t, canManage }: { teacher: TeacherCard; canManage: boolean }) {
  const { toast } = useToast();
  const nav = useNav();
  const { perms, setPerm } = useTeacherPerms(t, t.fullName);
  const mainSubject = t.assignments[0]?.subject;
  const subjectColor = mainSubject?.color ?? "#14b8a6";
  const distinctSubjects = [...new Map(t.assignments.map((a) => [a.subject.id, a.subject])).values()];
  const isClassTeacher = t.classTeacherOf.length > 0;
  const isAdmin = t.role === "ACADEMIC_ADMIN" || t.role === "SUPER_ADMIN";

  return (
    <section
      className="op-card op-lift relative px-5 pt-5 pb-5 flex flex-col cursor-pointer group"
      onClick={() => nav.navigate("admin-teacher", { teacherId: t.id })}
      role="button"
      tabIndex={0}
      aria-label={`Open faculty file for ${t.fullName}`}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); nav.navigate("admin-teacher", { teacherId: t.id }); } }}
    >
      {/* hover arrow */}
      <span className="absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-full bg-card opacity-0 transition-all translate-x-1 group-hover:opacity-100 group-hover:translate-x-0" style={{ color: subjectColor, boxShadow: "var(--op-e1)" }} aria-hidden>
        <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
      </span>

      {/* portrait + name */}
      <div className="relative flex flex-col items-center text-center gap-2 min-h-0">
        <div className="rounded-full p-[3px]" style={{ background: subjectColor }}>
          <InitialsAvatar name={t.fullName} color={t.avatarColor} size={62} rounded="full" className="ring-4 ring-card" />
        </div>
        <p className="font-bricolage font-bold text-[16px] truncate w-full">{t.fullName}</p>
        <p className="text-[11px] text-muted-foreground truncate">{t.title} · {t.subjectTaught}{isAdmin ? " · administration" : ""}</p>
      </div>

      {/* colourful subject chips */}
      <div className="mt-3 flex flex-wrap justify-center gap-1.5">
        {distinctSubjects.slice(0, 2).map((s) => (
          <span
            key={s.id}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold"
            style={{ background: `color-mix(in srgb, ${s.color} 13%, var(--card))`, color: s.color, border: `1.5px solid color-mix(in srgb, ${s.color} 28%, transparent)` }}
          >
            <SubjectIcon icon={s.icon} className="h-3.5 w-3.5" />
            {s.name}
          </span>
        ))}
        {distinctSubjects.length > 2 && (
          <span className="inline-flex items-center rounded-full px-2.5 py-1 text-[11.5px] font-bold" style={{ background: "var(--surface-flat)", color: "var(--muted-foreground)" }}>
            +{distinctSubjects.length - 2}
          </span>
        )}
        {isClassTeacher && (
          <span className="op-acc-gold op-chip py-1 px-2.5 text-[11px]">
            <Crown className="h-3.5 w-3.5" strokeWidth={2} />
            {t.classTeacherOf.join(", ")}
          </span>
        )}
      </div>

      {/* posting permission dots — camera + newspaper, tap to flip instantly */}
      {canManage && (
        <div className="mt-3 flex items-center justify-center gap-2">
          <span className="type-caption shrink-0" style={{ color: "var(--muted-foreground)" }}>Posting</span>
          <MiniPermChip
            icon={Camera}
            label="Gallery"
            on={perms.canPostGallery}
            name={t.fullName}
            onToggle={() => setPerm("canPostGallery", !perms.canPostGallery)}
          />
          <MiniPermChip
            icon={Newspaper}
            label="News"
            on={perms.canPostNews}
            name={t.fullName}
            onToggle={() => setPerm("canPostNews", !perms.canPostNews)}
          />
        </div>
      )}

      {/* twin stats */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-2xl px-3 py-2.5 text-center" style={{ background: `color-mix(in srgb, ${subjectColor} 9%, var(--card))` }}>
          <p className="op-num text-[19px] font-extrabold leading-none">{t.studentCount}</p>
          <p className="text-[10px] text-muted-foreground mt-1 flex items-center justify-center gap-1"><BookOpen className="h-3 w-3" strokeWidth={1.75} /> students</p>
        </div>
        <div className="rounded-2xl px-3 py-2.5 text-center" style={{ background: `color-mix(in srgb, ${subjectColor} 9%, var(--card))` }}>
          <p className="op-num text-[19px] font-extrabold leading-none">{t.assessmentsMade}</p>
          <p className="text-[10px] text-muted-foreground mt-1 flex items-center justify-center gap-1"><ClipboardCheck className="h-3 w-3" strokeWidth={1.75} /> assessments</p>
        </div>
      </div>

      {/* section chips */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {t.assignments.map((a) => (
          <span
            key={a.id}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
            style={{ background: `color-mix(in srgb, ${a.subject.color} 10%, var(--card))`, color: a.subject.color, border: `1.5px solid color-mix(in srgb, ${a.subject.color} 24%, transparent)` }}
            title={`${a.subject.name} · ${a.sectionLabel}`}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: a.subject.color }} />
            {a.sectionLabel}
          </span>
        ))}
      </div>

      <div className="flex-1" />

      {/* contact */}
      <div className="op-divider my-3.5" />
      <div className="flex flex-col sm:flex-row sm:items-center sm:gap-4 gap-1.5 min-w-0">
        <button
          onClick={(e) => { e.stopPropagation(); toast({ title: "Opening message", description: `Drafting a message to ${t.fullName}.` }); }}
          className="flex items-center gap-2 text-[11px] text-muted-foreground min-w-0"
          title={t.email}
        >
          <Mail className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} style={{ color: "var(--acc-deep)" }} />
          <span className="truncate">{t.email}</span>
        </button>
        <span className="flex items-center gap-2 text-[11px] text-muted-foreground shrink-0" title={t.phone}>
          <Phone className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} style={{ color: "var(--acc-deep)" }} />
          {t.phone}
        </span>
      </div>
    </section>
  );
}

/* ============ mini permission chip — the at-a-glance dot ============ */
function MiniPermChip({ icon: Icon, label, on, onToggle, name }: {
  icon: LucideIcon; label: string; on: boolean; onToggle: () => void; name: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${label} posting for ${name}`}
      whileTap={reduce ? undefined : { scale: 0.94 }}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      className="op-press inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-bold"
      style={on
        ? {
          background: "color-mix(in srgb, var(--success) 15%, var(--card))",
          color: "var(--success)",
          boxShadow: "inset 0 0 0 1.5px color-mix(in srgb, var(--success) 32%, transparent)",
        }
        : {
          background: "var(--surface-flat)",
          color: "var(--muted-foreground)",
          boxShadow: "inset 0 0 0 1.5px var(--op-edge)",
        }}
    >
      <Icon className="h-3.5 w-3.5" strokeWidth={2.2} />
      {label}
    </motion.button>
  );
}
