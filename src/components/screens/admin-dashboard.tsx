"use client";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  Users, GraduationCap, CalendarCheck, ArrowRight, Megaphone,
  Search, PartyPopper, MapPin, ShieldAlert, CheckCircle2, ScrollText, Bell,
  TrendingUp, Loader2, BookOpen, Church, Trophy, AlertTriangle, UserPlus, Activity,
  Landmark, ArrowUpDown, type LucideIcon,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { Ring, SkeletonBlock, ErrorState, EmptyState, InitialsAvatar, CrestMark } from "@/components/school/atoms";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

/* ---------------- types ---------------- */
type DashData = {
  stats: {
    totalStudents: number; totalTeachers: number; reviewCount: number; draftCount: number;
    pendingRequests: number; publishedThisWeek: number; attendanceRate: number;
  };
  sections: { id: string; label: string; stream: string; students: number }[];
  byGrade: { gradeId: string; _count: number }[];
  pubTrend: { week: string; count: number }[];
  upcomingEvents: { id: string; title: string; startDate: string; location: string; category: string }[];
  recentAudit: { id: string; action: string; entityType: string; entityId: string; detail: string; createdAt: string; user: { displayName: string } | null }[];
};

const GRADES = ["9", "10", "11", "12"];
const SECTIONS = ["9A", "9B", "10A", "10B", "11A", "11B", "11C", "11D", "11E", "12A", "12B"];

const CATEGORY_META: Record<string, { icon: LucideIcon; color: string; label: string }> = {
  ACADEMIC: { icon: BookOpen, color: "#8b5cf6", label: "Academic" },
  FAITH: { icon: Church, color: "#f59e0b", label: "Faith" },
  SPORT: { icon: Trophy, color: "#10b981", label: "Sport" },
  DISCIPLINE: { icon: ShieldAlert, color: "#e11d48", label: "Discipline" },
  GENERAL: { icon: Megaphone, color: "#14b8a6", label: "General" },
};

const AUDIT_META: Record<string, { color: string; label: string }> = {
  RESULT_PUBLISH: { color: "var(--success)", label: "Result published" },
  RESULT_ENTER: { color: "#8b5cf6", label: "Marks entered" },
  ASSESSMENT_CREATE: { color: "#ec4899", label: "Assessment created" },
  ATTENDANCE_EDIT: { color: "var(--warning)", label: "Attendance" },
  ROLL_NUMBER_CHANGE: { color: "#a855f7", label: "Roll number" },
  STUDENT_EDIT: { color: "#14b8a6", label: "Student record" },
  GRADE_ADVANCEMENT: { color: "var(--success)", label: "Grade advancement" },
  ANNOUNCEMENT_PUBLISH: { color: "#f59e0b", label: "Announcement" },
  TEACHER_ASSIGN: { color: "#14b8a6", label: "Teacher assigned" },
  REQUEST_UPDATE: { color: "var(--warning)", label: "Request updated" },
  EVENT_CREATE: { color: "#f59e0b", label: "Event created" },
  NEWS_PUBLISH: { color: "#f59e0b", label: "News published" },
  GALLERY_ALBUM_CREATE: { color: "#f59e0b", label: "Gallery album" },
};

function timeAgo(iso: string): string {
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

function greetingFor(d: Date): string {
  const h = d.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/* ================================================================== */
/* OPALINE DIRECTOR CONSOLE — violet accent world.                     */
/* Diagonal-cut mesh hero with huge pulse numerals → three            */
/* command tiles → snap rail. Numbers are the content.                */
/* ================================================================== */
export function AdminDashboard() {
  const nav = useNav();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const { data, isLoading, error, refetch } = useQuery<DashData>({
    queryKey: ["admin-dashboard"],
    queryFn: () => api<DashData>("/api/admin/dashboard"),
  });
  const { data: boot } = useQuery<{ user: { displayName: string } }>({
    queryKey: ["bootstrap"],
    queryFn: () => api<{ user: { displayName: string } }>("/api/bootstrap"),
  });

  const adminName = useMemo(() => {
    const full = (boot?.user?.displayName ?? "").replace(", CMS", "").trim();
    const parts = full.split(" ");
    return parts.length > 1 ? `${parts[0]} ${parts[1]}` : full || "Admin";
  }, [boot]);

  const [composerOpen, setComposerOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");

  const byGradeSorted = useMemo(
    () => (data?.byGrade ?? []).slice().sort((a, b) => Number(a.gradeId) - Number(b.gradeId)),
    [data],
  );
  const gradeMax = Math.max(1, ...byGradeSorted.map((g) => g._count));
  const pubMax = Math.max(1, ...(data?.pubTrend ?? []).map((w) => w.count));

  if (isLoading) return <DashboardSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  const s = data.stats;
  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const openToday = s.reviewCount + s.pendingRequests;

  /* the pulse — the three biggest numbers, one tap each */
  const pulse: {
    icon: LucideIcon; label: string; value: string; unit?: string;
    ring?: boolean; onClick: () => void;
  }[] = [
    {
      icon: CalendarCheck, label: "Attendance", value: String(Math.round(s.attendanceRate)), unit: "%",
      ring: String(Math.round(s.attendanceRate)).length <= 2, onClick: () => nav.navigate("admin-analytics"),
    },
    {
      icon: Users, label: "Enrolled", value: String(s.totalStudents),
      onClick: () => nav.navigate("admin-students"),
    },
    {
      icon: Bell, label: "Open", value: String(openToday),
      onClick: () => nav.navigate("admin-results"),
    },
  ];

  /* the three most-used destinations — big tappable tiles */
  const quickTiles: { icon: LucideIcon; label: string; onClick: () => void }[] = [
    { icon: Users, label: "Students", onClick: () => nav.navigate("admin-students") },
    { icon: CheckCircle2, label: "Results", onClick: () => nav.navigate("admin-results") },
    { icon: Activity, label: "Pulse", onClick: () => nav.navigate("admin-analytics") },
  ];

  /* command rail — every secondary KPI & shortcut as snap cards */
  const railCards: { icon: LucideIcon; label: string; value?: string; color: string; onClick: () => void }[] = [
    { icon: CheckCircle2, label: "In review", value: String(s.reviewCount), color: "var(--warning)", onClick: () => nav.navigate("admin-results") },
    { icon: Bell, label: "Requests", value: String(s.pendingRequests), color: "#ec4899", onClick: () => nav.navigate("admin-results") },
    { icon: BookOpen, label: "Drafts", value: String(s.draftCount), color: "var(--muted-foreground)", onClick: () => nav.navigate("admin-results") },
    { icon: TrendingUp, label: "Published", value: String(s.publishedThisWeek), color: "var(--success)", onClick: () => nav.navigate("admin-results") },
    { icon: Megaphone, label: "Announce", color: "var(--acc)", onClick: () => setComposerOpen(true) },
    { icon: UserPlus, label: "Enroll", color: "var(--acc)", onClick: () => nav.navigate("admin-intake") },
    { icon: GraduationCap, label: "Teachers", value: String(s.totalTeachers), color: "var(--acc)", onClick: () => nav.navigate("admin-teachers") },
    { icon: Landmark, label: "Classes", value: String(data.sections.length), color: "var(--acc)", onClick: () => nav.navigate("admin-sections") },
    { icon: ArrowUpDown, label: "Timetable", color: "var(--acc)", onClick: () => nav.navigate("admin-timetable") },
    { icon: ScrollText, label: "Audit", color: "var(--acc)", onClick: () => nav.navigate("admin-audit") },
    { icon: PartyPopper, label: "Events", value: String(data.upcomingEvents.length), color: "var(--acc)", onClick: () => nav.navigate("feed") },
  ];

  return (
    <div className="op-acc-violet pb-6">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 pt-6 space-y-5">

        {/* ============ hero — the school pulse, diagonal-cut bevel banner ============ */}
        <motion.header
          initial={reduceMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 30 }}
          className="op-bevel op-hero-cut relative overflow-hidden"
          aria-label="School pulse"
        >
          <div className="op-mesh absolute inset-0" aria-hidden />
          <div className="relative z-[1] p-5 pb-10 sm:p-6 sm:pb-10">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <CrestMark size={30} />
                <div className="min-w-0">
                  <p className="op-rail-sub truncate">Director · {dateLabel}</p>
                  <h1 className="font-bricolage font-extrabold leading-tight mt-0.5 text-[clamp(1.15rem,4vw,1.5rem)]">
                    {greetingFor(now)}, <span className="dim-holo" style={{ "--acc": "#7c3aed", "--acc-2": "#ddd6fe" } as React.CSSProperties}>{adminName}</span>
                  </h1>
                </div>
              </div>
              <span className="op-chip op-chip-on shrink-0 gap-1.5 py-1.5 px-3 text-[10px]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white/90" aria-hidden />
                LIVE
              </span>
            </div>

            {/* the pulse — huge numerals, numbers are the content */}
            <div className="mt-5 grid grid-cols-3 gap-2.5">
              {pulse.map((p) => (
                <button
                  key={p.label}
                  onClick={p.onClick}
                  className="op-press text-left"
                  aria-label={`${p.label}: ${p.value}${p.unit ?? ""}`}
                >
                  <div className="flex items-center gap-2">
                    <p className="op-num font-extrabold leading-none" style={{ fontSize: 36 }}>
                      {p.value}
                      {p.unit && <span className="text-[16px]">{p.unit}</span>}
                    </p>
                    {p.ring && <Ring value={s.attendanceRate} size={32} stroke={4} color="var(--acc)" />}
                  </div>
                  <p className="op-rail-sub mt-1.5 flex items-center gap-1">
                    <p.icon className="h-3 w-3" strokeWidth={2} aria-hidden />
                    {p.label}
                  </p>
                </button>
              ))}
            </div>

            {/* find a student — one line, right inside the console */}
            <form
              className="mt-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (findQuery.trim()) nav.navigate("admin-students", { q: findQuery.trim() });
              }}
            >
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px]" strokeWidth={2} style={{ color: "var(--acc-deep)" }} />
                <Input
                  value={findQuery}
                  onChange={(e) => setFindQuery(e.target.value)}
                  placeholder="Find a student"
                  aria-label="Find a student"
                  className="op-input h-12 pl-11 rounded-full! text-[14px]"
                />
              </div>
            </form>
          </div>
        </motion.header>

        {/* ============ quick actions — the 3 most-used destinations ============ */}
        <section aria-label="Quick actions" className="grid grid-cols-3 gap-3.5">
          {quickTiles.map((t, i) => (
            <motion.button
              key={t.label}
              initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: 0.07 * i + 0.08, type: "spring", stiffness: 380, damping: 26 }}
              onClick={t.onClick}
              className="flex flex-col items-center gap-2.5"
              aria-label={t.label}
            >
              <span className="op-tile op-press-flat h-[86px] w-full">
                <t.icon className="h-8 w-8" strokeWidth={2} aria-hidden />
              </span>
              <span className="text-[11.5px] font-bold tracking-wide">{t.label}</span>
            </motion.button>
          ))}
        </section>

        {/* ============ command rail — secondary KPIs & shortcuts, snap cards ============ */}
        <section aria-label="Command rail" className="op-rise op-rise-2">
          <div className="op-rail px-1 mb-2.5">
            <p className="op-rail-sub">Command rail</p>
            <TrendingUp className="h-3.5 w-3.5" style={{ color: "var(--acc-deep)" }} aria-hidden />
          </div>
          <div className="op-rail-x -mx-1 px-1">
            {railCards.map((t, i) => (
              <div key={t.label} className={`op-rise op-rise-${(i % 4) + 1} w-[124px]`}>
                <button
                  onClick={t.onClick}
                  className="op-bevel op-press flex w-full min-h-[112px] flex-col items-start justify-between gap-2.5 p-3.5 text-left"
                  style={{ "--acc": t.color } as React.CSSProperties}
                  aria-label={t.value ? `${t.label}: ${t.value}` : t.label}
                >
                  <span
                    className="op-gem-sm"
                    style={{ "--acc": t.color, "--acc-deep": `color-mix(in srgb, ${t.color} 72%, #000)` } as React.CSSProperties}
                  >
                    <t.icon className="h-4 w-4" strokeWidth={2} />
                  </span>
                  {t.value !== undefined && (
                    <p className="op-num font-extrabold leading-none" style={{ fontSize: 26, color: t.color }}>{t.value}</p>
                  )}
                  <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">{t.label}</p>
                </button>
              </div>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 op-rise op-rise-3">
          {/* ============ left column ============ */}
          <div className="lg:col-span-2 space-y-5">
            {/* charts — bevel frames: enrolment by grade + publications per week */}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="op-rise op-rise-1">
              <section className="op-card op-card-e2 dim-tilt relative p-4" aria-label="Enrolment by grade">
                <div className="op-rail mb-3.5">
                  <p className="op-rail-sub">By grade</p>
                  <Users className="h-3.5 w-3.5" strokeWidth={2} style={{ color: "var(--acc-deep)" }} aria-hidden />
                </div>
                <div className="mt-1 flex items-end justify-between gap-2 h-[112px]">
                  {byGradeSorted.map((g, i) => (
                    <div key={g.gradeId} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                      <span className="op-num text-[13px] font-bold leading-none">{g._count}</span>
                      <div
                        className="w-full max-w-[52px] rounded-t-xl"
                        style={{
                          height: `${Math.max(6, (g._count / gradeMax) * 78)}px`,
                          background: `color-mix(in srgb, var(--acc) ${90 - i * 22}%, var(--card))`,
                        }}
                        title={`Grade ${g.gradeId}: ${g._count} students`}
                      />
                      <span className="op-num text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Gr {g.gradeId}</span>
                    </div>
                  ))}
                </div>
              </section>
              </div>
              <div className="op-rise op-rise-2">
              <section className="op-card op-card-e2 dim-tilt relative p-4" aria-label="Publications per week">
                <div className="op-rail mb-3.5">
                  <p className="op-rail-sub">Publications / week</p>
                  <TrendingUp className="h-3.5 w-3.5" strokeWidth={2} style={{ color: "var(--acc-deep)" }} aria-hidden />
                </div>
                <div className="mt-1 flex items-end justify-between gap-2 h-[112px]">
                  {data.pubTrend.map((w, i) => {
                    const isLast = i === data.pubTrend.length - 1;
                    return (
                      <div key={w.week} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                        <span className="op-num text-[13px] font-bold leading-none">{w.count}</span>
                        <div
                          className="w-full max-w-[40px] rounded-t-xl"
                          style={{
                            height: `${Math.max(4, (w.count / pubMax) * 78)}px`,
                            background: isLast ? "var(--acc)" : "color-mix(in srgb, var(--acc) 26%, var(--card))",
                          }}
                          title={`Week ${w.week}: ${w.count} published`}
                        />
                        <span className="op-num text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{w.week.replace("W-", "w")}</span>
                      </div>
                    );
                  })}
                </div>
                <p className="op-num text-[11px] font-semibold text-muted-foreground mt-2">{s.publishedThisWeek} · last 7 days</p>
              </section>
              </div>
            </div>

            {/* live activity — violet timeline */}
            <section className="op-card overflow-hidden op-rise op-rise-3" aria-label="Recent audit trail">
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-3">
                <div>
                  <p className="op-rail-sub flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full animate-pulse" style={{ background: "var(--acc)" }} aria-hidden />
                    Live activity
                  </p>
                  <h2 className="font-bricolage font-bold text-[17px] mt-1">The school, moving</h2>
                </div>
                <button
                  onClick={() => nav.navigate("admin-audit")}
                  className="op-chip py-1.5 px-3 text-[10px]"
                >
                  Full log <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {data.recentAudit.length === 0 ? (
                <EmptyState icon={ScrollText} title="No activity yet" hint="Staff activity lands here." />
              ) : (
                <ol className="relative px-5 pb-5">
                  {/* the timeline rail */}
                  <span className="absolute left-[34px] top-1 bottom-5 w-[3px] rounded-full" style={{ background: "color-mix(in srgb, var(--acc) 30%, transparent)" }} aria-hidden />
                  {data.recentAudit.slice(0, 8).map((a) => {
                    const meta = AUDIT_META[a.action] ?? { color: "var(--muted-foreground)", label: a.action };
                    return (
                      <li key={a.id} className="relative flex items-center gap-3.5 py-2">
                        <span className="relative z-[1] flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-card" style={{ boxShadow: `inset 0 0 0 2.5px ${meta.color}` }} aria-hidden>
                          <InitialsAvatar name={a.user?.displayName ?? "System"} size={26} color={meta.color} />
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-[12.5px] font-semibold truncate flex items-center gap-1.5">
                            <span className="truncate">{a.user?.displayName ?? "System"}</span>
                            <span className="op-chip shrink-0 py-0.5 px-2 text-[8.5px]" style={{ color: meta.color }}>
                              {meta.label}
                            </span>
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">{a.detail}</p>
                        </div>
                        <span className="op-num text-[10px] font-semibold shrink-0" style={{ color: "var(--acc-deep)" }} title={new Date(a.createdAt).toLocaleString()}>{timeAgo(a.createdAt)}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </div>

          {/* ============ right column ============ */}
          <div className="space-y-5">
            {/* sections strip */}
            <section className="op-card overflow-hidden op-rise op-rise-3" aria-label="Sections at a glance">
              <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2.5">
                <p className="op-rail-sub">Sections — {data.sections.length} classes</p>
                <button
                  onClick={() => nav.navigate("admin-sections")}
                  className="text-[10px] font-bold uppercase tracking-[0.12em]"
                  style={{ color: "var(--acc-deep)" }}
                >
                  Workspaces <ArrowRight className="inline h-3 w-3" />
                </button>
              </div>
              <div className="flex gap-2 overflow-x-auto scroll-x-hidden px-5 pb-5 pt-1">
                {data.sections.map((sec) => (
                  <button
                    key={sec.id}
                    onClick={() => nav.navigate("admin-sections")}
                    className="op-chip op-press shrink-0 flex-col gap-0! py-2.5 px-3.5 text-center"
                    aria-label={`Open ${sec.label} workspace`}
                  >
                    <p className="font-bricolage font-extrabold text-[13px]" style={{ color: "var(--acc-deep)" }}>{sec.label}</p>
                    <p className="op-num text-[17px] font-bold leading-none mt-0.5">{sec.students}</p>
                    <p className="op-num text-[8px] uppercase tracking-[0.16em] mt-1 text-muted-foreground">{sec.stream === "NATURAL" ? "NS" : "SS"}</p>
                  </button>
                ))}
              </div>
            </section>

            {/* upcoming events */}
            <section className="op-card p-4 op-rise op-rise-4" aria-label="Upcoming events">
              <div className="flex items-center justify-between mb-3">
                <p className="op-rail-sub">Upcoming</p>
                <button onClick={() => nav.navigate("feed")} className="op-chip p-2" aria-label="All events">
                  <PartyPopper className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
              {data.upcomingEvents.length === 0 ? (
                <p className="text-[12.5px] py-4 text-muted-foreground">No upcoming events.</p>
              ) : (
                <ul className="space-y-1.5">
                  {data.upcomingEvents.map((e) => {
                    const cat = CATEGORY_META[e.category] ?? CATEGORY_META.GENERAL;
                    return (
                      <li key={e.id}>
                        <button onClick={() => nav.navigate("feed")} className="w-full flex items-center gap-3 rounded-2xl p-2 text-left op-press">
                          <div
                            className="shrink-0 w-11 h-11 rounded-[38%] grid place-items-center text-white"
                            style={{ background: `color-mix(in srgb, ${cat.color} 72%, #000)` }}
                            aria-hidden
                          >
                            <span className="op-num text-[15px] font-extrabold leading-none">{new Date(e.startDate).getDate()}</span>
                            <span className="text-[7.5px] font-bold uppercase tracking-[0.1em]">{new Date(e.startDate).toLocaleDateString("en-GB", { month: "short" })}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[12.5px] font-semibold truncate">{e.title}</p>
                            <p className="text-[10.5px] text-muted-foreground flex items-center gap-1 truncate"><MapPin className="h-3 w-3" /> {e.location}</p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>

      <AnnouncementComposer
        open={composerOpen}
        onOpenChange={setComposerOpen}
        onPublished={async () => {
          toast({ title: "Published — audience notified automatically" });
          await queryClient.invalidateQueries({ queryKey: ["announcements"] });
          refetch();
        }}
      />
    </div>
  );
}

/* ============ announcement composer dialog ============ */
function AnnouncementComposer({ open, onOpenChange, onPublished }: {
  open: boolean; onOpenChange: (v: boolean) => void; onPublished: () => void | Promise<void>;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("GENERAL");
  const [audience, setAudience] = useState("ALL");
  const [gradeId, setGradeId] = useState<string>("11");
  const [sectionId, setSectionId] = useState<string>("11A");
  const [pinned, setPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    if (!title.trim() || !body.trim()) {
      setFormError("A title and a body are both required before publishing.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await api("/api/admin/announcements", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          category,
          audience,
          ...(audience === "GRADE" ? { gradeId } : {}),
          ...(audience === "SECTION" ? { sectionId } : {}),
          pinned,
        }),
      });
      onOpenChange(false);
      setTitle(""); setBody(""); setPinned(false); setCategory("GENERAL"); setAudience("ALL");
      await onPublished();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not publish — try again.");
      toast({ title: "Publish failed", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setFormError(null); }}>
      <DialogContent className="sm:max-w-[520px] bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 font-bricolage">
            <span className="op-acc-violet op-gem-sm">
              <Megaphone className="h-4 w-4" strokeWidth={1.9} />
            </span>
            New announcement
          </DialogTitle>
          <DialogDescription>
            Publishes instantly — audience notified.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          <div className="space-y-1.5">
            <Label htmlFor="ann-title" className="text-[13px] font-semibold">Title</Label>
            <Input id="ann-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Semester 1 exam schedule" className="bg-card" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ann-body" className="text-[13px] font-semibold">Body</Label>
            <Textarea id="ann-body" value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="Write the notice… students and staff see this in their Notices feed." className="bg-card resize-none" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[13px] font-semibold">Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="bg-card"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(CATEGORY_META).map(([k, m]) => (
                    <SelectItem key={k} value={k}>
                      <span className="flex items-center gap-2"><m.icon className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: m.color }} /> {m.label}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[13px] font-semibold">Audience</Label>
              <Select value={audience} onValueChange={setAudience}>
                <SelectTrigger className="bg-card"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Whole school</SelectItem>
                  <SelectItem value="STAFF">Staff only</SelectItem>
                  <SelectItem value="GRADE">One grade</SelectItem>
                  <SelectItem value="SECTION">One section</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {audience === "GRADE" && (
            <div className="space-y-1.5">
              <Label className="text-[13px] font-semibold">Grade</Label>
              <Select value={gradeId} onValueChange={setGradeId}>
                <SelectTrigger className="bg-card"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {GRADES.map((g) => <SelectItem key={g} value={g}>Grade {g}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {audience === "SECTION" && (
            <div className="space-y-1.5">
              <Label className="text-[13px] font-semibold">Section</Label>
              <Select value={sectionId} onValueChange={setSectionId}>
                <SelectTrigger className="bg-card"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SECTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex items-center justify-between rounded-2xl border border-border px-3.5 py-2.5" style={{ background: "var(--surface-flat)" }}>
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4" strokeWidth={1.75} style={{ color: "var(--acc)" }} />
              <div>
                <p className="text-[13px] font-semibold">Pin to top</p>
                <p className="text-[10.5px] text-muted-foreground">Pinned stays first.</p>
              </div>
            </div>
            <Switch checked={pinned} onCheckedChange={setPinned} aria-label="Pin announcement" />
          </div>
          {formError && (
            <p className="text-[13px] flex items-start gap-2 rounded-2xl p-3" style={{ background: "var(--danger-soft)", color: "var(--danger)" }}>
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} /> {formError}
            </p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <button onClick={() => onOpenChange(false)} className="op-btn op-btn-soft px-5 py-2.5 text-[13px]">
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={submitting}
            className="op-btn px-5 py-2.5 text-[13px] disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> : <Megaphone className="h-4 w-4" strokeWidth={1.75} />}
            Publish
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============ skeleton ============ */
function DashboardSkeleton() {
  return (
    <div className="op-acc-violet mx-auto max-w-5xl px-4 sm:px-6 pt-6 pb-6 space-y-5">
      <SkeletonBlock className="h-56 rounded-[1.75rem]" />
      <div className="grid grid-cols-3 gap-3.5">
        {[...Array(3)].map((_, i) => <SkeletonBlock key={i} className="h-[116px] rounded-[1.75rem]" />)}
      </div>
      <div className="flex gap-3.5 overflow-hidden pb-1">
        {[...Array(6)].map((_, i) => <SkeletonBlock key={i} className="h-[112px] w-[124px] shrink-0 rounded-[1.5rem]" />)}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <SkeletonBlock className="h-48 rounded-[1.75rem]" />
            <SkeletonBlock className="h-48 rounded-[1.75rem]" />
          </div>
          <SkeletonBlock className="h-64 rounded-[1.5rem]" />
        </div>
        <div className="space-y-5">
          <SkeletonBlock className="h-40 rounded-[1.5rem]" />
          <SkeletonBlock className="h-56 rounded-[1.5rem]" />
        </div>
      </div>
    </div>
  );
}
