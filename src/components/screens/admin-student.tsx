"use client";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Hash, ArrowUpRight, MessageSquare, Mail, Phone, MapPin, Trophy, Award,
  FileText, File, ClipboardList, CalendarClock, Megaphone, FileQuestion, Bell, Loader2,
  AlertTriangle, ChevronRight, ChevronLeft, Lock, CalendarCheck, Users, BookOpen, ShieldCheck,
  GraduationCap, FileBadge, ExternalLink, ScrollText, Clock, CheckCircle2, ChartSpline, History, HeartHandshake, Link2, Unlink, UserRoundPlus, Search, type LucideIcon,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import type { LessonSlot } from "@/lib/compute";
import {
  InitialsAvatar, Ring, StatusPill, SubjectChip, SubjectIcon, SkeletonBlock, ErrorState, EmptyState, fmtClock, titleCaseName } from "@/components/school/atoms";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { OutreachDialog, OutreachRow, CHANNEL_META, OUTREACH_OUTCOME_META } from "@/components/school/outreach";
import { ResetPasswordCard } from "./admin-teacher";

/* ---------------- types ---------------- */
type TeacherFull = {
  id: string; userId?: string; fullName: string; subjectTaught: string;
  email: string; phone: string; photo: string | null; title: string; createdAt?: string;
};
type SubjectFull = { id: string; name: string; code: string; color: string; icon: string; description?: string };
type HistorySnapshot = {
  average: number; attendance: number; rank: string;
  subjects: { name: string; average: number }[];
  teachers: string[]; classTeacher: string;
} | null;

type WorkspaceData = {
  student: {
    id: string; fullName: string; sex: string; status: string; email: string;
    avatarColor: string | null; guardianName: string | null; guardianPhone: string | null; address: string | null;
    guardianAccounts?: { linkId: string; name: string; email: string; relation: string }[];
  };
  enrollment: {
    academicYearId: string; sectionId: string; sectionLabel: string; stream: string;
    rollNumber: number; room: string; classTeacher: TeacherFull | null;
  };
  history: { academicYearId: string; sectionLabel: string; rollNumber: number; snapshot: HistorySnapshot }[];
  subjects: { assignmentId: string; subject: SubjectFull; teacher: TeacherFull; results: { name: string; score: number; max: number; date: string }[] }[];
  average: number | null;
  attendance: { present: number; absent: number; late: number; excused: number; total: number; rate: number };
  lessons: LessonSlot[];
  attendanceLedger: { date: string; status: string; note: string | null; teacher: string | null }[];
  achievements: { id: string; title: string; description: string; icon: string; tier: string; date: string }[];
  documents: { id: string; title: string; type: string; accessLevel: string; url: string; createdAt: string }[];
  requests: { id: string; type: string; subjectId: string | null; absenceDate: string | null; body: string; status: string; response: string | null; createdAt: string; handledBy: { fullName: string } | null }[];
  outreach: { id: string; channel: string; summary: string; outcome: string; followUp: boolean; createdAt: string; by: { displayName: string; role: string } | null }[];
  conversations: { id: string; type: string; title: string; lastMessage: string }[];
  notifications: { type: string; title: string; createdAt: string; read: boolean }[];
  audit: { id: string; action: string; entityType: string; entityId: string; detail: string; createdAt: string; user: { displayName: string } | null }[];
};

const GRADE_SECTION_MAP: Record<string, string[]> = {
  "9": ["9A", "9B"],
  "10": ["10A", "10B"],
  "11": ["11A", "11B", "11C", "11D", "11E"],
  "12": ["12A", "12B"],
};

const AUDIT_META: Record<string, { color: string; label: string }> = {
  RESULT_PUBLISH: { color: "var(--success)", label: "Result published" },
  RESULT_ENTER: { color: "var(--acc)", label: "Marks entered" },
  ASSESSMENT_CREATE: { color: "var(--info)", label: "Assessment created" },
  ATTENDANCE_EDIT: { color: "var(--warning)", label: "Attendance" },
  ROLL_NUMBER_CHANGE: { color: "#f59e0b", label: "Roll number" },
  STUDENT_EDIT: { color: "var(--acc-2)", label: "Student record" },
  GRADE_ADVANCEMENT: { color: "var(--success)", label: "Grade advancement" },
  ANNOUNCEMENT_PUBLISH: { color: "var(--gold-600)", label: "Announcement" },
  TEACHER_ASSIGN: { color: "var(--acc-2)", label: "Teacher assigned" },
  REQUEST_UPDATE: { color: "var(--warning)", label: "Request updated" },
  EVENT_CREATE: { color: "var(--gold-600)", label: "Event created" },
  NEWS_PUBLISH: { color: "var(--gold-600)", label: "News published" },
  GALLERY_ALBUM_CREATE: { color: "var(--gold-600)", label: "Gallery album" },
  INTAKE_ENROLL: { color: "var(--success)", label: "Intake enrollment" },
  OUTREACH_LOG: { color: "#fb7185", label: "Guardian outreach" },
  PASSWORD_RESET: { color: "var(--gold-600)", label: "Password change" },
};

const REQUEST_TYPE_META: Record<string, { label: string; icon: LucideIcon }> = {
  ABSENCE_EXPLANATION: { label: "Absence explanation", icon: CalendarCheck },
  TRANSCRIPT_REQUEST: { label: "Transcript request", icon: FileText },
  DOCUMENT_REQUEST: { label: "Document request", icon: File },
  SCHEDULE_CHANGE: { label: "Schedule change", icon: Clock },
};

const DOC_TYPE_ICON: Record<string, LucideIcon> = {
  TRANSCRIPT: FileText, CERTIFICATE: Award, REPORT: ClipboardList, LETTER: FileText, ID: FileBadge,
};

const ACCESS_META: Record<string, { bg: string; fg: string; icon: LucideIcon }> = {
  STUDENT: { bg: "var(--success-soft)", fg: "var(--success)", icon: Users },
  PARENT: { bg: "var(--gold-100)", fg: "var(--gold-700)", icon: Users },
  STAFF: { bg: "var(--info-soft)", fg: "var(--info)", icon: ShieldCheck },
  ADMIN: { bg: "var(--danger-soft)", fg: "var(--danger)", icon: Lock },
};

const TIER_COLOR: Record<string, string> = {
  GOLD: "var(--gold-500)",
  SILVER: "var(--muted-foreground)",
  BRONZE: "var(--chart-4)",
};

const STATUS_COLOR: Record<string, string> = {
  PRESENT: "var(--success)", ABSENT: "var(--danger)", LATE: "var(--warning)", EXCUSED: "var(--info)",
};

const NOTIF_ICON: Record<string, LucideIcon> = {
  EVENT: CalendarClock, RESULT: Trophy, ANNOUNCEMENT: Megaphone, REQUEST: FileQuestion, CHAT: MessageSquare,
};

/* gold accent — resolves --acc-deep from the op-acc-gold wrapper
   (fallbacks keep portaled dialogs + skeleton safe) */
const TAN_GRAD = "var(--acc-deep, #b45309)";
const TAN_INK = "var(--acc-deep, #b45309)";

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

function gradeBandLocal(p: number): { label: string; tone: "success" | "info" | "warning" | "danger" } {
  if (p >= 85) return { label: "Excellent", tone: "success" };
  if (p >= 70) return { label: "Very Good", tone: "success" };
  if (p >= 60) return { label: "Good", tone: "info" };
  if (p >= 50) return { label: "Satisfactory", tone: "warning" };
  return { label: "Needs Support", tone: "danger" };
}

/* ================================================================== */
export function AdminStudentWorkspace({ studentId }: { studentId: string }) {
  const nav = useNav();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const params = nav.params;

  const { data, isLoading, error, refetch } = useQuery<WorkspaceData>({
    queryKey: ["admin-student", studentId],
    queryFn: () => api<WorkspaceData>(`/api/admin/students/${studentId}`),
    enabled: !!studentId,
  });

  const [tab, setTab] = useState("overview");
  const [rollOpen, setRollOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);

  // reset local view state when switching students (adjusted during render)
  const [lastStudentId, setLastStudentId] = useState(studentId);
  if (studentId !== lastStudentId) {
    setLastStudentId(studentId);
    setTab("overview");
    setRollOpen(false);
    setMoveOpen(false);
  }

  // deep-link: open roll dialog when arriving from the students table
  const wantRollLink = params.openRoll === "1" && !!data;
  const [rollLinkDone, setRollLinkDone] = useState(false);
  if (wantRollLink && !rollLinkDone) {
    setRollLinkDone(true);
    setRollOpen(true);
  }

  if (!studentId) {
    return <div className="p-6"><ErrorState message="No student selected — open a student from the register." onRetry={() => nav.navigate("admin-students")} /></div>;
  }
  if (isLoading) return <WorkspaceSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  const { student, enrollment } = data;
  const pendingRequests = data.requests.filter((r) => r.status === "PENDING" || r.status === "UNDER_REVIEW").length;

  return (
    <div className="op-acc-gold pb-6">
      {/* ============ profile header — gold accent masthead ============ */}
      <header className="relative overflow-hidden" style={{ background: TAN_GRAD }}>
        <div className="relative mx-auto max-w-[1180px] px-4 sm:px-6 pt-4 pb-8">
          <div className="flex items-center justify-between gap-3 pb-3">
            <button
              onClick={() => nav.navigate("admin-students")}
              className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold text-white/90 animate-micro hover:bg-white/20"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={2} /> Register
            </button>
            <p className="font-data text-[10px] font-bold uppercase tracking-[0.18em] text-white/70">File · {student.id}</p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-5">
            {/* the arch portrait */}
            <div className="relative shrink-0 mx-auto sm:mx-0">
              <div className="op-glass flex h-[120px] w-[96px] items-end justify-center overflow-hidden p-2">
                <InitialsAvatar name={student.fullName} color={student.avatarColor} size={76} />
              </div>
              <span className="absolute -bottom-2 -right-2 flex h-8 w-8 items-center justify-center rounded-full bg-white" style={{ color: TAN_INK, boxShadow: "var(--op-e2)" }}>
                <GraduationCap className="h-4 w-4" strokeWidth={2.2} />
              </span>
            </div>

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <h1 className="font-bricolage font-extrabold text-white truncate leading-[1.04]" style={{ fontSize: "clamp(1.5rem, 4.5vw, 2rem)" }}>
                {titleCaseName(student.fullName)}
              </h1>
              <p className="font-data text-[11.5px] text-white/80 type-num mt-1">
                {student.id} · {enrollment.sectionLabel} · Roll {String(enrollment.rollNumber).padStart(2, "0")}
              </p>
              <div className="mt-2.5 flex flex-wrap justify-center sm:justify-start items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 op-glass px-2.5 py-1 text-[11px] font-semibold" style={{ color: student.status === "ACTIVE" ? "var(--success)" : "var(--muted-foreground)" }}>
                  <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: student.status === "ACTIVE" ? "var(--success)" : "var(--muted-foreground)" }} />
                  {student.status === "ACTIVE" ? "Active" : student.status}
                </span>
                <span className="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-white/20 text-white">{enrollment.stream}</span>
                <span className="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-white/20 text-white">Room {enrollment.room}</span>
              </div>
            </div>

            {/* action chips */}
            <div className="flex flex-wrap justify-center sm:justify-end gap-2">
              <Button onClick={() => setRollOpen(true)} className="h-9 gap-1.5 px-3.5 rounded-full bg-white/90 hover:bg-white animate-micro" style={{ color: TAN_INK }} title="Adjust roll number">
                <Hash className="h-4 w-4" strokeWidth={2} /> <span className="hidden md:inline">Roll</span>
              </Button>
              <Button onClick={() => setMoveOpen(true)} className="h-9 gap-1.5 px-3.5 rounded-full bg-white/90 hover:bg-white animate-micro" style={{ color: TAN_INK }} title="Move grade">
                <ArrowUpRight className="h-4 w-4" strokeWidth={2} /> <span className="hidden md:inline">Move</span>
              </Button>
              <Button
                onClick={() => nav.navigate("progress", { studentId: student.id })}
                className="h-9 gap-1.5 px-3.5 rounded-full bg-white/90 hover:bg-white animate-micro"
                style={{ color: TAN_INK }}
                title="Open the progress studio"
              >
                <ChartSpline className="h-4 w-4" strokeWidth={2} /> <span className="hidden md:inline">Progress</span>
              </Button>
              <Button
                onClick={() => nav.navigate("report-card", { studentId: student.id })}
                className="h-9 gap-1.5 px-3.5 rounded-full text-white animate-micro"
                style={{ background: "var(--acc-deep)" }}
                title="View / print report card"
              >
                <ScrollText className="h-4 w-4" strokeWidth={2} /> <span className="hidden md:inline">Report card</span>
              </Button>
            </div>
          </div>
        </div>
        {/* arch underside */}
        <div className="h-6 w-full rounded-t-[1.5rem] bg-background" aria-hidden />
      </header>

      {/* ============ sticky gradient pill tabs ============ */}
      <div className="sticky top-14 z-20" style={{ background: "var(--background)" }}>
        <div className="mx-auto max-w-[1180px] px-4 sm:px-6">
          <Tabs value={tab} onValueChange={setTab}>
            <div className="overflow-x-auto scroll-x-hidden -mx-1 px-1 py-2.5">
              <TabsList className="bg-transparent p-0 h-auto gap-1.5 rounded-none">
                {([
                  ["overview", "Overview"],
                  ["academics", "Academics"],
                  ["attendance", "Attendance"],
                  ["timetable", "Timetable"],
                  ["teachers", "Teachers"],
                  ["requests", "Requests"],
                  ["messages", "Chat"],
                  ["guardian", "Guardian"],
                  ["documents", "Files"],
                  ["achievements", "Awards"],
                  ["activity", "History"],
                ] as const).map(([key, label]) => (
                  <TabsTrigger
                    key={key}
                    value={key}
                    className="whitespace-nowrap rounded-full px-4 py-2 text-[12.5px] font-semibold text-muted-foreground h-auto shadow-none animate-micro data-[state=active]:text-white"
                    style={{ background: "var(--card)" }}
                  >
                    {label}
                    {key === "requests" && pendingRequests > 0 && (
                      <span className="ml-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white" style={{ background: "var(--warning)" }}>{pendingRequests}</span>
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
          </Tabs>
        </div>
      </div>

      {/* active-pill gradient — applied via CSS-in-JS on the active trigger */}
      <style>{`[data-state="active"].tantab, .op-acc-gold [role="tab"][data-state="active"] { background: var(--acc-deep, #b45309) !important; color: #fff !important; }`}</style>

      {/* ============ tab bodies ============ */}
      <div className="mx-auto max-w-[1180px] px-4 sm:px-6 pt-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsContent value="overview" className="mt-0">
            <OverviewTab data={data} />
          </TabsContent>
          <TabsContent value="academics" className="mt-0">
            <AcademicsTab data={data} />
          </TabsContent>
          <TabsContent value="attendance" className="mt-0">
            <AttendanceTab data={data} />
          </TabsContent>
          <TabsContent value="timetable" className="mt-0">
            <TimetableTab lessons={data.lessons} />
          </TabsContent>
          <TabsContent value="teachers" className="mt-0">
            <TeachersTab data={data} />
          </TabsContent>
          <TabsContent value="requests" className="mt-0">
            <RequestsTab data={data} />
          </TabsContent>
          <TabsContent value="messages" className="mt-0">
            <CommunicationTab data={data} />
          </TabsContent>
          <TabsContent value="guardian" className="mt-0">
            <GuardianTab
              data={data}
              studentId={student.id}
              onLogged={() => queryClient.invalidateQueries({ queryKey: ["admin-student", studentId] })}
            />
          </TabsContent>
          <TabsContent value="documents" className="mt-0">
            <DocumentsTab data={data} />
          </TabsContent>
          <TabsContent value="achievements" className="mt-0">
            <AchievementsTab data={data} />
          </TabsContent>
          <TabsContent value="activity" className="mt-0">
            <ActivityTab data={data} />
          </TabsContent>
        </Tabs>
      </div>

      {/* dialogs — conditionally mounted so their form state resets naturally */}
      {rollOpen && (
        <RollDialog
          open
          onOpenChange={setRollOpen}
          studentId={student.id}
          studentName={titleCaseName(student.fullName)}
          sectionLabel={enrollment.sectionLabel}
          currentRoll={enrollment.rollNumber}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: ["admin-student", studentId] });
            queryClient.invalidateQueries({ queryKey: ["admin-students"] });
          }}
        />
      )}
      {moveOpen && (
        <MoveDialog
          open
          onOpenChange={setMoveOpen}
          studentId={student.id}
          studentName={titleCaseName(student.fullName)}
          currentSectionLabel={enrollment.sectionLabel}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: ["admin-student", studentId] });
            queryClient.invalidateQueries({ queryKey: ["admin-students"] });
          }}
        />
      )}
    </div>
  );
}

/* ============ Overview ============ */
function OverviewTab({ data }: { data: WorkspaceData }) {
  const band = data.average !== null ? gradeBandLocal(data.average) : null;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="lg:col-span-2 space-y-5">
        <section className="op-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="type-overline">Current year · {data.enrollment.academicYearId}</p>
              <h2 className="type-h2 mt-1 font-bricolage">Subjects &amp; teachers</h2>
            </div>
            <span className="type-caption font-data type-num">{data.subjects.length} subjects</span>
          </div>
          {data.subjects.length === 0 ? (
            <EmptyState icon={BookOpen} title="No subjects assigned yet" hint="Subject assignments appear once the section timetable is built." />
          ) : (
            <div className="grid sm:grid-cols-2 gap-2.5">
              {data.subjects.map((s) => (
                <div key={s.assignmentId} className="flex items-center gap-3 rounded-2xl p-3 animate-micro bg-card" style={{ border: "1.5px solid color-mix(in srgb, var(--acc) 14%, transparent)" }}>
                  <SubjectChip subject={s.subject} size="sm" />
                  <div className="flex-1 min-w-0 text-right">
                    <p className="type-caption truncate font-semibold">{s.teacher?.fullName ?? "Unassigned"}</p>
                    <p className="type-caption font-data type-num">{s.results.length} result{s.results.length === 1 ? "" : "s"}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="op-card overflow-hidden">
          <header className="px-5 pt-5 pb-3">
            <p className="type-overline">Their screen</p>
            <h2 className="type-h2 mt-1 font-bricolage">Recent notifications</h2>
          </header>
          {data.notifications.length === 0 ? (
            <EmptyState icon={Bell} title="No notifications" hint="This student is all caught up." />
          ) : (
            <ul className="px-3 pb-4">
              {data.notifications.slice(0, 8).map((n, i) => {
                const Icon = NOTIF_ICON[n.type] ?? Bell;
                const unread = !n.read;
                return (
                  <li key={i} className="flex items-center gap-3 rounded-2xl px-2.5 py-2.5 animate-micro hover:bg-[color-mix(in_srgb,var(--acc)_6%,transparent)]">
                    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", unread ? "" : "opacity-60")} style={{ background: unread ? "color-mix(in srgb, var(--acc) 12%, transparent)" : "var(--surface-flat)", color: unread ? "var(--acc-deep)" : "var(--muted-foreground)" }}>
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className={cn("type-body-sm truncate", unread && "font-semibold")}>{n.title}</p>
                      <p className="type-caption">{n.type.toLowerCase().replace("_", " ")} · {timeAgo(n.createdAt)}</p>
                    </div>
                    {unread && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--acc)" }} />}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="space-y-5">
        <section className="op-card p-5">
          <p className="type-overline">At a glance</p>
          <div className="mt-4 flex items-center justify-around gap-2">
            <div className="text-center">
              <Ring value={data.average ?? 0} size={96} stroke={9} color={band?.tone === "danger" ? "var(--danger)" : band?.tone === "warning" ? "var(--warning)" : "var(--acc)"} label={data.average !== null ? `${data.average}` : "—"} sublabel="average" />
              {band && <span className="mt-2 inline-block rounded-full px-2.5 py-1 text-[10px] font-bold" style={{ background: "color-mix(in srgb, var(--acc) 12%, transparent)", color: "var(--acc-deep)" }}>{band.label}</span>}
            </div>
            <div className="text-center">
              <Ring value={data.attendance.rate} size={96} stroke={9} color={data.attendance.rate >= 90 ? "var(--success)" : "var(--warning)"} label={`${data.attendance.rate}`} sublabel="attend %" />
              <span className="mt-2 inline-block rounded-full px-2.5 py-1 text-[10px] font-bold" style={{ background: "color-mix(in srgb, var(--acc) 12%, transparent)", color: "var(--acc-deep)" }}>
                {data.attendance.total} days
              </span>
            </div>
          </div>
        </section>

        <section className="op-card p-5">
          <p className="type-overline">Identity &amp; contact</p>
          <ul className="mt-3.5 space-y-3">
            {[
              { icon: Mail, label: data.student.email ?? "—" },
              { icon: GraduationCap, label: `${data.enrollment.sectionLabel} · Class teacher ${data.enrollment.classTeacher?.fullName ?? "—"}` },
              { icon: Users, label: `Guardian: ${data.student.guardianName ?? "not recorded"}` },
              { icon: Phone, label: data.student.guardianPhone ?? "no guardian phone" },
              { icon: MapPin, label: data.student.address ?? "no address on file" },
            ].map((r, i) => (
              <li key={i} className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl" style={{ background: "color-mix(in srgb, var(--acc) 10%, transparent)", color: "var(--acc-deep)" }}>
                  <r.icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                </span>
                <span className="type-body-sm truncate" title={r.label}>{r.label}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* U3D — director-issued password reset for the student account */}
        <ResetPasswordCard
          userId={`U-${data.student.id}`}
          displayName={titleCaseName(data.student.fullName)}
          email={data.student.email}
        />

        <section className="op-card p-5">
          <p className="type-overline">School journey</p>
          <ol className="mt-3.5 space-y-0">
            {data.history.slice().reverse().map((h) => (
              <li key={h.academicYearId} className="relative pl-6 pb-3.5 last:pb-0">
                <span className="absolute left-0 top-1 h-2.5 w-2.5 rounded-full" style={{ background: "var(--acc-2)" }} />
                <span className="absolute left-[4.5px] top-4 bottom-0 w-px" style={{ background: "color-mix(in srgb, var(--acc) 25%, transparent)" }} />
                <p className="type-body-sm font-semibold">{h.academicYearId} · {h.sectionLabel}</p>
                <p className="type-caption font-data type-num">
                  Roll {String(h.rollNumber).padStart(2, "0")}{h.snapshot ? ` · avg ${h.snapshot.average}% · rank ${h.snapshot.rank}` : ""}
                </p>
              </li>
            ))}
            <li className="relative pl-6">
              <span className="absolute left-0 top-1 h-2.5 w-2.5 rounded-full" style={{ background: "var(--acc-2)" }} />
              <p className="type-body-sm font-semibold">{data.enrollment.academicYearId} · {data.enrollment.sectionLabel} <span className="type-caption font-normal">(current)</span></p>
            </li>
          </ol>
        </section>
      </div>
    </div>
  );
}

/* ============ Academics ============ */
function AcademicsTab({ data }: { data: WorkspaceData }) {
  return (
    <div className="space-y-5">
      <section>
        <header className="flex items-center justify-between mb-3.5 px-1">
          <div>
            <p className="type-overline">{data.enrollment.academicYearId} · {data.enrollment.sectionLabel}</p>
            <h2 className="type-h2 mt-1 font-bricolage">Per-subject results</h2>
          </div>
          <span className="type-caption font-data type-num">
            {data.subjects.reduce((n, s) => n + s.results.length, 0)} published marks
          </span>
        </header>
        {data.subjects.every((s) => s.results.length === 0) ? (
          <div className="op-card">
            <EmptyState icon={Trophy} title="No published results yet" hint="Results appear here as teachers publish assessments." />
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {data.subjects.map((s) => {
              const total = s.results.reduce((n, r) => n + r.score, 0);
              const max = s.results.reduce((n, r) => n + r.max, 0);
              const avg = max > 0 ? Math.round((total / max) * 1000) / 10 : null;
              const band = avg !== null ? gradeBandLocal(avg) : null;
              return (
                <section key={s.assignmentId} className="relative op-card overflow-hidden">
                  <div className="absolute left-0 top-0 bottom-0 w-1.5 rounded-l-3xl" style={{ background: s.subject.color }} />
                  <div className="p-4 pl-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl" style={{ background: `color-mix(in srgb, ${s.subject.color} 14%, transparent)`, color: s.subject.color }}>
                          <SubjectIcon icon={s.subject.icon} className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="type-h3 truncate">{s.subject.name}</p>
                          <p className="type-caption truncate">{s.teacher?.fullName}</p>
                        </div>
                      </div>
                      {avg !== null && (
                        <div className="text-right shrink-0">
                          <p className="font-data type-h2 type-num" style={{ color: s.subject.color, fontWeight: 700 }}>{avg}<span className="type-caption">%</span></p>
                          <p className="type-caption">{band?.label}</p>
                        </div>
                      )}
                    </div>
                    {s.results.length > 0 ? (
                      <ul className="mt-3.5 space-y-1.5">
                        {s.results.slice(0, 4).map((r, i) => {
                          const pctv = Math.round((r.score / r.max) * 100);
                          return (
                            <li key={i} className="flex items-center gap-3 rounded-xl px-2 py-1.5" style={{ background: "var(--surface-flat)" }}>
                              <span className="type-body-sm font-medium flex-1 truncate">{r.name}</span>
                              <span className="type-caption font-data type-num shrink-0">{new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                              <span className="font-data type-body-sm font-semibold type-num shrink-0 w-14 text-right">{r.score}/{r.max}</span>
                              <span className="h-1.5 w-14 rounded-full overflow-hidden shrink-0" style={{ background: "var(--muted)" }}>
                                <span className="block h-full rounded-full" style={{ width: `${pctv}%`, background: s.subject.color }} />
                              </span>
                            </li>
                          );
                        })}
                        {s.results.length > 4 && (
                          <li className="type-caption px-2 pt-0.5">+{s.results.length - 4} earlier assessment{s.results.length - 4 === 1 ? "" : "s"}</li>
                        )}
                      </ul>
                    ) : (
                      <p className="type-caption mt-3">No published results for this subject yet.</p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </section>

      {/* year-by-year history */}
      <section>
        <header className="flex items-center gap-2 mb-3.5 px-1">
          <History className="h-4 w-4" strokeWidth={1.75} style={{ color: "var(--acc-deep)" }} />
          <h2 className="type-h2 font-bricolage">Academic history — archived snapshots</h2>
        </header>
        {data.history.length === 0 ? (
          <div className="op-card">
            <EmptyState icon={History} title="First year at Comboni" hint="Earlier years appear here as the student advances, preserved exactly as recorded." />
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {data.history.map((h) => (
              <section key={h.academicYearId} className="op-card p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="type-overline">{h.academicYearId}</p>
                    <p className="type-h3 mt-1">{h.sectionLabel} · Roll {String(h.rollNumber).padStart(2, "0")}</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ background: "color-mix(in srgb, var(--acc) 10%, transparent)", color: "var(--acc-deep)" }}>
                    <Lock className="h-3 w-3" strokeWidth={1.75} /> Read-only
                  </span>
                </div>
                {h.snapshot ? (
                  <>
                    <div className="mt-4 grid grid-cols-3 gap-2">
                      {[
                        { label: "Average", value: `${h.snapshot.average}%` },
                        { label: "Attendance", value: `${h.snapshot.attendance}%` },
                        { label: "Rank", value: h.snapshot.rank },
                      ].map((st) => (
                        <div key={st.label} className="rounded-2xl p-3 text-center" style={{ background: "color-mix(in srgb, var(--acc) 7%, transparent)" }}>
                          <p className="font-data type-h3 type-num" style={{ fontWeight: 700 }}>{st.value}</p>
                          <p className="type-caption">{st.label}</p>
                        </div>
                      ))}
                    </div>
                    <ul className="mt-4 space-y-1.5">
                      {h.snapshot.subjects.map((sub) => {
                        const maxSub = Math.max(...h.snapshot!.subjects.map((x) => x.average), 1);
                        return (
                          <li key={sub.name} className="flex items-center gap-3">
                            <span className="type-caption w-[118px] truncate shrink-0">{sub.name}</span>
                            <span className="h-1.5 flex-1 rounded-full overflow-hidden" style={{ background: "var(--muted)" }}>
                              <span className="block h-full rounded-full" style={{ width: `${(sub.average / maxSub) * 100}%`, background: "var(--acc)" }} />
                            </span>
                            <span className="font-data type-caption font-semibold type-num w-10 text-right">{sub.average}</span>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="type-caption mt-3.5 pt-3" style={{ borderTop: "1px dashed color-mix(in srgb, var(--acc) 25%, transparent)" }}>
                      Class teacher: {h.snapshot.classTeacher}
                    </p>
                  </>
                ) : (
                  <p className="type-caption mt-3">No snapshot was archived for this year.</p>
                )}
              </section>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ============ Attendance ============ */
function AttendanceTab({ data }: { data: WorkspaceData }) {
  const ledger = data.attendanceLedger;
  const months = useMemo(() => [...new Set(ledger.map((l) => l.date.slice(0, 7)))].sort(), [ledger]);
  const [calMonth, setCalMonth] = useState("");
  // default the calendar to the most recent month on record (adjusted during render)
  if (!calMonth && months.length > 0) {
    setCalMonth(months[months.length - 1]);
  }
  const activeMonth = calMonth || (months[months.length - 1] ?? "");

  const dayMap = useMemo(() => {
    const map = new Map<string, { present: number; absent: number; late: number; excused: number }>();
    for (const l of ledger) {
      const key = l.date.slice(0, 10);
      const e = map.get(key) ?? { present: 0, absent: 0, late: 0, excused: 0 };
      if (l.status === "PRESENT") e.present++;
      else if (l.status === "ABSENT") e.absent++;
      else if (l.status === "LATE") e.late++;
      else if (l.status === "EXCUSED") e.excused++;
      map.set(key, e);
    }
    return map;
  }, [ledger]);

  function shiftMonth(delta: number) {
    if (!activeMonth) return;
    const [y, m] = activeMonth.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    setCalMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }

  let calCells: (number | null)[] = [];
  if (activeMonth) {
    const [y, m] = activeMonth.split("-").map(Number);
    const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday-first
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    calCells = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
    while (calCells.length % 7 !== 0) calCells.push(null);
  }

  const stats = data.attendance;
  const shownLog = ledger.slice(0, 60);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <section className="op-card p-4 flex items-center gap-4">
          <Ring value={stats.rate} size={68} stroke={7} color="var(--acc)" label={`${stats.rate}`} />
          <div>
            <p className="type-overline">Attendance</p>
            <p className="type-caption font-data type-num mt-1">{stats.total} school days this year</p>
          </div>
        </section>
        {([
          { label: "Present", value: stats.present, color: "var(--success)", icon: CheckCircle2 },
          { label: "Absent", value: stats.absent, color: "var(--danger)", icon: AlertTriangle },
          { label: "Late", value: stats.late, color: "var(--warning)", icon: Clock },
          { label: "Excused", value: stats.excused, color: "var(--info)", icon: FileQuestion },
        ] as const).map((s) => (
          <section key={s.label} className="op-card p-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl" style={{ background: `color-mix(in srgb, ${s.color} 12%, transparent)`, color: s.color }}>
                <s.icon className="h-4 w-4" strokeWidth={1.75} />
              </span>
              <p className="type-overline">{s.label}</p>
            </div>
            <p className="font-data type-h2 mt-2.5 type-num" style={{ color: s.color, fontWeight: 700 }}>{s.value}</p>
            <p className="type-caption font-data type-num">{stats.total ? Math.round((s.value / stats.total) * 100) : 0}% of days</p>
          </section>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <section className="lg:col-span-2 op-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="type-overline">Calendar</p>
              <h2 className="type-h2 mt-1 font-bricolage">
                {activeMonth ? new Date(`${activeMonth}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : "No records"}
              </h2>
            </div>
            <div className="flex gap-1.5">
              <button onClick={() => shiftMonth(-1)} className="flex h-8 w-8 items-center justify-center rounded-xl bg-card animate-micro hover:bg-[color-mix(in_srgb,var(--acc)_12%,transparent)]" style={{ boxShadow: "inset 0 0 0 1.5px var(--border)" }} aria-label="Previous month">
                <ChevronLeft className="h-4 w-4" strokeWidth={2} />
              </button>
              <button onClick={() => shiftMonth(1)} className="flex h-8 w-8 items-center justify-center rounded-xl bg-card animate-micro hover:bg-[color-mix(in_srgb,var(--acc)_12%,transparent)]" style={{ boxShadow: "inset 0 0 0 1.5px var(--border)" }} aria-label="Next month">
                <ChevronRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-center">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
              <span key={i} className="type-caption py-1 font-bold">{d}</span>
            ))}
            {calCells.map((day, i) => {
              if (day === null) return <span key={`e-${i}`} />;
              const key = `${activeMonth}-${String(day).padStart(2, "0")}`;
              const e = dayMap.get(key);
              if (!e) {
                return (
                  <span key={key} className="aspect-square rounded-xl flex items-center justify-center type-caption font-data type-num" style={{ background: "var(--surface-flat)", color: "var(--muted-foreground)" }}>
                    {day}
                  </span>
                );
              }
              const worst = e.absent > 0 ? "ABSENT" : e.late > 0 ? "LATE" : e.excused > 0 && e.present === 0 ? "EXCUSED" : "PRESENT";
              const color = STATUS_COLOR[worst];
              return (
                <span
                  key={key}
                  className="aspect-square rounded-xl flex items-center justify-center font-data text-[12px] font-bold type-num animate-standard"
                  style={{ background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}
                  title={`${e.present} present · ${e.late} late · ${e.absent} absent · ${e.excused} excused`}
                >
                  {day}
                </span>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-2.5">
            {Object.entries(STATUS_COLOR).map(([st, c]) => (
              <span key={st} className="inline-flex items-center gap-1.5 type-caption">
                <span className="h-2.5 w-2.5 rounded-md" style={{ background: `color-mix(in srgb, ${c} 16%, transparent)`, boxShadow: `inset 0 0 0 1.5px ${c}` }} />
                {st.toLowerCase()}
              </span>
            ))}
          </div>
        </section>

        <section className="lg:col-span-3 op-card overflow-hidden">
          <header className="flex items-center justify-between px-5 pt-5 pb-3">
            <div>
              <p className="type-overline">Detailed log</p>
              <h2 className="type-h2 mt-1 font-bricolage">Day by day</h2>
            </div>
            <span className="type-caption font-data type-num">{ledger.length} records</span>
          </header>
          {ledger.length === 0 ? (
            <EmptyState icon={CalendarCheck} title="No attendance recorded yet" hint="Records build up as the homeroom teacher takes the daily register." />
          ) : (
            <ScrollArea className="h-[420px]">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-5">Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden sm:table-cell">Note</TableHead>
                    <TableHead className="pr-5 hidden sm:table-cell">Recorded by</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shownLog.map((l, i) => (
                    <TableRow key={i} className="hover:bg-[color-mix(in_srgb,var(--acc)_5%,transparent)]">
                      <TableCell className="pl-5 font-data type-body-sm type-num whitespace-nowrap">
                        {new Date(l.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
                      </TableCell>
                      <TableCell><StatusPill status={l.status} size="sm" /></TableCell>
                      <TableCell className="hidden sm:table-cell type-caption">{l.note ?? "—"}</TableCell>
                      <TableCell className="pr-5 hidden sm:table-cell type-caption">{l.teacher ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {ledger.length > shownLog.length && (
                <p className="type-caption px-5 py-3">Showing the latest {shownLog.length} of {ledger.length} records.</p>
              )}
            </ScrollArea>
          )}
        </section>
      </div>
    </div>
  );
}

/* ============ Timetable ============ */
function TimetableTab({ lessons }: { lessons: LessonSlot[] }) {
  const now = new Date();
  const todayDow = now.getDay();
  const [day, setDay] = useState(todayDow >= 1 && todayDow <= 5 ? todayDow : 1);
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const dayLessons = lessons.filter((l) => l.dayOfWeek === day).sort((a, b) => a.startMinutes - b.startMinutes);
  const isToday = day === todayDow;

  return (
    <div className="op-card overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-3">
        <div>
          <p className="type-overline">{isToday ? "Today" : "Selected day"}</p>
          <h2 className="type-h2 mt-1 font-bricolage">{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][day]} schedule</h2>
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Select weekday">
          {[1, 2, 3, 4, 5].map((d) => (
            <button
              key={d}
              onClick={() => setDay(d)}
              className={cn("h-8 px-3.5 rounded-full type-body-sm font-semibold animate-micro", day === d ? "text-white" : "")}
              style={day === d ? { background: TAN_GRAD } : { background: "var(--surface-flat)", color: "var(--muted-foreground)" }}
              aria-pressed={day === d}
            >
              {["Mon", "Tue", "Wed", "Thu", "Fri"][d - 1]}
            </button>
          ))}
        </div>
      </header>
      {dayLessons.length === 0 ? (
        <EmptyState icon={CalendarClock} title="No lessons this day" hint="Free day — no classes scheduled." />
      ) : (
        <ol className="px-3 pb-4 space-y-1.5">
          {dayLessons.map((lesson) => {
            const done = lesson.endMinutes < minutesNow && isToday;
            const live = isToday && lesson.startMinutes <= minutesNow && minutesNow < lesson.endMinutes;
            return (
              <li
                key={lesson.slotId}
                className="relative flex items-center gap-4 rounded-2xl px-3 py-2.5 animate-micro transition-colors hover:bg-[color-mix(in_srgb,var(--acc)_6%,transparent)]"
                style={live ? { background: `color-mix(in srgb, ${lesson.subject.color} 10%, transparent)`, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${lesson.subject.color} 30%, transparent)` } : undefined}
              >
                <div className="w-[74px] shrink-0 text-right">
                  <p className="font-data text-[12.5px] font-bold type-num" style={{ color: live ? lesson.subject.color : "var(--foreground)" }}>{fmtClock(lesson.startMinutes)}</p>
                  <p className="type-caption text-[10px] font-data">{lesson.endMinutes - lesson.startMinutes} min</p>
                </div>
                <div className="h-10 w-1.5 rounded-full shrink-0" style={{ background: done ? "color-mix(in srgb, var(--muted-foreground) 25%, transparent)" : lesson.subject.color }} />
                <div className="flex-1 flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl shrink-0" style={{ background: `color-mix(in srgb, ${lesson.subject.color} 14%, transparent)`, color: lesson.subject.color }}>
                    <SubjectIcon icon={lesson.subject.icon} className="h-[18px] w-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <p className={cn("type-body-sm font-semibold truncate", done && "opacity-55")}>{lesson.subject.name}</p>
                    <p className="type-caption truncate">{lesson.teacher?.fullName ?? "—"} · {lesson.room}</p>
                  </div>
                </div>
                {live && <span className="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold text-white" style={{ background: lesson.subject.color }}>LIVE</span>}
                {done && <span className="shrink-0 type-caption">done</span>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/* ============ Teachers — arch cards ============ */
function TeachersTab({ data }: { data: WorkspaceData }) {
  const rows = data.subjects.map((s) => ({ teacher: s.teacher, subject: s.subject })).filter((r) => r.teacher);
  if (rows.length === 0) {
    return <div className="op-card"><EmptyState icon={GraduationCap} title="No teachers assigned" hint="Teachers appear once subject assignments exist for this section." /></div>;
  }
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {rows.map(({ teacher, subject }) => (
        <section key={`${teacher!.id}-${subject.id}`} className="op-card op-lift pt-8 pb-5 px-5 animate-standard overflow-hidden relative">
          <div className="relative flex flex-col items-center text-center gap-2">
            <InitialsAvatar name={teacher!.fullName} size={56} />
            <p className="type-h3 truncate w-full">{teacher!.fullName}</p>
            <p className="type-caption truncate">{teacher!.title} · {teacher!.subjectTaught}</p>
            <div className="mt-1"><SubjectChip subject={subject} size="sm" /></div>
          </div>
          <div className="mt-4 space-y-2 border-t border-border pt-3.5 w-full">
            <a href={`mailto:${teacher!.email}`} className="flex items-center gap-2.5 type-caption hover:opacity-80">
              <Mail className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} style={{ color: "var(--acc-deep)" }} /> <span className="truncate">{teacher!.email}</span>
            </a>
            <p className="flex items-center gap-2.5 type-caption">
              <Phone className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} style={{ color: "var(--acc-deep)" }} /> {teacher!.phone}
            </p>
          </div>
        </section>
      ))}
    </div>
  );
}

/* ============ Requests ============ */
function RequestsTab({ data }: { data: WorkspaceData }) {
  if (data.requests.length === 0) {
    return (
      <div className="op-card">
        <EmptyState icon={FileQuestion} title="No requests submitted" hint="Requests the student sends to staff appear here with their response." />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {data.requests.map((r) => {
        const meta = REQUEST_TYPE_META[r.type] ?? { label: r.type.replace(/_/g, " "), icon: FileQuestion };
        return (
          <section key={r.id} className="op-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl" style={{ background: "color-mix(in srgb, var(--acc) 10%, transparent)", color: "var(--acc-deep)" }}>
                  <meta.icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </span>
                <div>
                  <p className="type-h3">{meta.label}</p>
                  <p className="type-caption font-data type-num">
                    Submitted {new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    {r.absenceDate ? ` · absence ${new Date(r.absenceDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
                  </p>
                </div>
              </div>
              <StatusPill status={r.status} />
            </div>
            <p className="type-body-sm mt-3.5 rounded-2xl p-3.5 leading-relaxed" style={{ background: "var(--surface-flat)" }}>{r.body}</p>
            {r.response && (
              <div className="mt-3 rounded-2xl p-3.5 flex gap-3" style={{ background: "var(--success-soft)" }}>
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} style={{ color: "var(--success)" }} />
                <div>
                  <p className="type-body-sm font-semibold" style={{ color: "var(--success)" }}>Response — {r.handledBy?.fullName ?? "staff"}</p>
                  <p className="type-body-sm mt-0.5">{r.response}</p>
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/* ============ Communication ============ */
function CommunicationTab({ data }: { data: WorkspaceData }) {
  const nav = useNav();
  if (data.conversations.length === 0) {
    return (
      <div className="op-card">
        <EmptyState icon={MessageSquare} title="No conversations yet" hint="Class groups and direct messages involving this student appear here." />
      </div>
    );
  }
  return (
    <div className="op-card overflow-hidden">
      <header className="px-5 pt-5 pb-3">
        <p className="type-overline">Conversations</p>
        <h2 className="type-h2 mt-1 font-bricolage">Where this student talks</h2>
      </header>
      <ul className="px-3 pb-4">
        {data.conversations.map((c) => {
          const Icon = c.type === "CLASS_GROUP" ? Users : c.type === "SUBJECT_GROUP" ? BookOpen : MessageSquare;
          return (
            <li key={c.id}>
              <button onClick={() => nav.navigate("chat")} className="w-full flex items-center gap-3 rounded-2xl p-3 text-left animate-micro hover:bg-[color-mix(in_srgb,var(--acc)_6%,transparent)]">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl" style={{ background: "color-mix(in srgb, var(--acc) 10%, transparent)", color: "var(--acc-deep)" }}>
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="type-body-sm font-semibold truncate">{c.title}</p>
                  <p className="type-caption truncate">{c.lastMessage || "No messages yet"}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0" style={{ color: "var(--muted-foreground)" }} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ============ Documents ============ */
function DocumentsTab({ data }: { data: WorkspaceData }) {
  const { toast } = useToast();
  if (data.documents.length === 0) {
    return (
      <div className="op-card">
        <EmptyState icon={FileText} title="No documents on file" hint="Transcripts, certificates and letters live here with access-level control." />
      </div>
    );
  }
  return (
    <div className="op-card overflow-hidden">
      <header className="px-5 pt-5 pb-3">
        <p className="type-overline">Records</p>
        <h2 className="type-h2 mt-1 font-bricolage">Documents</h2>
      </header>
      <ul className="px-3 pb-4">
        {data.documents.map((d) => {
          const Icon = DOC_TYPE_ICON[d.type] ?? File;
          const access = ACCESS_META[d.accessLevel] ?? { bg: "var(--muted)", fg: "var(--muted-foreground)", icon: Lock };
          return (
            <li key={d.id}>
              <button
                onClick={() => toast({ title: "Opening document", description: d.title })}
                className="w-full flex items-center gap-3 rounded-2xl p-3 text-left animate-micro hover:bg-[color-mix(in_srgb,var(--acc)_6%,transparent)]"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl" style={{ background: "var(--surface-flat)", color: "var(--acc-deep)" }}>
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="type-body-sm font-semibold truncate">{d.title}</p>
                  <p className="type-caption font-data type-num">{d.type} · {new Date(d.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ background: access.bg, color: access.fg }}>
                  <access.icon className="h-3 w-3" strokeWidth={1.75} /> {d.accessLevel}
                </span>
                <ExternalLink className="h-4 w-4 shrink-0" strokeWidth={1.75} style={{ color: "var(--muted-foreground)" }} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ============ Achievements — petal cards ============ */
function AchievementsTab({ data }: { data: WorkspaceData }) {
  if (data.achievements.length === 0) {
    return (
      <div className="op-card">
        <EmptyState icon={Trophy} title="No achievements recorded" hint="Awards, commendations and club distinctions will celebrate this student here." />
      </div>
    );
  }
  return (
    <div className="grid sm:grid-cols-2 gap-4">
      {data.achievements.map((a) => {
        const color = TIER_COLOR[a.tier] ?? "var(--muted-foreground)";
        return (
          <section key={a.id} className="op-card relative p-5 overflow-hidden">
            <div className="absolute right-0 top-0 h-24 w-24 rounded-bl-[100%]" style={{ background: `color-mix(in srgb, ${color} 12%, transparent)` }} />
            <div className="relative flex items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl" style={{ background: `color-mix(in srgb, ${color} 15%, transparent)`, color }}>
                <SubjectIcon icon={a.icon} className="h-[22px] w-[22px]" />
              </span>
              <div className="min-w-0">
                <p className="type-h3">{a.title}</p>
                <p className="type-caption font-data type-num mt-0.5">{new Date(a.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
                <p className="type-body-sm mt-2" style={{ color: "var(--muted-foreground)" }}>{a.description}</p>
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ background: `color-mix(in srgb, ${color} 15%, transparent)`, color }}>
                  <Award className="h-3 w-3" strokeWidth={1.75} /> {a.tier}
                </span>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/* ============ Activity History — tangerine timeline ============ */
function ActivityTab({ data }: { data: WorkspaceData }) {
  if (data.audit.length === 0) {
    return (
      <div className="op-card">
        <EmptyState icon={ScrollText} title="No recorded changes yet" hint="Every edit to this student — roll numbers, records, promotions — is logged here." />
      </div>
    );
  }
  return (
    <div className="op-card overflow-hidden">
      <header className="px-5 pt-5 pb-3">
        <p className="type-overline">Audit trail</p>
        <h2 className="type-h2 mt-1 font-bricolage">Changes to this student</h2>
      </header>
      <ul className="px-5 pb-5 relative">
        <span className="absolute left-[38px] top-2 bottom-6 w-[3px] rounded-full" style={{ background: "color-mix(in srgb, var(--acc) 30%, transparent)" }} aria-hidden />
        {data.audit.map((a) => {
          const meta = AUDIT_META[a.action] ?? { color: "var(--muted-foreground)", label: a.action };
          return (
            <li key={a.id} className="relative flex items-center gap-3.5 py-2 animate-micro">
              <span className="relative z-[1] flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card" style={{ boxShadow: `inset 0 0 0 2.5px ${meta.color}`, color: meta.color }}>
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="type-body-sm">
                  <span className="rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider mr-1.5" style={{ background: `color-mix(in srgb, ${meta.color} 13%, var(--card))`, color: meta.color }}>{meta.label}</span>
                  {a.detail}
                </p>
                <p className="type-caption mt-0.5">{a.user?.displayName ?? "System"} · {a.entityType}</p>
              </div>
              <span className="type-caption font-data shrink-0 type-num" title={new Date(a.createdAt).toLocaleString()}>{timeAgo(a.createdAt)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ================= GUARDIAN TAB ================= */
function GuardianTab({ data, studentId, onLogged }: { data: WorkspaceData; studentId: string; onLogged: () => void }) {
  const { toast } = useToast();
  const [logOpen, setLogOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [unlinkFor, setUnlinkFor] = useState<NonNullable<WorkspaceData["student"]["guardianAccounts"]>[number] | null>(null);
  const { student, attendance } = data;
  const atRisk = attendance.rate < 85;
  const followUpCount = data.outreach.filter((o) => o.followUp).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* ---- left: contact card + outreach ledger ---- */}
      <div className="lg:col-span-7 space-y-5 min-w-0">
        {/* risk banner */}
        {atRisk && (
          <div className="rounded-3xl border p-4 flex flex-wrap items-center gap-3 animate-micro" style={{ borderColor: "color-mix(in srgb, var(--warning) 45%, var(--border))", background: "color-mix(in srgb, var(--warning) 9%, var(--card))" }}>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl shrink-0" style={{ background: "color-mix(in srgb, var(--warning) 18%, transparent)" }}>
              <AlertTriangle className="h-5 w-5" strokeWidth={2} style={{ color: "var(--warning)" }} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-bold font-bricolage">Attendance is {attendance.rate}% — below the 85% threshold</p>
              <p className="type-caption mt-0.5">{attendance.absent} absence{attendance.absent === 1 ? "" : "s"} and {attendance.late} late arrival{attendance.late === 1 ? "" : "s"} on record this year.</p>
            </div>
            <Button onClick={() => setLogOpen(true)} className="gap-2 h-9 animate-micro shrink-0 font-semibold text-white" style={{ background: "var(--acc-deep)" }}>
              <Phone className="h-4 w-4" strokeWidth={2} /> Log outreach
            </Button>
          </div>
        )}

        {/* ledger */}
        <div className="op-card overflow-hidden">
          <div className="px-5 pt-4 pb-3 border-b border-dashed flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="type-overline">Outreach ledger</p>
              <h3 className="type-h3 mt-1 font-bricolage">{data.outreach.length === 0 ? "No outreach on file" : `${data.outreach.length} conversation${data.outreach.length === 1 ? "" : "s"} logged`}</h3>
              {followUpCount > 0 && (
                <p className="type-caption mt-1">
                  <span className="font-bold" style={{ color: "var(--gold-700)" }}>{followUpCount} follow-up{followUpCount === 1 ? "" : "s"} planned</span> — keep the promise.
                </p>
              )}
            </div>
            {!atRisk && (
              <Button onClick={() => setLogOpen(true)} variant="outline" className="gap-2 h-9 animate-micro border-border bg-card">
                <Phone className="h-4 w-4" strokeWidth={1.9} /> Log outreach
              </Button>
            )}
          </div>
          {data.outreach.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={Phone}
                title="No outreach on file"
                hint="Calls, meetings, home visits and letters to this guardian are logged here — building the family-side record."
              />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {data.outreach.map((o) => (
                <OutreachRow key={o.id} entry={o} timeAgoFn={timeAgo} />
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* ---- right: guardian file card ---- */}
      <div className="lg:col-span-5 min-w-0">
        <div className="op-card relative overflow-hidden" style={{ borderColor: "color-mix(in srgb, var(--gold-500) 35%, var(--border))" }}>
          <div className="h-1.5 w-full" style={{ background: "var(--gold-600)" }} aria-hidden />
          <div className="absolute inset-0 crest-watermark opacity-[0.05] [background-size:200px] [background-position:right_-50px_bottom_-40px]" aria-hidden />
          <div className="relative p-5">
            <p className="type-overline">Guardian on file</p>
            <h3 className="type-h2 mt-1.5 font-bricolage">{student.guardianName ?? "No guardian recorded"}</h3>
            <p className="type-caption mt-1">Primary contact for {titleCaseName(student.fullName)}</p>

            <div className="mt-4 space-y-2.5">
            {/* ---- family portal accounts — link management ---- */}
            <div
              className="rounded-2xl border px-4 py-3.5"
              style={{ borderColor: "color-mix(in srgb, var(--success) 30%, var(--border))", background: "color-mix(in srgb, var(--success) 5%, transparent)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="type-caption font-bold uppercase tracking-wide flex items-center gap-1.5" style={{ color: "var(--success)" }}>
                  <HeartHandshake className="h-3.5 w-3.5" strokeWidth={2} /> Family portal
                </p>
                <button
                  onClick={() => setLinkOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11.5px] font-bold animate-micro op-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--success)]"
                  style={{ background: "color-mix(in srgb, var(--success) 14%, transparent)", color: "var(--success)" }}
                >
                  <Link2 className="h-3.5 w-3.5" strokeWidth={2.2} /> Link account
                </button>
              </div>
              {(student.guardianAccounts?.length ?? 0) === 0 ? (
                <p className="type-caption mt-2 leading-relaxed">
                  No portal account linked yet — link one so the family can follow report cards, attendance and class news from home.
                </p>
              ) : (
                <ul className="mt-2.5 space-y-2">
                  {student.guardianAccounts!.map((g) => (
                    <li key={g.linkId} className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2">
                      <InitialsAvatar name={g.name} color="var(--acc)" size={30} rounded="lg" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold truncate" title={g.name}>{g.name}</p>
                        <p className="type-caption truncate" title={`${g.relation} · ${g.email}`}>
                          {g.relation} · <span className="font-data text-[10.5px]">{g.email}</span>
                        </p>
                      </div>
                      <span
                        className="hidden sm:inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider shrink-0"
                        style={{ background: "color-mix(in srgb, var(--success) 12%, transparent)", color: "var(--success)" }}
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--success)" }} /> active
                      </span>
                      <button
                        onClick={() => setUnlinkFor(g)}
                        aria-label={`Unlink ${g.name}`}
                        title={`Unlink ${g.name} from ${student.fullName}`}
                        className="p-1.5 rounded-lg animate-micro op-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--danger)]"
                        style={{ color: "var(--danger)" }}
                      >
                        <Unlink className="h-4 w-4" strokeWidth={1.9} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="type-caption mt-2.5" style={{ color: "var(--muted-foreground)" }}>
                Linked accounts see this child&apos;s report card, attendance and averages — nothing else.
              </p>
            </div>
              <a
                href={student.guardianPhone ? `tel:${student.guardianPhone.replace(/\s/g, "")}` : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-2xl border border-border px-4 py-3 animate-micro",
                  student.guardianPhone && "op-lift hover:-translate-y-0.5 transition-[box-shadow,transform] focus-visible:ring-2 focus-visible:ring-[var(--acc)] focus-visible:outline-none",
                )}
                style={{ background: "var(--surface-flat)" }}
                aria-disabled={!student.guardianPhone}
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl shrink-0" style={{ background: "color-mix(in srgb, var(--success) 13%, transparent)" }}>
                  <Phone className="h-4 w-4" strokeWidth={1.9} style={{ color: "var(--success)" }} />
                </span>
                <div className="min-w-0">
                  <p className="type-caption">Phone</p>
                  <p className="font-data text-[14px] font-bold truncate type-num">{student.guardianPhone ?? "—"}</p>
                </div>
              </a>
              <div className="flex items-center gap-3 rounded-2xl border border-border px-4 py-3" style={{ background: "var(--surface-flat)" }}>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl shrink-0" style={{ background: "var(--acc-soft)" }}>
                  <MapPin className="h-4 w-4" strokeWidth={1.9} style={{ color: "var(--gold-600)" }} />
                </span>
                <div className="min-w-0">
                  <p className="type-caption">Home address</p>
                  <p className="text-[14px] font-semibold truncate">{student.address ?? "—"}</p>
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-dashed p-3.5" style={{ borderColor: "var(--border)" }}>
              <p className="type-caption leading-relaxed">
                Every outreach entry is written to the school audit trail — the family record stays verifiable,
                connected to attendance and academics.
              </p>
            </div>
          </div>
        </div>
      </div>

      {logOpen && (
        <OutreachDialog
          open
          onOpenChange={setLogOpen}
          studentId={studentId}
          guardianName={student.guardianName ?? "the guardian"}
          onLogged={onLogged}
        />
      )}
      <LinkGuardianDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        studentId={studentId}
        studentName={student.fullName}
        existingEmails={new Set(student.guardianAccounts?.map((g) => g.email) ?? [])}
        onLinked={() => {
          toast({ title: "Family portal linked", description: "The guardian now sees this child on their porch — they were notified." });
          onLogged();
        }}
      />
      <UnlinkConfirmDialog
        link={unlinkFor}
        studentId={studentId}
        studentName={student.fullName}
        onClose={() => setUnlinkFor(null)}
        onDone={() => {
          toast({ title: "Link removed", description: "The guardian was notified and no longer sees this child." });
          setUnlinkFor(null);
          onLogged();
        }}
      />
    </div>
  );
}

/* ================= link guardian dialog ================= */
const RELATION_OPTIONS = ["Mother", "Father", "Grandmother", "Grandfather", "Aunt", "Uncle", "Elder Brother", "Elder Sister", "Guardian"];

function LinkGuardianDialog({ open, onOpenChange, studentId, studentName, existingEmails, onLinked }: {
  open: boolean; onOpenChange: (v: boolean) => void;
  studentId: string; studentName: string; existingEmails: Set<string>;
  onLinked: () => void;
}) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [relation, setRelation] = useState("");
  const [picked, setPicked] = useState<{ id: string; name: string; email: string; linkCount: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // debounce the search box
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-guardians", debounced],
    queryFn: () => api<{ accounts: { id: string; name: string; email: string; linkCount: number }[]; total: number }>(`/api/admin/guardians?q=${encodeURIComponent(debounced)}`),
    enabled: open,
  });

  // reset when reopened
  useEffect(() => {
    if (open) { setQ(""); setPicked(null); setRelation(""); setFormError(null); }
  }, [open]);

  async function submit() {
    if (!picked) { setFormError("Pick a guardian account from the list."); return; }
    if (!relation) { setFormError("Choose how they are related to the student."); return; }
    setSubmitting(true); setFormError(null);
    try {
      await api(`/api/admin/students/${studentId}/guardian-links`, {
        method: "POST",
        body: JSON.stringify({ guardianUserId: picked.id, relation }),
      });
      onOpenChange(false);
      onLinked();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not create the link.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="op-acc-gold sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-bricolage">
            <UserRoundPlus className="h-[18px] w-[18px]" style={{ color: "var(--acc)" }} />
            Link a family portal account
          </DialogTitle>
          <DialogDescription>
            Give a guardian access to <span className="font-semibold text-foreground">{titleCaseName(studentName)}</span>&apos;s school record — report card, attendance and averages. They will be notified.
          </DialogDescription>
        </DialogHeader>

        {picked ? (
          <div className="rounded-2xl border p-3.5" style={{ borderColor: "color-mix(in srgb, var(--success) 35%, var(--border))", background: "color-mix(in srgb, var(--success) 6%, transparent)" }}>
            <div className="flex items-center gap-3">
              <InitialsAvatar name={picked.name} color="var(--acc)" size={40} rounded="lg" />
              <div className="min-w-0 flex-1">
                <p className="type-body-sm font-bold">{picked.name}</p>
                <p className="type-caption font-data truncate">{picked.email}</p>
              </div>
              <button
                onClick={() => setPicked(null)}
                className="text-[11.5px] font-bold underline underline-offset-2 animate-micro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)] rounded"
                style={{ color: "var(--muted-foreground)" }}
              >
                change
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4" style={{ color: "var(--muted-foreground)" }} />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search guardian accounts by name or email…"
                className="pl-9 rounded-full"
                aria-label="Search guardian accounts"
                autoFocus
              />
            </div>
            <ScrollArea className="mt-2.5 rounded-2xl border border-border" style={{ height: 220 }}>
              {isLoading ? (
                <div className="p-4 space-y-2">
                  <SkeletonBlock className="h-12 rounded-xl" /><SkeletonBlock className="h-12 rounded-xl" /><SkeletonBlock className="h-12 rounded-xl" />
                </div>
              ) : (data?.accounts.length ?? 0) === 0 ? (
                <p className="type-body-sm p-4 text-center" style={{ color: "var(--muted-foreground)" }}>
                  No guardian accounts{debounced ? ` matching “${debounced}”` : ""}. New portal accounts are created by the school office.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {data!.accounts.map((a) => {
                    const already = existingEmails.has(a.email);
                    return (
                      <li key={a.id}>
                        <button
                          onClick={() => { if (!already) setPicked(a); }}
                          disabled={already}
                          className={cn(
                            "w-full text-left px-3.5 py-3 flex items-center gap-3 animate-micro transition-colors",
                            already ? "opacity-45 cursor-not-allowed" : "hover:bg-[color-mix(in_srgb,var(--acc)_7%,transparent)] focus-visible:bg-[color-mix(in_srgb,var(--acc)_7%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--acc)]",
                          )}
                        >
                          <InitialsAvatar name={a.name} color="var(--acc)" size={34} rounded="lg" />
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold truncate">{a.name}</p>
                            <p className="type-caption font-data truncate">{a.email}</p>
                          </div>
                          <span className="type-caption shrink-0" style={{ color: "var(--muted-foreground)" }}>
                            {already ? "already linked" : `${a.linkCount} ${a.linkCount === 1 ? "child" : "children"}`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </ScrollArea>
          </div>
        )}

        <div>
          <Label className="type-caption">Relation to {titleCaseName(studentName).split(" ")[0]}</Label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {RELATION_OPTIONS.map((r) => (
              <button
                key={r}
                onClick={() => { setRelation(r); setFormError(null); }}
                aria-pressed={relation === r}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-[12px] font-semibold animate-micro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]",
                  relation === r ? "text-white" : "bg-card hover:bg-[color-mix(in_srgb,var(--acc)_8%,transparent)]",
                )}
                style={relation === r ? { background: TAN_GRAD, borderColor: "transparent" } : { borderColor: "var(--border)" }}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {formError && <p className="type-body-sm rounded-xl px-3 py-2" style={{ background: "var(--danger-soft)", color: "var(--danger)" }}>{formError}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button onClick={submit} disabled={submitting || !picked || !relation} className="gap-2 text-white" style={{ background: TAN_GRAD }}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
            Link account
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ================= unlink confirm ================= */
function UnlinkConfirmDialog({ link, studentId, studentName, onClose, onDone }: {
  link: { linkId: string; name: string; relation: string } | null;
  studentId: string; studentName: string;
  onClose: () => void; onDone: () => void;
}) {
  const [removing, setRemoving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function remove() {
    if (!link) return;
    setRemoving(true); setErr(null);
    try {
      await api(`/api/admin/students/${studentId}/guardian-links?linkId=${encodeURIComponent(link.linkId)}`, { method: "DELETE" });
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not remove the link.");
      setRemoving(false);
    }
  }

  return (
    <Dialog open={!!link} onOpenChange={(o) => { if (!o) { setErr(null); onClose(); } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-bricolage">
            <Unlink className="h-[18px] w-[18px]" style={{ color: "var(--danger)" }} />
            Remove the family link?
          </DialogTitle>
          <DialogDescription>
            {link ? (
              <>
                <span className="font-semibold text-foreground">{link.name}</span> ({link.relation.toLowerCase()}) will no longer see
                <span className="font-semibold text-foreground"> {titleCaseName(studentName)}</span>&apos;s report card, attendance or averages.
                The guardian is notified and the change is written to the audit log.
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>
        {err && <p className="type-body-sm rounded-xl px-3 py-2" style={{ background: "var(--danger-soft)", color: "var(--danger)" }}>{err}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={removing}>Keep the link</Button>
          <Button onClick={remove} disabled={removing} className="gap-2" style={{ background: "var(--danger)", color: "white" }}>
            {removing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4" />}
            Remove link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============ roll number dialog — white + tangerine focus ============ */
function RollDialog({ open, onOpenChange, studentId, studentName, sectionLabel, currentRoll, onDone }: {
  open: boolean; onOpenChange: (v: boolean) => void; studentId: string; studentName: string;
  sectionLabel: string; currentRoll: number; onDone: () => void;
}) {
  const { toast } = useToast();
  const [roll, setRoll] = useState(String(currentRoll));
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    const n = Number(roll);
    if (!Number.isInteger(n) || n < 1 || n > 999) {
      setFormError("Roll number must be a whole number between 1 and 999.");
      return;
    }
    setSubmitting(true); setConflict(null); setFormError(null);
    try {
      await api(`/api/admin/students/${studentId}/roll`, {
        method: "PUT",
        body: JSON.stringify({ rollNumber: n, reason: reason.trim() || undefined }),
      });
      onOpenChange(false);
      toast({ title: "Roll number updated", description: `${studentName} is now Roll No. ${String(n).padStart(2, "0")} — change recorded in the audit log.` });
      onDone();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not update the roll number.";
      if (/already taken/i.test(msg)) setConflict(msg);
      else setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="op-acc-gold sm:max-w-[460px] bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 font-bricolage">
            <span className="op-gem-sm">
              <Hash className="h-4 w-4" strokeWidth={2} />
            </span>
            Adjust roll number
          </DialogTitle>
          <DialogDescription>
            {studentName} · {sectionLabel}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-1">
          <div className="flex items-center justify-between rounded-2xl px-4 py-3" style={{ background: "color-mix(in srgb, var(--acc) 8%, transparent)" }}>
            <span className="type-body-sm">Current roll number</span>
            <span className="font-data type-h2 type-num" style={{ color: "var(--acc-deep)", fontWeight: 700 }}>{String(currentRoll).padStart(2, "0")}</span>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-roll" className="type-body-sm font-semibold">New roll number</Label>
            <Input
              id="new-roll"
              value={roll}
              onChange={(e) => setRoll(e.target.value.replace(/[^0-9]/g, ""))}
              inputMode="numeric"
              className="font-data type-num tabular-nums bg-card w-28 rounded-xl"
              style={{ boxShadow: "inset 0 0 0 1.5px color-mix(in srgb, var(--acc) 30%, transparent)" }}
              aria-label="New roll number"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="roll-reason" className="type-body-sm font-semibold">Reason <span className="type-caption font-normal">(recommended — goes to the audit log)</span></Label>
            <Textarea
              id="roll-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="e.g. Roster correction after reviewing the register order…"
              className="bg-card resize-none rounded-xl"
            />
          </div>
          {conflict && (
            <div className="flex gap-2.5 rounded-2xl p-3.5" style={{ background: "var(--warning-soft)" }} role="alert">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} style={{ color: "var(--warning)" }} />
              <div>
                <p className="type-body-sm font-semibold" style={{ color: "var(--warning)" }}>Roll number collision</p>
                <p className="type-body-sm mt-0.5">{conflict}</p>
                <p className="type-caption mt-1">Pick a different number, or open that student to re-arrange the pair.</p>
              </div>
            </div>
          )}
          {formError && (
            <p className="type-body-sm flex items-start gap-2 rounded-2xl p-3" style={{ background: "var(--danger-soft)", color: "var(--danger)" }} role="alert">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} /> {formError}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="bg-card border-border">Cancel</Button>
          <Button onClick={submit} disabled={submitting} className="gap-2 text-white" style={{ background: TAN_GRAD }}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> : <Hash className="h-4 w-4" strokeWidth={1.75} />}
            Save roll number
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============ move grade dialog ============ */
function MoveDialog({ open, onOpenChange, studentId, studentName, currentSectionLabel, onDone }: {
  open: boolean; onOpenChange: (v: boolean) => void; studentId: string; studentName: string;
  currentSectionLabel: string; onDone: () => void;
}) {
  const { toast } = useToast();
  const [gradeId, setGradeId] = useState("12");
  const [sectionId, setSectionId] = useState("12A");
  const [roll, setRoll] = useState("1");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function pickGrade(g: string) {
    setGradeId(g);
    setSectionId(GRADE_SECTION_MAP[g][0]);
  }

  async function submit() {
    const n = Number(roll);
    if (!Number.isInteger(n) || n < 1 || n > 999) {
      setFormError("Roll number must be a whole number between 1 and 999.");
      return;
    }
    setSubmitting(true); setFormError(null);
    try {
      await api(`/api/admin/students/${studentId}/roll`, {
        method: "POST",
        body: JSON.stringify({ action: "promote", gradeId, sectionId, rollNumber: n }),
      });
      onOpenChange(false);
      toast({ title: "Grade advancement recorded", description: `${studentName} now belongs to ${sectionId} — the prior year is preserved in history.` });
      onDone();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not complete the move.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="op-acc-gold sm:max-w-[480px] bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 font-bricolage">
            <span className="op-gem-sm">
              <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
            </span>
            Move grade
          </DialogTitle>
          <DialogDescription>
            {studentName} · currently {currentSectionLabel}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-1">
          <div className="flex gap-2.5 rounded-2xl p-3.5" style={{ background: "var(--info-soft)" }}>
            <History className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} style={{ color: "var(--info)" }} />
            <p className="type-body-sm" style={{ color: "var(--info)" }}>
              This archives the current year exactly as recorded and creates a fresh enrollment. Nothing is lost — the snapshot appears under Academic history.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="type-body-sm font-semibold">Target grade</Label>
              <Select value={gradeId} onValueChange={pickGrade}>
                <SelectTrigger className="bg-card"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.keys(GRADE_SECTION_MAP).map((g) => <SelectItem key={g} value={g}>Grade {g}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="type-body-sm font-semibold">Section</Label>
              <Select value={sectionId} onValueChange={setSectionId}>
                <SelectTrigger className="bg-card"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(GRADE_SECTION_MAP[gradeId] ?? []).map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="move-roll" className="type-body-sm font-semibold">Roll number in the new section</Label>
            <Input
              id="move-roll"
              value={roll}
              onChange={(e) => setRoll(e.target.value.replace(/[^0-9]/g, ""))}
              inputMode="numeric"
              className="font-data type-num tabular-nums bg-card w-28 rounded-xl"
              style={{ boxShadow: "inset 0 0 0 1.5px color-mix(in srgb, var(--acc) 30%, transparent)" }}
            />
          </div>
          {formError && (
            <p className="type-body-sm flex items-start gap-2 rounded-2xl p-3" style={{ background: "var(--danger-soft)", color: "var(--danger)" }} role="alert">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} /> {formError}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="bg-card border-border">Cancel</Button>
          <Button onClick={submit} disabled={submitting} className="gap-2 text-white" style={{ background: TAN_GRAD }}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> : <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />}
            Confirm move
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============ skeleton ============ */
function WorkspaceSkeleton() {
  return (
    <div className="op-acc-gold">
      <div className="h-44 rounded-b-[40px]" style={{ background: TAN_GRAD }}>
        <div className="mx-auto max-w-[1180px] px-4 sm:px-6 pt-10 pb-8 flex gap-5 items-end">
          <SkeletonBlock className="h-[96px] w-[76px] rounded-[1.5rem]" />
          <div className="flex-1 space-y-3">
            <SkeletonBlock className="h-8 w-64 rounded-xl" />
            <SkeletonBlock className="h-4 w-44 rounded-lg" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1180px] px-4 sm:px-6 py-3 flex gap-2">
        {[...Array(8)].map((_, i) => <SkeletonBlock key={i} className="h-9 w-[92px] rounded-full" />)}
      </div>
      <div className="mx-auto max-w-[1180px] px-4 sm:px-6 py-5 grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <SkeletonBlock className="h-64 rounded-3xl" />
          <SkeletonBlock className="h-52 rounded-3xl" />
        </div>
        <div className="space-y-5">
          <SkeletonBlock className="h-48 rounded-3xl" />
          <SkeletonBlock className="h-56 rounded-3xl" />
        </div>
      </div>
    </div>
  );
}
