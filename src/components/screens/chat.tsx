"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  BookOpen, CalendarHeart, CalendarDays, Check, CheckCheck, ChevronLeft, ChevronRight, Clock,
  Copy, Download, FileText, Forward, ImagePlus, Inbox, Loader2, MapPin, MessageSquare,
  Plus, Reply, Search, Send, Trash2, Users, X,
} from "lucide-react";
import { api, getClientSessionToken, useNav } from "@/lib/store";
import {
  EmptyState, ErrorState, InitialsAvatar, SkeletonBlock, SubjectIcon, titleCaseName,
} from "@/components/school/atoms";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ============================== types ============================== */

type SubjectRef = { id: string; name: string; code: string; color: string; icon: string };
type PersonRef = { id: string; displayName: string; avatarColor: string | null; role: string };
type Attachment = { id: string; name: string; mime: string; size: number };

type Conversation = {
  id: string;
  type: "DIRECT" | "CLASS_GROUP" | "SUBJECT_GROUP";
  title: string | null;
  subject: SubjectRef | null;
  sectionId: string | null;
  other: PersonRef | null;
  participantCount: number;
  unreadCount?: number;
  lastMessage: {
    body: string; senderId: string; senderName: string; sentAt: string;
    hasContext: boolean; hasAttachment: boolean; attachment: Attachment | null;
  } | null;
  unread: boolean;
};

type Contact = {
  userId: string;
  displayName: string;
  role: string;
  avatarColor: string | null;
  sectionLabel: string;
  isTeacher: boolean;
};

type MsgContext = Partial<{
  subject: string; assessment: string; score: number; maxScore: number;
  date: string; student: string; color: string; title: string; location: string;
}>;

type ThreadMessage = {
  id: string;
  senderId: string;
  body: string;
  contextType: string | null;
  context: MsgContext | null;
  parentId: string | null;
  parent: { id: string; body: string; senderName: string } | null;
  forwardedFromId: string | null;
  forwardedFrom: { id: string; body: string; senderName: string } | null;
  attachmentId: string | null;
  attachment: Attachment | null;
  sentAt: string;
  readAt: string | null;
};

type ThreadData = {
  conversation: {
    id: string;
    type: string;
    title: string | null;
    subject: SubjectRef | null;
    sectionLabel: string | null;
    participants: { userId: string; displayName: string; avatarColor: string | null; role: string; studentId: string | null }[];
  };
  messages: ThreadMessage[];
  me: string;
};

type Boot = { user: { id: string; role: string; displayName: string; avatarColor: string | null } };

type ChatView = "chats" | "contacts" | "conversation";

/* ============================== helpers ============================== */

/** Telegram-emerald bubble — one solid deep green, white ink (readable light + dark) */
const MINE_BUBBLE = "#047857";

function firstName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/);
  if (parts.length > 1 && /^(mr|mrs|ms|dr|sr|fr|prof)$/i.test(parts[0].replace(/\./g, ""))) return parts[1];
  return parts[0] ?? displayName;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function dayLabel(d: Date): string {
  const now = new Date();
  if (sameDay(d, now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}

/** "14:02" — Telegram-style compact stamp */
function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** chats-list stamp: "14:02" today · "Yesterday" · "Sep 12" */
function listTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (sameDay(d, now)) return fmtTime(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function fmtCardDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function convTitle(c: Conversation): string {
  if (c.type === "DIRECT") return c.other ? titleCaseName(c.other.displayName) : "Conversation";
  return c.title ?? "Conversation";
}

function contactSubtitle(c: Contact): string {
  if (c.isTeacher) return `${c.sectionLabel} Teacher`;
  if (c.role === "STUDENT") return `Grade ${c.sectionLabel}`;
  return c.sectionLabel; // Director · Principal · Academic Office
}

function previewText(c: Conversation, me: string | undefined): string {
  const lm = c.lastMessage;
  if (!lm) return "Tap to start chatting";
  let prefix = "";
  if (lm.senderId === me) prefix = "You: ";
  else if (c.type !== "DIRECT" && lm.senderName) prefix = `${firstName(titleCaseName(lm.senderName))}: `;
  if (lm.hasAttachment) {
    const a = lm.attachment;
    if (a?.mime.startsWith("image/")) return `${prefix}📎 Photo`;
    return `${prefix}📎 ${a?.name ?? "File"}`;
  }
  if (!lm.body) return `${prefix}📎 Attachment`;
  return prefix + lm.body;
}

/** a one-line label for a message (reply previews, forward previews, menus) */
function messageLabel(m: ThreadMessage): string {
  if (m.body) return m.body.slice(0, 120);
  if (m.attachment) return m.attachment.mime.startsWith("image/") ? "📎 Photo" : `📎 ${m.attachment.name}`;
  return "Message";
}

/** fetch a file as an auth'd blob URL (works even when cookies are blocked in iframes) */
function useFileUrl(fileId: string | null | undefined): { url: string | null; loading: boolean } {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let alive = true;
    let created: string | null = null;
    if (!fileId) return;
    const token = getClientSessionToken();
    void (async () => {
      setUrl(null);
      setLoading(true);
      try {
        const res = await fetch(`/api/files/${fileId}`, { headers: token ? { "x-session-token": token } : {} });
        if (!res.ok) throw new Error("unavailable");
        const blob = await res.blob();
        if (!alive) return;
        created = URL.createObjectURL(blob);
        setUrl(created);
      } catch {
        /* stays null — the tile shows a fallback */
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [fileId]);
  return { url: fileId ? url : null, loading: fileId ? loading : false };
}

async function downloadAttachment(a: Attachment, onError: () => void): Promise<void> {
  try {
    const token = getClientSessionToken();
    const res = await fetch(`/api/files/${a.id}`, { headers: token ? { "x-session-token": token } : {} });
    if (!res.ok) throw new Error("download failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = a.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch {
    onError();
  }
}

async function copyText(text: string, onDone: (ok: boolean) => void): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    onDone(true);
    return;
  } catch {
    // clipboard API blocked (iframe) — textarea fallback
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    onDone(ok);
  } catch {
    onDone(false);
  }
}

/* ============================== shared bits ============================== */

function ConvAvatar({ conv, size = 44 }: { conv: Conversation; size?: number }) {
  if (conv.type === "DIRECT" && conv.other) {
    return <InitialsAvatar name={conv.other.displayName} color={conv.other.avatarColor} size={size} />;
  }
  if (conv.type === "SUBJECT_GROUP" && conv.subject) {
    return (
      <div
        className="flex shrink-0 items-center justify-center rounded-[36%] text-white"
        style={{
          width: size,
          height: size,
          background: conv.subject.color,
        }}
        aria-hidden
      >
        <SubjectIcon icon={conv.subject.icon} style={{ width: size * 0.46, height: size * 0.46 }} />
      </div>
    );
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-[36%] text-white"
      style={{
        width: size,
        height: size,
        background: "var(--acc)",
      }}
      aria-hidden
    >
      <Users style={{ width: size * 0.44, height: size * 0.44 }} strokeWidth={1.9} />
    </div>
  );
}

/** opaline glass bottom sheet used by message actions / forwarding / attachments */
function SheetShell({
  open, onClose, label, children,
}: {
  open: boolean; onClose: () => void; label: string; children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-[60] bg-black/45"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className="op-sheet fixed inset-x-0 bottom-0 z-[70] mx-auto w-full max-w-xl overflow-hidden"
            initial={{ y: "104%" }}
            animate={{ y: 0 }}
            exit={{ y: "104%" }}
            transition={{ type: "spring", stiffness: 380, damping: 36 }}
          >
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full" style={{ background: "var(--op-edge-strong)" }} aria-hidden />
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ============================== ChatScreen ============================== */

export function ChatScreen({ embedded = false }: { embedded?: boolean }) {
  const nav = useNav();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [view, setView] = useState<ChatView>("chats");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [appliedParam, setAppliedParam] = useState<string | null>(null);

  const [chatSearch, setChatSearch] = useState("");
  const [listFilter, setListFilter] = useState<"all" | "unread" | "groups">("all");
  const [contactSearch, setContactSearch] = useState("");

  const [replyTo, setReplyTo] = useState<ThreadMessage | null>(null);
  const [actionMsg, setActionMsg] = useState<ThreadMessage | null>(null);
  const [forwardSource, setForwardSource] = useState<ThreadMessage | null>(null);
  const [attachSheetOpen, setAttachSheetOpen] = useState(false);
  const [uploadState, setUploadState] = useState<{ name: string; kind: "photo" | "file" } | null>(null);
  const [openingUserId, setOpeningUserId] = useState<string | null>(null);
  const [forwardBusy, setForwardBusy] = useState(false);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  /* ---------- queries ---------- */

  const conversationsQuery = useQuery<{ conversations: Conversation[] }>({
    queryKey: ["chat-conversations"],
    queryFn: () => api<{ conversations: Conversation[] }>("/api/chat"),
    refetchInterval: 5000,
  });

  const contactsQuery = useQuery<{ contacts: Contact[]; total: number }>({
    queryKey: ["chat-contacts"],
    queryFn: () => api<{ contacts: Contact[]; total: number }>("/api/chat/contacts"),
    enabled: view === "contacts" || forwardSource !== null,
    staleTime: 60_000,
  });

  const bootQuery = useQuery<Boot>({
    queryKey: ["bootstrap"],
    queryFn: () => api<Boot>("/api/bootstrap"),
  });

  const me = bootQuery.data?.user.id;

  const threadQuery = useQuery<ThreadData>({
    queryKey: ["chat-thread", selectedId],
    queryFn: () => api<ThreadData>(`/api/chat/conversations/${selectedId}/messages`),
    enabled: !!selectedId && view === "conversation",
    refetchInterval: selectedId && view === "conversation" ? 5000 : false,
  });

  // deep link from the notification centre ("chat:<id>")
  const requestedConversationId = nav.params.conversationId ? String(nav.params.conversationId) : null;
  if (requestedConversationId && requestedConversationId !== appliedParam) {
    setAppliedParam(requestedConversationId);
    setSelectedId(requestedConversationId);
    setView("conversation");
  }

  // the GET marks the thread read server-side — refresh list + badges once per open
  const markedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedId || !threadQuery.data) return;
    if (markedRef.current === selectedId) return;
    markedRef.current = selectedId;
    qc.invalidateQueries({ queryKey: ["chat-conversations"] });
    qc.invalidateQueries({ queryKey: ["bootstrap"] });
  }, [selectedId, threadQuery.data, qc]);

  /* ---------- send (optimistic) ---------- */

  const send = useMutation<
    { message: { id: string; sentAt: string } },
    Error,
    { convId: string; text: string; parentId?: string | null },
    { prev?: ThreadData; convId: string }
  >({
    mutationFn: ({ convId, text, parentId }) =>
      api<{ message: { id: string; sentAt: string } }>(`/api/chat/conversations/${convId}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: text, ...(parentId ? { parentId } : {}) }),
      }),
    onMutate: async ({ convId, text, parentId }) => {
      await qc.cancelQueries({ queryKey: ["chat-thread", convId] });
      const prev = qc.getQueryData<ThreadData>(["chat-thread", convId]);
      if (prev) {
        const replyParent = parentId ? prev.messages.find((m) => m.id === parentId) : null;
        qc.setQueryData<ThreadData>(["chat-thread", convId], {
          ...prev,
          messages: [
            ...prev.messages,
            {
              id: `optimistic-${Date.now()}`,
              senderId: prev.me,
              body: text,
              contextType: null,
              context: null,
              parentId: parentId ?? null,
              parent: replyParent
                ? { id: replyParent.id, body: replyParent.body, senderName: replyParent.parent?.senderName ?? senderNameOf(prev, replyParent.senderId) }
                : null,
              forwardedFromId: null,
              forwardedFrom: null,
              attachmentId: null,
              attachment: null,
              sentAt: new Date().toISOString(),
              readAt: null,
            },
          ],
        });
      }
      return { prev, convId };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(["chat-thread", ctx.convId], ctx.prev);
      toast({ title: "Message not sent", description: err.message || "Try again in a moment.", variant: "destructive" });
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["chat-thread", vars.convId] });
      qc.invalidateQueries({ queryKey: ["chat-conversations"] });
    },
  });

  /* ---------- open / delete ---------- */

  const openConversation = useMutation<{ id: string }, Error, string>({
    mutationFn: (withUserId) =>
      api<{ id: string }>("/api/chat/conversations", { method: "POST", body: JSON.stringify({ withUserId }) }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["chat-conversations"] });
      setSelectedId(data.id);
      setView("conversation");
      setContactSearch("");
    },
    onError: (err) => {
      toast({ title: "Could not open chat", description: err.message, variant: "destructive" });
    },
  });

  const deleteMessage = useMutation<{ ok: boolean }, Error, { messageId: string; convId: string }>({
    mutationFn: ({ messageId }) => api<{ ok: boolean }>(`/api/chat/messages/${messageId}`, { method: "DELETE" }),
    onSuccess: (_data, vars) => {
      toast({ title: "Message deleted" });
      if (replyTo?.id === vars.messageId) setReplyTo(null);
      qc.invalidateQueries({ queryKey: ["chat-thread", vars.convId] });
      qc.invalidateQueries({ queryKey: ["chat-conversations"] });
    },
    onError: (err) => {
      toast({ title: "Could not delete", description: err.message, variant: "destructive" });
    },
  });

  /* ---------- file upload + send ---------- */

  async function sendFile(file: File) {
    if (!selectedId) return;
    setUploadState({ name: file.name, kind: file.type.startsWith("image/") ? "photo" : "file" });
    try {
      const fd = new FormData();
      fd.append("file", file);
      const token = getClientSessionToken();
      // FormData sets its own Content-Type — never set it manually here
      const res = await fetch("/api/uploads", {
        method: "POST",
        headers: token ? { "x-session-token": token } : undefined,
        body: fd,
      });
      if (!res.ok) {
        let message = "Upload failed";
        try {
          const data = (await res.json()) as { error?: string };
          if (data?.error) message = data.error;
        } catch {}
        throw new Error(message);
      }
      const asset = (await res.json()) as Attachment;
      await api(`/api/chat/conversations/${selectedId}/messages`, {
        method: "POST",
        body: JSON.stringify({ attachmentId: asset.id, ...(replyTo ? { parentId: replyTo.id } : {}) }),
      });
      setReplyTo(null);
      qc.invalidateQueries({ queryKey: ["chat-thread", selectedId] });
      qc.invalidateQueries({ queryKey: ["chat-conversations"] });
    } catch (e) {
      toast({ title: "File not sent", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    } finally {
      setUploadState(null);
    }
  }

  function onFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    e.target.value = ""; // allow re-picking the same file
    if (file) void sendFile(file);
  }

  /* ---------- forward ---------- */

  async function doForward(target: { kind: "conversation"; id: string } | { kind: "user"; userId: string }) {
    if (!forwardSource) return;
    setForwardBusy(true);
    try {
      let convId: string;
      if (target.kind === "conversation") {
        convId = target.id;
      } else {
        const res = await api<{ id: string }>("/api/chat/conversations", {
          method: "POST",
          body: JSON.stringify({ withUserId: target.userId }),
        });
        convId = res.id;
      }
      await api(`/api/chat/conversations/${convId}/messages`, {
        method: "POST",
        body: JSON.stringify({ forwardedFromId: forwardSource.id }),
      });
      toast({ title: "Forwarded" });
      setForwardSource(null);
      qc.invalidateQueries({ queryKey: ["chat-conversations"] });
      if (convId === selectedId) qc.invalidateQueries({ queryKey: ["chat-thread", convId] });
    } catch (e) {
      toast({ title: "Could not forward", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    } finally {
      setForwardBusy(false);
    }
  }

  /* ---------- derived ---------- */

  const conversations = conversationsQuery.data?.conversations ?? [];
  const contacts = contactsQuery.data?.contacts ?? [];
  const totalUnread = conversations.reduce((s, c) => s + (c.unreadCount ?? 0), 0);

  const filteredConversations = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    return conversations.filter((c) => {
      if (listFilter === "unread" && !c.unread) return false;
      if (listFilter === "groups" && c.type === "DIRECT") return false;
      if (!q) return true;
      return (
        convTitle(c).toLowerCase().includes(q) ||
        (c.lastMessage?.body ?? "").toLowerCase().includes(q) ||
        (c.lastMessage?.attachment?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [conversations, chatSearch, listFilter]);

  const groupedContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    const filtered = contacts.filter((c) => titleCaseName(c.displayName).toLowerCase().includes(q));
    const groups = new Map<string, Contact[]>();
    for (const c of filtered) {
      const name = titleCaseName(c.displayName);
      const letter = (firstName(name)[0] ?? "#").toUpperCase();
      const key = /[A-Z]/.test(letter) ? letter : "#";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(c);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [contacts, contactSearch]);

  /* ---------- render ---------- */

  return (
    <div className="op-acc-green mx-auto w-full max-w-xl px-3 pt-2.5 sm:px-4">
      <div className="flex h-[calc(100dvh-11rem)] min-h-[460px] max-h-[calc(100dvh-20.75rem)] flex-col lg:h-[calc(100dvh-9.5rem)] lg:max-h-none">
        {view === "chats" && (
          <ChatsView
            hideMasthead={embedded}
            conversations={conversations}
            filtered={filteredConversations}
            me={me}
            search={chatSearch}
            onSearch={setChatSearch}
            filter={listFilter}
            onFilter={setListFilter}
            totalUnread={totalUnread}
            isLoading={conversationsQuery.isLoading}
            error={conversationsQuery.error?.message ?? null}
            onRetry={() => conversationsQuery.refetch()}
            onOpenConversation={(id) => {
              setSelectedId(id);
              setView("conversation");
            }}
            onOpenContacts={() => setView("contacts")}
          />
        )}

        {view === "contacts" && (
          <ContactsView
            groups={groupedContacts}
            total={contacts.length}
            search={contactSearch}
            onSearch={setContactSearch}
            onBack={() => setView("chats")}
            openingUserId={openingUserId}
            onOpenContact={(userId) => {
              setOpeningUserId(userId);
              openConversation.mutate(userId, { onSettled: () => setOpeningUserId(null) });
            }}
          />
        )}

        {view === "conversation" && (
          <ConversationView
            query={threadQuery}
            onBack={() => {
              setView("chats");
              qc.invalidateQueries({ queryKey: ["chat-conversations"] });
            }}
            replyTo={replyTo}
            onOpenActions={setActionMsg}
            onSend={(text) => {
              if (!selectedId) return;
              send.mutate({ convId: selectedId, text, parentId: replyTo?.id ?? null });
              setReplyTo(null);
            }}
            sending={send.isPending}
            uploadState={uploadState}
            onCancelReply={() => setReplyTo(null)}
            onAttach={() => setAttachSheetOpen(true)}
          />
        )}
      </div>

      {/* ---- message actions (reply / copy / forward / delete) ---- */}
      <ActionSheet
        message={actionMsg}
        me={me}
        onClose={() => setActionMsg(null)}
        onReply={(m) => {
          setReplyTo(m);
          setActionMsg(null);
        }}
        onCopy={(m) => {
          void copyText(m.body || m.attachment?.name || "", (ok) =>
            toast(ok ? { title: "Copied to clipboard" } : { title: "Copy not available here", variant: "destructive" }),
          );
          setActionMsg(null);
        }}
        onForward={(m) => {
          setActionMsg(null);
          setForwardSource(m);
        }}
        onDelete={(m) => {
          setActionMsg(null);
          if (selectedId) deleteMessage.mutate({ messageId: m.id, convId: selectedId });
        }}
      />

      {/* ---- forward picker ---- */}
      <ForwardSheet
        source={forwardSource}
        conversations={conversations.filter((c) => c.type === "DIRECT")}
        contacts={contacts}
        busy={forwardBusy}
        onClose={() => setForwardSource(null)}
        onPickConversation={(convId) => doForward({ kind: "conversation", id: convId })}
        onPickUser={(userId) => doForward({ kind: "user", userId })}
      />

      {/* ---- photo / document picker ---- */}
      <AttachSheet
        open={attachSheetOpen}
        onClose={() => setAttachSheetOpen(false)}
        onPickPhoto={() => {
          setAttachSheetOpen(false);
          photoInputRef.current?.click();
        }}
        onPickDocument={() => {
          setAttachSheetOpen(false);
          docInputRef.current?.click();
        }}
      />
      <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={onFilePicked} aria-hidden tabIndex={-1} />
      <input ref={docInputRef} type="file" className="hidden" onChange={onFilePicked} aria-hidden tabIndex={-1} />
    </div>
  );
}

function senderNameOf(data: ThreadData, senderId: string): string {
  return titleCaseName(data.conversation.participants.find((p) => p.userId === senderId)?.displayName ?? "Member");
}

/* ============================== chats list ============================== */

function ChatsView({
  conversations, filtered, me, search, onSearch, filter, onFilter, totalUnread,
  isLoading, error, onRetry, onOpenConversation, onOpenContacts, hideMasthead,
}: {
  conversations: Conversation[];
  filtered: Conversation[];
  me: string | undefined;
  search: string;
  onSearch: (v: string) => void;
  filter: "all" | "unread" | "groups";
  onFilter: (v: "all" | "unread" | "groups") => void;
  totalUnread: number;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenConversation: (id: string) => void;
  onOpenContacts: () => void;
  hideMasthead?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const chips: { key: "all" | "unread" | "groups"; label: string; count: number }[] = [
    { key: "all", label: "All", count: conversations.length },
    { key: "unread", label: "Unread", count: conversations.filter((c) => c.unread).length },
    { key: "groups", label: "Groups", count: conversations.filter((c) => c.type !== "DIRECT").length },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* masthead — hidden when embedded (the host screen owns the header) */}
      {!hideMasthead && (
        <div className="op-rise flex items-center gap-2.5 px-1 pb-2.5 pt-1">
          <h1 className="font-bricolage truncate text-[21px] font-extrabold tracking-tight">Messages</h1>
          {totalUnread > 0 && (
            <span
              className="op-num shrink-0 rounded-full px-2 py-[3px] text-[11px] text-white"
              style={{ background: "#e11d48" }}
            >
              {totalUnread > 99 ? "99+" : totalUnread}
            </span>
          )}
        </div>
      )}

      {/* search + contacts directory toolbar */}
      <div className="flex items-center gap-2 px-1 pb-2.5 pt-1 op-rise op-rise-1">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: "var(--muted-foreground)" }} aria-hidden />
          <input
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search chats"
            aria-label="Search conversations"
            className="op-input"
            style={{ borderRadius: "999px", paddingLeft: "2.6rem" }}
          />
        </div>
        <button
          onClick={onOpenContacts}
          className="op-gem-sm op-press flex shrink-0 items-center justify-center"
          style={{ width: 44, height: 44 }}
          aria-label="Open contacts directory"
        >
          <Users className="h-[18px] w-[18px]" strokeWidth={2} />
        </button>
      </div>

      {/* filter chips — compact pill rail, secondary to the list */}
      <div className="flex gap-2 px-1 pb-2.5 op-rise op-rise-2">
        {chips.map((chip) => {
          const on = filter === chip.key;
          return (
            <button
              key={chip.key}
              onClick={() => onFilter(chip.key)}
              className={cn("op-chip", on ? "op-chip-on" : "op-chip-ghost")}
              style={{ fontSize: "11.5px", padding: "0.3rem 0.8rem" }}
              aria-pressed={on}
            >
              {chip.label}
              {chip.count > 0 && chip.key !== "all" && (
                <span className="op-num" style={{ fontSize: "10px" }}>{chip.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* the list — avatar-forward porcelain rows, loud unread treatment */}
      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto pb-1">
        {isLoading ? (
          <ChatsSkeleton />
        ) : error ? (
          <div className="p-1">
            <ErrorState message={error} onRetry={onRetry} />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={conversations.length === 0 ? "No chats yet" : "Nothing here"}
            hint={conversations.length === 0 ? "Find a teacher or classmate and start talking." : "Try a different search or filter."}
            action={
              conversations.length === 0 ? (
                <button
                  onClick={onOpenContacts}
                  className="op-btn op-btn-soft"
                  style={{ padding: "0.6rem 1.25rem", fontSize: "13px" }}
                >
                  Find people
                </button>
              ) : undefined
            }
          />
        ) : (
          <ul role="list" className="space-y-2">
            {filtered.map((c, i) => {
              const count = c.unreadCount ?? 0;
              const isGroup = c.type !== "DIRECT";
              const ringShape = c.type === "DIRECT" ? "9999px" : "44%";
              return (
                <motion.li
                  key={c.id}
                  role="listitem"
                  initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 420, damping: 30, delay: Math.min(i * 0.035, 0.32) }
                  }
                >
                  <button
                    onClick={() => onOpenConversation(c.id)}
                    className="op-card op-press relative flex w-full items-center gap-3 overflow-hidden text-left transition-transform hover:-translate-y-[3px]"
                    style={{ borderRadius: "1.4rem", padding: "0.65rem 0.9rem 0.65rem 1rem" }}
                  >
                    {c.unread && (
                      <span
                        className="absolute inset-y-3 left-0 w-[4.5px] rounded-r-full"
                        aria-hidden
                        style={{
                          background: "var(--acc)",
                        }}
                      />
                    )}
                    <span className="relative shrink-0">
                      {c.unread && (
                        <span
                          className="absolute -inset-[3px]"
                          aria-hidden
                          style={{
                            borderRadius: ringShape,
                            boxShadow: "0 0 0 2px var(--acc)",
                          }}
                        />
                      )}
                      <ConvAvatar conv={c} size={52} />
                      {count > 0 && (
                        <span
                          className="op-num absolute -right-1 -top-1 grid h-[21px] min-w-[21px] place-items-center rounded-full px-1 text-[11px] font-bold text-white"
                          style={{
                            background: "#e11d48",
                            border: "2px solid var(--card)",
                          }}
                        >
                          {count > 99 ? "99+" : count}
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={cn("font-bricolage min-w-0 flex-1 truncate text-[14.5px]", c.unread ? "font-extrabold" : "font-bold")}
                          style={{ color: c.unread ? "var(--acc-deep)" : "var(--foreground)" }}
                        >
                          {convTitle(c)}
                        </span>
                        {isGroup && (
                          <span
                            className="grid h-[17px] w-[17px] shrink-0 place-items-center rounded-[7px]"
                            style={{ background: "var(--acc-soft)", color: "var(--acc-deep)" }}
                            aria-hidden
                          >
                            {c.type === "SUBJECT_GROUP" ? (
                              <BookOpen className="h-[11px] w-[11px]" strokeWidth={2.3} />
                            ) : (
                              <Users className="h-[11px] w-[11px]" strokeWidth={2.3} />
                            )}
                          </span>
                        )}
                        <span
                          className="op-num shrink-0"
                          style={{ fontSize: "10px", color: c.unread ? "var(--acc-deep)" : "var(--muted-foreground)" }}
                        >
                          {c.lastMessage ? listTime(c.lastMessage.sentAt) : ""}
                        </span>
                      </span>
                      <span
                        className="mt-0.5 block truncate text-[12.5px]"
                        style={{ color: c.unread ? "var(--foreground)" : "var(--muted-foreground)", fontWeight: c.unread ? 600 : 400 }}
                      >
                        {previewText(c, me)}
                      </span>
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function ChatsSkeleton() {
  return (
    <div className="space-y-2 p-1" aria-hidden>
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="op-card flex items-center gap-3" style={{ borderRadius: "1.4rem", padding: "0.65rem 0.9rem 0.65rem 1rem" }}>
          <SkeletonBlock className="h-[52px] w-[52px] rounded-full" />
          <div className="flex-1 space-y-2">
            <SkeletonBlock className="h-3.5 w-2/5" />
            <SkeletonBlock className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ============================== contacts directory ============================== */

function ContactsView({
  groups, total, search, onSearch, onBack, openingUserId, onOpenContact,
}: {
  groups: [string, Contact[]][];
  total: number;
  search: string;
  onSearch: (v: string) => void;
  onBack: () => void;
  openingUserId: string | null;
  onOpenContact: (userId: string) => void;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-1 pb-2.5 pt-1 op-rise">
        <button
          onClick={onBack}
          className="-ml-1 flex h-11 w-11 items-center justify-center rounded-full transition-transform active:scale-90 hover:bg-[color-mix(in_srgb,var(--acc)_9%,transparent)]"
          aria-label="Back to chats"
        >
          <ChevronLeft className="h-[24px] w-[24px]" strokeWidth={2} />
        </button>
        <div className="min-w-0">
          <h1 className="font-bricolage text-[19px] font-extrabold leading-tight tracking-tight">Contacts</h1>
          <p className="op-num" style={{ fontSize: "10px", color: "var(--muted-foreground)" }}>
            {total} people
          </p>
        </div>
      </div>

      <div className="px-1 pb-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: "var(--muted-foreground)" }} aria-hidden />
          <input
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search people"
            aria-label="Search contacts"
            className="op-input"
            style={{ borderRadius: "999px", paddingLeft: "2.6rem" }}
          />
        </div>
      </div>

      {/* the directory — avatar-forward rows with sticky letter rails */}
      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto pb-1">
        {groups.length === 0 ? (
          <p className="px-6 py-12 text-center text-[12.5px]" style={{ color: "var(--muted-foreground)" }}>
            No one matches “{search.trim()}”.
          </p>
        ) : (
          groups.map(([letter, items]) => (
            <section key={letter} aria-label={`Contacts starting with ${letter}`}>
              <div
                className="sticky top-0 z-10 flex items-center gap-2.5 px-2 py-1.5"
                style={{ background: "color-mix(in srgb, var(--card) 95%, transparent)", backdropFilter: "none" }}
              >
                <span className="op-num text-[11px] font-extrabold" style={{ color: "var(--acc-deep)" }}>
                  {letter}
                </span>
                <span className="op-divider flex-1" />
                <span className="op-num" style={{ fontSize: "9px", color: "var(--muted-foreground)" }}>{items.length}</span>
              </div>
              <ul role="list" className="space-y-1.5">
                {items.map((c, i) => (
                  <motion.li
                    key={c.userId}
                    role="listitem"
                    initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={
                      reduceMotion
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 440, damping: 32, delay: Math.min(i * 0.03, 0.3) }
                    }
                  >
                    <button
                      onClick={() => onOpenContact(c.userId)}
                      disabled={openingUserId === c.userId}
                      className="op-card op-press flex w-full items-center gap-3.5 p-2 text-left disabled:opacity-60"
                      style={{ borderRadius: "1.4rem" }}
                    >
                      <span className="relative shrink-0">
                        <InitialsAvatar name={c.displayName} color={c.avatarColor} size={52} />
                        {openingUserId === c.userId && (
                          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/35">
                            <Loader2 className="h-5 w-5 animate-spin text-white" />
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="font-bricolage block truncate text-[14.5px] font-bold">{titleCaseName(c.displayName)}</span>
                        <span className="block truncate text-[12px] font-medium" style={{ color: "var(--acc-deep)" }}>{contactSubtitle(c)}</span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0" style={{ color: "var(--muted-foreground)" }} aria-hidden />
                    </button>
                  </motion.li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

/* ============================== conversation ============================== */

function ConversationView({
  query, onBack, replyTo, onOpenActions, onSend, sending, uploadState, onCancelReply, onAttach,
}: {
  query: ReturnType<typeof useQuery<ThreadData>>;
  onBack: () => void;
  replyTo: ThreadMessage | null;
  onOpenActions: (m: ThreadMessage) => void;
  onSend: (text: string) => void;
  sending: boolean;
  uploadState: { name: string; kind: "photo" | "file" } | null;
  onCancelReply: () => void;
  onAttach: () => void;
}) {
  if (query.isLoading) return <ThreadSkeleton />;
  if (query.error) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
      </div>
    );
  }
  const data = query.data;
  if (!data) return null;

  return (
    <Thread
      data={data}
      onBack={onBack}
      replyTo={replyTo}
      onOpenActions={onOpenActions}
      onSend={onSend}
      sending={sending}
      uploadState={uploadState}
      onCancelReply={onCancelReply}
      onAttach={onAttach}
    />
  );
}

function Thread({
  data, onBack, replyTo, onOpenActions, onSend, sending, uploadState, onCancelReply, onAttach,
}: {
  data: ThreadData;
  onBack: () => void;
  replyTo: ThreadMessage | null;
  onOpenActions: (m: ThreadMessage) => void;
  onSend: (text: string) => void;
  sending: boolean;
  uploadState: { name: string; kind: "photo" | "file" } | null;
  onCancelReply: () => void;
  onAttach: () => void;
}) {
  const conv = data.conversation;
  const me = data.me;
  const isGroup = conv.type !== "DIRECT";
  const title = isGroup ? conv.title ?? "Conversation" : titleCaseName(conv.participants.find((p) => p.userId !== me)?.displayName ?? "Conversation");
  const other = conv.participants.find((p) => p.userId !== me);
  const messages = data.messages;
  const reduceMotion = useReducedMotion();

  // "online now" when their latest message is under two minutes old
  const lastFromOther = [...messages].reverse().find((m) => m.senderId !== me);
  const online = !!lastFromOther && Date.now() - new Date(lastFromOther.sentAt).getTime() < 2 * 60 * 1000;

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const firstRenderFor = useRef<string | null>(null);

  useEffect(() => {
    const instant = firstRenderFor.current !== conv.id;
    firstRenderFor.current = conv.id;
    bottomRef.current?.scrollIntoView({ behavior: instant ? "auto" : "smooth", block: "end" });
  }, [conv.id, messages.length]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* ---- header ---- */}
      <header
        className="op-glass dim-sheen flex items-center gap-2.5 px-1.5 py-1.5"
        style={{ borderRadius: "1.5rem" }}
      >
        <button
          onClick={onBack}
          className="ml-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform active:scale-90 hover:bg-[color-mix(in_srgb,var(--acc)_9%,transparent)]"
          aria-label="Back to chats"
        >
          <ChevronLeft className="h-[24px] w-[24px]" strokeWidth={2} />
        </button>
        {/* the active conversation's avatar — a flat tinted frame */}
        <span
          className="relative inline-flex shrink-0 items-center justify-center rounded-[15px] p-[3px]"
          style={{
            background: "color-mix(in srgb, var(--acc) 14%, var(--card))",
          }}
          aria-hidden
        >
          {isGroup ? <GroupAvatar conv={conv} size={40} /> : <InitialsAvatar name={title} color={other?.avatarColor} size={40} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bricolage truncate text-[15.5px] font-bold leading-tight">{title}</p>
          {isGroup ? (
            <p className="op-num truncate" style={{ fontSize: "10.5px", color: "var(--muted-foreground)" }}>
              {conv.participants.length} members
            </p>
          ) : (
            <p className="flex items-center gap-1.5 truncate text-[11px]" style={{ color: online ? "var(--acc-deep)" : "var(--muted-foreground)" }}>
              {online && <span className="h-1.5 w-1.5 shrink-0 rounded-full animate-pulse" style={{ background: "var(--acc)" }} aria-hidden />}
              {online ? "online now" : "last seen recently"}
            </p>
          )}
        </div>
      </header>

      {/* ---- messages ---- */}
      <div
        ref={scrollRef}
        role="log"
        aria-label="Messages"
        aria-live="polite"
        className="scroll-slim relative min-h-0 flex-1 overflow-y-auto px-2.5 py-3 sm:px-4"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
            <span className="op-gem-lg">
              <MessageSquare className="h-6 w-6" strokeWidth={1.8} />
            </span>
            <p className="text-[13.5px] font-semibold">No messages yet</p>
            <p className="text-[12px]" style={{ color: "var(--muted-foreground)" }}>
              Say hello — it starts a conversation.
            </p>
          </div>
        ) : (
          messages.map((m, i) => {
            const own = m.senderId === me;
            const prev = messages[i - 1];
            const next = messages[i + 1];
            const newDay = !prev || !sameDay(new Date(prev.sentAt), new Date(m.sentAt));
            const runStart = newDay || !prev || prev.senderId !== m.senderId;
            const runEnd = !next || next.senderId !== m.senderId || !sameDay(new Date(next.sentAt), new Date(m.sentAt));
            const sender = conv.participants.find((p) => p.userId === m.senderId);
            const inFlight = m.id.startsWith("optimistic-");

            return (
              <div key={m.id}>
                {newDay && (
                  <div className="my-3.5 flex justify-center">
                    <span
                      className="op-num px-3.5 py-1 uppercase"
                      style={{ borderRadius: "999px", fontSize: "9.5px", letterSpacing: "0.16em", color: "var(--muted-foreground)", background: "color-mix(in srgb, var(--card) 92%, transparent)", border: "1px solid var(--op-edge)", boxShadow: "var(--op-e1)", backdropFilter: "none" }}
                    >
                      {dayLabel(new Date(m.sentAt))}
                    </span>
                  </div>
                )}
                <div className={cn("flex", own ? "justify-end" : "justify-start", newDay ? "mt-0.5" : runStart ? "mt-2" : "mt-0.5")}>
                  {/* sender avatar rail — groups only, Telegram-style run indentation */}
                  {!own && isGroup && (
                    <span className="mr-2.5 flex h-8 w-8 shrink-0 items-start justify-center" aria-hidden>
                      {runStart && sender && <InitialsAvatar name={sender.displayName} color={sender.avatarColor} size={32} />}
                    </span>
                  )}
                  <div
                    className={cn(
                      "flex min-w-0 flex-col",
                      isGroup && !own ? "max-w-[78%] sm:max-w-[72%]" : "max-w-[82%] sm:max-w-[76%]",
                      own ? "items-end" : "items-start",
                    )}
                  >
                    {runStart && !own && isGroup && (
                      <p className="mb-1 truncate text-[11px] font-bold" style={{ color: sender?.avatarColor ?? "var(--acc-deep)" }}>
                        {titleCaseName(sender?.displayName ?? "Member")}
                      </p>
                    )}
                    <motion.div
                      role="button"
                      tabIndex={0}
                      aria-label={`Message from ${titleCaseName(sender?.displayName ?? "Member")}`}
                      initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 470, damping: 32 }}
                      onClick={() => onOpenActions(m)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onOpenActions(m);
                        }
                      }}
                      className={cn(
                        "cursor-pointer select-text px-3.5 py-2",
                        own ? "text-white" : "op-card",
                        inFlight && "opacity-80",
                      )}
                      style={
                        own
                          ? {
                              borderRadius: runEnd ? "1.2rem 1.2rem 0.45rem 1.2rem" : "1.2rem",
                              background: MINE_BUBBLE,
                              color: "#ffffff",
                            }
                          : {
                              borderRadius: runEnd ? "1.2rem 1.2rem 1.2rem 0.45rem" : "1.2rem",
                            }
                      }
                    >
                      {m.forwardedFrom && (
                        <div className="mb-1 flex items-center gap-1.5 px-0.5">
                          <Forward className="h-3 w-3 shrink-0" style={{ color: own ? "rgba(255,255,255,0.85)" : "var(--acc-deep)" }} aria-hidden />
                          <p className="truncate text-[11px] font-semibold" style={{ color: own ? "rgba(255,255,255,0.9)" : "var(--acc-deep)" }}>
                            Forwarded from {titleCaseName(m.forwardedFrom.senderName)}
                          </p>
                        </div>
                      )}

                      {m.parent && (
                        <div className="mb-1.5 flex overflow-hidden rounded-lg" style={{ background: own ? "rgba(255,255,255,0.18)" : "var(--acc-soft)" }}>
                          <span className="w-[3px] shrink-0" style={{ background: own ? "rgba(255,255,255,0.85)" : "var(--acc)" }} aria-hidden />
                          <div className="min-w-0 max-w-[220px] px-2 py-1">
                            <p className="truncate text-[11px] font-bold" style={{ color: own ? "#ffffff" : "var(--acc-deep)" }}>
                              {titleCaseName(m.parent.senderName)}
                            </p>
                            <p className="truncate text-[11px]" style={{ color: own ? "rgba(255,255,255,0.82)" : "var(--muted-foreground)" }}>
                              {m.parent.body || (m.parent.id ? "Attachment" : "")}
                            </p>
                          </div>
                        </div>
                      )}

                      {m.contextType === "RESULT_CARD" && m.context && <ResultCard ctx={m.context} own={own} />}
                      {m.contextType === "EVENT_CARD" && m.context && <EventCard ctx={m.context} own={own} />}
                      {m.contextType && m.contextType !== "RESULT_CARD" && m.contextType !== "EVENT_CARD" && (
                        <p
                          className="op-num mb-1 px-0.5 uppercase"
                          style={{ fontSize: "10px", letterSpacing: "0.16em", color: own ? "rgba(255,255,255,0.8)" : "var(--acc-deep)" }}
                        >
                          {m.contextType.replace("_CARD", "").toLowerCase()}
                        </p>
                      )}

                      {m.attachment && <AttachmentView attachment={m.attachment} own={own} />}

                      {m.body && (
                        <p className="whitespace-pre-wrap break-words px-0.5 text-[14px] leading-[1.45]">{m.body}</p>
                      )}

                      <div className="mt-0.5 flex items-center justify-end gap-1 px-0.5">
                        <span className="op-num" style={{ fontSize: "10px", color: own ? "rgba(255,255,255,0.85)" : "var(--muted-foreground)" }}>
                          {fmtTime(m.sentAt)}
                        </span>
                        {own &&
                          (inFlight ? (
                            <Clock className="h-3.5 w-3.5" style={{ color: "rgba(255,255,255,0.85)" }} aria-label="Sending" />
                          ) : m.readAt ? (
                            <CheckCheck className="h-3.5 w-3.5" style={{ color: "#d1fae5" }} aria-label="Read" />
                          ) : (
                            <Check className="h-3.5 w-3.5" style={{ color: "rgba(255,255,255,0.85)" }} aria-label="Sent" />
                          ))}
                      </div>
                    </motion.div>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} className="h-1" aria-hidden />
      </div>

      {/* ---- composer — floating card ---- */}
      <Composer
        replyTo={replyTo}
        replyName={replyTo ? titleCaseName(senderNameOf(data, replyTo.senderId)) : null}
        onCancelReply={onCancelReply}
        onSend={onSend}
        sending={sending}
        uploadState={uploadState}
        onAttach={onAttach}
      />
    </div>
  );
}

function GroupAvatar({ conv, size = 40 }: { conv: ThreadData["conversation"]; size?: number }) {
  if (conv.subject) {
    return (
      <div
        className="flex shrink-0 items-center justify-center rounded-[36%] text-white"
        style={{
          width: size,
          height: size,
          background: conv.subject.color,
        }}
        aria-hidden
      >
        <SubjectIcon icon={conv.subject.icon} style={{ width: size * 0.46, height: size * 0.46 }} />
      </div>
    );
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-[36%] text-white"
      style={{
        width: size,
        height: size,
        background: "var(--acc)",
      }}
      aria-hidden
    >
      <Users style={{ width: size * 0.44, height: size * 0.44 }} strokeWidth={1.9} />
    </div>
  );
}

function ThreadSkeleton() {
  return (
    <div className="flex flex-1 flex-col overflow-hidden gap-2" aria-hidden>
      <div className="op-glass flex items-center gap-3 px-3 py-2.5" style={{ borderRadius: "1.5rem" }}>
        <SkeletonBlock className="h-6 w-6 rounded-full" />
        <SkeletonBlock className="h-11 w-11 rounded-[36%]" />
        <div className="flex-1 space-y-2">
          <SkeletonBlock className="h-3.5 w-36" />
          <SkeletonBlock className="h-3 w-24" />
        </div>
      </div>
      <div className="flex-1 space-y-3 px-2 py-4">
        <SkeletonBlock className="mx-auto h-2.5 w-24 rounded-full" />
        <SkeletonBlock className="h-9 w-44 rounded-[1.2rem]" />
        <SkeletonBlock className="ml-auto h-12 w-56 rounded-[1.2rem]" />
        <SkeletonBlock className="h-9 w-40 rounded-[1.2rem]" />
        <SkeletonBlock className="ml-auto h-16 w-60 rounded-[1.2rem]" />
        <SkeletonBlock className="h-9 w-52 rounded-[1.2rem]" />
      </div>
      <SkeletonBlock className="h-[68px] rounded-[1.75rem]" />
    </div>
  );
}

/* ============================== attachments ============================== */

function AttachmentView({ attachment, own }: { attachment: Attachment; own: boolean }) {
  const isImage = attachment.mime.startsWith("image/");
  const { url, loading } = useFileUrl(attachment.id);
  const { toast } = useToast();

  if (isImage) {
    if (loading) {
      return (
        <div className="mb-1.5 flex h-40 w-52 items-center justify-center rounded-[0.875rem]" style={{ background: own ? "rgba(255,255,255,0.22)" : "var(--acc-soft)" }}>
          <Loader2 className="h-5 w-5 animate-spin" style={{ color: own ? "#ffffff" : "var(--acc-deep)" }} aria-label="Loading photo" />
        </div>
      );
    }
    if (url) {
      return (
        <button
          type="button"
          className="mb-1.5 block"
          onClick={(e) => {
            e.stopPropagation();
            window.open(url, "_blank");
          }}
          aria-label={`Open photo ${attachment.name}`}
        >
          <img
            src={url}
            alt={attachment.name}
            className="max-h-[300px] w-auto max-w-full rounded-[0.875rem] object-cover transition-transform active:scale-[0.98]"
            style={{ boxShadow: "var(--op-e1)" }}
            draggable={false}
          />
        </button>
      );
    }
    return (
      <div className="mb-1.5 flex items-center gap-2 rounded-[0.875rem] px-3 py-2.5 text-[12.5px]" style={{ color: own ? "rgba(255,255,255,0.85)" : "var(--muted-foreground)" }}>
        Photo unavailable
      </div>
    );
  }

  return (
    <button
      type="button"
      className="mb-1.5 flex w-full items-center gap-2.5 rounded-[0.875rem] px-2 py-2"
      style={{ background: own ? "rgba(255,255,255,0.2)" : "var(--acc-soft)" }}
      onClick={(e) => {
        e.stopPropagation();
        void downloadAttachment(attachment, () => toast({ title: "Download failed", variant: "destructive" }));
      }}
      aria-label={`Download ${attachment.name}`}
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[28%]"
        style={
          own
            ? { background: "rgba(255,255,255,0.92)", color: "var(--acc-deep)" }
            : { background: "var(--acc)", color: "#fff" }
        }
      >
        <FileText className="h-[18px] w-[18px]" strokeWidth={1.9} />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[12.5px] font-semibold" style={{ color: own ? "#ffffff" : "var(--foreground)" }}>
          {attachment.name}
        </span>
        <span className="op-num block" style={{ fontSize: "10px", color: own ? "rgba(255,255,255,0.85)" : "var(--muted-foreground)" }}>
          {fmtSize(attachment.size)}
        </span>
      </span>
      <Download className="h-4 w-4 shrink-0" style={{ color: own ? "rgba(255,255,255,0.9)" : "var(--acc-deep)" }} aria-hidden />
    </button>
  );
}

/* ============================== rich context cards ============================== */

function ResultCard({ ctx, own }: { ctx: MsgContext; own: boolean }) {
  const color = ctx.color ?? "var(--acc-deep)";
  const score = typeof ctx.score === "number" ? ctx.score : null;
  const maxScore = typeof ctx.maxScore === "number" ? ctx.maxScore : null;
  return (
    <div
      className="mb-1.5 flex items-stretch overflow-hidden rounded-[0.875rem]"
      style={
        own
          ? { background: "rgba(255,255,255,0.94)", boxShadow: "var(--op-e1)" }
          : { background: "var(--background)", border: "1px solid var(--op-edge)", boxShadow: "var(--op-e1)" }
      }
    >
      <span className="w-[3px] shrink-0" style={{ background: color }} aria-hidden />
      <div className="min-w-0 flex-1 p-2.5">
        <div className="flex items-center justify-between gap-3">
          <p className="op-num truncate uppercase" style={{ fontSize: "9px", letterSpacing: "0.16em", color }}>
            {ctx.subject ?? "Result"}
          </p>
          {ctx.date && (
            <p className="op-num shrink-0" style={{ fontSize: "9px", color: "var(--muted-foreground)" }}>
              {fmtCardDate(ctx.date)}
            </p>
          )}
        </div>
        <div className="mt-0.5 flex items-baseline justify-between gap-3">
          <p className="truncate text-[13px] font-bold" style={{ color: own ? "#1f2937" : "var(--foreground)" }}>{ctx.assessment ?? "Assessment"}</p>
          {score !== null && (
            <p className="op-num shrink-0 text-[15px] font-extrabold" style={{ color }}>
              {score}
              {maxScore !== null && (
                <span className="text-[11px] font-semibold" style={{ color: "var(--muted-foreground)" }}>
                  /{maxScore}
                </span>
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function EventCard({ ctx, own }: { ctx: MsgContext; own: boolean }) {
  return (
    <div
      className="mb-1.5 flex items-center gap-2.5 rounded-[0.875rem] p-2.5"
      style={
        own
          ? { background: "rgba(255,255,255,0.94)", boxShadow: "var(--op-e1)" }
          : { background: "var(--background)", border: "1px solid var(--op-edge)", boxShadow: "var(--op-e1)" }
      }
    >
      <span
        className="op-gem-sm"
        style={{ "--acc": "#f59e0b", "--acc-2": "#fcd34d", "--acc-deep": "#b45309" } as React.CSSProperties}
        aria-hidden
      >
        <CalendarHeart className="h-4 w-4" strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="op-num uppercase" style={{ fontSize: "9px", letterSpacing: "0.16em", color: "#b45309" }}>
          School event
        </p>
        <p className="truncate text-[13px] font-bold" style={{ color: own ? "#1f2937" : "var(--foreground)" }}>{ctx.title ?? "Event"}</p>
      </div>
      {(ctx.date || ctx.location) && (
        <p className="op-num flex shrink-0 items-center gap-2" style={{ fontSize: "9.5px", color: "var(--muted-foreground)" }}>
          {ctx.date && (
            <span className="flex items-center gap-1">
              <CalendarDays className="h-3 w-3" strokeWidth={1.8} />
              {fmtCardDate(ctx.date)}
            </span>
          )}
          {ctx.location && (
            <span className="hidden items-center gap-1 sm:flex">
              <MapPin className="h-3 w-3" strokeWidth={1.8} />
              {ctx.location}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/* ============================== composer ============================== */

function Composer({
  replyTo, replyName, onCancelReply, onSend, sending, uploadState, onAttach,
}: {
  replyTo: ThreadMessage | null;
  replyName: string | null;
  onCancelReply: () => void;
  onSend: (text: string) => void;
  sending: boolean;
  uploadState: { name: string; kind: "photo" | "file" } | null;
  onAttach: () => void;
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const hasText = text.trim().length > 0;

  function resize() {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 110)}px`;
  }

  function submit() {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    onSend(trimmed);
    setText("");
    requestAnimationFrame(() => {
      if (ref.current) ref.current.style.height = "auto";
    });
  }

  return (
    <div className="mt-2">
      {replyTo && (
        <div className="mb-1.5 flex items-center gap-2.5 rounded-[1.1rem] px-3 py-1.5" style={{ background: "var(--acc-soft)" }}>
          <span className="h-8 w-[3px] shrink-0 rounded-full" style={{ background: "var(--acc)" }} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold" style={{ color: "var(--acc-deep)" }}>{replyName}</p>
            <p className="truncate text-[11px]" style={{ color: "var(--muted-foreground)" }}>
              {messageLabel(replyTo)}
            </p>
          </div>
          <button
            onClick={onCancelReply}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[color-mix(in_srgb,var(--acc)_12%,transparent)]"
            aria-label="Cancel reply"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      )}

      {uploadState && (
        <div className="mb-1.5 flex items-center gap-2.5 rounded-[1.1rem] px-3 py-1.5" style={{ background: "var(--acc-soft)" }}>
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: "var(--acc-deep)" }} aria-label="Uploading" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold">{uploadState.kind === "photo" ? "Sending photo" : "Sending file"}</p>
            <p className="op-num truncate" style={{ fontSize: "10px", color: "var(--muted-foreground)" }}>
              {uploadState.name}
            </p>
          </div>
        </div>
      )}

      {/* the composer — attach button · input · send button */}
      <form
        className="op-bar flex items-end gap-1.5 p-1.5"
        style={{ borderRadius: "1.75rem" }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <button
          type="button"
          onClick={onAttach}
          className="op-gem-sm op-press flex shrink-0 items-center justify-center"
          style={{
            width: 44,
            height: 44,
            background: "color-mix(in srgb, var(--acc) 12%, var(--card))",
            color: "var(--acc-deep)",
          }}
          aria-label="Attach photo or document"
        >
          <Plus className="h-[21px] w-[21px]" strokeWidth={2.2} />
        </button>
        <label htmlFor="chat-composer" className="sr-only">
          Write a message
        </label>
        <textarea
          id="chat-composer"
          ref={ref}
          rows={1}
          value={text}
          placeholder="Message"
          onChange={(e) => {
            setText(e.target.value);
            resize();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          className="scroll-slim placeholder:text-muted-foreground op-input min-w-0 flex-1 resize-none text-[14.5px] font-medium leading-[1.45] outline-none"
          style={{ padding: "0.8rem 1rem", maxHeight: 110, borderRadius: "1.35rem", color: "var(--foreground)" }}
        />
        <button
          type="submit"
          disabled={!hasText}
          aria-label="Send message"
          className="op-gem-sm op-press flex shrink-0 items-center justify-center disabled:opacity-40"
          style={{
            width: 44,
            height: 44,
            ...(hasText || sending ? {} : { filter: "saturate(0.3)" }),
          }}
        >
          {sending ? (
            <Loader2 className="h-[19px] w-[19px] animate-spin" />
          ) : (
            <Send className="h-[19px] w-[19px]" strokeWidth={2.2} />
          )}
        </button>
      </form>
    </div>
  );
}

/* ============================== sheets ============================== */

function ActionSheet({
  message, me, onClose, onReply, onCopy, onForward, onDelete,
}: {
  message: ThreadMessage | null;
  me: string | undefined;
  onClose: () => void;
  onReply: (m: ThreadMessage) => void;
  onCopy: (m: ThreadMessage) => void;
  onForward: (m: ThreadMessage) => void;
  onDelete: (m: ThreadMessage) => void;
}) {
  const own = !!message && message.senderId === me;
  const actions = [
    { key: "reply", icon: Reply, label: "Reply", danger: false, run: onReply },
    { key: "copy", icon: Copy, label: "Copy", danger: false, run: onCopy },
    { key: "forward", icon: Forward, label: "Forward", danger: false, run: onForward },
    ...(own ? [{ key: "delete", icon: Trash2, label: "Delete", danger: true, run: onDelete }] : []),
  ];

  return (
    <SheetShell open={!!message} onClose={onClose} label="Message actions">
      {message && (
        <div className="pb-5 pt-1.5">
          {/* mini preview of the tapped message */}
          <div className="mx-4 mb-3 rounded-[1rem] px-3 py-2.5" style={{ background: "var(--acc-soft)" }}>
            <p className="truncate text-[11px] font-bold" style={{ color: "var(--acc-deep)" }}>
              You tapped
            </p>
            <p className="mt-0.5 line-clamp-2-x text-[13px]" style={{ color: "var(--foreground)" }}>
              {messageLabel(message)}
            </p>
          </div>
          <div className={cn("grid gap-2 px-4", actions.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
            {actions.map((a) => (
              <button
                key={a.key}
                onClick={() => a.run(message)}
                className="op-press flex flex-col items-center gap-1.5 rounded-[1.25rem] py-3"
                style={{
                  background: a.danger
                    ? "color-mix(in srgb, var(--danger) 9%, var(--card))"
                    : "var(--acc-soft)",
                }}
              >
                <span
                  className="op-gem-sm"
                  style={
                    a.danger
                      ? ({ "--acc": "#f43f5e", "--acc-2": "#fda4af", "--acc-deep": "#be123c" } as React.CSSProperties)
                      : undefined
                  }
                >
                  <a.icon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                </span>
                <span className="text-[10.5px] font-bold" style={{ color: a.danger ? "var(--danger)" : "var(--acc-deep)" }}>
                  {a.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </SheetShell>
  );
}

function ForwardSheet({
  source, conversations, contacts, busy, onClose, onPickConversation, onPickUser,
}: {
  source: ThreadMessage | null;
  conversations: Conversation[];
  contacts: Contact[];
  busy: boolean;
  onClose: () => void;
  onPickConversation: (convId: string) => void;
  onPickUser: (userId: string) => void;
}) {
  return (
    <SheetShell open={!!source} onClose={onClose} label="Forward message">
      {source && (
        <ForwardSheetInner
          source={source}
          conversations={conversations}
          contacts={contacts}
          busy={busy}
          onPickConversation={onPickConversation}
          onPickUser={onPickUser}
        />
      )}
    </SheetShell>
  );
}

/** inner list — mounted fresh on every open so the search resets itself */
function ForwardSheetInner({
  source, conversations, contacts, busy, onPickConversation, onPickUser,
}: {
  source: ThreadMessage;
  conversations: Conversation[];
  contacts: Contact[];
  busy: boolean;
  onPickConversation: (convId: string) => void;
  onPickUser: (userId: string) => void;
}) {
  const [q, setQ] = useState("");

  const query = q.trim().toLowerCase();
  const convMatches = conversations.filter((c) => c.other && convTitle(c).toLowerCase().includes(query)).slice(0, 8);
  const contactMatches = contacts.filter((c) => titleCaseName(c.displayName).toLowerCase().includes(query) || contactSubtitle(c).toLowerCase().includes(query)).slice(0, 40);

  return (
    <div className="flex max-h-[68dvh] flex-col pb-4 pt-1">
      <div className="px-4 pb-2">
        <p className="font-bricolage text-[16px] font-extrabold">Forward to</p>
        <p className="mt-0.5 truncate text-[11.5px]" style={{ color: "var(--muted-foreground)" }}>
          {messageLabel(source)}
        </p>
      </div>
      <div className="px-4 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: "var(--muted-foreground)" }} aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search people"
            aria-label="Search forward targets"
            className="op-input"
            style={{ borderRadius: "999px", paddingLeft: "2.6rem" }}
          />
        </div>
      </div>

      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto">
            {convMatches.length > 0 && (
              <>
                <p className="op-rail-sub px-4 pb-1 pt-1.5">Recent chats</p>
                <ul role="list">
                  {convMatches.map((c) => (
                    <li key={`c-${c.id}`}>
                      <button
                        onClick={() => onPickConversation(c.id)}
                        disabled={busy}
                        className="flex w-full items-center gap-3 rounded-[1rem] px-3 py-2.5 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--acc)_8%,transparent)] disabled:opacity-50"
                      >
                        <InitialsAvatar name={c.other!.displayName} color={c.other!.avatarColor} size={40} />
                        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{convTitle(c)}</span>
                        <Forward className="h-4 w-4 shrink-0" style={{ color: "var(--acc-deep)" }} aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {contactMatches.length > 0 && (
              <>
                <p className="op-rail-sub px-4 pb-1 pt-2">People</p>
                <ul role="list">
                  {contactMatches.map((c) => (
                    <li key={`u-${c.userId}`}>
                      <button
                        onClick={() => onPickUser(c.userId)}
                        disabled={busy}
                        className="flex w-full items-center gap-3 rounded-[1rem] px-3 py-2.5 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--acc)_8%,transparent)] disabled:opacity-50"
                      >
                        <InitialsAvatar name={c.displayName} color={c.avatarColor} size={40} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold">{titleCaseName(c.displayName)}</span>
                          <span className="block truncate text-[11px]" style={{ color: "var(--acc-deep)" }}>{contactSubtitle(c)}</span>
                        </span>
                        <Forward className="h-4 w-4 shrink-0" style={{ color: "var(--acc-deep)" }} aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {convMatches.length === 0 && contactMatches.length === 0 && (
              <p className="px-6 py-8 text-center text-[12.5px]" style={{ color: "var(--muted-foreground)" }}>
                No one matches “{q.trim()}”.
              </p>
            )}
          </div>
    </div>
  );
}

function AttachSheet({
  open, onClose, onPickPhoto, onPickDocument,
}: {
  open: boolean;
  onClose: () => void;
  onPickPhoto: () => void;
  onPickDocument: () => void;
}) {
  return (
    <SheetShell open={open} onClose={onClose} label="Attach file">
      <div className="px-4 pb-5 pt-1.5">
        <p className="font-bricolage pb-2.5 text-[16px] font-extrabold">Send</p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={onPickPhoto}
            className="op-press flex flex-col items-center gap-2.5 rounded-[1.25rem] py-5"
            style={{ background: "var(--acc-soft)" }}
          >
            <span className="op-gem">
              <ImagePlus className="h-[22px] w-[22px]" strokeWidth={1.9} />
            </span>
            <span className="text-[12.5px] font-bold" style={{ color: "var(--acc-deep)" }}>
              Photo
            </span>
          </button>
          <button
            onClick={onPickDocument}
            className="op-press flex flex-col items-center gap-2.5 rounded-[1.25rem] py-5"
            style={{ background: "var(--acc-soft)" }}
          >
            <span className="op-gem">
              <FileText className="h-[22px] w-[22px]" strokeWidth={1.9} />
            </span>
            <span className="text-[12.5px] font-bold" style={{ color: "var(--acc-deep)" }}>
              Document
            </span>
          </button>
        </div>
        <p className="op-num pt-2.5 text-center uppercase" style={{ fontSize: "9px", letterSpacing: "0.18em", color: "var(--muted-foreground)" }}>
          UP TO 15 MB
        </p>
      </div>
    </SheetShell>
  );
}
