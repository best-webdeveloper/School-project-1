"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  CalendarX, Check, CircleHelp, FileText, Inbox, PenSquare, Send, X,
  type LucideIcon,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import {
  EmptyState, ErrorState, InitialsAvatar, SkeletonBlock, titleCaseName,
} from "@/components/school/atoms";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/* ---------- exact API payload shape (verified against route) ---------- */
type QueueRequest = {
  id: string; studentId: string; type: string; subjectId: string | null; absenceDate: string | null; slotId: string | null;
  body: string; status: string; response: string | null; handledById: string | null; handledAt: string | null;
  createdAt: string;
  student: {
    id: string; fullName: string; firstName: string; sex: string; photoSynthetic: boolean;
    enrollments: { isCurrent: boolean; rollNumber: number; section: { name: string; gradeId: string; room?: string | null } }[];
  } | null;
};

type QueueData = { requests: QueueRequest[] };

const REQUEST_META: Record<string, { icon: typeof CalendarX; label: string; color: string }> = {
  ABSENCE_EXPLANATION: { icon: CalendarX, label: "Absence", color: "#e11d48" },
  DOCUMENT: { icon: FileText, label: "Document", color: "#0d9488" },
  CORRECTION: { icon: PenSquare, label: "Correction", color: "#d97706" },
  OTHER: { icon: CircleHelp, label: "Other", color: "#787f88" },
};

/** timeline gem colors — the status is the gem */
const STATUS_NODE: Record<string, { color: string; label: string }> = {
  PENDING: { color: "#f59e0b", label: "Awaiting you" },
  UNDER_REVIEW: { color: "#0d9488", label: "Under review" },
  APPROVED: { color: "#16a34a", label: "Approved" },
  REJECTED: { color: "#e11d48", label: "Declined" },
};

const SUBJECT_COLORS: Record<string, string> = {
  MAT: "#7A5C2E", PHY: "#A85B38", CHE: "#5B6D3C", BIO: "#3D6B5E", ENG: "#8C4A5E",
  CIV: "#6B5B8C", REL: "#B47F33", PED: "#4A6B8A",
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  return d === 1 ? "1d" : `${d}d`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** status-colored 3D gem vars (dark-mode safe tints via color-mix) */
function gemVars(color: string): React.CSSProperties {
  return {
    "--acc": color,
    "--acc-2": color,
    "--acc-deep": color,
    "--acc-soft": `color-mix(in srgb, ${color} 20%, transparent)`,
  } as React.CSSProperties;
}

// ============================================================
// SCREEN — coral accent · status timeline on floating cards
// ============================================================
export function TeacherRequests() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const nav = useNav();
  const [openId, setOpenId] = useState<string | null>(null);
  const [responseDraft, setResponseDraft] = useState("");
  const [acting, setActing] = useState<"APPROVED" | "REJECTED" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery<QueueData>({
    queryKey: ["teacher-requests"],
    queryFn: () => api<QueueData>("/api/teacher/requests"),
    refetchInterval: 30000,
  });

  const respond = useMutation({
    mutationFn: async (vars: { requestId: string; status: "APPROVED" | "REJECTED"; response: string }) =>
      api("/api/teacher/requests", {
        method: "POST",
        body: JSON.stringify(vars),
      }),
    onSuccess: (_d, vars) => {
      toast({
        title: vars.status === "APPROVED" ? "Request approved" : "Request declined",
        description: "The student has been notified automatically.",
      });
      setOpenId(null);
      setResponseDraft("");
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["teacher-requests"] });
      void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    },
    onError: (e) => setActionError(e instanceof Error ? e.message : "Could not record the decision"),
  });

  if (isLoading) return <QueueSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;

  const requests = data?.requests ?? [];
  const pending = requests.filter((r) => r.status === "PENDING");
  const reviewing = requests.filter((r) => r.status === "UNDER_REVIEW");

  function act(status: "APPROVED" | "REJECTED") {
    const target = requests.find((r) => r.id === openId);
    if (!target || acting) return;
    if (!responseDraft.trim()) {
      setActionError("Write a short reply — the student sees it word for word.");
      return;
    }
    setActionError(null);
    setActing(status);
    respond.mutate(
      { requestId: target.id, status, response: responseDraft.trim() },
      { onSettled: () => setActing(null) },
    );
  }

  return (
    <div className="op-acc-coral relative mx-auto w-full max-w-xl px-4 pb-6 pt-7">
      {/* ---------- header: coral counts ---------- */}
      <header className="op-rise px-1 pb-5">
        <div className="op-rail">
          <div>
            <p className="op-rail-sub">Review desk</p>
            <h1 className="font-bricolage op-text-grad mt-1 text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02]">Requests</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pending.length > 0 && (
              <span className="relative">
                <span className="op-pulse absolute inset-0 rounded-full" aria-hidden />
                <span className="op-chip-on op-chip relative py-1.5 px-3.5 text-[11px]">
                  <span className="op-num">{pending.length}</span> awaiting
                </span>
              </span>
            )}
            {reviewing.length > 0 && (
              <span className="op-chip py-1.5 px-3.5 text-[11px]">
                <span className="op-num">{reviewing.length}</span> in review
              </span>
            )}
            {requests.length === 0 && (
              <span className="op-chip py-1.5 px-3.5 text-[11px]" style={{ background: "var(--success-soft)", color: "var(--success)", borderColor: "color-mix(in srgb, var(--success) 25%, transparent)" }}>
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> All clear
              </span>
            )}
          </div>
        </div>
      </header>

      {/* ---------- the gem timeline ---------- */}
      {requests.length === 0 ? (
        <div className="op-card op-rise-1 p-6">
          <EmptyState
            icon={Inbox}
            title="The queue is clear"
            hint="Student requests land here for your decision."
          />
        </div>
      ) : (
        <section aria-label="Requests awaiting review" className="op-rise-1 space-y-3.5">
          {requests.map((r, idx) => {
            const meta = REQUEST_META[r.type] ?? REQUEST_META.OTHER;
            const node = STATUS_NODE[r.status] ?? { color: "#787f88", label: r.status };
            const enrollment = r.student?.enrollments.find((e) => e.isCurrent);
            const open = openId === r.id;
            const vars = gemVars(node.color);
            return (
              <motion.article
                key={r.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.05, 0.25), type: "spring", stiffness: 340, damping: 28 }}
                className="flex gap-3"
              >
                {/* the rail + status gem stop */}
                <div className="relative flex w-9 shrink-0 justify-center" style={vars}>
                  {idx < requests.length - 1 && (
                    <span
                      className="absolute bottom-[-14px] top-[42px] w-[2px] rounded-full"
                      style={{ background: "var(--op-edge-strong)" }}
                      aria-hidden
                    />
                  )}
                  <span className="relative z-10 grid place-items-center">
                    {r.status === "PENDING" && <span className="op-pulse absolute -inset-[5px] rounded-[40%]" aria-hidden />}
                    <span className="op-gem-sm">
                      <meta.icon className="h-4 w-4" strokeWidth={2} />
                    </span>
                  </span>
                </div>

                {/* the bubble card */}
                <div className={cn("op-card min-w-0 flex-1 overflow-hidden", open ? "op-card-e2" : "op-lift")}>
                  <button
                    onClick={() => { setOpenId(open ? null : r.id); setResponseDraft(""); setActionError(null); }}
                    aria-expanded={open}
                    className="w-full p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--acc)_40%,transparent)]"
                  >
                    <div className="flex items-center gap-3">
                      <InitialsAvatar
                        name={r.student?.fullName ?? "Unknown student"}
                        color={SUBJECT_COLORS[r.subjectId ?? ""] ?? "#fb7185"}
                        size={44}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <h2 className="font-bricolage truncate text-[15px] font-bold">{r.student ? titleCaseName(r.student.fullName) : "Unknown student"}</h2>
                          {enrollment && (
                            <span className="op-num text-[10.5px] font-semibold text-muted-foreground">
                              {enrollment.section.gradeId}{enrollment.section.name} · {String(enrollment.rollNumber).padStart(2, "0")}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                            style={{ background: `color-mix(in srgb, ${meta.color} 12%, transparent)`, color: meta.color, border: `1px solid color-mix(in srgb, ${meta.color} 25%, transparent)` }}
                          >
                            <meta.icon className="h-3.5 w-3.5" strokeWidth={2.25} />
                            {meta.label}
                          </span>
                          {r.type === "ABSENCE_EXPLANATION" && r.absenceDate && (
                            <span className="op-num text-[10.5px] text-muted-foreground">
                              missed {fmtDate(r.absenceDate)}
                            </span>
                          )}
                          <span className="op-num ml-auto shrink-0 text-[10px] font-bold" style={{ color: node.color }}>
                            {node.label} · {timeAgo(r.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <p className={cn("mt-2.5 text-[13px] leading-snug", !open && "line-clamp-2")} style={{ color: open ? "var(--foreground)" : "var(--muted-foreground)" }}>
                      “{r.body}”
                    </p>
                    {r.response && !open && (
                      <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Send className="h-3 w-3" strokeWidth={2.25} /> you replied
                      </p>
                    )}
                  </button>

                  {/* ---------- composer drawer ---------- */}
                  {open && (
                    <div className="op-wash border-t px-4 py-4" style={{ borderColor: "var(--op-edge)" }}>
                      {r.response && (
                        <div className="op-card mb-3 p-0 px-4 py-3">
                          <p className="op-rail-sub mb-1">Your reply</p>
                          <p className="text-[13px]">{r.response}</p>
                        </div>
                      )}
                      <Textarea
                        value={responseDraft}
                        onChange={(e) => { setResponseDraft(e.target.value); setActionError(null); }}
                        placeholder="e.g. Approved — bring the appointment card tomorrow."
                        rows={3}
                        aria-label="Reply to the student"
                      />
                      {actionError && (
                        <p className="mt-2 text-[12px] font-semibold" style={{ color: "var(--danger)" }} role="alert">{actionError}</p>
                      )}
                      <div className="mt-3 flex flex-wrap items-center gap-2.5">
                        <span className="op-acc-green">
                          <button
                            onClick={() => act("APPROVED")}
                            disabled={acting !== null}
                            className="op-btn h-10 px-5 text-[13px] disabled:opacity-50 disabled:pointer-events-none"
                          >
                            <Check className="h-4 w-4" strokeWidth={2.5} />
                            {acting === "APPROVED" ? "Approving…" : "Approve"}
                          </button>
                        </span>
                        <button
                          onClick={() => act("REJECTED")}
                          disabled={acting !== null}
                          className="op-btn op-btn-soft h-10 px-5 text-[13px] disabled:opacity-50 disabled:pointer-events-none"
                        >
                          <X className="h-4 w-4" strokeWidth={2.5} />
                          Decline
                        </button>
                        <button
                          onClick={() => nav.navigate("admin-student", { studentId: r.studentId })}
                          className="op-chip-ghost op-chip ml-auto h-10 px-4 text-[11px] font-bold"
                        >
                          Full record →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </motion.article>
            );
          })}
        </section>
      )}

      {/* ---------- minimal footnote ---------- */}
      <footer className="mt-5 flex items-center gap-2.5 px-2">
        <span className="op-gem-sm">
          <Send className="h-3.5 w-3.5" strokeWidth={2.25} />
        </span>
        <p className="text-[12px] text-muted-foreground">Decisions notify the student &amp; write to the audit log.</p>
      </footer>
    </div>
  );
}

// ---------- skeletons ----------
function QueueSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-6 pt-7" aria-busy="true" aria-label="Loading request queue">
      <SkeletonBlock className="h-16 rounded-[1.5rem]" />
      <div className="mt-5 space-y-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <SkeletonBlock className="h-9 w-9 rounded-[38%]" />
            <SkeletonBlock className="h-24 flex-1 rounded-[1.5rem]" />
          </div>
        ))}
      </div>
    </div>
  );
}
