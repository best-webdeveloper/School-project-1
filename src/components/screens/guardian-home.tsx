"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Award, CalendarCheck, FolderOpen, HeartHandshake, MessageSquare, PenSquare, Phone, ScrollText,
  UserRound, DoorOpen, GraduationCap, Landmark, MailCheck, Loader2,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { EmptyState, ErrorState, InitialsAvatar, Ring, SkeletonBlock, titleCaseName } from "@/components/school/atoms";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

/* ---------- exact API payload shape (verified against route) ---------- */
type Overview = {
  guardian: { name: string; year: string };
  children: {
    id: string; fullName: string; sex: string; relation: string; avatarColor: string | null;
    sectionLabel: string; stream: string | null; room: string | null; rollNumber: number;
    classTeacher: { fullName: string; subjectTaught: string } | null;
    attendance: { present: number; absent: number; late: number; excused: number; total: number; rate: number };
    average: number | null;
    rank: { position: number; total: number; percentile: number } | null;
    lastResults: { subject: string; color: string; assessment: string; score: number; max: number; pct: number; publishedAt: string | null }[];
    achievements: { title: string; tier: string; date: string }[];
    atRisk: boolean;
  }[];
  outreach: { id: string; studentName: string; channel: string; summary: string; outcome: string; followUp: boolean; by: string; createdAt: string }[];
  conversations: { id: string; with: string; lastMessage: { body: string; sentAt: string; fromMe: boolean } | null; unread: boolean }[];
};

/* per-child card tones — distinct from subject colors */
const CARD_TONES = ["#fb7185", "#f59e0b", "#8b5cf6", "#14b8a6", "#ec4899"];

const CHANNEL_ICON: Record<string, typeof Phone> = { PHONE: Phone, MEETING: UserRound, VISIT: DoorOpen, LETTER: PenSquare };
const OUTCOME_TONE: Record<string, { color: string; bg: string }> = {
  ACKNOWLEDGED: { color: "var(--success)", bg: "var(--success-soft)" },
  RESOLVED: { color: "var(--info)", bg: "var(--info-soft)" },
  FOLLOW_UP: { color: "var(--warning)", bg: "var(--warning-soft)" },
  NO_CONTACT: { color: "var(--danger)", bg: "var(--danger-soft)" },
};

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function relTime(iso: string) {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// ============================================================
// SCREEN — the family porch (OPALINE · rose)
// ============================================================
export function GuardianHome() {
  const { data, isLoading, error, refetch } = useQuery<Overview>({
    queryKey: ["guardian-overview"],
    queryFn: () => api<Overview>("/api/guardian/overview"),
  });
  const [messageFor, setMessageFor] = useState<Overview["children"][number] | null>(null);

  const familyStat = useMemo(() => {
    if (!data) return null;
    const kids = data.children.length;
    const atts = data.children.map((c) => c.attendance.rate).filter((r) => r > 0);
    const avgAtt = atts.length ? Math.round((atts.reduce((a, b) => a + b, 0) / atts.length) * 10) / 10 : null;
    const avgs = data.children.map((c) => c.average).filter((a): a is number => a !== null);
    const avgOf = avgs.length ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 10) / 10 : null;
    return { kids, avgAtt, avgOf };
  }, [data]);

  if (isLoading) return <PorchSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  if (data.children.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <EmptyState
          icon={HeartHandshake}
          title="No children linked yet"
          hint="No students linked yet. The office connects them — bring your family ID."
        />
      </div>
    );
  }

  return (
    <div className="op-acc-rose mx-auto w-full max-w-5xl px-3 pb-6 sm:px-6">
      {/* ---------- family banner — floating wash card ---------- */}
      <header className="op-card op-card-e2 op-wash op-rise relative mt-4 overflow-hidden px-6 py-7 text-center sm:px-10">
        <div className="relative z-10 flex flex-col items-center">
          <p className="op-rail-sub" style={{ color: "var(--acc-deep)" }}>
            The family porch · {data.guardian.year}
          </p>
          <h1 className="font-bricolage mt-2 font-extrabold leading-[1.05] text-[clamp(1.6rem,6vw,2.3rem)]">
            {greeting()}, <span className="op-text-grad">{titleCaseName(data.guardian.name)}</span>
          </h1>
          <p className="type-body-sm mt-2" style={{ color: "var(--muted-foreground)" }}>
            Their school life, in one place.
          </p>
          {familyStat && (
            /* the command deck — the family stats on stacked plates */
            <div className="op-deck relative mt-5" style={{ borderRadius: "1.2rem" }}>
              <div
                className="relative flex flex-wrap items-center justify-center gap-2 rounded-[1.2rem] px-3.5 py-2.5"
                style={{
                  border: "1px solid var(--op-edge)",
                  background: "var(--card)",
                }}
              >
                <span className="op-chip op-rise op-rise-1">
                  <HeartHandshake className="h-3.5 w-3.5" strokeWidth={1.9} />
                  {familyStat.kids} {familyStat.kids === 1 ? "child" : "children"} at the school
                </span>
                {familyStat.avgAtt !== null && (
                  <span className="op-chip op-rise op-rise-2">
                    <CalendarCheck className="h-3.5 w-3.5" strokeWidth={1.9} />
                    <span className="op-num dim-holo" style={{ "--acc": "#e11d48", "--acc-2": "#fda4af" } as React.CSSProperties}>{familyStat.avgAtt}%</span> family attendance
                  </span>
                )}
                {familyStat.avgOf !== null && (
                  <span className="op-chip op-rise op-rise-3">
                    <GraduationCap className="h-3.5 w-3.5" strokeWidth={1.9} />
                    <span className="op-num dim-holo" style={{ "--acc": "#e11d48", "--acc-2": "#fda4af" } as React.CSSProperties}>{familyStat.avgOf}%</span> family average
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* ---------- children cards ---------- */}
      <section className="op-rise op-rise-1 mt-6 grid gap-5 sm:grid-cols-2" aria-label="My children">
        {data.children.map((child, i) => (
          <ChildCard key={child.id} child={child} tone={CARD_TONES[i % CARD_TONES.length]} onMessage={() => setMessageFor(child)} />
        ))}
      </section>

      {/* ---------- ledger + conversations ---------- */}
      <section className="op-rise op-rise-2 mt-6 grid gap-5 lg:grid-cols-12">
        {/* from the school */}
        <div className="op-card lg:col-span-7 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="op-gem-sm">
              <Landmark className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <div>
              <h2 className="font-bricolage text-[16px] font-bold">From the school</h2>
              <p className="type-caption">Calls & conversations about your children.</p>
            </div>
          </div>
          <ul className="mt-4 space-y-3">
            {data.outreach.length === 0 && (
              <li className="rounded-[1rem] border border-dashed border-border p-5 text-center">
                <p className="type-body-sm" style={{ color: "var(--muted-foreground)" }}>
                  Nothing yet — records appear here.
                </p>
              </li>
            )}
            {data.outreach.map((o) => {
              const Icon = CHANNEL_ICON[o.channel] ?? Phone;
              const tone = OUTCOME_TONE[o.outcome] ?? OUTCOME_TONE.ACKNOWLEDGED;
              return (
                <li key={o.id} className="rounded-[1rem] p-4" style={{ background: "var(--background)", border: "1px solid var(--op-edge)" }}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: "var(--acc-soft)", color: "var(--acc-deep)" }}>
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
                    </span>
                    <p className="type-body-sm font-semibold">
                      {o.channel === "PHONE" ? "Phone call" : o.channel === "MEETING" ? "Meeting" : o.channel === "VISIT" ? "Home visit" : "Letter"}
                      {" · "}<span style={{ color: "var(--acc-deep)" }}>{titleCaseName(o.studentName)}</span>
                    </p>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded" style={{ background: tone.bg, color: tone.color }}>
                      {o.outcome.replace("_", " ")}
                    </span>
                    {o.followUp && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded" style={{ background: "var(--warning-soft)", color: "var(--warning)" }}>
                        follow-up owed
                      </span>
                    )}
                    <span className="type-caption ml-auto">{relTime(o.createdAt)} · by {o.by}</span>
                  </div>
                  <p className="type-body-sm mt-2 leading-relaxed" style={{ color: "var(--muted-foreground)" }}>{o.summary}</p>
                </li>
              );
            })}
          </ul>
        </div>

        {/* conversations */}
        <div className="op-card lg:col-span-5 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="op-acc-green op-gem-sm">
              <MessageSquare className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <div>
              <h2 className="font-bricolage text-[16px] font-bold">Conversations</h2>
              <p className="type-caption">Direct line to class teachers.</p>
            </div>
          </div>
          <ul className="mt-4 space-y-2.5">
            {data.conversations.length === 0 && (
              <li className="rounded-[1rem] border border-dashed border-border p-5 text-center">
                <p className="type-body-sm" style={{ color: "var(--muted-foreground)" }}>
                  No conversations yet — message from any child card.
                </p>
              </li>
            )}
            {data.conversations.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => useNav.getState().navigate("chat", { conversationId: c.id })}
                  className="w-full text-left rounded-[1rem] p-3.5 transition-all animate-micro hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                  style={{ background: "var(--background)", border: "1px solid var(--op-edge)" }}
                >
                  <div className="flex items-center gap-2">
                    <p className="type-body-sm font-semibold truncate">{c.with}</p>
                    {c.unread && <span className="h-2 w-2 rounded-full shrink-0" style={{ background: "var(--danger)" }} aria-label="unread" />}
                    <span className="type-caption ml-auto shrink-0">{c.lastMessage ? relTime(c.lastMessage.sentAt) : ""}</span>
                  </div>
                  {c.lastMessage && (
                    <p className="type-caption mt-1 line-clamp-2" style={{ color: "var(--muted-foreground)" }}>
                      {c.lastMessage.fromMe ? "You: " : ""}{c.lastMessage.body}
                    </p>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------- message dialog ---------- */}
      <MessageDialog child={messageFor} onClose={() => setMessageFor(null)} onSent={() => refetch()} />
    </div>
  );
}

/* ============================== child card ============================== */
function ChildCard({ child, tone, onMessage }: {
  child: Overview["children"][number];
  tone: string;
  onMessage: () => void;
}) {
  const nav = useNav();
  const attTone = child.attendance.rate >= 90 ? "var(--success)" : child.attendance.rate >= 85 ? "var(--warning)" : "var(--danger)";
  const avgTone = child.average === null ? "var(--muted-foreground)"
    : child.average >= 80 ? "var(--success)" : child.average >= 65 ? "var(--warning)" : "var(--danger)";
  // large numerals in the warning band get a darkened mix — AA-safe on light cards
  const avgNumTone = child.average !== null && child.average >= 65 && child.average < 80
    ? "color-mix(in srgb, var(--warning) 70%, #3a2c0a)" : avgTone;

  return (
    <article
      className="op-bevel dim-tilt op-lift relative overflow-hidden"
      style={{
        "--acc": tone,
        "--acc-2": `color-mix(in srgb, ${tone} 55%, #ffffff)`,
        "--acc-deep": `color-mix(in srgb, ${tone} 72%, #000000)`,
        "--acc-soft": `color-mix(in srgb, ${tone} 13%, transparent)`,
      } as React.CSSProperties}
    >
      {/* needs-attention rail — an amber lit edge on the card */}
      {child.atRisk && (
        <span
          className="dim-glow pointer-events-none absolute inset-y-3 left-0 z-10 w-[4.5px]"
          style={{ background: "#f59e0b", borderRadius: "0 999px 999px 0" }}
          aria-hidden
        />
      )}
      {/* photo top band — solid per-child tone */}
      <div className="relative h-[74px] overflow-hidden" style={{ background: "var(--acc-deep)", borderRadius: "1.75rem 1.75rem 0 0" }}>
        <span className="op-num absolute right-4 top-3.5 rounded-full bg-white/25 px-2.5 py-1 text-white uppercase" style={{ fontSize: "9px", letterSpacing: "0.16em" }}>
          your {child.relation.toLowerCase()}
        </span>
      </div>

      <div className="relative -mt-10 px-5 pb-6 sm:px-6">
        <div className="flex flex-wrap items-end gap-4">
          <div className="rounded-full ring-4 ring-card" style={{ background: "var(--card)" }}>
            <InitialsAvatar name={child.fullName} color={child.avatarColor ?? tone} size={72} rounded="full" />
          </div>
          <div className="min-w-[180px] flex-1 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => nav.navigate("guardian-child", { studentId: child.id })}
                className="font-bricolage text-[20px] font-extrabold text-left hover:underline underline-offset-4 decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] rounded"
                style={{ textDecorationColor: tone }}
                title={`Open ${titleCaseName(child.fullName)}'s full file`}
              >
                {titleCaseName(child.fullName)}
              </button>
              {child.atRisk && (
                <span className="op-chip op-acc-coral" style={{ fontSize: "10px", padding: "0.25rem 0.6rem" }}>
                  <CalendarCheck className="h-3 w-3" /> attendance needs attention
                </span>
              )}
            </div>
            <p className="op-num type-body-sm mt-1" style={{ color: "var(--muted-foreground)" }}>
              {child.sectionLabel}{child.stream ? ` · ${child.stream}` : ""} · Roll {String(child.rollNumber).padStart(2, "0")}
              {child.room ? ` · Room ${child.room}` : ""}
            </p>
            {child.classTeacher && (
              <p className="type-caption mt-1.5 inline-flex items-center gap-1.5 leading-relaxed">
                <UserRound className="h-3.5 w-3.5" style={{ color: tone }} />
                Class teacher: <span className="font-semibold">{child.classTeacher.fullName}</span>
                <span style={{ color: "var(--muted-foreground)" }}>· {child.classTeacher.subjectTaught}</span>
              </p>
            )}
          </div>
        </div>

        {/* quick stats rail — three quiet tiles */}
        <div className="mt-5 grid grid-cols-3 gap-3">
          <div
            className="rounded-[1rem] p-3 text-center"
            style={{
              background: `color-mix(in srgb, ${tone} 5%, var(--background))`,
              border: "1px solid var(--op-edge)",
            }}
          >
            <Ring value={child.attendance.rate} size={62} stroke={6} color={attTone} label={`${Math.round(child.attendance.rate)}`} sublabel="ATT %" />
            <p className="type-caption mt-1 font-medium" style={{ color: "var(--muted-foreground)" }}>
              {child.attendance.absent} absent · {child.attendance.late} late
            </p>
          </div>
          <div
            className="rounded-[1rem] p-4 flex flex-col items-center justify-center"
            style={{
              background: `color-mix(in srgb, ${tone} 5%, var(--background))`,
              border: "1px solid var(--op-edge)",
            }}
          >
            <p
              className="op-num text-[27px] font-bold leading-none"
              style={{ color: avgNumTone }}
            >
              {child.average !== null ? child.average.toFixed(1) : "—"}
              <span className="text-[13px] font-semibold" style={{ color: "var(--muted-foreground)" }}>%</span>
            </p>
            <p className="type-overline mt-1.5">Average</p>
          </div>
          <div
            className="rounded-[1rem] p-4 flex flex-col items-center justify-center"
            style={{
              background: `color-mix(in srgb, ${tone} 5%, var(--background))`,
              border: "1px solid var(--op-edge)",
            }}
          >
            <p
              className="op-num text-[27px] font-bold leading-none"
              style={{ color: tone }}
            >
              {child.rank ? child.rank.position : "—"}
              {child.rank && <span className="text-[13px] font-semibold" style={{ color: "var(--muted-foreground)" }}> / {child.rank.total}</span>}
            </p>
            <p className="type-overline mt-1.5">Class rank</p>
          </div>
        </div>

        {/* actions */}
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            onClick={() => nav.navigate("guardian-child", { studentId: child.id })}
            className="op-btn"
            style={{ padding: "0.55rem 1.05rem", fontSize: "12.5px" }}
          >
            <FolderOpen className="h-4 w-4" /> Open the file
          </button>
          <button
            onClick={() => nav.navigate("report-card", { studentId: child.id })}
            className="op-btn op-btn-soft"
            style={{ padding: "0.55rem 1.05rem", fontSize: "12.5px" }}
          >
            <ScrollText className="h-4 w-4" /> Report card
          </button>
          <button
            onClick={onMessage}
            className="op-btn op-btn-soft"
            style={{ padding: "0.55rem 1.05rem", fontSize: "12.5px" }}
          >
            <MessageSquare className="h-4 w-4" /> Message
          </button>
        </div>

        {/* commendations */}
        {child.achievements.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {child.achievements.map((a, i) => (
              <span key={i} className="op-acc-gold op-chip" style={{ fontSize: "11px" }}>
                <Award className="h-3.5 w-3.5" /> {a.title}
                <span className="font-bold uppercase tracking-wide opacity-70">· {a.tier}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

/* ============================== message dialog ============================== */
function MessageDialog({ child, onClose, onSent }: {
  child: Overview["children"][number] | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nav = useNav();
  const { toast } = useToast();
  const open = !!child;

  async function send(justOpen: boolean) {
    if (!child) return;
    if (!justOpen && text.trim().length === 0) {
      setErr("Write a short message first, or choose “Open the conversation”.");
      return;
    }
    setSending(true);
    setErr(null);
    try {
      const res = await api<{ conversationId: string; with: string }>("/api/guardian/message", {
        method: "POST",
        body: JSON.stringify({ studentId: child.id, message: justOpen ? undefined : text.trim() }),
      });
      toast({
        title: justOpen ? `Conversation with ${res.with} opened` : `Message sent to ${res.with}`,
        description: justOpen ? undefined : "The class teacher will reply in your Messages.",
      });
      setText("");
      onClose();
      onSent();
      if (justOpen) nav.navigate("chat", { conversationId: res.conversationId });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not send — please retry.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setText(""); setErr(null); onClose(); } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MailCheck className="h-[18px] w-[18px]" style={{ color: "var(--acc-deep)" }} />
            Message the class teacher
          </DialogTitle>
          <DialogDescription>
            {child ? (
              <>A direct note to <span className="font-semibold text-foreground">{child.classTeacher?.fullName ?? "the class teacher"}</span> about <span className="font-semibold text-foreground">{titleCaseName(child.fullName)}</span> ({child.sectionLabel}).</>
            ) : null}
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={text}
          onChange={(e) => { setText(e.target.value); setErr(null); }}
          placeholder="e.g. Thank you for calling about Kassa — he is feeling much better and will be back on Monday…"
          rows={5}
          className="resize-none"
          aria-label="Your message"
        />
        {err && <p className="type-body-sm rounded-lg px-3 py-2" style={{ background: "var(--danger-soft)", color: "var(--danger)" }}>{err}</p>}
        <DialogFooter className="flex-col sm:flex-row gap-2">
          <button onClick={() => send(true)} disabled={sending} className="op-btn op-btn-soft gap-2 sm:mr-auto" style={{ padding: "0.65rem 1.2rem", fontSize: "13px" }}>
            <MessageSquare className="h-4 w-4" /> Open the conversation
          </button>
          <button onClick={() => send(false)} disabled={sending} className="op-btn gap-2" style={{ padding: "0.65rem 1.2rem", fontSize: "13px" }}>
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenSquare className="h-4 w-4" />}
            Send note
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============================== skeleton ============================== */
function PorchSkeleton() {
  return (
    <div className="op-acc-rose mx-auto w-full max-w-5xl px-3 pb-6 sm:px-6" aria-busy="true" aria-label="Loading the family porch">
      <SkeletonBlock className="mt-4 h-48 rounded-[1.5rem]" />
      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="op-card overflow-hidden">
            <SkeletonBlock className="h-[74px] rounded-none" />
            <div className="-mt-10 space-y-4 p-6">
              <SkeletonBlock className="h-12 w-64 rounded-full" />
              <div className="grid grid-cols-3 gap-3">
                <SkeletonBlock className="h-28 rounded-[1rem]" /><SkeletonBlock className="h-28 rounded-[1rem]" /><SkeletonBlock className="h-28 rounded-[1rem]" />
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-12">
        <SkeletonBlock className="lg:col-span-7 h-48 rounded-[1.5rem]" />
        <SkeletonBlock className="lg:col-span-5 h-48 rounded-[1.5rem]" />
      </div>
    </div>
  );
}
