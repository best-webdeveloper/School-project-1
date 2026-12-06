"use client";
import { useState } from "react";
import { useTheme } from "next-themes";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  LayoutDashboard, Home, CalendarClock, BookOpen, IdCard, MessageSquare,
  Bell, Images, Newspaper, Megaphone, FileQuestion, Settings, Users,
  ClipboardCheck, PenSquare, ScrollText, LogOut, Moon, Sun, GraduationCap, Landmark,
  Flag, UserPlus, ChartSpline, Activity, BookUser, HeartHandshake, Menu, Grid3x3,
  Stamp, Network, KeyRound, ChevronRight, Sparkles as SparklesIcon, Trophy,
} from "lucide-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useNav, api, clearClientSessionToken, type Module, type NavParams } from "@/lib/store";
import type { SessionUser } from "@/lib/auth";
import { CrestMark, InitialsAvatar } from "@/components/school/atoms";
import { cn } from "@/lib/utils";
import { SCHOOL } from "@/lib/school";
import { Toaster } from "@/components/ui/toaster";
import { SpatialScreen } from "@/components/spatial/system";
import { useToast } from "@/hooks/use-toast";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";

/* screens */
import { StudentHome } from "@/components/screens/student-home";
import { AnnouncementsScreen } from "@/components/screens/announcements";
import { SettingsScreen } from "@/components/screens/settings";
import { PlaceholderScreen } from "@/components/screens/placeholder";
import { StudentTimetable } from "@/components/screens/student-timetable";
import { StudentSubjects } from "@/components/screens/student-subjects";
import { StudentAttendance } from "@/components/screens/student-attendance";
import { StudentRequests } from "@/components/screens/student-requests";
import { StudentReportCard } from "@/components/screens/student-report-card";
import { StudentProgress } from "@/components/screens/student-progress";
import { ChatScreen } from "@/components/screens/chat";
import { NotificationsScreen } from "@/components/screens/notifications";
import { GalleryScreen } from "@/components/screens/gallery";
import { NewsScreen } from "@/components/screens/feed";
import { TeacherHome } from "@/components/screens/teacher-home";
import { TeacherCockpit } from "@/components/screens/teacher-cockpit";
import { DirectorAi } from "@/components/screens/director-ai";
import { TeacherAi } from "@/components/screens/teacher-ai";
import { StudentTop50 } from "@/components/screens/student-top50";
import { GlobalSearch } from "@/components/app/global-search";
import { TeacherResults } from "@/components/screens/teacher-results";
import { TeacherAttendance } from "@/components/screens/teacher-attendance";
import { TeacherSubjects } from "@/components/screens/teacher-subjects";
import { TeacherRequests } from "@/components/screens/teacher-requests";
import { TeacherFamily } from "@/components/screens/teacher-family";
import { GuardianHome } from "@/components/screens/guardian-home";
import { GuardianChild } from "@/components/screens/guardian-child";
import { AdminDashboard } from "@/components/screens/admin-dashboard";
import { AdminStudents } from "@/components/screens/admin-students";
import { AdminStudentWorkspace } from "@/components/screens/admin-student";
import { AdminTeachers } from "@/components/screens/admin-teachers";
import { AdminTeacherWorkspace } from "@/components/screens/admin-teacher";
import { AdminSections } from "@/components/screens/admin-sections";
import { AdminResults } from "@/components/screens/admin-results";
import { AdminAudit } from "@/components/screens/admin-audit";
import { AdminPromotion } from "@/components/screens/admin-promotion";
import { AdminIntake } from "@/components/screens/admin-intake";
import { AdminAnalytics } from "@/components/screens/admin-analytics";
import { AdminTimetable } from "@/components/screens/admin-timetable";
import { AdminAttendance } from "@/components/screens/admin-attendance";
import { TimetablesScreen } from "@/components/screens/timetables";
import { TeacherSectionResults } from "@/components/screens/teacher-section-results";
import { TeacherFinish } from "@/components/screens/teacher-finish";
import { TeacherContact } from "@/components/screens/teacher-contact";
import { NewsCompose } from "@/components/screens/news-compose";
import { AdminTermProgress } from "@/components/screens/admin-term-progress";
import { PasswordGate } from "@/components/app/password-gate";
import { SchoolHub, ClassHub, ManageHub, InboxScreen, MeHub } from "@/components/app/hubs";

type Boot = { user: SessionUser; year?: { id: string; termLabel: string }; unreadNotifications: number; unreadChat: number; pendingQuestions: number; pendingRequests: number };

type NavIcon = React.ComponentType<{ className?: string; strokeWidth?: number; style?: React.CSSProperties }>;
type NavItem = { key: Module; label: string; icon: NavIcon; world: string };

/* ============================================================
   NAVIGATION — exactly four tabs per role, each tab carrying
   its own color world. Clean, bright, obvious.
   ============================================================ */
const STUDENT_NAV: NavItem[] = [
  { key: "home", label: "Home", icon: Home, world: "sunrise" },
  { key: "school-hub", label: "School", icon: Landmark, world: "teal" },
  { key: "inbox", label: "Chat", icon: MessageSquare, world: "emerald" },
  { key: "me-hub", label: "Me", icon: IdCard, world: "violet" },
];
const TEACHER_NAV: NavItem[] = [
  { key: "home", label: "Today", icon: Home, world: "lime" },
  { key: "class-hub", label: "Classes", icon: GraduationCap, world: "tangerine" },
  { key: "teacher-ai", label: "AI", icon: SparklesIcon, world: "violet" },
  { key: "inbox", label: "Chat", icon: MessageSquare, world: "emerald" },
  { key: "me-hub", label: "Me", icon: IdCard, world: "violet" },
];
const ADMIN_NAV: NavItem[] = [
  { key: "home", label: "Command", icon: SparklesIcon, world: "gold" },
  { key: "manage-hub", label: "Manage", icon: Landmark, world: "tangerine" },
  { key: "inbox", label: "Chat", icon: MessageSquare, world: "emerald" },
  { key: "me-hub", label: "Me", icon: IdCard, world: "mint" },
];
const GUARDIAN_NAV: NavItem[] = [
  { key: "home", label: "Children", icon: HeartHandshake, world: "rose" },
  { key: "school-hub", label: "School", icon: Landmark, world: "teal" },
  { key: "inbox", label: "Chat", icon: MessageSquare, world: "emerald" },
  { key: "me-hub", label: "Me", icon: IdCard, world: "violet" },
];

/* desktop sidebar — same four chapters */
type Group = { title: string; items: NavItem[] };
const STUDENT_GROUPS: Group[] = [
  { title: "Home", items: [{ key: "home", label: "Dashboard", icon: Home, world: "sunrise" }] },
  {
    title: "School",
    items: [
      { key: "feed", label: "News", icon: Newspaper, world: "gold" },
      { key: "timetable", label: "Timetable", icon: CalendarClock, world: "teal" },
      { key: "subjects", label: "Subjects", icon: BookOpen, world: "violet" },
      { key: "gallery", label: "Gallery", icon: Images, world: "rose" },
    ],
  },
  { title: "Messages", items: [{ key: "chat", label: "Messages", icon: MessageSquare, world: "emerald" }, { key: "notifications", label: "Alerts", icon: Bell, world: "coral" }] },
  {
    title: "Me",
    items: [
      { key: "attendance", label: "Attendance", icon: ClipboardCheck, world: "lime" },
      { key: "progress", label: "My Progress", icon: ChartSpline, world: "violet" },
      { key: "requests", label: "Requests", icon: FileQuestion, world: "coral" },
      { key: "settings", label: "Settings", icon: Settings, world: "graphite" },
    ],
  },
];
const TEACHER_GROUPS: Group[] = [
  { title: "Today", items: [{ key: "home", label: "Cockpit", icon: Home, world: "lime" }, { key: "teacher-ai", label: "MENTOR AI", icon: SparklesIcon, world: "violet" }, { key: "timetable", label: "Timetable", icon: CalendarClock, world: "mint" }] },
  {
    title: "Classes",
    items: [
      { key: "teacher-results", label: "Results", icon: PenSquare, world: "violet" },
      { key: "teacher-attendance", label: "Attendance", icon: ClipboardCheck, world: "lime" },
      { key: "teacher-family", label: "Families", icon: BookUser, world: "tangerine" },
      { key: "timetables", label: "Class Timetables", icon: CalendarClock, world: "mint" },
    ],
  },
  { title: "Inbox", items: [{ key: "chat", label: "Messages", icon: MessageSquare, world: "emerald" }, { key: "notifications", label: "Alerts", icon: Bell, world: "coral" }] },
  { title: "Me", items: [{ key: "settings", label: "Settings", icon: Settings, world: "graphite" }] },
];
const ADMIN_GROUPS: Group[] = [
  {
    title: "Overview",
    items: [
      { key: "home", label: "Command", icon: SparklesIcon, world: "gold" },
      { key: "admin-analytics", label: "Pulse", icon: Activity, world: "fuchsia" },
    ],
  },
  {
    title: "Control",
    items: [
      { key: "admin-students", label: "Students", icon: Users, world: "tangerine" },
      { key: "admin-results", label: "Results", icon: PenSquare, world: "violet" },
      { key: "admin-sections", label: "Classes", icon: Landmark, world: "mint" },
      { key: "admin-attendance", label: "Attendance", icon: ClipboardCheck, world: "lime" },
      { key: "admin-timetable", label: "Timetable Builder", icon: CalendarClock, world: "mint" },
      { key: "admin-teachers", label: "Teachers", icon: GraduationCap, world: "tangerine" },
      { key: "admin-intake", label: "Admissions", icon: UserPlus, world: "rose" },
      { key: "admin-promotion", label: "Year End", icon: Flag, world: "gold" },
      { key: "admin-audit", label: "Audit Log", icon: ScrollText, world: "graphite" },
    ],
  },
  { title: "Inbox", items: [{ key: "chat", label: "Messages", icon: MessageSquare, world: "emerald" }, { key: "notifications", label: "Alerts", icon: Bell, world: "coral" }] },
  { title: "Me", items: [{ key: "settings", label: "Settings", icon: Settings, world: "graphite" }] },
];
const GUARDIAN_GROUPS: Group[] = [
  { title: "Home", items: [{ key: "home", label: "Children", icon: HeartHandshake, world: "rose" }] },
  {
    title: "School",
    items: [
      { key: "timetables", label: "Class Timetables", icon: CalendarClock, world: "mint" },
      { key: "news", label: "News", icon: Newspaper, world: "editorial" },
      { key: "gallery", label: "Gallery", icon: Images, world: "rose" },
      { key: "announcements", label: "Notices", icon: Megaphone, world: "teal" },
    ],
  },
  { title: "Inbox", items: [{ key: "chat", label: "Messages", icon: MessageSquare, world: "emerald" }, { key: "notifications", label: "Alerts", icon: Bell, world: "coral" }] },
  { title: "Me", items: [{ key: "settings", label: "Settings", icon: Settings, world: "graphite" }] },
];

export function ComboniApp({ initialUser }: { initialUser: SessionUser }) {
  return <UserApp key={initialUser.id} initialUser={initialUser} />;
}

/** Fresh nav + query cache per signed-in user. */
function UserApp({ initialUser }: { initialUser: SessionUser }) {
  const [client] = useState(() => {
    useNav.getState().reset();
    return new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1 } } });
  });
  return (
    <QueryClientProvider client={client}>
      <AppInner initialUser={initialUser} />
    </QueryClientProvider>
  );
}

function AppInner({ initialUser }: { initialUser: SessionUser }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { data: boot } = useQuery<Boot>({
    queryKey: ["bootstrap"],
    queryFn: () => api<Boot>("/api/bootstrap"),
    initialData: { user: initialUser, unreadNotifications: 0, unreadChat: 0, pendingQuestions: 0, pendingRequests: 0 },
    staleTime: 0,
  });
  const user = boot?.user ?? initialUser;
  const nav = useNav();
  const { toast } = useToast();

  // Students and teachers keep their director-issued password permanently —
  // the forced "set your own password" first-login gate only applies to
  // guardian and admin-tier accounts.
  const selfManaged = user.role !== "STUDENT" && user.role !== "TEACHER" && user.role !== "CLASS_TEACHER";
  if (user.mustResetPassword && selfManaged) {
    return <PasswordGate displayName={user.displayName} />;
  }

  const isStudent = user.role === "STUDENT";
  const isTeacher = user.role === "TEACHER" || user.role === "CLASS_TEACHER";
  const isAdmin = user.role === "ACADEMIC_ADMIN" || user.role === "SUPER_ADMIN";
  const isDirector = user.role === "DIRECTOR";
  const isGuardian = user.role === "GUARDIAN";
  const primary = isDirector || isAdmin ? ADMIN_NAV : isStudent ? STUDENT_NAV : isTeacher ? TEACHER_NAV : GUARDIAN_NAV;
  /* the daily register is the homeroom teacher's duty — teachers without
     a homeroom never see Attendance anywhere (hidden, not disabled) */
  const teacherHasHomeroom = !!user.teacher?.homeroomSectionId;
  const groups = isDirector || isAdmin
    ? ADMIN_GROUPS
    : isStudent
      ? STUDENT_GROUPS
      : isTeacher
        ? teacherHasHomeroom
          ? TEACHER_GROUPS
          : TEACHER_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.key !== "teacher-attendance") }))
        : GUARDIAN_GROUPS;
  /* the ☰ console drawer — teachers & leadership only (students/guardians keep the four-tab world) */
  const showConsole = isTeacher || isDirector || isAdmin;

  async function logout() {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      // the token is cleared below regardless — entry is always reachable
    }
    clearClientSessionToken();
    toast({ title: "Signed out", description: "May your day be blessed." });
    window.location.assign("/");
  }

  const screen = screenFor(user, nav.module, nav.params, logout);

  /* full-bleed screens (AI chat cockpits) skip the spatial padding —
     the conversation IS the screen, edge to edge */
  const fullBleed = (nav.module === "home" && (isDirector || isAdmin)) || nav.module === "teacher-ai";

  const badge = (key: Module) => {
    if (key === "inbox") return (boot?.unreadChat ?? 0) + (boot?.unreadNotifications ?? 0);
    if (key === "chat") return boot?.unreadChat ?? 0;
    if (key === "notifications") return boot?.unreadNotifications ?? 0;
    if (key === "requests") return isTeacher ? boot?.pendingRequests ?? 0 : undefined;
    return undefined;
  };

  const screenKey = nav.module + (nav.params ? JSON.stringify(nav.params) : "");

  const spatialTone = toneForModule(nav.module, isDirector || isAdmin);

  return (
    <div className="relative min-h-screen flex flex-col bg-background overflow-x-hidden op-acc-teal spatial-shell">
      {/* full-bleed AI chat screens lock the app to the viewport —
          the conversation scrolls inside its own river, nothing else moves */}
      <div className={cn("flex flex-1", fullBleed ? "h-dvh max-h-dvh overflow-hidden" : "min-h-dvh")}>
        {/* ---------- sidebar (desktop) ---------- */}
        <aside className="hidden lg:flex w-[264px] shrink-0 flex-col sticky top-0 h-screen spatial-sidebar" style={{ borderRight: "1px solid var(--border)" }}>
          <div className="relative p-5 pb-5" style={{ borderBottom: "1px solid var(--border)" }}>
            <div className="relative flex items-center gap-3.5">
              <CrestMark size={44} />
              <div className="min-w-0">
                <p className="font-bricolage text-[15px] font-extrabold text-foreground" title="Comboni School OS">COMBONI OS</p>
                <p className="text-[11px] truncate text-muted-foreground" title={boot?.year ? `${boot.year.id} · ${boot.year.termLabel}` : "Comboni School OS"}>
                  {boot?.year ? `${boot.year.id} · ${boot.year.termLabel}` : "Saint Daniel Comboni · Hawassa"}
                </p>
              </div>
            </div>
          </div>
          <nav className="flex-1 overflow-y-auto scroll-slim py-4 px-3 space-y-4">
            {groups.map((g) => (
              <div key={g.title}>
                <div className="px-3 pb-1.5">
                  <p className="font-data text-[9px] font-semibold tracking-[0.24em] uppercase text-muted-foreground">{g.title}</p>
                </div>
                <div className="space-y-0.5">
                  {g.items.map((item) => (
                    <SideItem key={item.key} item={item} active={nav.module === item.key} badge={badge(item.key)} onClick={() => nav.navigate(item.key)} />
                  ))}
                </div>
              </div>
            ))}
          </nav>
          <UserCard user={user} onLogout={logout} />
        </aside>

        {/* ---------- main ---------- */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* topbar */}
          <header className="sticky top-0 z-30 spatial-topbar" style={{ borderBottom: "1px solid var(--border)" }}>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center h-14 px-3 sm:px-4">
              <div className="flex items-center gap-2 min-w-0">
                {showConsole && (
                  <button
                    onClick={() => setDrawerOpen(true)}
                    aria-label="Open console menu"
                    aria-haspopup="dialog"
                    className="lg:hidden grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-card animate-micro active:scale-90"
                    style={{ border: "1px solid var(--op-edge)", boxShadow: "var(--op-e1)" }}
                  >
                    <Menu className="h-5 w-5" strokeWidth={2.1} style={{ color: "var(--acc-deep)" }} />
                  </button>
                )}
                <button onClick={() => nav.navigate("me-hub")} className="lg:hidden p-1 rounded-full animate-micro active:scale-90" aria-label="Account">
                  <InitialsAvatar name={user.displayName} color={user.avatarColor} size={showConsole ? 30 : 34} rounded="full" className="ring-2 ring-gold-300" />
                </button>
                <div className="hidden lg:flex flex-col">
                  <p className="type-overline">{SCHOOL.short}</p>
                  <p className="type-caption">{SCHOOL.motto}</p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="prism-crest-glow relative grid place-items-center">
                  <CrestMark size={26} />
                </span>
                <p className="font-bricolage font-extrabold dim-holo" style={{ "--acc": "#d97706", "--acc-2": "#fcd34d" } as React.CSSProperties}>
                  COMBONI&nbsp;OS
                </p>
              </div>

              <div className="flex items-center justify-end gap-1.5">
                <GlobalSearch user={user} />
                <ThemeToggle />
                <button
                  onClick={() => nav.navigate("inbox", { focus: "notifications" })}
                  className="lg:hidden relative p-2.5 rounded-xl bg-card animate-micro active:scale-90"
                  aria-label="Notifications"
                  style={{ border: "1px solid var(--op-edge)", boxShadow: "var(--op-e1)" }}
                >
                  <Bell className="h-[17px] w-[17px]" strokeWidth={1.75} style={{ color: "#e11d48" }} />
                  {((boot?.unreadChat ?? 0) + (boot?.unreadNotifications ?? 0)) > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 flex items-center justify-center rounded-full text-[9px] font-bold text-white" style={{ background: "#d23849" }}>
                      {((boot?.unreadChat ?? 0) + (boot?.unreadNotifications ?? 0)) > 9 ? "9+" : (boot?.unreadChat ?? 0) + (boot?.unreadNotifications ?? 0)}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </header>

          <main
            key={screenKey}
            className={cn(
              "flex-1 min-h-0 flex flex-col screen-enter",
              fullBleed ? "pb-[92px] lg:pb-0" : "pb-[110px] lg:pb-8",
            )}
          >
            {fullBleed ? screen : <SpatialScreen tone={spatialTone}>{screen}</SpatialScreen>}
          </main>

          {/* footer (desktop) */}
          <footer className="hidden lg:block mt-auto border-t border-border bg-card/60 px-8 py-4 backdrop-blur">
            <div className="flex items-center justify-between type-caption">
              <span>© 2026 {SCHOOL.name} · {SCHOOL.city}</span>
              <span style={{ color: "var(--muted-foreground)" }}>{SCHOOL.motto}</span>
            </div>
          </footer>
        </div>
      </div>

      {isStudent && (
        <button onClick={() => nav.navigate("top50")} className="top50-fab" aria-label="Top 50 students">
          <span><Trophy size={16} /></span><b>Top 50</b>
        </button>
      )}

      {/* ---------- floating bottom bar (mobile) — bright white pill ---------- */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 px-4 pt-1 spatial-bottom-dock" aria-label="Primary">
        <div className="op-bar relative h-[64px]">
          <div className="grid h-full" style={{ gridTemplateColumns: `repeat(${primary.length}, minmax(0, 1fr))` }}>
            {primary.map((item) => (
              <BottomItem key={item.key} item={item} active={nav.module === item.key} badge={badge(item.key)} onClick={() => nav.navigate(item.key)} />
            ))}
          </div>
        </div>
      </nav>
      <ConsoleDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        user={user}
        yearLabel={boot?.year?.id}
        activeModule={nav.module}
        activeParams={nav.params}
        onNavigate={nav.navigate}
        onLogout={logout}
      />
      <Toaster />
    </div>
  );
}

function toneForModule(module: Module, admin = false): "emerald" | "gold" | "violet" | "teal" | "coral" | "rose" | "graphite" | "indigo" {
  if (module === "home" && admin) return "gold";
  if (module === "teacher-ai") return "violet";
  if (module.startsWith("admin")) return module === "admin-analytics" ? "indigo" : "gold";
  if (module.includes("attendance")) return "emerald";
  if (module.includes("progress") || module.includes("subject")) return "violet";
  if (module.includes("chat") || module === "inbox") return "teal";
  if (module.includes("request")) return "coral";
  if (module.includes("gallery")) return "rose";
  if (module.includes("timetable")) return "teal";
  if (module.includes("news") || module === "feed") return "gold";
  if (module.includes("notification")) return "coral";
  return "emerald";
}

function screenFor(user: SessionUser, module: Module, params: Record<string, string | number | undefined>, logout: () => void) {
  const isTeacher = user.role === "TEACHER" || user.role === "CLASS_TEACHER";
  const isAdmin = user.role === "ACADEMIC_ADMIN" || user.role === "SUPER_ADMIN" || user.role === "DIRECTOR";
  const isGuardian = user.role === "GUARDIAN";
  switch (module) {
    case "home":
      return isAdmin ? <DirectorAi /> : isTeacher ? <TeacherCockpit /> : isGuardian ? <GuardianHome /> : <StudentHome />;
    case "teacher-ai":
      return isTeacher ? <TeacherAi /> : <PlaceholderScreen title="MENTOR is for teachers" subtitle="Sign in with a teacher account to use the AI assistant." />;
    case "school-hub": return <SchoolHub />;
    case "feed": return <NewsScreen />;
    case "class-hub": return <ClassHub />;
    case "manage-hub": return <ManageHub />;
    case "inbox": return <InboxScreen />;
    case "me-hub": return <MeHub user={user} onLogout={logout} />;
    case "timetable": return <StudentTimetable />;
    case "subjects": return isTeacher ? <TeacherSubjects /> : <StudentSubjects />;
    case "attendance": return <StudentAttendance />;
    case "progress": return <StudentProgress studentId={params.studentId ? String(params.studentId) : undefined} />;
    case "requests": return isTeacher ? <TeacherRequests /> : <StudentRequests />;
    case "report-card": return <StudentReportCard studentId={params.studentId ? String(params.studentId) : undefined} />;
    case "chat": return <ChatScreen />;
    case "notifications": return <NotificationsScreen />;
    case "gallery": return <GalleryScreen />;
    case "news": return <NewsScreen />;
    case "announcements": return <AnnouncementsScreen />;
    case "settings": return <SettingsScreen />;
    case "teacher-cockpit": return <TeacherCockpit />;
    case "teacher-results": return <TeacherResults readOnly={user.role === "DIRECTOR"} quick={params.quick ? String(params.quick) === "1" : false} />;
    case "teacher-attendance": return <TeacherAttendance />;
    case "teacher-family": return <TeacherFamily />;
    case "teacher-section-results": return <TeacherSectionResults />;
    case "teacher-finish": return isTeacher ? <TeacherFinish /> : <PlaceholderScreen title="Finish Semester is for teachers" subtitle="Sign in with a teacher account to seal the term." />;
    case "contact": return <TeacherContact />;
    case "news-compose": return <NewsCompose />;
    case "admin-term-progress": return <AdminTermProgress />;
    case "guardian-child": return <GuardianChild studentId={String(params.studentId ?? "")} />;
    case "admin-command": return <DirectorAi />;
    case "admin-dashboard": return <AdminDashboard />;
    case "admin-students": return <AdminStudents />;
    case "admin-student": return <AdminStudentWorkspace studentId={String(params.studentId ?? "")} />;
    case "admin-teachers": return <AdminTeachers />;
    case "admin-teacher": return <AdminTeacherWorkspace teacherId={String(params.teacherId ?? "")} />;
    case "admin-sections": return <AdminSections />;
    case "admin-results": return <AdminResults />;
    case "admin-audit": return <AdminAudit />;
    case "admin-promotion": return <AdminPromotion />;
    case "admin-intake": return <AdminIntake />;
    case "admin-analytics": return <AdminAnalytics />;
    case "admin-timetable": return <AdminTimetable />;
    case "admin-attendance": return <AdminAttendance />;
    case "top50": return <StudentTop50 />;
    case "timetables": return <TimetablesScreen />;
    default: return <PlaceholderScreen module={module} />;
  }
}

/* ============================================================
   THE ☰ CONSOLE DRAWER — "3-dash" rooms for teachers & leadership.
   Left slide-out Sheet (Radix-ported to document.body — immune to
   the animated-screen transform clipping bug). Organized rooms with
   big 3D op-gem rows, one accent world per group, active-module
   highlighting, stagger spring entrances, press feedback.
   ============================================================ */
type DrawerRow = { key: Module; params?: NavParams; label: string; hint: string; icon: NavIcon };
type DrawerGroup = { title: string; acc: "green" | "gold" | "violet" | "coral" | "teal" | "fuchsia" | "rose"; rows: DrawerRow[] };

function drawerGroups(user: SessionUser): DrawerGroup[] {
  if (user.role === "TEACHER" || user.role === "CLASS_TEACHER") {
    const t = user.teacher;
    const teachRows: DrawerRow[] = [
      { key: "teacher-results", params: { quick: 1 }, label: "Add Marks", hint: "Scores & publish", icon: PenSquare },
    ];
    /* the daily register — homeroom teachers only, never shown disabled */
    if (t?.homeroomSectionId) {
      teachRows.push({ key: "teacher-attendance", label: "Attendance", hint: "Daily register", icon: ClipboardCheck });
    }
    const groups: DrawerGroup[] = [
      { title: "Teach", acc: "violet", rows: teachRows },
    ];
    /* MY SECTION — homeroom teachers only. Never greyed out: omitted entirely otherwise. */
    if (t?.homeroomSectionId) {
      groups.push({
        title: "My Section",
        acc: "gold",
        rows: [
          { key: "teacher-section-results", label: "Results", hint: `${t.homeroomSectionId} matrix`, icon: Grid3x3 },
          { key: "teacher-finish", label: "Finish Semester", hint: "Seal the term", icon: Stamp },
        ],
      });
    }
    const connect: DrawerRow[] = [{ key: "contact", label: "Contact", hint: "Find anyone", icon: MessageSquare }];
    if (t?.canPostNews) connect.push({ key: "news-compose", label: "News", hint: "Write a story", icon: Newspaper });
    if (t?.canPostGallery) connect.push({ key: "gallery", label: "Gallery", hint: "Post photos", icon: Images });
    groups.push({ title: "Connect", acc: "teal", rows: connect });
    groups.push({ title: "Me", acc: "fuchsia", rows: [{ key: "settings", label: "Settings", hint: "Preferences", icon: Settings }] });
    return groups;
  }
  /* director / academic admin / super admin console */
  return [
    {
      title: "People",
      acc: "gold",
      rows: [
        { key: "admin-teachers", label: "Teachers", hint: "The faculty", icon: Users },
        { key: "admin-students", label: "Students", hint: "The student body", icon: GraduationCap },
        { key: "admin-intake", label: "Add Person", hint: "Admissions", icon: UserPlus },
      ],
    },
    {
      title: "Classes",
      acc: "teal",
      rows: [
        { key: "admin-sections", label: "Subjects", hint: "Who teaches what", icon: Network },
        { key: "admin-sections", params: { focus: "homeroom" }, label: "Homerooms", hint: "Class teachers", icon: BookUser },
        { key: "admin-attendance", label: "Attendance Today", hint: "Every class, one board", icon: ClipboardCheck },
        { key: "admin-timetable", label: "Timetable", hint: "Weekly plan", icon: CalendarClock },
      ],
    },
    {
      title: "Permissions",
      acc: "fuchsia",
      rows: [{ key: "admin-teachers", label: "Access", hint: "Gallery & news", icon: KeyRound }],
    },
    {
      title: "Oversight",
      acc: "green",
      rows: [{ key: "admin-term-progress", label: "Semester", hint: "Finish checklist", icon: ChartSpline }],
    },
    {
      title: "Publish",
      acc: "rose",
      rows: [
        { key: "news-compose", label: "News", hint: "Write a story", icon: Newspaper },
        { key: "gallery", label: "Gallery", hint: "Post photos", icon: Images },
      ],
    },
  ];
}

function ConsoleDrawer({ open, onOpenChange, user, yearLabel, activeModule, activeParams, onNavigate, onLogout }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  user: SessionUser;
  yearLabel?: string;
  activeModule: Module;
  activeParams: NavParams;
  onNavigate: (module: Module, params?: NavParams) => void;
  onLogout: () => void;
}) {
  const reduce = useReducedMotion();
  const groups = drawerGroups(user);
  const roleWord = user.role.replace("_", " ");
  const detail = user.teacher
    ? `${user.teacher.subjectTaught}${user.teacher.homeroomSectionId ? ` · Homeroom ${user.teacher.homeroomSectionId}` : ""}`
    : roleWord;

  /* two rows can share one destination module (Add Marks / Finish Semester both
     land on teacher-results; Subjects / Homerooms both on admin-sections) — the
     param presence disambiguates which console room is "lit". */
  function rowActive(row: DrawerRow): boolean {
    if (activeModule !== row.key) return false;
    if (row.key === "teacher-results") {
      const quick = activeParams?.quick != null;
      return row.params?.quick != null ? quick : !quick;
    }
    return true;
  }

  let rowIdx = 0;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-[86%] max-w-[330px] gap-0 p-0 bg-card"
        style={{ borderRight: "1px solid var(--op-edge)" }}
      >
        <SheetTitle className="sr-only">Console menu</SheetTitle>
        <SheetDescription className="sr-only">Console navigation rooms</SheetDescription>

        {/* console masthead */}
        <div className="flex items-center gap-3 px-5 pt-5 pb-4" style={{ borderBottom: "1px solid var(--op-edge)" }}>
          <CrestMark size={34} />
          <div className="min-w-0 flex-1">
            <p className="font-bricolage text-[15px] font-extrabold leading-none" style={{ color: "var(--foreground)" }}>Console</p>
            <p className="mt-1.5 truncate text-[10px] font-bold tracking-[0.16em] uppercase text-muted-foreground" title={yearLabel ?? roleWord}>
              {roleWord}{yearLabel ? ` · ${yearLabel}` : ""}
            </p>
          </div>
        </div>

        {/* the rooms */}
        <div className="scroll-slim flex-1 overflow-y-auto overscroll-contain py-1.5">
          {groups.map((g, gi) => (
            <div key={g.title} className={gi > 0 ? "mt-2.5" : ""}>
              <p className="op-rail-sub px-5 pb-1 pt-2.5">{g.title}</p>
              <div className={cn("op-acc-" + g.acc)}>
                {g.rows.map((row) => {
                  const active = rowActive(row);
                  const idx = rowIdx++;
                  return (
                    <motion.button
                      key={row.key + (row.params?.focus ?? "") + (row.params?.quick ?? "")}
                      onClick={() => {
                        onNavigate(row.key, row.params && Object.keys(row.params).length > 0 ? row.params : undefined);
                        onOpenChange(false);
                      }}
                      aria-label={`${row.label} — ${row.hint}`}
                      aria-current={active ? "page" : undefined}
                      initial={reduce ? { opacity: 0 } : { opacity: 0, x: -18 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={reduce ? { duration: 0.15 } : { delay: Math.min(0.05 + idx * 0.045, 0.5), type: "spring", stiffness: 380, damping: 30 }}
                      whileTap={reduce ? undefined : { scale: 0.97 }}
                      className="op-press-flat relative flex w-full items-center gap-3.5 px-5 py-3 text-left"
                      style={{
                        minHeight: 56,
                        background: active ? "var(--acc-soft)" : undefined,
                        boxShadow: active ? "inset 3px 0 0 var(--acc)" : undefined,
                      }}
                    >
                      <span className="op-gem-sm shrink-0">
                        <row.icon className="h-[18px] w-[18px]" strokeWidth={2} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className="block truncate font-bricolage text-[14.5px] font-bold leading-tight"
                          style={active ? { color: "var(--acc-deep)" } : undefined}
                        >
                          {row.label}
                        </span>
                        <span className="mt-0.5 block truncate text-[10.5px] font-semibold text-muted-foreground">{row.hint}</span>
                      </span>
                      {active ? (
                        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full" style={{ background: "var(--acc)", color: "#fff" }}>
                          <ChevronRight className="h-3 w-3" strokeWidth={2.75} />
                        </span>
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* user card */}
        <div className="m-3 mt-auto flex items-center gap-3 rounded-2xl bg-surface-flat p-3" style={{ border: "1px solid var(--op-edge)" }}>
          <InitialsAvatar name={user.displayName} color={user.avatarColor} size={36} rounded="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold" title={user.displayName}>{user.displayName}</p>
            <p className="truncate text-[10.5px] text-muted-foreground" title={detail}>{detail}</p>
          </div>
          <button
            onClick={onLogout}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg animate-micro active:scale-90 hover:bg-card"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4 text-muted-foreground" />
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const WORLD_COLORS: Record<string, string> = {
  sunrise: "#b45309",
  mint: "#0f766e",
  violet: "#6d28d9",
  lime: "#4d7c0f",
  emerald: "#047857",
  tangerine: "#c2410c",
  rose: "#be123c",
  editorial: "#92400e",
  fuchsia: "#86198f",
  teal: "#0f766e",
  gold: "#a16207",
  graphite: "#334155",
  coral: "#be123c",
};

function SideItem({ item, active, badge, onClick }: {
  item: NavItem;
  active: boolean; badge?: number; onClick: () => void;
}) {
  const color = WORLD_COLORS[item.world] ?? WORLD_COLORS.graphite;
  return (
    <button
      onClick={onClick}
      title={item.label}
      className={cn(
        "group relative w-full flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[13.5px] font-semibold animate-micro transition-all",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-400",
        active
          ? "text-white is-active"
          : "text-muted-foreground hover:bg-surface-flat hover:text-foreground",
        "spatial-nav-item"
      )}
      style={active ? { "--w": color } as React.CSSProperties : undefined}
    >
      <span className={cn("relative z-10 grid place-items-center h-7 w-7 shrink-0 rounded-[10px]", active && "bg-white/15")}>
        <item.icon className="h-[18px] w-[18px]" strokeWidth={2} />
      </span>
      <span className="relative z-10 truncate">{item.label}</span>
      {!!badge && badge > 0 && (
        <span className="relative z-10 ml-auto min-w-[20px] h-5 px-1.5 flex items-center justify-center rounded-full text-[10px] font-bold op-dot">{badge > 9 ? "9+" : badge}</span>
      )}
    </button>
  );
}

function BottomItem({ item, active, badge, onClick }: {
  item: { key: string; label: string; icon: NavIcon; world: string };
  active: boolean; badge?: number; onClick: () => void;
}) {
  const color = WORLD_COLORS[item.world] ?? WORLD_COLORS.graphite;
  return (
    <button
      onClick={onClick}
      className="relative flex flex-col items-center justify-center gap-[3px] h-full animate-micro active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gold-400"
      aria-label={item.label} aria-current={active ? "page" : undefined}
    >
      {active && (
        <motion.span
          layoutId="bottom-nav-pill"
          className="dock-pill absolute inset-[5px] rounded-[14px]"
          style={{ "--w": color } as React.CSSProperties}
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
        />
      )}
      <div className="relative">
        <motion.span
          animate={active ? { y: -1, scale: 1.12 } : { y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 500, damping: 26 }}
          className="block"
        >
          <item.icon className="h-[20px] w-[20px]" strokeWidth={active ? 2.2 : 1.9} style={active ? { color: "#fff" } : { color: "var(--muted-foreground)" }} />
        </motion.span>
        {!!badge && badge > 0 && (
          <span className="absolute -top-1 -right-1.5 min-w-[15px] h-[15px] px-1 flex items-center justify-center rounded-full text-[8.5px] font-bold text-white" style={{ background: "#d23849" }}>
            {badge > 9 ? "9+" : badge}
          </span>
        )}
      </div>
      <span className="relative text-[9.5px] font-bold tracking-wide" style={{ color: active ? "#fff" : "var(--muted-foreground)" }}>
        {item.label}
      </span>
    </button>
  );
}

function UserCard({ user, onLogout }: { user: SessionUser; onLogout: () => void }) {
  const detail = user.student
    ? `Grade ${user.student.gradeId}${user.student.sectionId.slice(-1)} · Roll ${String(user.student.rollNumber).padStart(2, "0")}`
    : user.guardian
      ? `Guardian · ${user.guardian.children.length} ${user.guardian.children.length === 1 ? "child" : "children"}`
      : user.role.replace("_", " ");
  return (
    <div className="dim-user-card m-3 rounded-2xl p-3 flex items-center gap-3">
      <div className="relative shrink-0">
        <InitialsAvatar name={user.displayName} color={user.avatarColor} size={38} rounded="lg" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-bold truncate" title={user.displayName}>{user.displayName}</p>
        <p className="text-[11px] truncate text-muted-foreground" title={detail}>
          {detail}
        </p>
      </div>
      <button onClick={onLogout} className="p-2 rounded-lg hover:bg-card animate-micro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-400" aria-label="Sign out" title="Sign out">
        <LogOut className="h-4 w-4 text-muted-foreground" />
      </button>
    </div>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      className="p-2.5 rounded-xl bg-card animate-micro hover:brightness-95 active:scale-90"
      style={{ border: "1px solid var(--op-edge)", boxShadow: "var(--op-e1)" }}
      aria-label="Toggle theme"
    >
      <Sun className="hidden dark:block h-[17px] w-[17px]" strokeWidth={1.75} style={{ color: "#f59e0b" }} />
      <Moon className="dark:hidden h-[17px] w-[17px]" strokeWidth={1.75} style={{ color: "var(--muted-foreground)" }} />
    </button>
  );
}
