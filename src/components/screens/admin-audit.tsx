"use client";
import { useEffect, useMemo, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { ScrollText, Search, X, Filter, History } from "lucide-react";
import { api } from "@/lib/store";
import { InitialsAvatar, SkeletonBlock, ErrorState, EmptyState } from "@/components/school/atoms";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/* ---------------- types ---------------- */
type AuditRow = {
  id: string;
  user: { displayName: string; role: string } | null;
  action: string;
  entityType: string;
  entityId: string;
  detail: string;
  createdAt: string;
};
type AuditData = { logs: AuditRow[] };

const ACTIONS: { value: string; label: string; color: string }[] = [
  { value: "RESULT_PUBLISH", label: "Result published", color: "var(--success)" },
  { value: "RESULT_ENTER", label: "Marks entered", color: "#f59e0b" },
  { value: "ASSESSMENT_CREATE", label: "Assessment created", color: "#8b5cf6" },
  { value: "ATTENDANCE_EDIT", label: "Attendance edit", color: "var(--warning)" },
  { value: "ROLL_NUMBER_CHANGE", label: "Roll number change", color: "#14b8a6" },
  { value: "STUDENT_EDIT", label: "Student record edit", color: "#fb7185" },
  { value: "GRADE_ADVANCEMENT", label: "Grade advancement", color: "var(--success)" },
  { value: "ANNOUNCEMENT_PUBLISH", label: "Announcement published", color: "var(--gold-600)" },
  { value: "TEACHER_ASSIGN", label: "Teacher assigned", color: "#ec4899" },
  { value: "REQUEST_UPDATE", label: "Request update", color: "var(--warning)" },
  { value: "EVENT_CREATE", label: "Event created", color: "var(--gold-600)" },
  { value: "NEWS_PUBLISH", label: "News published", color: "var(--gold-600)" },
  { value: "GALLERY_ALBUM_CREATE", label: "Gallery album", color: "var(--gold-600)" },
  { value: "INTAKE_ENROLL", label: "New intake enrollment", color: "var(--success)" },
  { value: "OUTREACH_LOG", label: "Guardian outreach", color: "#14b8a6" },
  { value: "PASSWORD_RESET", label: "Password change", color: "var(--gold-600)" },
];

const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: "Super admin", ACADEMIC_ADMIN: "Academic admin", CLASS_TEACHER: "Class teacher",
  TEACHER: "Teacher", STUDENT: "Student",
};

function actionMeta(action: string) {
  return ACTIONS.find((a) => a.value === action) ?? { value: action, label: action, color: "var(--muted-foreground)" };
}

/** the stamped verb — CREATE green · UPDATE gold · DELETE rose · LOGIN slate */
function verbMeta(action: string): { verb: string; color: string } {
  if (action.includes("DELETE")) return { verb: "DELETE", color: "#e11d48" };
  if (action.includes("CREATE") || action.includes("ENROLL")) return { verb: "CREATE", color: "var(--success)" };
  if (action.includes("PUBLISH")) return { verb: "PUBLISH", color: "var(--success)" };
  if (action.includes("LOGIN") || action.includes("LOGOUT")) return { verb: "LOGIN", color: "var(--muted-foreground)" };
  return { verb: "UPDATE", color: "#f59e0b" };
}

/** actor ink — colored by role */
function roleInk(role: string | undefined): string {
  switch (role) {
    case "SUPER_ADMIN": return "#f59e0b";
    case "ACADEMIC_ADMIN": return "#0d9488";
    case "CLASS_TEACHER": return "#d97706";
    case "TEACHER": return "var(--success)";
    case "STUDENT": return "#64748b";
    default: return "#64748b";
  }
}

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

function dayKey(iso: string): string {
  return new Date(iso).toDateString();
}

function dayLabel(key: string): string {
  const d = new Date(key);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/* ================================================================== */
/* OPALINE AUDIT LOG — coral accent world. Timeline rail on op-cards.  */
/* ================================================================== */
export function AdminAudit() {
  const [action, setAction] = useState("all");
  const [qInput, setQInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");

  // debounce search 300ms
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(qInput), 300);
    return () => clearTimeout(t);
  }, [qInput]);

  const queryStr = useMemo(() => {
    const sp = new URLSearchParams();
    if (action !== "all") sp.set("action", action);
    if (debouncedQ.trim()) sp.set("q", debouncedQ.trim());
    return sp.toString();
  }, [action, debouncedQ]);

  const { data, isLoading, error, refetch, isFetching } = useQuery<AuditData>({
    queryKey: ["admin-audit", queryStr],
    queryFn: () => api<AuditData>(`/api/admin/audit${queryStr ? `?${queryStr}` : ""}`),
    placeholderData: keepPreviousData,
  });

  const filtered = useMemo(() => data?.logs ?? [], [data]);

  const grouped = useMemo(() => {
    const groups: { key: string; rows: AuditRow[] }[] = [];
    for (const l of filtered) {
      const k = dayKey(l.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.key === k) last.rows.push(l);
      else groups.push({ key: k, rows: [l] });
    }
    return groups;
  }, [filtered]);

  const hasFilters = action !== "all" || qInput.trim() !== "";

  function clearFilters() {
    setAction("all");
    setQInput("");
    setDebouncedQ("");
  }

  return (
    <div className="op-acc-coral pb-8">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 space-y-5">

        {/* ============ masthead — the record room ============ */}
        <header className="op-card op-card-e2 op-wash p-5 op-rise">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="op-rail-sub flex items-center gap-1.5" style={{ color: "var(--acc-deep)" }}>
                <History className="h-3 w-3" strokeWidth={2.2} /> The record — who did what, when
              </p>
              <h1 className="font-bricolage font-extrabold mt-1.5 leading-[1.04]" style={{ fontSize: "clamp(1.8rem,5vw,2.3rem)" }}>
                Audit <span className="op-text-grad">Log</span>
              </h1>
              <p className="op-num text-[11px] mt-1.5 text-muted-foreground">
                <span className="font-extrabold text-[15px]" style={{ color: "var(--acc-deep)" }}>{filtered.length}</span>{" "}
                {hasFilters ? "entries match your filters" : "entries on record"}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <Select value={action} onValueChange={setAction}>
                <SelectTrigger className="w-full sm:w-[220px] h-11 rounded-full bg-card text-[12px] font-semibold" aria-label="Filter by action">
                  <div className="flex items-center gap-2 min-w-0">
                    <Filter className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} style={{ color: "var(--acc-deep)" }} />
                    <SelectValue placeholder="All actions" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All actions</SelectItem>
                  {ACTIONS.map((a) => <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <div className="relative w-full sm:w-[240px]">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4" strokeWidth={2} style={{ color: "var(--acc-deep)" }} />
                <input
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  placeholder="Search detail, entity, person…"
                  aria-label="Search audit log"
                  className="op-input h-11 pl-11! rounded-full!"
                />
              </div>
            </div>
          </div>
          {hasFilters && (
            <div className="mt-4">
              <button
                onClick={clearFilters}
                className="op-chip py-1.5 px-3 text-[10px] font-bold"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} /> Clear filters
              </button>
            </div>
          )}
        </header>

        {/* ============ the timeline rail — chronological record ============ */}
        {error ? (
          <div className="op-card p-4"><ErrorState message={error.message} onRetry={refetch} /></div>
        ) : isLoading ? (
          <div className="op-card p-5 space-y-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="flex gap-4">
                <SkeletonBlock className="h-10 w-10 rounded-full shrink-0" />
                <div className="flex-1 space-y-2">
                  <SkeletonBlock className="h-4 w-2/3 rounded-lg" />
                  <SkeletonBlock className="h-3 w-1/2 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="op-card">
            <EmptyState
              icon={ScrollText}
              title="No matching activity"
              hint={hasFilters ? "Try widening the filter — or clear it to see the full trail." : "The audit trail fills up as staff work in the system."}
              action={hasFilters ? (
                <button onClick={clearFilters} className="op-btn op-btn-soft px-4 py-2 text-[12px]">
                  <X className="h-4 w-4" strokeWidth={1.75} /> Clear filters
                </button>
              ) : undefined}
            />
          </div>
        ) : (
          <section className={cn("op-card op-rise-1 overflow-hidden", isFetching && "opacity-60")} aria-label="Audit timeline">
            {/* verb legend */}
            <div className="px-5 pt-4 pb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {([
                { verb: "CREATE", color: "var(--success)" },
                { verb: "UPDATE", color: "#f59e0b" },
                { verb: "DELETE", color: "#e11d48" },
                { verb: "LOGIN", color: "var(--muted-foreground)" },
              ] as const).map((v) => (
                <span key={v.verb} className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="h-2 w-2 rounded-full" style={{ background: v.color }} aria-hidden />
                  {v.verb}
                </span>
              ))}
            </div>

            {/* the rail — one continuous coral wire with inked dots */}
            <div className="px-4 sm:px-5 py-4">
              {grouped.map((g) => (
                <div key={g.key}>
                  {/* day group header */}
                  <div className="flex items-center gap-2.5 px-1 pt-4 pb-2.5">
                    <span className="h-2 w-2 rotate-45 shrink-0" style={{ background: "var(--acc)" }} aria-hidden />
                    <p className="font-bricolage text-[13px] font-extrabold uppercase tracking-[0.12em] truncate">{dayLabel(g.key)}</p>
                    <span className="op-num text-[9px] font-bold shrink-0 tracking-[0.14em] text-muted-foreground">
                      {g.rows.length} EVENT{g.rows.length === 1 ? "" : "S"}
                    </span>
                    <div className="flex-1 min-w-6 h-px" style={{ background: "var(--border)" }} aria-hidden />
                  </div>
                  {/* one continuous wire per day */}
                  <div className="relative pl-8 pb-3">
                    <span className="absolute left-[13px] top-1 bottom-2 w-[3px] rounded-full" style={{ background: "color-mix(in srgb, var(--acc) 30%, transparent)" }} aria-hidden />
                    <ul>
                      {g.rows.map((l) => {
                        const meta = actionMeta(l.action);
                        const verb = verbMeta(l.action);
                        const ink = roleInk(l.user?.role);
                        return (
                          <li key={l.id} className="relative">
                            {/* node dot, inked by verb */}
                            <span
                              className="absolute -left-[27px] top-3.5 z-[1] h-3.5 w-3.5 rounded-full border-[3px] bg-card"
                              style={{ borderColor: verb.color }}
                              aria-hidden
                            />
                            <div className="op-card p-3.5 mb-2.5 last:mb-0">
                              {/* actor, inked by role */}
                              <div className="flex items-center gap-2.5">
                                <InitialsAvatar name={l.user?.displayName ?? "System"} size={28} color={ink} />
                                <div className="min-w-0 flex-1">
                                  <p className="text-[13px] font-semibold truncate font-bricolage">{l.user?.displayName ?? "System"}</p>
                                  <p className="text-[9px] font-bold uppercase tracking-[0.14em]" style={{ color: ink }}>
                                    {l.user ? (ROLE_LABEL[l.user.role] ?? l.user.role) : "automated"}
                                  </p>
                                </div>
                                <span className="op-num text-[10px] font-bold shrink-0" style={{ color: "var(--acc-deep)" }} title={new Date(l.createdAt).toLocaleString()}>
                                  {timeAgo(l.createdAt)}
                                </span>
                              </div>
                              {/* stamped verb + action label */}
                              <div className="mt-2 flex items-center gap-2 flex-wrap">
                                <span
                                  className="text-[9.5px] font-bold tracking-[0.18em] rounded-full px-2 py-0.5"
                                  style={{ color: verb.color, border: `1.5px solid color-mix(in srgb, ${verb.color} 40%, transparent)` }}
                                >
                                  {verb.verb}
                                </span>
                                <span className="text-[10.5px] font-semibold" style={{ color: meta.color }}>{meta.label}</span>
                              </div>
                              <p className="text-[12.5px] mt-1.5 leading-snug" style={{ overflowWrap: "anywhere" }}>{l.detail}</p>
                              <p className="op-num text-[9px] font-bold mt-1.5" style={{ color: "color-mix(in srgb, var(--acc-deep) 75%, transparent)" }}>
                                {l.entityType} · {l.entityId}
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
