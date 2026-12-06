"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarX, Check, CircleHelp, FileQuestion, FileText, Hourglass, PenSquare,
  Plus, Send, Sparkles, X,
} from "lucide-react";
import { api } from "@/lib/store";
import { EmptyState, ErrorState, SkeletonBlock } from "@/components/school/atoms";
import { DimMotes, SparkleStar } from "@/components/spatial/dimension";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// ---------- API payload types ----------
type RequestItem = {
  id: string; type: string; subjectId: string | null; absenceDate: string | null; slotId: string | null;
  body: string; status: string; response: string | null; handledById: string | null; handledAt: string | null;
  createdAt: string; handledBy: { fullName: string; title: string } | null;
};

// ---------- constants ----------
const REQUEST_TYPES = [
  { value: "ABSENCE_EXPLANATION", label: "Absence", icon: CalendarX, color: "#f43f5e", deep: "#be123c" },
  { value: "DOCUMENT", label: "Document", icon: FileText, color: "#14b8a6", deep: "#0f766e" },
  { value: "CORRECTION", label: "Correction", icon: PenSquare, color: "#f59e0b", deep: "#b45309" },
  { value: "OTHER", label: "Other", icon: CircleHelp, color: "#8b5cf6", deep: "#6d28d9" },
] as const;

const SUBJECTS = [
  { id: "MAT", name: "Mathematics" },
  { id: "PHY", name: "Physics" },
  { id: "CHE", name: "Chemistry" },
  { id: "BIO", name: "Biology" },
  { id: "ENG", name: "English" },
  { id: "CIV", name: "Civics & Ethical Education" },
  { id: "REL", name: "Religious Education" },
  { id: "PED", name: "Physical Education" },
];

function statusDot(status: string): { color: string; deep: string; label: string } {
  if (status === "APPROVED") return { color: "#10b981", deep: "#047857", label: "Approved" };
  if (status === "REJECTED" || status === "DECLINED") return { color: "#fb7185", deep: "#be123c", label: "Declined" };
  if (status === "UNDER_REVIEW") return { color: "#f59e0b", deep: "#b45309", label: "In review" };
  return { color: "#f59e0b", deep: "#b45309", label: "Pending" };
}

function subjectName(id: string | null): string {
  if (!id) return "—";
  return SUBJECTS.find((s) => s.id === id)?.name ?? id;
}

function fmtDateShort(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function todayStr(): string {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

// ============================================================
// SCREEN — THE PETITION DESK · PRISM v6 coral world.
// A conversation with the office over a coral grid floor:
// lifting card bubbles, deep-accent replies with glow,
// status keys, and a composer of colored type chips.
// ============================================================
export function StudentRequests() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery<{ requests: RequestItem[] }>({
    queryKey: ["student-requests"],
    queryFn: () => api<{ requests: RequestItem[] }>("/api/student/requests"),
  });

  // ---------- form state (lives inside the sheet) ----------
  const [sheetOpen, setSheetOpen] = useState(false);
  const [type, setType] = useState<string>("ABSENCE_EXPLANATION");
  const [subjectId, setSubjectId] = useState<string>("ENG");
  const [absenceDate, setAbsenceDate] = useState<string>(todayStr());
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function submit() {
    if (submitting || !body.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await api("/api/student/requests", {
        method: "POST",
        body: JSON.stringify({
          type,
          subjectId: type === "ABSENCE_EXPLANATION" ? subjectId : undefined,
          absenceDate: type === "ABSENCE_EXPLANATION" ? absenceDate : undefined,
          body: body.trim(),
        }),
      });
      toast({
        title: "Request submitted",
        description: type === "ABSENCE_EXPLANATION"
          ? "Your explanation is with the office for review."
          : "The office will get back to you soon.",
      });
      setBody("");
      setSheetOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["student-requests"] });
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : "Could not submit your request");
    } finally {
      setSubmitting(false);
    }
  }

  if (isLoading) return <RequestsSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;

  const requests = data?.requests ?? [];

  return (
    <div className="op-acc-coral relative px-4 pt-7 pb-6 max-w-xl mx-auto">
      {/* ---------- the dimensional scene — coral grid floor + drifting motes ---------- */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="dim-floor" style={{ bottom: 0, zIndex: -10, "--acc": "#f43f5e" } as React.CSSProperties} />
        <DimMotes count={6} color="rgba(244,63,94,.7)" />
      </div>
      {/* ---------- header rail ---------- */}
      <header className="relative px-2 pb-4 op-rise">
        <span aria-hidden className="dim-rays" style={{ "--acc": "#f43f5e" } as React.CSSProperties} />
        <SparkleStar color="#fda4af" size={13} className="right-[24%] top-[14%]" delay={0.5} />
        <SparkleStar color="#fecdd3" size={9} className="right-[11%] top-[60%]" delay={1.9} />
        <div className="op-rail">
          <div>
            <p className="op-rail-sub">Student office · talk</p>
            <h1
              className="dim-holo font-bricolage mt-1 text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02]"
              style={{ "--acc": "#f43f5e", "--acc-2": "#fda4af" } as React.CSSProperties}
            >
              Requests
            </h1>
          </div>
          <span className="op-chip py-1.5 px-3 text-[10px]">
            <span className="op-num">{requests.length}</span> on file
          </span>
        </div>
      </header>

      {/* ---------- the ONE coral button ---------- */}
      <button
        onClick={() => setSheetOpen(true)}
        className="op-btn op-rise-1 mt-2 w-full py-3.5 text-[13px]"
        aria-label="Start a new request"
      >
        <Plus className="h-5 w-5" strokeWidth={2.4} aria-hidden />
        New request
      </button>

      {/* ---------- the conversation — bubbles ---------- */}
      <section className="mt-6" aria-label="Submitted requests">
        {requests.length === 0 ? (
          <div className="op-card p-2">
            <EmptyState icon={Sparkles} title="No requests yet" hint="Send one — the office replies here" />
          </div>
        ) : (
          <ul className="space-y-6">
            {requests.map((r, i) => {
              const meta = REQUEST_TYPES.find((t) => t.value === r.type);
              const Icon = meta?.icon ?? FileQuestion;
              const dot = statusDot(r.status);
              return (
                <li
                  key={r.id}
                  className="op-rise flex flex-col gap-2.5"
                  style={{ animationDelay: `${Math.min(i, 6) * 60}ms` }}
                >
                  {/* thread head — icon + ref + status chip */}
                  <div className="flex items-center gap-2 pl-1">
                    <span
                      className="grid h-7 w-7 place-items-center rounded-full"
                      style={{ background: `color-mix(in srgb, ${dot.color} 14%, transparent)`, color: dot.color }}
                      aria-hidden
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
                    </span>
                    <span className="text-[9px] font-bold tracking-[0.18em] uppercase text-muted-foreground">
                      {meta?.label ?? "Request"}
                    </span>
                    <span className="op-num text-[9px] text-muted-foreground">
                      · {fmtDateShort(r.createdAt)}
                    </span>
                    {/* status = a colored gradient key (approved gets a green halo) */}
                    <span
                      className="op-chip op-chip-on ml-auto shrink-0 gap-1.5 py-1 px-2.5 text-[9px]"
                      role="status"
                      aria-label={`Status: ${dot.label}`}
                      style={{
                        "--acc": dot.color,
                        "--acc-deep": dot.deep,
                        ...(r.status === "APPROVED"
                          ? { boxShadow: "0 0 0 1.5px color-mix(in srgb, #10b981 45%, transparent), 0 0 16px -2px color-mix(in srgb, #10b981 55%, transparent)" }
                          : {}),
                      } as React.CSSProperties}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ background: dot.color }} aria-hidden />
                      {dot.label}
                    </span>
                  </div>

                  {/* my bubble — left, white slab that lifts */}
                  <div className="flex justify-start">
                    <div
                      className="op-card op-lift relative max-w-[86%] px-4 py-3"
                      style={{ borderRadius: "20px 20px 20px 6px" }}
                    >
                      {r.type === "ABSENCE_EXPLANATION" && r.absenceDate && (
                        <p className="op-rail-sub mb-1.5">
                          {`Missed ${subjectName(r.subjectId)} · ${fmtDateShort(r.absenceDate)}`}
                        </p>
                      )}
                      <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{r.body}</p>
                    </div>
                  </div>

                  {/* their bubble — right, deep accent */}
                  {r.response && (
                    <div className="flex justify-end">
                      <div
                        className="op-lift relative max-w-[86%] px-4 py-3 text-white"
                        style={{
                          borderRadius: "20px 20px 6px 20px",
                          background: "var(--acc-deep)",
                          boxShadow: "inset 0 1px 0 rgba(255, 255, 255, .22), 0 10px 26px -12px color-mix(in srgb, var(--acc) 60%, transparent)",
                        }}
                      >
                        <p className="mb-1.5 text-[8.5px] font-bold tracking-[0.16em] uppercase opacity-90">
                          {r.handledBy ? `${r.handledBy.title} · ${fmtDateShort(r.handledAt ?? r.createdAt)}` : "The office"}
                        </p>
                        <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{r.response}</p>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ============================================================
         THE SHEET — the request composer, flat, slides up
         ============================================================ */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          style={{ background: "rgba(0,0,0,0.45)" }}
          onClick={() => setSheetOpen(false)}
        >
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 38 }}
            className="op-sheet scroll-slim mx-auto max-h-[88dvh] w-full max-w-xl overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="New request"
          >
            {/* header — coral wash */}
            <div className="op-wash relative px-5 pb-3 pt-3">
              <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full" style={{ background: "color-mix(in srgb, var(--foreground) 18%, transparent)" }} />
              <button
                onClick={() => setSheetOpen(false)}
                className="absolute right-3.5 top-3.5 grid h-8 w-8 place-items-center rounded-full"
                style={{ background: "color-mix(in srgb, var(--foreground) 8%, transparent)" }}
                aria-label="Close"
              >
                <X className="h-4 w-4" strokeWidth={2.2} />
              </button>
              <p className="op-rail-sub">New request</p>
              <h2 className="font-bricolage mt-1 text-[22px] font-extrabold leading-tight">What do you need?</h2>
            </div>

            <div className="px-5 pb-6 pt-4">
              {/* type — colored chip keys */}
              <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Request type">
                {REQUEST_TYPES.map((t) => {
                  const active = type === t.value;
                  return (
                    <button
                      key={t.value}
                      role="radio"
                      aria-checked={active}
                      onClick={() => setType(t.value)}
                      className={`op-chip op-press flex-col${active ? " op-chip-on" : ""}`}
                      style={{
                        "--acc": t.color,
                        "--acc-deep": t.deep,
                        padding: "0.625rem 0.375rem",
                      } as React.CSSProperties}
                    >
                      <span
                        className={active ? "op-gem-sm" : "grid h-[2.25rem] w-[2.25rem] place-items-center rounded-[36%] text-muted-foreground"}
                        style={active ? undefined : { background: `color-mix(in srgb, ${t.color} 12%, transparent)`, color: t.color }}
                      >
                        <t.icon className="h-4 w-4" strokeWidth={1.9} />
                      </span>
                      <span className="text-[10.5px] font-semibold" style={{ color: active ? "#fff" : "var(--muted-foreground)" }}>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* fields */}
              <div className="mt-4 space-y-3.5">
                {type === "ABSENCE_EXPLANATION" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="req-subject" className="text-[8.5px] font-bold tracking-[0.18em] uppercase text-muted-foreground">Subject</label>
                      <Select value={subjectId} onValueChange={setSubjectId}>
                        <SelectTrigger id="req-subject" className="h-11 w-full rounded-xl">
                          <SelectValue placeholder="Choose a subject" />
                        </SelectTrigger>
                        <SelectContent>
                          {SUBJECTS.map((s) => (
                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="req-date" className="text-[8.5px] font-bold tracking-[0.18em] uppercase text-muted-foreground">Date</label>
                      <Input
                        id="req-date"
                        type="date"
                        value={absenceDate}
                        max={todayStr()}
                        onChange={(e) => setAbsenceDate(e.target.value)}
                        className="h-11 rounded-xl"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="req-body" className="text-[8.5px] font-bold tracking-[0.18em] uppercase text-muted-foreground">
                    {type === "ABSENCE_EXPLANATION" ? "Explanation" : "Message"}
                  </label>
                  <Textarea
                    id="req-body"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    rows={4}
                    disabled={submitting}
                    className="rounded-xl"
                    placeholder={
                      type === "ABSENCE_EXPLANATION"
                        ? "e.g. I was absent due to a medical appointment…"
                        : type === "CORRECTION"
                          ? "e.g. My Chemistry Test 2 score seems to miss a page…"
                          : "Tell the office what you need…"
                    }
                  />
                  {submitError && <p className="text-[11px] font-semibold" style={{ color: "var(--danger)" }}>{submitError}</p>}
                </div>

                {/* send — the coral capsule */}
                <button
                  onClick={submit}
                  disabled={!body.trim() || submitting}
                  className="op-btn w-full py-3.5 text-[13px] disabled:opacity-50 disabled:pointer-events-none"
                >
                  {submitting
                    ? <><Hourglass className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden /> Sending…</>
                    : <><Send className="h-4 w-4" strokeWidth={2.2} aria-hidden /> Send request</>}
                </button>
                <p className="flex items-center justify-center gap-1.5 text-[10.5px] text-muted-foreground">
                  <Check className="h-3 w-3" strokeWidth={2.2} aria-hidden />
                  {type === "ABSENCE_EXPLANATION" ? "Class teacher + office see this" : "Goes to the office"}
                </p>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}

// ---------- skeleton ----------
function RequestsSkeleton() {
  return (
    <div className="mx-auto max-w-xl px-4 pt-7 pb-6 space-y-5">
      <SkeletonBlock className="h-12 w-44 rounded-2xl" />
      <SkeletonBlock className="h-14 rounded-full" />
      {[...Array(3)].map((_, i) => (
        <div key={i} className="space-y-2.5">
          <SkeletonBlock className="h-7 w-40 rounded-full" />
          <SkeletonBlock className="h-20 w-[80%] rounded-[20px]" />
        </div>
      ))}
    </div>
  );
}
