"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowUp, Check, ChevronDown, Copy, FileWarning, Loader2, Paperclip,
  Sparkles, Trash2, X, Zap,
} from "lucide-react";
import { api, getClientSessionToken } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ============================================================
   The shared full-screen AI chat cockpit.
   Tiny header · full-screen message river · compact composer
   with upload · micro footer. Nothing else — the conversation
   IS the screen. Used by LUMEN (Director) and MENTOR (Teacher).
   ============================================================ */

export type AgentStep = { tool: string; label: string; detail: string; ok: boolean; ms: number; data?: unknown };

type ChatMsg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  steps: AgentStep[];
  uploads?: string[];
  createdAt?: string;
  pending?: boolean;
};

type UploadRef = {
  key: string;
  id?: string;
  fileName: string;
  kind?: string;
  charCount?: number;
  note?: string | null;
  uploading?: boolean;
  error?: string;
};

export type AiChatConfig = {
  endpoint: string;
  uploadEndpoint: string;
  aiName: string;
  aiTag: string;
  accent: "gold" | "emerald";
  placeholder: string;
  hint: string;
  suggestions: string[];
  footNote: string;
};

/* ---------- accent palettes (light values; dark variants in CSS) ---------- */
const ACCENTS = {
  gold: { a: "#f4bf58", b: "#b07a1c", ink: "#7a5512" },
  emerald: { a: "#31c08d", b: "#0b6b4b", ink: "#0b6b4b" },
} as const;

/* ---------- markdown table with a copy affordance ---------- */
function TableWrap({ children }: { children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLTableElement>(null);
  const copy = async () => {
    const rows = Array.from(ref.current?.querySelectorAll("tr") ?? []);
    const tsv = rows
      .map((tr) => Array.from(tr.querySelectorAll("th,td")).map((c) => (c.textContent ?? "").trim()).join("\t"))
      .join("\n");
    if (!tsv) return;
    try {
      await navigator.clipboard.writeText(tsv);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* clipboard unavailable */ }
  };
  return (
    <div className="ai-table-wrap">
      <table ref={ref}>{children}</table>
      <button onClick={copy} className="ai-table-copy" aria-label="Copy table" type="button">
        {copied ? <Check size={12} /> : <Copy size={12} />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

/* ---------- one collapsible step trail ---------- */
function StepTrail({ steps, live }: { steps: AgentStep[]; live?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  const bad = steps.filter((s) => !s.ok).length;
  const totalMs = steps.reduce((a, s) => a + (s.ms || 0), 0);
  return (
    <div className={cn("ai-steps", live && "ai-steps-live", open && "ai-steps-open")}>
      <button type="button" className="ai-steps-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Zap size={11} className={bad ? "ai-steps-zap-bad" : "ai-steps-zap"} />
        <span className="ai-steps-summary">
          {live ? "working" : steps.length} {steps.length === 1 ? "action" : "actions"}
          {bad > 0 && <em className="ai-steps-bad-count"> · {bad} flagged</em>}
          <span className="ai-steps-ms">{(totalMs / 1000).toFixed(1)}s</span>
        </span>
        <ChevronDown size={12} className={cn("ai-steps-chev", open && "rotate-180")} />
      </button>
      <div className="ai-steps-body">
        {steps.map((s, i) => (
          <div key={`${s.tool}-${i}`} className={cn("ai-step", !s.ok && "ai-step-bad")}>
            <span className={cn("ai-step-dot", s.ok ? "" : "bad", live && i === steps.length - 1 && "pulse")} />
            <span className="ai-step-label">{s.label}</span>
            <span className="ai-step-ms">{s.ms ? `${s.ms}ms` : ""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AiChat({ config }: { config: AiChatConfig }) {
  const acc = ACCENTS[config.accent];
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<UploadRef[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [liveSteps, setLiveSteps] = useState<AgentStep[]>([]);
  const [dragOver, setDragOver] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  /* ---------- history ---------- */
  useEffect(() => {
    let alive = true;
    api<{ messages: ChatMsg[] }>(config.endpoint)
      .then((r) => { if (alive) setMessages(r.messages); })
      .catch((e) => { if (alive) setHistoryError(e instanceof Error ? e.message : "Could not load the conversation"); });
    return () => { alive = false; };
  }, [config.endpoint]);

  /* ---------- auto scroll ---------- */
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, liveSteps, streaming]);

  /* ---------- composer auto-resize ---------- */
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
  }, [input]);

  /* ---------- upload ---------- */
  const uploadFiles = useCallback(async (files: FileList | File[]) => {
    const list = Array.from(files).slice(0, 3);
    if (!list.length) return;
    for (const file of list) {
      if (file.size > 15 * 1024 * 1024) {
        toast({ title: "File too large", description: `${file.name} is over 15 MB.` });
        continue;
      }
      const key = `${Date.now()}-${file.name}`;
      setAttachments((prev) => [...prev, { key, fileName: file.name, uploading: true }]);
      try {
        const form = new FormData();
        form.append("file", file);
        const token = getClientSessionToken();
        const res = await fetch(config.uploadEndpoint, {
          method: "POST",
          headers: token ? { "x-session-token": token } : {},
          body: form,
        });
        const j = await res.json().catch(() => null);
        if (!res.ok || !j?.upload) throw new Error(j?.error ?? `Upload failed (${res.status}).`);
        setAttachments((prev) =>
          prev.map((a) => (a.key === key ? { ...a, id: j.upload.id, kind: j.upload.kind, charCount: j.upload.charCount, note: j.upload.note ?? null, uploading: false } : a)),
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Upload failed.";
        setAttachments((prev) => prev.map((a) => (a.key === key ? { ...a, uploading: false, error: msg } : a)));
        toast({ title: "Upload failed", description: msg });
      }
    }
  }, [config.uploadEndpoint, toast]);

  /* ---------- send ---------- */
  const send = useCallback(async (overrideText?: string) => {
    if (streaming) return;
    const text = (overrideText ?? input).trim();
    const readyUploads = attachments.filter((a) => a.id);
    if (!text && !readyUploads.length) return;
    if (attachments.some((a) => a.uploading)) {
      toast({ title: "Hold on", description: "A file is still being parsed." });
      return;
    }
    const optimistic: ChatMsg = {
      id: `local-${Date.now()}`,
      role: "user",
      content: text || `(attached ${readyUploads.map((u) => u.fileName).join(", ")})`,
      steps: [],
      uploads: readyUploads.map((u) => u.fileName),
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    setInput("");
    setAttachments([]);
    setLiveSteps([]);
    setStreaming(true);

    try {
      const token = getClientSessionToken();
      const res = await fetch(config.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { "x-session-token": token } : {}) },
        body: JSON.stringify({ message: text, uploadIds: readyUploads.map((u) => u.id) }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        throw new Error(j?.error ?? `The assistant is unreachable (${res.status}).`);
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error("Streaming is not supported here.");
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          let event: { type?: string; step?: AgentStep; steps?: AgentStep[]; reply?: string; message?: string; messageId?: string };
          try { event = JSON.parse(line); } catch { continue; }
          if (event.type === "step" && event.step) {
            setLiveSteps((prev) => [...prev, event.step as AgentStep]);
          } else if (event.type === "final") {
            const steps: AgentStep[] = event.steps ?? [];
            setMessages((prev) => prev.map((m) => (m.id === optimistic.id ? { ...m, pending: false } : m)));
            setMessages((prev) => [...prev, { id: event.messageId ?? `ai-${Date.now()}`, role: "assistant", content: event.reply ?? "", steps, uploads: [] }]);
            setLiveSteps([]);
            queryClient.invalidateQueries();
          } else if (event.type === "error") {
            setMessages((prev) => prev.map((m) => (m.id === optimistic.id ? { ...m, pending: false } : m)));
            setMessages((prev) => [...prev, { id: `err-${Date.now()}`, role: "assistant", content: `⚠️ ${event.message ?? "Something went wrong."} Nothing was changed — please try again.`, steps: [], uploads: [] }]);
            setLiveSteps([]);
          }
        }
      }
    } catch (e) {
      setMessages((prev) => prev.map((m) => (m.id === optimistic.id ? { ...m, pending: false } : m)));
      setMessages((prev) => [...prev, { id: `err-${Date.now()}`, role: "assistant", content: `⚠️ ${e instanceof Error ? e.message : "The assistant is unreachable."}`, steps: [], uploads: [] }]);
      setLiveSteps([]);
    } finally {
      setStreaming(false);
    }
  }, [streaming, input, attachments, config.endpoint, queryClient]);

  /* ---------- clear ---------- */
  const clearChat = useCallback(async () => {
    try {
      await api(config.endpoint, { method: "DELETE" });
      setMessages([]);
      toast({ title: "Conversation cleared", description: "Fresh start. Past actions stay in the audit log." });
    } catch (e) {
      toast({ title: "Could not clear", description: e instanceof Error ? e.message : "Try again." });
    }
  }, [config.endpoint, toast]);

  const empty = messages.length === 0 && !historyError;

  return (
    <div
      className="ai-root"
      onDragOver={(e) => { e.preventDefault(); if (e.dataTransfer.types.includes("Files")) setDragOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false); }}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files); }}
      style={{ ["--ai-a" as string]: acc.a, ["--ai-b" as string]: acc.b, ["--ai-ink" as string]: acc.ink }}
    >
      {/* ============ tiny header ============ */}
      <header className="ai-head">
        <div className="ai-head-orb" aria-hidden>
          <span className="ai-head-orb-pulse" />
          <Sparkles size={13} strokeWidth={2.2} />
        </div>
        <div className="ai-head-name">
          <b>{config.aiName}</b>
          <span className="ai-head-tag">{config.aiTag}</span>
        </div>
        <span className={cn("ai-head-status", streaming && "busy")} role="status" aria-live="polite">
          <i className="ai-head-dot" />
          {streaming ? "working" : "ready"}
        </span>
        <button type="button" className="ai-head-clear" onClick={clearChat} aria-label="Clear conversation" title="Clear conversation">
          <Trash2 size={13} />
        </button>
      </header>

      {/* ============ full-screen message river ============ */}
      <div className="ai-river scroll-slim" ref={scrollRef} role="log" aria-label={`${config.aiName} conversation`}>
        {dragOver && <div className="ai-drop-veil"><Paperclip size={18} /><span>Drop files to attach</span></div>}

        {historyError ? (
          <div className="ai-history-error">
            <p>{historyError}</p>
            <button type="button" onClick={() => {
              setHistoryError(null);
              api<{ messages: ChatMsg[] }>(config.endpoint).then((r) => setMessages(r.messages)).catch((e) => setHistoryError(e.message));
            }}>Retry</button>
          </div>
        ) : empty ? (
          <div className="ai-empty">
            <div className="ai-empty-orb" aria-hidden>
              <span className="ai-empty-ring" />
              <Sparkles size={17} strokeWidth={2} />
            </div>
            <p className="ai-empty-hint">{config.hint}</p>
            <div className="ai-empty-suggest">
              {config.suggestions.map((s) => (
                <button key={s} type="button" onClick={() => { send(s); }} disabled={streaming}>{s}</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="ai-thread">
            {messages.map((m) => (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className={cn("ai-msg", m.role === "user" ? "ai-msg-user" : "ai-msg-ai")}
              >
                {m.role === "user" ? (
                  <div className="ai-bubble-user">
                    {!!m.uploads?.length && (
                      <div className="ai-msg-files">
                        {m.uploads.map((f) => (
                          <span key={f} className="ai-file-chip"><Paperclip size={10} />{f}</span>
                        ))}
                      </div>
                    )}
                    <p>{m.content}</p>
                  </div>
                ) : (
                  <div className="ai-bubble-ai">
                    <StepTrail steps={m.steps} />
                    <div className="ai-md">
                      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ table: TableWrap as never }}>
                        {m.content}
                      </ReactMarkdown>
                    </div>
                  </div>
                )}
              </motion.div>
            ))}

            {/* live working block — near-silent while waiting */}
            {streaming && (
              <div className="ai-msg ai-msg-ai">
                <div className="ai-bubble-ai ai-bubble-working">
                  {liveSteps.length ? (
                    <StepTrail steps={liveSteps} live />
                  ) : (
                    <div className="ai-dots" aria-label="Thinking">
                      <i /><i /><i />
                    </div>
                  )}
                </div>
              </div>
            )}
            <div className="ai-thread-end" />
          </div>
        )}
      </div>

      {/* ============ compact composer ============ */}
      <div className="ai-composer">
        <AnimatePresence>
          {attachments.length > 0 && (
            <motion.div
              className="ai-attach-row"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
            >
              {attachments.map((a) => (
                <span key={a.key} className={cn("ai-attach-chip", a.error && "ai-attach-chip-err")}>
                  {a.uploading ? <Loader2 size={11} className="ai-spin" /> : a.error ? <FileWarning size={11} /> : <Paperclip size={11} />}
                  <span className="ai-attach-name">{a.fileName}</span>
                  {a.charCount != null && !a.error && <span className="ai-attach-meta">{a.charCount.toLocaleString()} chars</span>}
                  <button
                    type="button"
                    className="ai-attach-x"
                    aria-label={`Remove ${a.fileName}`}
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.key !== a.key))}
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="ai-input-row">
          <button
            type="button"
            className="ai-btn-clip"
            onClick={() => fileRef.current?.click()}
            aria-label="Attach a file"
            title="Attach PDF, Word, CSV or image"
            disabled={streaming}
          >
            <Paperclip size={15} />
          </button>
          <textarea
            ref={inputRef}
            className="ai-input"
            value={input}
            placeholder={config.placeholder}
            rows={1}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
            }}
            aria-label="Message"
          />
          <button
            type="button"
            className="ai-btn-send"
            onClick={() => send()}
            disabled={streaming || (!input.trim() && !attachments.some((a) => a.id))}
            aria-label="Send message"
          >
            {streaming ? <Loader2 size={14} className="ai-spin" /> : <ArrowUp size={15} strokeWidth={2.4} />}
          </button>
        </div>
      </div>

      {/* ============ micro footer ============ */}
      <footer className="ai-foot">{config.footNote}</footer>

      <input
        ref={fileRef}
        type="file"
        className="sr-only"
        accept=".pdf,.docx,.txt,.csv,.json,.md,image/*"
        multiple
        onChange={(e) => { if (e.target.files?.length) uploadFiles(e.target.files); e.target.value = ""; }}
        aria-hidden
        tabIndex={-1}
      />
    </div>
  );
}
