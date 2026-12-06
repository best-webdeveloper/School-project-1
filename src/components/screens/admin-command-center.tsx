"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity, ArrowRight, Bot, CalendarClock, Check, ClipboardCheck, CloudUpload,
  FileText, Gauge, GraduationCap, Images, Loader2, MessageSquare, Network,
  Newspaper, Plus, RefreshCw, Search, Settings2, Sparkles, Users, WandSparkles,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { ErrorState, InitialsAvatar, Ring } from "@/components/school/atoms";
import { useToast } from "@/hooks/use-toast";

const ACTIONS = [
  { key: "people", label: "People", hint: "Students + teachers", icon: Users, tint: "#C99A3B", target: "admin-students" },
  { key: "classes", label: "Classes", hint: "Sections + teachers", icon: Network, tint: "#5A8B73", target: "admin-sections" },
  { key: "results", label: "Results", hint: "Marks + publishing", icon: Gauge, tint: "#98724A", target: "admin-results" },
  { key: "attendance", label: "Attendance", hint: "Today’s register", icon: ClipboardCheck, tint: "#6D8C58", target: "admin-attendance" },
  { key: "timetable", label: "Timetable", hint: "Whole school", icon: CalendarClock, tint: "#7C8064", target: "admin-timetable" },
  { key: "publish", label: "Publish", hint: "News + gallery", icon: Newspaper, tint: "#B17057", target: "news-compose" },
] as const;

/* per-tile accent worlds — every command tile casts its own colored light */
const ACTION_WORLD: Record<string, { acc: string; acc2: string; deep: string }> = {
  people: { acc: "#C99A3B", acc2: "#EBD9A4", deep: "#8F6B1D" },
  classes: { acc: "#5A8B73", acc2: "#A9CBB9", deep: "#3C6650" },
  results: { acc: "#98724A", acc2: "#D8BC9C", deep: "#6B4E2E" },
  attendance: { acc: "#6D8C58", acc2: "#B7CDA6", deep: "#4C6438" },
  timetable: { acc: "#7C8064", acc2: "#BFC2AC", deep: "#565A42" },
  publish: { acc: "#B17057", acc2: "#E0B6A4", deep: "#7F4A36" },
};

/* decision severity — amber wants a look, coral wants it now */
const ATTENTION_META: Record<string, { icon: React.ComponentType<{ size?: number }>; acc: string; acc2: string; deep: string }> = {
  RESULTS: { icon: Gauge, acc: "#D97706", acc2: "#FCD34D", deep: "#92400E" },
  REQUESTS: { icon: FileText, acc: "#D97706", acc2: "#FCD34D", deep: "#92400E" },
  ATTENDANCE: { icon: ClipboardCheck, acc: "#C24C46", acc2: "#E89286", deep: "#8F342E" },
};
const ATTENTION_DEFAULT: { icon: React.ComponentType<{ size?: number }>; acc: string; acc2: string; deep: string } = { icon: Activity, acc: "#D97706", acc2: "#FCD34D", deep: "#92400E" };

type CommandData = {
  counts: { students: number; teachers: number; sections: number; pending: number };
  attendance: { present: number; late: number; absent: number; total: number; rate: number };
  attention: { id: string; kind: string; label: string; detail: string; target: string }[];
  recent: { id: string; action: string; detail: string; createdAt: string }[];
};

type ImportPlan = { summary: string; conflicts?: string[]; operations: unknown[] };
type AgentReply = {
  reply: string;
  mode: "local" | "remote";
  actions?: { label: string; command: string }[];
  plan?: ImportPlan;
};

export function AdminCommandCenter() {
  const nav = useNav();
  const reduce = useReducedMotion();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [command, setCommand] = useState("");
  const [messages, setMessages] = useState<{ role: "director" | "agent"; text: string; action?: string }[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [issuedCodes, setIssuedCodes] = useState<{ role: string; count: number; rows: { id: string; name: string; code: string; section?: string; homerooms?: string[] }[] } | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [pendingImport, setPendingImport] = useState<ImportPlan | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data, isLoading, error, refetch } = useQuery<CommandData>({
    queryKey: ["admin-control-center"],
    queryFn: () => api<CommandData>("/api/admin/control-center"),
    staleTime: 10_000,
    refetchInterval: 15_000,
  });

  const agent = useMutation({
    mutationFn: (text: string) => api<AgentReply>("/api/admin/ai", { method: "POST", body: JSON.stringify({ message: text }) }),
    onSuccess: (result, text) => {
      setMessages((prev) => [...prev, { role: "director", text }, { role: "agent", text: result.reply }]);
      if (result.actions?.[0]) nav.navigate(result.actions[0].command as never);
      queryClient.invalidateQueries({ queryKey: ["admin-control-center"] });
    },
    onError: (e) => toast({ title: "Command not completed", description: e instanceof Error ? e.message : "Try again." }),
  });

  const codeMutation = useMutation({
    mutationFn: (role: "STUDENT" | "TEACHER") => api<{ issued: unknown[] }>("/api/admin/access-codes", { method: "POST", body: JSON.stringify({ role, rotate: false }) }),
    onSuccess: (result, role) => {
      setIssuedCodes({ role, count: result.issued.length, rows: result.issued as { id: string; name: string; code: string; section?: string; homerooms?: string[] }[] });
      toast({ title: `${result.issued.length} ${role.toLowerCase()} codes ready`, description: "Existing codes were preserved. Rotate is a separate action." });
    },
    onError: (e) => toast({ title: "Could not issue codes", description: e instanceof Error ? e.message : "Try again." }),
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      if (!importFile) throw new Error("Choose a file first");
      const form = new FormData();
      form.append("file", importFile);
      const token = typeof window !== "undefined" ? sessionStorage.getItem("comboni_session_token") : null;
      const upload = await fetch("/api/uploads", { method: "POST", headers: token ? { "x-session-token": token } : undefined, body: form });
      const up = await upload.json();
      if (!upload.ok) throw new Error(up.error ?? "Upload failed");
      return api<AgentReply>("/api/admin/ai", { method: "POST", body: JSON.stringify({ action: "inspect-file", assetId: up.id, fileName: importFile.name }) });
    },
    onSuccess: (result) => {
      setMessages((prev) => [...prev, { role: "director", text: `Inspect ${importFile?.name ?? "file"}` }, { role: "agent", text: result.reply }]);
      setPendingImport(result.plan ?? null);
      toast({ title: result.plan ? "Import plan ready" : "File inspected", description: result.plan ? "Review the changes, then apply them explicitly." : "Connect SCHOOL_AI_URL for structured PDF extraction and apply." });
      queryClient.invalidateQueries({ queryKey: ["admin-control-center"] });
    },
    onError: (e) => toast({ title: "Import failed", description: e instanceof Error ? e.message : "Try another file." }),
  });

  const applyImportMutation = useMutation({
    mutationFn: () => {
      if (!pendingImport) throw new Error("No import plan to apply");
      return api<{ reply: string; applied: number }>("/api/admin/ai", { method: "POST", body: JSON.stringify({ action: "apply-plan", plan: pendingImport }) });
    },
    onSuccess: (result) => {
      setMessages((prev) => [...prev, { role: "agent", text: result.reply }]);
      setPendingImport(null);
      setImportOpen(false);
      setImportFile(null);
      toast({ title: "Import applied", description: `${result.applied} supported change(s) were written and audited.` });
      queryClient.invalidateQueries({ queryKey: ["admin-control-center"] });
    },
    onError: (e) => toast({ title: "Import not applied", description: e instanceof Error ? e.message : "Resolve conflicts and try again." }),
  });

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  }, []);

  if (isLoading) return <div className="mx-auto max-w-6xl p-6 space-y-4"><div className="h-40 rounded-[30px] bg-muted animate-pulse" /><div className="h-64 rounded-[30px] bg-muted animate-pulse" /></div>;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  function sendCommand(text = command) {
    const trimmed = text.trim();
    if (!trimmed || agent.isPending) return;
    setCommand("");
    agent.mutate(trimmed);
  }

  return (
    <div className="control-v3 min-h-full px-4 pb-8 pt-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex items-end justify-between gap-4 op-rise">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-muted-foreground"><span className="h-2 w-2 rounded-full bg-[#C99A3B]" />School control</div>
            <h1 className="mt-1 font-bricolage text-[clamp(1.8rem,5vw,2.6rem)] font-extrabold leading-none">{greeting}. <span className="dim-holo" style={{ "--acc": "#b45309", "--acc-2": "#fcd34d" } as React.CSSProperties}>Run the school.</span></h1>
          </div>
          <button onClick={() => refetch()} className="control-icon" aria-label="Refresh"><RefreshCw className={agent.isPending ? "animate-spin" : ""} size={18} /></button>
        </header>

        <section className="control-hero">
          <div className="control-orb control-orb-gold" />
          <div className="control-orb control-orb-green" />
          <div className="relative z-10 grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
            <div>
              <div className="flex items-center gap-2"><span className="control-ai-mark"><Sparkles size={17} /></span><span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#806B4A]">School AI</span><span className="control-live"><span /> ready</span></div>
              <h2 className="mt-3 max-w-xl font-bricolage text-[clamp(1.6rem,4vw,2.35rem)] font-extrabold leading-[1.04]">Tell the school what needs to happen.</h2>
              <p className="mt-2 max-w-xl text-[12px] leading-5 text-muted-foreground">Bulk imports, people, sections, teachers, timetable changes and corrections all use the same school graph.</p>
              {/* the AI well — recessed input, amber halo when it holds focus */}
              <div className="op-input mt-5 flex items-center gap-2 rounded-[22px]! p-2 transition-shadow focus-within:shadow-[0_0_0_1.5px_rgba(245,158,11,.62)]!" style={{ "--acc": "#f59e0b", "--acc-2": "#fcd34d", "--acc-deep": "#b45309" } as React.CSSProperties}>
                <Bot className="ml-2 shrink-0 text-[#8D6A34]" size={18} />
                <input value={command} onChange={(e) => setCommand(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") sendCommand(); }} placeholder="e.g. rename Dawit Tesfaye to Dawit T. Tesfaye" className="min-w-0 flex-1 bg-transparent px-2 py-3 text-[13px] font-medium outline-none" />
                <button onClick={() => sendCommand()} disabled={agent.isPending || !command.trim()} className="control-send">{agent.isPending ? <Loader2 size={17} className="animate-spin" /> : <ArrowRight size={17} />}</button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {["Generate student codes", "Open timetable", "Show missing results", "Find teacher assignments"].map((q) => <button key={q} onClick={() => sendCommand(q)} className="control-suggestion">{q}</button>)}
              </div>
            </div>
            <div className="control-graph">
              <div className="control-graph-core"><Network size={24} /><span>School graph</span><strong>{data.counts.students + data.counts.teachers + data.counts.sections}</strong></div>
              <GraphNode x="8%" y="10%" label="People" value={data.counts.students + data.counts.teachers} />
              <GraphNode x="68%" y="8%" label="Classes" value={data.counts.sections} />
              <GraphNode x="76%" y="65%" label="Attendance" value={`${data.attendance.rate}%`} />
              <GraphNode x="9%" y="68%" label="Pending" value={data.counts.pending} />
              <span className="control-link l1" /><span className="control-link l2" /><span className="control-link l3" /><span className="control-link l4" />
            </div>
          </div>
        </section>

        <section className="grid gap-3 op-rise op-rise-1 sm:grid-cols-3" style={{ "--acc": "#C99A3B", "--acc-2": "#EBD9A4", "--acc-deep": "#8F6B1D" } as React.CSSProperties}>
          <MiniMetric icon={Users} value={data.counts.students} label="Students" />
          <MiniMetric icon={GraduationCap} value={data.counts.teachers} label="Teachers" />
          <MiniMetric icon={Activity} value={`${data.attendance.rate}%`} label="Attendance today" />
        </section>

        {/* command tiles — the CSS 3D tilt/lift lives on a plain wrapper so framer's
            inline entrance transform can't defeat it (5-a lesson) */}
        <section className="grid gap-3 op-rise op-rise-2 sm:grid-cols-2 lg:grid-cols-3">
          {ACTIONS.map((a, i) => {
            const w = ACTION_WORLD[a.key];
            return (
              <div key={a.key} className="dim-tilt op-lift" style={{ "--acc": w.acc, "--acc-2": w.acc2, "--acc-deep": w.deep } as React.CSSProperties}>
                <motion.button initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.035 }} onClick={() => nav.navigate(a.target as never)} className="control-action op-bevel group relative h-full w-full text-left">
                  <span className="relative grid shrink-0 place-items-center">
                    <span className="op-gem"><a.icon size={21} /></span>
                  </span>
                  <span className="min-w-0 flex-1"><strong>{a.label}</strong><small>{a.hint}</small></span><ArrowRight size={16} className="text-muted-foreground" />
                </motion.button>
              </div>
            );
          })}
        </section>

        <section className="grid gap-4 op-rise op-rise-3 lg:grid-cols-[1.05fr_.95fr]">
          <div className="control-panel">
            <div className="flex items-center justify-between"><div><p className="control-kicker">Needs attention</p><h3 className="control-title">Only what needs a decision</h3></div><span className="control-count">{data.attention.length}</span></div>
            <div className="mt-4 space-y-2">
              {data.attention.length === 0 ? <EmptyLine icon={Check} text="Nothing urgent" /> : data.attention.slice(0, 8).map((a) => { const m = ATTENTION_META[a.kind] ?? ATTENTION_DEFAULT; const MIcon = m.icon; return <button key={a.id} onClick={() => nav.navigate(a.target as never)} className="attention-row op-card op-lift" style={{ "--acc": m.acc, "--acc-2": m.acc2, "--acc-deep": m.deep } as React.CSSProperties}><span className="op-gem-sm"><MIcon size={13} /></span><span className="min-w-0 flex-1"><strong>{a.label}</strong><small>{a.detail}</small></span><ArrowRight size={15} /></button>; })}
            </div>
          </div>

          <div className="control-panel op-card-e3">
            <div className="flex items-center justify-between"><div><p className="control-kicker">AI workspace</p><h3 className="control-title">Inspect a new school file</h3></div><button onClick={() => setImportOpen(true)} className="control-small-button"><CloudUpload size={15} /> Import</button></div>
            <div className="mt-4 control-import-card dim-sheen" onClick={() => setImportOpen(true)} role="button" tabIndex={0}>
              <div className="control-file-gem"><FileText size={22} /></div>
              <div><strong>Roster · teachers · timetable</strong><small>PDF, CSV or text → preview → validate → apply</small></div>
              <WandSparkles size={18} className="ml-auto text-[#9A6B20]" />
            </div>
            <div className="mt-3 flex flex-wrap gap-2"><button disabled={codeMutation.isPending} onClick={() => codeMutation.mutate("STUDENT")} className="control-small-button"><Users size={14} /> Student codes</button><button disabled={codeMutation.isPending} onClick={() => codeMutation.mutate("TEACHER")} className="control-small-button"><GraduationCap size={14} /> Teacher codes</button>{issuedCodes && <span className="self-center text-[9px] font-bold text-[#54715D]">{issuedCodes.count} issued</span>}</div>
            {issuedCodes && <div className="mt-3 max-h-44 overflow-y-auto rounded-2xl border border-border bg-muted/40 p-2">{issuedCodes.rows.slice(0, 60).map((r) => <div key={r.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5"><span className="min-w-0 flex-1 truncate text-[10px] font-semibold">{r.name}</span><span className="text-[9px] text-muted-foreground">{r.section ?? r.homerooms?.[0] ?? ""}</span><code className="rounded-lg bg-muted px-2 py-1 text-[10px] font-black tracking-[.12em]">{r.code}</code></div>)}</div>}
            <div className="mt-3 flex gap-2 text-[10px] text-muted-foreground"><span className="control-safe-dot" /> AI changes are staged, matched, conflict-checked and audited before apply.</div>
          </div>
        </section>

        <section className="control-panel op-rise op-rise-4">
          <div className="flex items-center justify-between"><div><p className="control-kicker">Conversation</p><h3 className="control-title">Last commands</h3></div><MessageSquare size={17} className="text-muted-foreground" /></div>
          <div className="mt-4 grid gap-2">
            {messages.length === 0 ? <EmptyLine icon={Search} text="Your AI commands will appear here" /> : messages.slice(-6).map((m, i) => <div key={i} className={m.role === "agent" ? "chat-bubble agent" : "chat-bubble director"}><span>{m.role === "agent" ? "AI" : "You"}</span><p>{m.text}</p></div>)}
          </div>
        </section>
      </div>

      {importOpen && <ImportDialog file={importFile} setFile={setImportFile} inputRef={fileRef} busy={importMutation.isPending} applying={applyImportMutation.isPending} plan={pendingImport} onClose={() => { setImportOpen(false); setImportFile(null); setPendingImport(null); }} onOpenFile={() => fileRef.current?.click()} onSubmit={() => importMutation.mutate()} onApply={() => applyImportMutation.mutate()} />}
    </div>
  );
}

function GraphNode({ x, y, label, value }: { x: string; y: string; label: string; value: string | number }) {
  return <div className="graph-node" style={{ left: x, top: y }}><span>{label}</span><strong>{value}</strong></div>;
}
function MiniMetric({ icon: Icon, value, label }: { icon: React.ComponentType<{ size?: number }>; value: string | number; label: string }) {
  return <div className="control-metric op-lift"><div className="op-gem-sm"><Icon size={15} /></div><strong>{value}</strong><small>{label}</small></div>;
}
function EmptyLine({ icon: Icon, text }: { icon: React.ComponentType<{ size?: number }>; text: string }) {
  return <div className="flex items-center gap-2 rounded-2xl bg-muted/40 px-3 py-3 text-[11px] text-muted-foreground"><Icon size={15} />{text}</div>;
}

function ImportDialog({ file, setFile, inputRef, busy, applying, plan, onClose, onOpenFile, onSubmit, onApply }: {
  file: File | null;
  setFile: (f: File | null) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  busy: boolean;
  applying: boolean;
  plan: ImportPlan | null;
  onClose: () => void;
  onOpenFile: () => void;
  onSubmit: () => void;
  onApply: () => void;
}) {
  const opCount = plan?.operations.length ?? 0;
  const conflicts = plan?.conflicts ?? [];
  return <div className="fixed inset-0 z-[70] grid place-items-center bg-black/30 p-4" role="dialog" aria-modal="true">
    <div className="op-card-e3 w-full max-w-lg rounded-[30px] border border-border bg-card p-5">
      <div className="flex items-center justify-between"><div><p className="control-kicker">Import studio</p><h3 className="control-title">{plan ? "Review school changes" : "Drop the school file"}</h3></div><button className="control-icon" onClick={onClose}>×</button></div>
      <input ref={inputRef} type="file" accept=".pdf,.csv,.txt" hidden onChange={(e) => { setFile(e.target.files?.[0] ?? null); }} />
      {!plan && <button onClick={onOpenFile} className="dim-sheen mt-5 flex w-full items-center gap-3 rounded-[24px] border border-dashed border-border bg-muted/40 p-5 text-left hover:bg-muted">
        <span className="control-action-gem"><CloudUpload size={19} /></span><span className="min-w-0"><strong className="block text-[13px]">{file?.name ?? "Choose PDF, CSV or TXT"}</strong><small className="mt-1 block text-[11px] text-muted-foreground">Roster, teacher assignments or timetable.</small></span>
      </button>}
      {plan ? <div className="mt-5 space-y-3">
        <div className="rounded-[22px] bg-muted p-4"><div className="flex items-center gap-2"><span className="control-safe-dot" /><strong className="text-[12px]">{opCount} supported change(s)</strong></div><p className="mt-2 text-[11px] leading-5 text-muted-foreground">{plan.summary}</p></div>
        {conflicts.length > 0 && <div className="rounded-[22px] border border-rose-200 bg-rose-50 p-4"><strong className="text-[11px] text-rose-800">{conflicts.length} conflict(s) — nothing will be applied until they are resolved.</strong><div className="mt-2 max-h-28 overflow-y-auto space-y-1 text-[10px] leading-4 text-rose-700">{conflicts.slice(0, 12).map((c, i) => <div key={i}>• {c}</div>)}</div></div>}
        <div className="rounded-2xl border border-border bg-muted/40 p-3 text-[10px] text-muted-foreground">The server re-checks every person, section, subject, assignment and timetable row before writing. Ambiguous records are rejected.</div>
      </div> : <div className="mt-4 rounded-2xl bg-muted p-3 text-[11px] leading-5 text-muted-foreground"><strong>Safety:</strong> the import is inspected first. Exact matches can be staged automatically; ambiguous rows become conflicts for the director to review.</div>}
      <div className="mt-5 flex justify-end gap-2"><button onClick={onClose} className="control-small-button">Close</button>{!plan ? <button disabled={!file || busy} onClick={onSubmit} className="control-small-button primary">{busy ? <><Loader2 size={15} className="animate-spin" /> Inspecting</> : <><WandSparkles size={15} /> Inspect with AI</>}</button> : <button disabled={applying || conflicts.length > 0} onClick={onApply} className="control-small-button primary">{applying ? <><Loader2 size={15} className="animate-spin" /> Applying</> : <><Check size={15} /> Apply plan</>}</button>}</div>
    </div>
  </div>;
}
