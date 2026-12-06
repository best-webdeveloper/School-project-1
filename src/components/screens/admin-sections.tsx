"use client";
import { useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  BookUser, Check, ChevronDown, ChevronLeft, DoorOpen, Info, Landmark, Link2, Loader2,
  MapPin, Megaphone, PenSquare, Pin, Plus, Search, Trash2, UserRound, Users, X,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { useSchoolYear } from "@/lib/use-school-year";
import { InitialsAvatar, SubjectIcon, SkeletonBlock, ErrorState, EmptyState } from "@/components/school/atoms";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ---------------- types ---------------- */
type SubjectRef = { id: string; name: string; color: string; icon: string };
type TeacherRef = { id: string; fullName: string; subjectTaught: string; title: string };
type SectionData = {
  id: string; label: string; stream: string; room: string;
  classTeacher: TeacherRef | null;
  students: number;
  subjects: { id: string; subject: SubjectRef; teacher: TeacherRef | null }[];
};
type SectionsData = {
  sections: SectionData[];
  announcements: { id: string; title: string; category: string; pinned: boolean; publishedAt: string }[];
};
type TeacherCard = {
  id: string; fullName: string; title: string; subjectTaught: string; email: string;
  avatarColor: string | null;
  assignments: { id: string; subject: { id: string; name: string; color: string; icon: string }; sectionLabel: string }[];
  classTeacherOf: string[];
  studentCount: number;
};
type TeachersData = { teachers: TeacherCard[] };

/** which bottom sheet is open (all pickers are portaled — see SheetShell) */
type SheetState =
  | { kind: "homeroom"; sectionId: string; teacherId?: string }
  | { kind: "add"; sectionId: string; subjectId?: string; teacherId?: string }
  | { kind: "reassign"; sectionId: string; assignmentId: string; teacherId?: string }
  | { kind: "remove"; sectionId: string; assignmentId: string };

/** Timetable periods per week, derived from the schedule graph (section → subject → periods). */
const PERIODS_PER_WEEK: Record<string, Record<string, number>> = {
  "9A": { MAT: 6, ENG: 5, PHY: 4, AMH: 3, BIO: 3, CHE: 3, GEO: 3, HIS: 3, CIV: 2, ICT: 1, PED: 1, REL: 1 },
  "9B": { ENG: 5, MAT: 6, PHY: 4, BIO: 3, AMH: 3, CHE: 3, HIS: 3, GEO: 3, CIV: 2, ICT: 1, PED: 1 },
  "10A": { MAT: 6, ENG: 5, AMH: 3, PHY: 3, CHE: 3, BIO: 3, GEO: 3, HIS: 3, CIV: 2, ICT: 1, REL: 1, PED: 1 },
  "10B": { ENG: 5, MAT: 6, AMH: 3, CHE: 3, PHY: 4, BIO: 3, HIS: 3, GEO: 3, CIV: 2, ICT: 1, REL: 1 },
  "11A": { MAT: 6, BIO: 5, CHE: 5, ENG: 5, PHY: 5, CIV: 2, PED: 1, REL: 1 },
  "11B": { BIO: 5, MAT: 6, ENG: 5, CHE: 5, PHY: 5, CIV: 2, PED: 1, REL: 1 },
  "11C": { CHE: 5, ENG: 5, MAT: 6, BIO: 5, PHY: 5, CIV: 2, PED: 1, REL: 1 },
  "11D": { MAT: 6, ECO: 5, ENG: 5, GEO: 5, HIS: 5, BUS: 4, CIV: 2 },
  "11E": { ECO: 5, MAT: 6, GEO: 5, ENG: 5, HIS: 5, BUS: 4, CIV: 2 },
  "12A": { MAT: 6, CHE: 5, BIO: 5, ENG: 5, PHY: 5, PED: 1, REL: 1, CIV: 2 },
  "12B": { MAT: 6, ENG: 5, ECO: 5, HIS: 5, GEO: 5, BUS: 4, PED: 1, REL: 1, CIV: 1 },
};

const GRADE_CHIPS = ["all", "9", "10", "11", "12"];

/** Section "11B" → grade id "11" (grades are keyed by level string). */
const gradeIdOf = (sectionId: string) => sectionId.replace(/[A-Za-z]+$/, "");

/** accent CSS vars for a data-colored surface (subject colors, coral danger). */
function subjectVars(color: string): CSSProperties {
  return {
    "--acc": color,
    "--acc-2": `color-mix(in srgb, ${color} 70%, #fff)`,
    "--acc-deep": `color-mix(in srgb, ${color} 72%, #000)`,
    "--acc-soft": `color-mix(in srgb, ${color} 12%, transparent)`,
  } as CSSProperties;
}
const CORAL_VARS = subjectVars("#f43f5e");
/** dark-safe ink for colored labels */
const ink = (color: string, pct = 78) => `color-mix(in srgb, ${color} ${pct}%, var(--foreground))`;

/* ================================================================== */
/* OPALINE GARDEN — green accent world. Live homeroom + subject wiring */
/* ================================================================== */
export function AdminSections() {
  const year = useSchoolYear();
  const nav = useNav();
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery<SectionsData>({
    queryKey: ["admin-sections"],
    queryFn: () => api<SectionsData>("/api/admin/sections"),
  });

  const [grade, setGrade] = useState("all");
  const [q, setQ] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);

  // teacher directory — only fetched once a picker opens; cache-shared with
  // the admin-teachers screen via the identical query key
  const sheetNeedsTeachers = sheet !== null && sheet.kind !== "remove";
  const sheetOpen = sheet !== null;
  const teachersQuery = useQuery<TeachersData>({
    queryKey: ["admin-teachers"],
    queryFn: () => api<TeachersData>("/api/admin/teachers"),
    enabled: sheetNeedsTeachers,
  });

  /* lock page scroll while a sheet is up (portal overlays the whole viewport) */
  useEffect(() => {
    if (typeof document === "undefined" || !sheetOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [sheetOpen]);

  const teachers = teachersQuery.data?.teachers ?? [];
  const allSubjects = useMemo(() => {
    const map = new Map<string, SubjectRef>();
    for (const s of data?.sections ?? []) {
      for (const row of s.subjects) if (!map.has(row.subject.id)) map.set(row.subject.id, row.subject);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);

  const sections = useMemo(() => {
    const list = data?.sections ?? [];
    const needle = q.trim().toLowerCase();
    return list.filter((s) => {
      if (grade !== "all" && !s.id.startsWith(grade)) return false;
      if (!needle) return true;
      return (
        s.id.toLowerCase().includes(needle) ||
        s.label.toLowerCase().includes(needle) ||
        s.room?.toLowerCase().includes(needle) ||
        s.subjects.some((sub) => sub.subject.name.toLowerCase().includes(needle) || sub.teacher?.fullName.toLowerCase().includes(needle))
      );
    });
  }, [data, grade, q]);

  /** sections grouped under their grade card */
  const byGrade = useMemo(() => {
    const map = new Map<string, SectionData[]>();
    for (const s of sections) {
      const g = s.id.replace(/[A-E]/g, "");
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(s);
    }
    return [...map.entries()].sort((a, b) => Number(a[0]) - Number(b[0]));
  }, [sections]);

  const focusSection = useMemo(
    () => data?.sections.find((s) => s.id === focusId) ?? null,
    [data, focusId],
  );

  const hasFilter = grade !== "all" || q.trim() !== "";
  const homeroomFocus = nav.params?.focus === "homeroom";

  function openSection(id: string) {
    // jump out of filter mode into the section's workspace
    setGrade("all");
    setQ("");
    setFocusId(id);
    setExpanded(null);
    window.scrollTo({ top: 0 });
  }

  /* ---------------- live-edit mutations (all server-guarded + audited) ---------------- */
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["admin-sections"] });
    void qc.invalidateQueries({ queryKey: ["admin-teachers"] });
    void qc.invalidateQueries({ queryKey: ["admin-teacher"] }); // teacher dossier screens
  };

  const homeroomMut = useMutation({
    mutationFn: (v: { sectionId: string; classTeacherId: string | null }) =>
      api("/api/admin/sections", { method: "PATCH", body: JSON.stringify(v) }),
    onSuccess: (_r, v) => {
      invalidate();
      const sec = data?.sections.find((s) => s.id === v.sectionId);
      const t = teachers.find((x) => x.id === v.classTeacherId);
      if (v.classTeacherId) {
        toast({
          title: "Class teacher set",
          description: `${t?.fullName ?? "Teacher"} now leads ${sec?.label ?? v.sectionId} — their My Section desk is live.`,
        });
      } else {
        toast({
          title: "Class teacher removed",
          description: `${sec?.label ?? v.sectionId} has no class teacher for now.`,
        });
      }
    },
    onError: (e: Error) => toast({ title: "Homeroom not saved", description: e.message, variant: "destructive" }),
  });

  const createMut = useMutation({
    mutationFn: (v: { teacherId: string; subjectId: string; gradeId: string; sectionId: string }) =>
      api("/api/admin/assignments", { method: "POST", body: JSON.stringify(v) }),
    onSuccess: (_r, v) => {
      invalidate();
      const sec = data?.sections.find((s) => s.id === v.sectionId);
      const sub = allSubjects.find((s) => s.id === v.subjectId);
      const t = teachers.find((x) => x.id === v.teacherId);
      toast({
        title: "Subject assigned",
        description: `${sub?.name ?? v.subjectId} · ${sec?.label ?? v.sectionId} → ${t?.fullName ?? v.teacherId}`,
      });
    },
    onError: (e: Error) => toast({ title: "Assignment not created", description: e.message, variant: "destructive" }),
  });

  const reassignMut = useMutation({
    mutationFn: (v: { id: string; teacherId: string }) =>
      api("/api/admin/assignments", { method: "PATCH", body: JSON.stringify(v) }),
    onSuccess: (_r, v) => {
      invalidate();
      const sec = data?.sections.find((s) => s.subjects.some((r) => r.id === v.id));
      const row = sec?.subjects.find((r) => r.id === v.id);
      const t = teachers.find((x) => x.id === v.teacherId);
      toast({
        title: "Teacher changed",
        description: `${row?.subject.name ?? "Subject"} · ${sec?.label ?? ""} → ${t?.fullName ?? v.teacherId}`,
      });
    },
    onError: (e: Error) => toast({ title: "Reassign failed", description: e.message, variant: "destructive" }),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => api(`/api/admin/assignments?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: (_r, id) => {
      invalidate();
      const sec = data?.sections.find((s) => s.subjects.some((r) => r.id === id));
      const row = sec?.subjects.find((r) => r.id === id);
      toast({
        title: "Assignment removed",
        description: `${row?.subject.name ?? "Subject"} no longer runs in ${sec?.label ?? "this section"}.`,
      });
    },
    onError: (e: Error) => toast({ title: "Assignment kept", description: e.message, variant: "destructive" }),
  });

  const busy = homeroomMut.isPending || createMut.isPending || reassignMut.isPending || removeMut.isPending;

  /* ---------------- sheet intents ---------------- */
  const closeSheet = () => setSheet(null);
  const pickTeacher = (id: string) =>
    setSheet((s) => {
      if (!s || s.kind === "remove") return s;
      return { ...s, teacherId: id };
    });
  const pickSubject = (id: string) =>
    setSheet((s) => (s?.kind === "add" ? { ...s, subjectId: id, teacherId: undefined } : s));
  const backToSubjects = () =>
    setSheet((s) => (s?.kind === "add" ? { ...s, subjectId: undefined, teacherId: undefined } : s));

  function confirmHomeroom() {
    if (!sheet || sheet.kind !== "homeroom" || !sheet.teacherId) return;
    homeroomMut.mutate(
      { sectionId: sheet.sectionId, classTeacherId: sheet.teacherId },
      { onSuccess: () => setSheet(null) },
    );
  }
  function clearHomeroom() {
    if (!sheet || sheet.kind !== "homeroom") return;
    homeroomMut.mutate(
      { sectionId: sheet.sectionId, classTeacherId: null },
      { onSuccess: () => setSheet(null) },
    );
  }
  function confirmAdd() {
    if (!sheet || sheet.kind !== "add" || !sheet.subjectId || !sheet.teacherId) return;
    createMut.mutate(
      {
        teacherId: sheet.teacherId,
        subjectId: sheet.subjectId,
        gradeId: gradeIdOf(sheet.sectionId),
        sectionId: sheet.sectionId,
      },
      { onSuccess: () => setSheet(null) },
    );
  }
  function confirmReassign() {
    if (!sheet || sheet.kind !== "reassign" || !sheet.teacherId) return;
    reassignMut.mutate(
      { id: sheet.assignmentId, teacherId: sheet.teacherId },
      { onSuccess: () => setSheet(null) },
    );
  }
  function confirmRemove() {
    if (!sheet || sheet.kind !== "remove") return;
    removeMut.mutate(sheet.assignmentId, { onSuccess: () => setSheet(null) });
  }

  /* ---------------- the picker sheet for the open intent ---------------- */
  const sheetNode = (() => {
    if (!sheet || !focusSection) return null;
    if (sheet.kind === "homeroom") {
      return (
        <TeacherSheet
          onClose={closeSheet}
          label={`Class teacher picker — ${focusSection.label}`}
          icon={<BookUser className="h-[17px] w-[17px]" strokeWidth={2.1} />}
          accentClass="op-acc-gold"
          title="Class teacher"
          sub={`${focusSection.label} · who leads the class`}
          teachers={teachers}
          loading={teachersQuery.isLoading}
          error={teachersQuery.error}
          onRetry={() => teachersQuery.refetch()}
          selectedId={sheet.teacherId}
          onSelect={pickTeacher}
          confirmLabel="Set class teacher"
          onConfirm={confirmHomeroom}
          busy={homeroomMut.isPending}
          allowClear={!!focusSection.classTeacher}
          onClear={clearHomeroom}
        />
      );
    }
    if (sheet.kind === "add" && !sheet.subjectId) {
      return (
        <SubjectSheet
          onClose={closeSheet}
          section={focusSection}
          subjects={allSubjects}
          onPick={pickSubject}
        />
      );
    }
    if (sheet.kind === "add" && sheet.subjectId) {
      const sub = allSubjects.find((s) => s.id === sheet.subjectId)!;
      return (
        <TeacherSheet
          onClose={closeSheet}
          label={`Teacher picker — ${sub.name} in ${focusSection.label}`}
          icon={<SubjectIcon icon={sub.icon} className="h-[17px] w-[17px]" />}
          accentStyle={subjectVars(sub.color)}
          title="Pick teacher"
          sub={`${sub.name} · ${focusSection.label}`}
          step={2}
          onBack={backToSubjects}
          teachers={teachers}
          loading={teachersQuery.isLoading}
          error={teachersQuery.error}
          onRetry={() => teachersQuery.refetch()}
          selectedId={sheet.teacherId}
          onSelect={pickTeacher}
          confirmLabel="Assign teacher"
          onConfirm={confirmAdd}
          busy={createMut.isPending}
        />
      );
    }
    if (sheet.kind === "reassign") {
      const row = focusSection.subjects.find((r) => r.id === sheet.assignmentId);
      if (!row) return null;
      return (
        <TeacherSheet
          onClose={closeSheet}
          label={`Teacher picker — ${row.subject.name} in ${focusSection.label}`}
          icon={<SubjectIcon icon={row.subject.icon} className="h-[17px] w-[17px]" />}
          accentStyle={subjectVars(row.subject.color)}
          title="Change teacher"
          sub={`${row.subject.name} · ${focusSection.label}`}
          teachers={teachers}
          loading={teachersQuery.isLoading}
          error={teachersQuery.error}
          onRetry={() => teachersQuery.refetch()}
          selectedId={sheet.teacherId}
          onSelect={pickTeacher}
          confirmLabel="Reassign"
          onConfirm={confirmReassign}
          busy={reassignMut.isPending}
        />
      );
    }
    if (sheet.kind !== "remove") return null;
    const row = focusSection.subjects.find((r) => r.id === sheet.assignmentId);
    if (!row) return null;
    return (
      <RemoveSheet
        onClose={closeSheet}
        section={focusSection}
        row={row}
        busy={removeMut.isPending}
        onConfirm={confirmRemove}
      />
    );
  })();

  return (
    <div className="op-acc-green pb-6">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 py-6 space-y-5">

        {error ? (
          <div className="op-card p-4"><ErrorState message={error.message} onRetry={refetch} /></div>
        ) : isLoading ? (
          <GardenSkeleton />
        ) : focusSection ? (
          /* ============ one section's workspace (live-editable) ============ */
          <SectionDetail
            section={focusSection}
            expandedKey={expanded}
            onToggle={(key) => setExpanded((cur) => (cur === key ? null : key))}
            onBack={() => { setFocusId(null); setExpanded(null); window.scrollTo({ top: 0 }); }}
            onEditHomeroom={() => setSheet({ kind: "homeroom", sectionId: focusSection.id })}
            onReassign={(assignmentId) => setSheet({ kind: "reassign", sectionId: focusSection.id, assignmentId })}
            onRemove={(assignmentId) => setSheet({ kind: "remove", sectionId: focusSection.id, assignmentId })}
            onAdd={() => setSheet({ kind: "add", sectionId: focusSection.id })}
            busy={busy}
          />
        ) : (
          <>
            {/* ============ header — the garden gate ============ */}
            <header className="op-card op-card-e2 op-wash p-5 op-rise">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="min-w-0">
                  <p className="op-rail-sub">Class workspaces · {year.yearId}</p>
                  <h1 className="font-bricolage font-extrabold mt-1 leading-[1.02]" style={{ fontSize: "clamp(1.7rem,5.5vw,2.3rem)" }}>
                    The <span className="op-text-grad">Garden</span>
                  </h1>
                  <p className="op-num text-[11px] font-semibold mt-2 text-muted-foreground">
                    <span className="font-extrabold text-[15px]" style={{ color: "var(--acc-deep)" }}>{data?.sections.length ?? "—"}</span> sections
                    {" · "}<span className="font-extrabold text-[15px]" style={{ color: "var(--foreground)" }}>{data?.sections.reduce((n, s) => n + s.students, 0) ?? "—"}</span> students
                  </p>
                </div>
                <div className="relative w-full sm:w-[280px]">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px]" strokeWidth={2} style={{ color: "var(--acc-deep)" }} />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Search section, room, subject…"
                    aria-label="Search sections"
                    className="op-input h-12 pl-11 rounded-full text-[14px]"
                  />
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5" role="group" aria-label="Filter by grade">
                  {GRADE_CHIPS.map((g) => {
                    const active = grade === g;
                    return (
                      <button
                        key={g}
                        onClick={() => setGrade(g)}
                        className={cn("op-chip py-1.5 px-3 text-[12px] font-bold", active ? "op-chip-on" : "op-chip-ghost")}
                        aria-pressed={active}
                      >
                        {g === "all" ? "All grades" : `Grade ${g}`}
                      </button>
                    );
                  })}
                </div>
                {hasFilter && (
                  <button onClick={() => { setGrade("all"); setQ(""); }} className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1.5 rounded-full" style={{ color: "var(--danger)" }}>
                    <X className="h-3.5 w-3.5" strokeWidth={2} /> Clear
                  </button>
                )}
              </div>
            </header>

            {/* ============ homeroom rail (drawer deep-link: focus=homeroom) ============ */}
            {homeroomFocus && (data?.sections.length ?? 0) > 0 && (
              <HomeroomRail
                sections={data!.sections}
                onPick={(id) => {
                  setFocusId(id);
                  setExpanded(null);
                  setSheet({ kind: "homeroom", sectionId: id });
                  window.scrollTo({ top: 0 });
                }}
              />
            )}

            {/* ============ grade cards with section gems ============ */}
            <section aria-label="Grades and sections" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 op-rise-1">
              {byGrade.map(([g, secs], i) => (
                <motion.div
                  key={g}
                  initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 * i }}
                  className="op-card p-4 flex flex-col items-center gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="op-gem-sm">
                      <Landmark className="h-4 w-4" strokeWidth={2} />
                    </span>
                    <p className="font-bricolage font-extrabold text-[17px]">Grade {g}</p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    {secs.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => openSection(s.id)}
                        className="op-chip op-press flex-col gap-0! py-2.5 px-3.5 text-center"
                        title={`${s.label} · ${s.students} students · Room ${s.room}`}
                        aria-label={`Open ${s.label} — ${s.students} students`}
                      >
                        <span className="op-num text-[15px] font-bold leading-none">{s.students}</span>
                        <span className="font-bricolage text-[9.5px] font-bold tracking-wide mt-1">{s.label}</span>
                      </button>
                    ))}
                  </div>
                  <p className="op-num text-[10.5px] text-muted-foreground">{secs.reduce((n, s) => n + s.students, 0)} students</p>
                </motion.div>
              ))}
            </section>

            {/* ============ section cards — tap one to open its workspace ============ */}
            {sections.length === 0 ? (
              <div className="op-card">
                <EmptyState
                  icon={Users}
                  title="No sections match"
                  hint={hasFilter ? "Try another grade or search term." : "Sections appear once grades are structured."}
                  action={hasFilter ? (
                    <button onClick={() => { setGrade("all"); setQ(""); }} className="op-btn op-btn-soft px-4 py-2 text-[13px]">
                      <X className="h-4 w-4" strokeWidth={1.75} /> Clear filters
                    </button>
                  ) : undefined}
                />
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-4 items-start op-rise-2">
                {sections.map((s) => (
                  <SectionTile key={s.id} section={s} onOpen={() => openSection(s.id)} />
                ))}
              </div>
            )}

            {/* ============ recent announcements ============ */}
            {(data?.announcements?.length ?? 0) > 0 && (
              <section className="op-card overflow-hidden">
                <header className="flex items-center justify-between px-5 pt-5 pb-3">
                  <div>
                    <p className="op-rail-sub">School notices</p>
                    <h2 className="font-bricolage font-bold text-[17px] mt-1">Recent announcements</h2>
                  </div>
                  <button onClick={() => nav.navigate("announcements")} className="op-chip py-1.5 px-3 text-[10px]">
                    All notices
                  </button>
                </header>
                <ul className="px-3 pb-4">
                  {data!.announcements.slice(0, 4).map((a) => (
                    <li key={a.id}>
                      <button onClick={() => nav.navigate("announcements")} className="w-full flex items-center gap-3 rounded-2xl p-3 text-left op-press">
                        <span className="op-gem-sm">
                          <Megaphone className="h-4 w-4" strokeWidth={1.75} />
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-[12.5px] font-semibold truncate">{a.title}</p>
                          <p className="text-[10.5px] text-muted-foreground op-num">{a.category} · {new Date(a.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>
                        </div>
                        {a.pinned && (
                          <span className="op-acc-gold op-chip shrink-0 py-0.5 px-2 text-[9px]">
                            <Pin className="h-3 w-3" /> Pinned
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      {/* ============ portaled live-edit pickers ============ */}
      {sheetNode}
    </div>
  );
}

/* ============ one section card on the overview — tap to enter ============ */
function SectionTile({ section, onOpen }: { section: SectionData; onOpen: () => void }) {
  return (
    <motion.button
      onClick={onOpen}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      className="op-card op-wash w-full p-4 text-left op-press"
      aria-label={`Open ${section.label} — ${section.students} students, ${section.subjects.length} subjects`}
    >
      <div className="flex items-center gap-3.5">
        <div className="op-gem" aria-hidden>
          <span className="op-num text-[16px] font-bold leading-none">{section.students}</span>
          <span className="text-[8px] font-bold tracking-[0.1em] mt-0.5">{section.label}</span>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-bricolage font-bold text-[16px] truncate">{section.label}</h2>
          <p className="text-[10.5px] text-muted-foreground mt-0.5 flex items-center gap-2.5 flex-wrap">
            <span className="op-chip py-0.5 px-2 text-[9px] font-bold uppercase tracking-wider">{section.stream}</span>
            {section.room && (
              <span className="inline-flex items-center gap-1"><DoorOpen className="h-3 w-3" strokeWidth={1.75} /> {section.room}</span>
            )}
          </p>
        </div>
        <ChevronDown className="h-4 w-4 -rotate-90 shrink-0 text-muted-foreground" strokeWidth={2} aria-hidden />
      </div>
      <div className="mt-3 flex items-center gap-2.5 rounded-2xl px-3 py-2.5 op-acc-gold" style={{ background: "color-mix(in srgb, #f59e0b 10%, transparent)" }}>
        {section.classTeacher ? (
          <>
            <InitialsAvatar name={section.classTeacher.fullName} size={30} />
            <span className="min-w-0 flex-1 truncate text-[12px] font-semibold" style={{ color: "var(--gold-800)" }}>
              {section.classTeacher.fullName}
            </span>
          </>
        ) : (
          <>
            <span className="grid h-[30px] w-[30px] place-items-center rounded-full" style={{ background: "color-mix(in srgb, #f59e0b 16%, transparent)" }}>
              <UserRound className="h-4 w-4" style={{ color: "var(--gold-700)" }} strokeWidth={2} />
            </span>
            <span className="min-w-0 flex-1 truncate text-[12px] font-semibold" style={{ color: "var(--gold-700)" }}>
              No class teacher
            </span>
          </>
        )}
        <span className="op-num shrink-0 text-[10.5px] font-bold text-muted-foreground">
          {section.subjects.length} subj{section.subjects.length === 1 ? "" : "s"}
        </span>
      </div>
    </motion.button>
  );
}

/* ============ homeroom rail — drawer deep-link target ============ */
function HomeroomRail({ sections, onPick }: { sections: SectionData[]; onPick: (id: string) => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      className="op-acc-gold op-card op-wash op-card-e2 p-4 op-rise-1"
      aria-label="Homeroom teachers"
    >
      <div className="flex items-center gap-3">
        <span className="op-gem-sm"><BookUser className="h-[17px] w-[17px]" strokeWidth={2.1} /></span>
        <div className="min-w-0 flex-1">
          <p className="op-rail-sub">Homeroom teachers</p>
          <p className="text-[12.5px] font-semibold mt-0.5">Tap a class to set its teacher</p>
        </div>
      </div>
      <ul className="mt-2">
        {sections.map((s) => (
          <li key={s.id}>
            <button
              onClick={() => onPick(s.id)}
              className="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left op-press"
              aria-label={`Set the class teacher of ${s.label}`}
            >
              <span className="op-num shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold" style={{ background: "var(--acc-soft)", color: "var(--acc-deep)" }}>
                {s.id}
              </span>
              {s.classTeacher ? (
                <InitialsAvatar name={s.classTeacher.fullName} size={34} />
              ) : (
                <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full" style={{ background: "var(--surface-flat)" }}>
                  <UserRound className="h-4 w-4 text-muted-foreground" strokeWidth={2} />
                </span>
              )}
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">
                {s.classTeacher?.fullName ?? "No class teacher"}
              </span>
              <PenSquare className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={2} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </motion.section>
  );
}

/* ============ one section's workspace — the live-edit desk ============ */
function SectionDetail({
  section, expandedKey, onToggle, onBack, onEditHomeroom, onReassign, onRemove, onAdd, busy,
}: {
  section: SectionData;
  expandedKey: string | null;
  onToggle: (key: string) => void;
  onBack: () => void;
  onEditHomeroom: () => void;
  onReassign: (assignmentId: string) => void;
  onRemove: (assignmentId: string) => void;
  onAdd: () => void;
  busy: boolean;
}) {
  const nav = useNav();
  const reduce = useReducedMotion();
  const unassigned = section.subjects.filter((r) => !r.teacher).length;

  return (
    <div>
      <button
        onClick={onBack}
        className="op-btn op-btn-soft h-11 px-4 gap-1.5 text-[12.5px]"
        aria-label="Back to all sections"
      >
        <ChevronLeft className="h-4 w-4" strokeWidth={2.25} /> All sections
      </button>

      {/* ---- section hero ---- */}
      <motion.header
        initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
        className="op-card op-wash op-card-e2 p-5 mt-4 op-rise"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="op-gem" aria-hidden>
              <span className="op-num text-[16px] font-bold leading-none">{section.students}</span>
              <span className="text-[8px] font-bold tracking-[0.1em] mt-0.5">{section.label}</span>
            </div>
            <div className="min-w-0">
              <p className="op-rail-sub">Section workspace</p>
              <h1 className="font-bricolage font-extrabold text-[21px] truncate mt-0.5">{section.label}</h1>
              <p className="text-[11.5px] mt-1 flex items-center gap-3 flex-wrap">
                <span className="op-chip py-0.5 px-2 text-[9.5px] font-bold uppercase tracking-wider">{section.stream}</span>
                {section.room && (
                  <span className="text-[10.5px] text-muted-foreground inline-flex items-center gap-1"><DoorOpen className="h-3.5 w-3.5" strokeWidth={1.75} /> Room {section.room}</span>
                )}
              </p>
            </div>
          </div>
          <button
            onClick={() => nav.navigate("admin-students", { section: section.id })}
            className="op-btn op-btn-soft shrink-0 gap-1.5 px-3.5 py-2 text-[12px]"
            title="Open the section roster"
          >
            <Users className="h-3.5 w-3.5" strokeWidth={1.75} /> Roster
          </button>
        </div>
      </motion.header>

      {/* ---- homeroom (class teacher) — tap to change ---- */}
      <motion.button
        onClick={onEditHomeroom}
        disabled={busy}
        initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
        className="op-acc-gold op-card op-wash w-full p-4 mt-4 text-left op-press op-rise-1"
        aria-label={`Change the class teacher of ${section.label}`}
      >
        <div className="flex items-center gap-3.5">
          <span className="op-gem-sm"><BookUser className="h-[17px] w-[17px]" strokeWidth={2.1} /></span>
          <div className="min-w-0 flex-1">
            <p className="op-rail-sub">Homeroom</p>
            <p className="text-[14px] font-bold truncate mt-0.5" style={{ color: section.classTeacher ? "var(--gold-800)" : "var(--gold-700)" }}>
              {section.classTeacher?.fullName ?? "No class teacher"}
            </p>
            <p className="text-[10.5px] text-muted-foreground truncate mt-0.5">
              {section.classTeacher ? "Unlocks their My Section desk" : "Tap to assign — unlocks their My Section desk"}
            </p>
          </div>
          <span className="relative shrink-0" aria-hidden>
            {section.classTeacher ? (
              <InitialsAvatar name={section.classTeacher.fullName} size={44} />
            ) : (
              <span className="grid h-11 w-11 place-items-center rounded-full" style={{ background: "color-mix(in srgb, #f59e0b 15%, transparent)" }}>
                <UserRound className="h-5 w-5" style={{ color: "var(--gold-700)" }} strokeWidth={2} />
              </span>
            )}
            <span className="absolute -bottom-1 -right-1 grid h-[22px] w-[22px] place-items-center rounded-full border-2" style={{ background: "var(--acc)", borderColor: "var(--card)", color: "#fff" }}>
              <PenSquare className="h-[11px] w-[11px]" strokeWidth={2.5} />
            </span>
          </span>
        </div>
      </motion.button>

      {/* ---- subject assignments — live wiring ---- */}
      <motion.section
        initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
        className="op-card mt-4 overflow-hidden op-rise-2"
        aria-label={`${section.label} subject assignments`}
      >
        <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-2.5">
          <div>
            <p className="op-rail-sub">Subjects</p>
            <p className="op-num text-[10.5px] text-muted-foreground mt-0.5">
              {section.subjects.length} assigned{unassigned > 0 ? ` · ${unassigned} open` : ""}
            </p>
          </div>
          <button onClick={onAdd} disabled={busy} className="op-btn h-11 px-4 gap-1.5 text-[12px]">
            <Plus className="h-4 w-4" strokeWidth={2.25} /> Add subject
          </button>
        </header>

        {section.subjects.length === 0 ? (
          <div className="px-3 pb-4">
            <EmptyState
              icon={Plus}
              title="No subjects here yet"
              hint="Wire a teacher to a subject and the class starts breathing."
              action={
                <button onClick={onAdd} className="op-btn px-4 py-2 text-[13px]">
                  <Plus className="h-4 w-4" strokeWidth={1.75} /> Add subject
                </button>
              }
            />
          </div>
        ) : (
          <ul className="p-2.5">
            {section.subjects.map((row) => {
              const key = `${section.id}:${row.id}`;
              const isOpen = expandedKey === key;
              const periods = PERIODS_PER_WEEK[section.id]?.[row.subject.id] ?? null;
              return (
                <li key={row.id} className="rounded-2xl">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => onToggle(key)}
                      aria-expanded={isOpen}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-3 text-left op-press"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: `color-mix(in srgb, ${row.subject.color} 14%, transparent)`, color: row.subject.color }}>
                        <SubjectIcon icon={row.subject.icon} className="h-4 w-4" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-semibold truncate">{row.subject.name}</p>
                        <p className="text-[10.5px] truncate" style={row.teacher ? { color: "var(--muted-foreground)" } : { color: ink("#f43f5e", 82), fontWeight: 600 }}>
                          {row.teacher ? row.teacher.fullName : "Unassigned"}{periods !== null && <> · {periods} periods/wk</>}
                        </p>
                      </div>
                      <ChevronDown
                        className={cn("h-4 w-4 shrink-0 transition-transform duration-300", isOpen && "rotate-180")}
                        strokeWidth={1.75}
                        style={{ color: "var(--muted-foreground)" }}
                        aria-hidden
                      />
                    </button>
                    <button
                      onClick={() => onReassign(row.id)}
                      disabled={busy}
                      aria-label={`${row.teacher ? "Change" : "Assign"} the ${row.subject.name} teacher of ${section.label}`}
                      title={`${row.teacher ? "Change" : "Assign"} teacher`}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full op-press"
                      style={{ background: "var(--surface-flat)", color: "var(--muted-foreground)" }}
                    >
                      <PenSquare className="h-4 w-4" strokeWidth={2} />
                    </button>
                  </div>

                  {/* connection summary + live-edit actions */}
                  {isOpen && (
                    <div className="mx-2 mb-2.5 rounded-2xl border border-dashed p-4" style={{ borderColor: `color-mix(in srgb, ${row.subject.color} 45%, transparent)`, background: `color-mix(in srgb, ${row.subject.color} 5%, transparent)` }}>
                      <p className="text-[10px] font-bold tracking-[0.14em] uppercase flex items-center gap-1.5" style={{ color: row.subject.color }}>
                        <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} /> Connection summary
                      </p>
                      <p className="text-[13px] mt-2 leading-relaxed">
                        {row.teacher ? (
                          <>
                            <span className="font-semibold">{row.teacher.fullName}</span> teaches{" "}
                            <span className="font-semibold" style={{ color: row.subject.color }}>{row.subject.name}</span> to{" "}
                            <span className="font-semibold">{section.label}</span>
                            {periods !== null && <> · <span className="font-semibold op-num">{periods} periods/week</span></>}
                            {" · results auto-distribute to "}
                            <span className="font-semibold op-num">{section.students} students</span>
                          </>
                        ) : (
                          <>
                            <span className="font-semibold" style={{ color: row.subject.color }}>{row.subject.name}</span> has no teacher assigned yet
                            {" · "}<span className="font-semibold op-num">{section.students} students</span> are waiting on this subject
                          </>
                        )}
                      </p>
                      <div className="mt-3 flex items-center gap-2.5 flex-wrap text-[10.5px]">
                        <span className="flex items-center gap-1.5 rounded-full px-2.5 py-1" style={{ background: `color-mix(in srgb, ${row.subject.color} 12%, transparent)`, color: row.subject.color }}>
                          <SubjectIcon icon={row.subject.icon} className="h-3 w-3" /> {row.subject.name}
                        </span>
                        <span aria-hidden>→</span>
                        <span className="flex items-center gap-1.5 rounded-full px-2.5 py-1" style={{ background: "var(--surface-flat)" }}>
                          <MapPin className="h-3 w-3" strokeWidth={1.75} /> {section.label} · Room {section.room}
                        </span>
                        <span aria-hidden>→</span>
                        <span className="flex items-center gap-1.5 rounded-full px-2.5 py-1" style={{ background: "var(--surface-flat)" }}>
                          <Users className="h-3 w-3" strokeWidth={1.75} /> {section.students} students
                        </span>
                      </div>
                      <div className="mt-3.5 flex items-center gap-2.5">
                        <button
                          onClick={() => onReassign(row.id)}
                          disabled={busy}
                          className="op-btn op-btn-soft h-11 flex-1 text-[12px]"
                          style={subjectVars(row.subject.color)}
                        >
                          <PenSquare className="h-3.5 w-3.5" strokeWidth={2} /> {row.teacher ? "Change teacher" : "Assign teacher"}
                        </button>
                        <button
                          onClick={() => onRemove(row.id)}
                          disabled={busy}
                          className="op-btn op-btn-soft h-11 flex-1 text-[12px]"
                          style={CORAL_VARS}
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={2} /> Remove
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <footer className="px-5 py-3.5 flex items-center gap-2 text-[11px] text-muted-foreground">
          <Info className="h-3.5 w-3.5" strokeWidth={1.75} />
          Changes are audited and take effect immediately
        </footer>
      </motion.section>
    </div>
  );
}

/* ================================================================== */
/* PORTALED PICKER SHEETS                                              */
/* The shell's animated <main> keeps a transform after screen-enter,   */
/* making it the containing block for fixed children — in-tree sheets  */
/* hang ~33px below the viewport. Rendering into document.body         */
/* restores true viewport anchoring (worklog 4-c).                     */
/* ================================================================== */
function SheetShell({
  onClose, label, accentStyle, accentClass, header, children, footer,
}: {
  onClose: () => void;
  label: string;
  accentStyle?: CSSProperties;
  accentClass?: string;
  header: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const reduce = useReducedMotion();
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className={cn("fixed inset-0 z-50 flex items-end justify-center", accentClass)}>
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
        aria-label={label}
        className="op-sheet relative z-10 mx-auto flex w-full max-w-xl flex-col"
        style={{ maxHeight: "86dvh", ...accentStyle }}
        initial={reduce ? false : { y: 180 }}
        animate={{ y: 0 }}
        transition={{ type: "spring", stiffness: 400, damping: 38 }}
      >
        {/* solid header — never scrolls */}
        <div className="shrink-0" style={{ background: "var(--card)", borderBottom: "1px solid var(--op-edge)", borderRadius: "1.75rem 1.75rem 0 0" }}>
          {header}
        </div>
        {/* the one scrolling body */}
        <div className="scroll-slim min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        {footer ? (
          <div className="shrink-0" style={{ background: "var(--card)", borderTop: "1px solid var(--op-edge)" }}>
            {footer}
          </div>
        ) : null}
      </motion.div>
    </div>,
    document.body,
  );
}

function SheetHeader({
  onClose, icon, title, sub, trailing,
}: { onClose: () => void; icon: ReactNode; title: string; sub: string; trailing?: ReactNode }) {
  return (
    <div className="flex items-center gap-3.5 px-5 py-4">
      <span className="op-gem-sm shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="font-bricolage text-[15px] font-bold truncate">{title}</p>
        <p className="text-[11px] text-muted-foreground truncate mt-0.5">{sub}</p>
      </div>
      {trailing}
      <button
        onClick={onClose}
        aria-label="Close"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full op-press"
        style={{ background: "var(--surface-flat)", color: "var(--muted-foreground)" }}
      >
        <X className="h-[18px] w-[18px]" strokeWidth={2.25} />
      </button>
    </div>
  );
}

/* ============ teacher picker — search + large rows + confirm ============ */
function TeacherSheet({
  onClose, label, icon, title, sub, accentClass, accentStyle, step, onBack,
  teachers, loading, error, onRetry, selectedId, onSelect, confirmLabel, onConfirm, busy,
  allowClear, onClear,
}: {
  onClose: () => void;
  label: string;
  icon: ReactNode;
  title: string;
  sub: string;
  accentClass?: string;
  accentStyle?: CSSProperties;
  step?: 2;
  onBack?: () => void;
  teachers: TeacherCard[];
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  confirmLabel: string;
  onConfirm: () => void;
  busy: boolean;
  allowClear?: boolean;
  onClear?: () => void;
}) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return teachers;
    return teachers.filter(
      (t) => t.fullName.toLowerCase().includes(needle) || t.subjectTaught.toLowerCase().includes(needle),
    );
  }, [teachers, q]);

  return (
    <SheetShell
      onClose={onClose}
      label={label}
      accentClass={accentClass}
      accentStyle={accentStyle}
      header={
        <>
          <SheetHeader
            onClose={onClose}
            icon={icon}
            title={title}
            sub={sub}
            trailing={
              step === 2 && onBack ? (
                <button onClick={onBack} className="op-chip py-1.5 px-3 text-[10px] shrink-0" aria-label="Back to subject choice">
                  ‹ Subject
                </button>
              ) : undefined
            }
          />
          <div className="relative px-5 pb-3.5">
            <Search className="absolute left-[34px] top-1/2 -translate-y-1/2 h-[17px] w-[17px]" strokeWidth={2} style={{ color: "var(--acc-deep)" }} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search teachers…"
              aria-label="Search teachers"
              className="op-input h-12 pl-11 rounded-full text-[14px]"
            />
          </div>
        </>
      }
      footer={
        <div className="flex items-center gap-2.5 px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {allowClear && onClear && (
            <button onClick={onClear} disabled={busy} className="op-btn op-btn-soft h-12 px-5 text-[12.5px]" style={CORAL_VARS}>
              <Trash2 className="h-4 w-4" strokeWidth={2} /> Clear
            </button>
          )}
          <button
            onClick={onConfirm}
            disabled={!selectedId || busy}
            className="op-btn h-12 flex-1 text-[13.5px] disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.5} /> : <Check className="h-4 w-4" strokeWidth={2.5} />}
            {confirmLabel}
          </button>
        </div>
      }
    >
      {error ? (
        <div className="p-4"><ErrorState message={error.message} onRetry={onRetry} /></div>
      ) : loading ? (
        <div className="space-y-2 p-4" aria-busy="true" aria-label="Loading teachers">
          {[...Array(5)].map((_, i) => <SkeletonBlock key={i} className="h-[70px] rounded-2xl" />)}
        </div>
      ) : filtered.length === 0 ? (
        <p className="px-6 py-10 text-center text-[12.5px] text-muted-foreground">No teacher matches “{q.trim()}”.</p>
      ) : (
        <ul className="p-3 pb-4">
          {filtered.map((t) => {
            const selected = t.id === selectedId;
            return (
              <li key={t.id}>
                <button
                  onClick={() => onSelect(t.id)}
                  aria-pressed={selected}
                  className={cn("flex w-full items-center gap-3.5 rounded-2xl p-2.5 text-left", selected ? "" : "op-press")}
                  style={selected ? { background: "var(--acc-soft)" } : undefined}
                >
                  <InitialsAvatar name={t.fullName} color={t.avatarColor} size={54} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold truncate">{t.fullName}</p>
                    <p className="text-[11.5px] text-muted-foreground truncate mt-0.5">
                      {t.subjectTaught} · {t.assignments.length} class{t.assignments.length === 1 ? "" : "es"}
                    </p>
                    {t.classTeacherOf.length > 0 && (
                      <p className="mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold" style={{ background: "var(--acc-soft)", color: "var(--acc-deep)" }}>
                        <BookUser className="h-3 w-3" strokeWidth={2.25} /> Homeroom {t.classTeacherOf[0]}
                      </p>
                    )}
                  </div>
                  {selected ? (
                    <span className="op-gem-sm shrink-0">
                      <Check className="h-4 w-4" strokeWidth={2.75} />
                    </span>
                  ) : (
                    <span className="shrink-0 text-muted-foreground text-[18px] font-bold" aria-hidden>›</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </SheetShell>
  );
}

/* ============ subject picker — large colored chips ============ */
function SubjectSheet({
  onClose, section, subjects, onPick,
}: {
  onClose: () => void;
  section: SectionData;
  subjects: SubjectRef[];
  onPick: (subjectId: string) => void;
}) {
  const assigned = useMemo(() => new Set(section.subjects.map((r) => r.subject.id)), [section]);
  const available = subjects.filter((s) => !assigned.has(s.id));

  return (
    <SheetShell
      onClose={onClose}
      label={`Subject picker — ${section.label}`}
      accentClass="op-acc-green"
      header={
        <SheetHeader
          onClose={onClose}
          icon={<Plus className="h-[17px] w-[17px]" strokeWidth={2.25} />}
          title="Add subject"
          sub={`${section.label} · pick the subject`}
        />
      }
    >
      {available.length === 0 ? (
        <div className="p-4">
          <EmptyState icon={Plus} title="Every subject already runs here" hint="This class covers the full catalogue for its stream." />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 p-4">
          {available.map((s) => {
            const periods = PERIODS_PER_WEEK[section.id]?.[s.id] ?? null;
            return (
              <button
                key={s.id}
                onClick={() => onPick(s.id)}
                className="op-press flex min-h-[72px] items-center gap-3 rounded-2xl border p-3 text-left"
                style={{
                  background: `color-mix(in srgb, ${s.color} 10%, transparent)`,
                  borderColor: `color-mix(in srgb, ${s.color} 36%, transparent)`,
                }}
                aria-label={`Pick ${s.name}`}
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${s.color} 16%, transparent)`, color: s.color }}>
                  <SubjectIcon icon={s.icon} className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-bold leading-tight truncate" style={{ color: ink(s.color, 82) }}>{s.name}</span>
                  <span className="block text-[10px] text-muted-foreground mt-1">{periods !== null ? `${periods} periods/wk` : "new here"}</span>
                </span>
              </button>
            );
          })}
          <p className="col-span-2 text-center text-[10.5px] text-muted-foreground pt-1 pb-2">Next: pick the teacher</p>
        </div>
      )}
    </SheetShell>
  );
}

/* ============ remove-assignment confirm — small sheet ============ */
function RemoveSheet({
  onClose, section, row, busy, onConfirm,
}: {
  onClose: () => void;
  section: SectionData;
  row: { id: string; subject: SubjectRef; teacher: TeacherRef | null };
  busy: boolean;
  onConfirm: () => void;
}) {
  return (
    <SheetShell
      onClose={onClose}
      label={`Remove ${row.subject.name} from ${section.label}`}
      accentStyle={CORAL_VARS}
      header={
        <SheetHeader
          onClose={onClose}
          icon={<Trash2 className="h-[17px] w-[17px]" strokeWidth={2.25} />}
          title="Remove subject"
          sub={`${row.subject.name} · ${section.label}`}
        />
      }
      footer={
        <div className="flex items-center gap-2.5 px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <button onClick={onClose} disabled={busy} className="op-btn op-btn-soft h-12 flex-1 text-[13px]">
            Keep it
          </button>
          <button onClick={onConfirm} disabled={busy} className="op-btn h-12 flex-1 text-[13px]">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.5} /> : <Trash2 className="h-4 w-4" strokeWidth={2.25} />} Remove
          </button>
        </div>
      }
    >
      <div className="px-5 py-4">
        <p className="text-[13px] leading-relaxed">
          <span className="font-semibold" style={{ color: row.subject.color }}>{row.subject.name}</span>
          {row.teacher ? <> · taught by <span className="font-semibold">{row.teacher.fullName}</span></> : <> · no teacher yet</>} disappears from{" "}
          <span className="font-semibold">{section.label}</span>.
        </p>
        <p className="text-[11px] text-muted-foreground mt-2 leading-relaxed">
          Removal is blocked once marks or timetable slots exist for it.
        </p>
        {row.teacher && (
          <div className="mt-4 flex items-center gap-3 rounded-2xl px-3.5 py-3" style={{ background: "var(--surface-flat)" }}>
            <InitialsAvatar name={row.teacher.fullName} size={40} />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold truncate">{row.teacher.fullName}</p>
              <p className="text-[10.5px] text-muted-foreground">{row.teacher.subjectTaught} · loses this class</p>
            </div>
          </div>
        )}
      </div>
    </SheetShell>
  );
}

/* ============ skeleton ============ */
function GardenSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Opening the class garden">
      <SkeletonBlock className="h-44 rounded-[1.5rem]" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-36 rounded-[1.5rem]" />)}
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-28 rounded-[1.5rem]" />)}
      </div>
    </div>
  );
}
