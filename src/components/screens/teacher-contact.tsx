"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  GraduationCap, Loader2, MessageSquare, Search, Users, X,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import {
  EmptyState, ErrorState, InitialsAvatar, SkeletonBlock, titleCaseName,
} from "@/components/school/atoms";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ============================== types ============================== */

/** exact payload shape of GET /api/chat/contacts — already role-scoped server-side
 *  (TEACHER / CLASS_TEACHER → all staff + THEIR OWN students, never the whole school) */
type Contact = {
  userId: string;
  displayName: string;
  role: string;
  avatarColor: string | null;
  sectionLabel: string; // "11A" for students · subject for teachers · role tag for admins
  isTeacher: boolean;
};

type Directory = "students" | "staff";

/* ============================== helpers ============================== */

/** the searchable haystack for one person: full name, initials ("DD"), section,
 *  and — for students — a roll-ish roster number stripped from the user id
 *  ("U-ST-2026-0023" → "0023"), so typing 23 or 023 finds that student */
function matchTokens(c: Contact): string[] {
  const name = titleCaseName(c.displayName).toLowerCase();
  const words = name.split(/\s+/);
  const initials = words.slice(0, 2).map((w) => w[0] ?? "").join("");
  const tokens = [name, initials, c.sectionLabel.toLowerCase()];
  if (c.role === "STUDENT") tokens.push(c.userId.replace(/^u-st-\d{4}-/i, ""));
  return tokens;
}

function matches(c: Contact, query: string): boolean {
  if (!query) return true;
  return matchTokens(c).some((t) => t.includes(query));
}

/** one-line label under the name (mirrors the chat screen's contacts convention) */
function contactSubtitle(c: Contact): string {
  if (c.isTeacher) return `${c.sectionLabel} Teacher`;
  if (c.role === "STUDENT") return c.sectionLabel;
  return c.sectionLabel; // Director · Principal · Academic Office
}

/* ============================================================
   TEACHER CONTACT — search-first directory: type a name → straight into chat
   ============================================================ */
export function TeacherContact() {
  const nav = useNav();
  const { toast } = useToast();
  const reduce = useReducedMotion();

  const [query, setQuery] = useState("");
  const [directory, setDirectory] = useState<Directory>("students");
  const [openingId, setOpeningId] = useState<string | null>(null);

  /* same query key as the chat screen's contacts view → the roster is fetched
     once and shared between both surfaces (no extra endpoint, no API change) */
  const { data, isLoading, error, refetch } = useQuery<{ contacts: Contact[]; total: number }>({
    queryKey: ["chat-contacts"],
    queryFn: () => api<{ contacts: Contact[]; total: number }>("/api/chat/contacts"),
    staleTime: 60_000,
  });

  /* client-side role split — the API is already teacher-scoped (staff + own
     students); the STUDENTS default keeps the screen about the teacher's class */
  const students = useMemo(() => data?.contacts.filter((c) => c.role === "STUDENT") ?? [], [data]);
  const staff = useMemo(() => data?.contacts.filter((c) => c.role !== "STUDENT") ?? [], [data]);

  const q = query.trim().toLowerCase().replace(/^#/, "");
  const results = useMemo(() => {
    const pool = directory === "students" ? students : staff;
    return q ? pool.filter((c) => matches(c, q)) : [];
  }, [directory, students, staff, q]);

  /* open the chat — reuses the EXACT convention the chat screen itself uses
     (POST /api/chat/conversations { withUserId } → { id } → navigate("chat",
     { conversationId })); the route finds an existing DIRECT conversation or
     creates one, so first messages just work */
  const openConversation = useMutation<{ id: string }, Error, string>({
    mutationFn: (withUserId) =>
      api<{ id: string }>("/api/chat/conversations", {
        method: "POST",
        body: JSON.stringify({ withUserId }),
      }),
    onMutate: (withUserId) => setOpeningId(withUserId),
    onSettled: () => setOpeningId(null),
    onSuccess: (res) => nav.navigate("chat", { conversationId: res.id }),
    onError: (e) =>
      toast({ title: "Could not open chat", description: e.message, variant: "destructive" }),
  });

  const poolCount = directory === "students" ? students.length : staff.length;

  return (
    <div className="op-acc-teal mx-auto w-full max-w-xl px-4 pb-6 pt-5">
      {/* whisper header — the search box below is the real hero */}
      <header className="op-rise flex items-center justify-between px-1 pb-3">
        <p className="op-rail-sub">Contact</p>
        <span className="op-chip-ghost op-chip op-num py-1 px-2.5 text-[10px]">
          {poolCount > 0 ? poolCount : "…"}
        </span>
      </header>

      {/* ============ THE SEARCH — first and biggest thing on the screen ============ */}
      <div className="op-rise-1 relative pb-3">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2"
          style={{ color: "var(--muted-foreground)" }}
          aria-hidden
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={directory === "students" ? "Find a student…" : "Find a colleague…"}
          aria-label={`Search ${directory}`}
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          className="op-input"
          style={{
            borderRadius: "999px",
            height: 58,
            paddingLeft: "3.4rem",
            paddingRight: query ? "3.2rem" : "1.25rem",
            fontSize: "16px",
            fontWeight: 600,
          }}
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            className="absolute right-2.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full op-press"
            aria-label="Clear search"
          >
            <X className="h-[18px] w-[18px]" strokeWidth={2.25} style={{ color: "var(--muted-foreground)" }} />
          </button>
        )}
      </div>

      {/* ============ tiny directory segment — Students | Staff ============ */}
      <div className="op-rise-2 flex gap-2 px-1 pb-4" role="tablist" aria-label="Directory">
        <button
          role="tab"
          aria-selected={directory === "students"}
          onClick={() => setDirectory("students")}
          className={cn(
            "op-chip flex h-11 items-center gap-1.5 px-4 text-[12px] font-bold",
            directory === "students" ? "op-chip-on" : "op-chip-ghost",
          )}
        >
          <GraduationCap className="h-4 w-4" strokeWidth={2.25} />
          Students
          <span className="op-num text-[10px] opacity-80">{students.length || ""}</span>
        </button>
        <button
          role="tab"
          aria-selected={directory === "staff"}
          onClick={() => setDirectory("staff")}
          className={cn(
            "op-chip flex h-11 items-center gap-1.5 px-4 text-[12px] font-bold",
            directory === "staff" ? "op-chip-on" : "op-chip-ghost",
          )}
        >
          <Users className="h-4 w-4" strokeWidth={2.25} />
          Staff
          <span className="op-num text-[10px] opacity-80">{staff.length || ""}</span>
        </button>
      </div>

      {/* ============ body ============ */}
      {isLoading ? (
        <div aria-busy="true" aria-label="Loading directory" className="space-y-2.5 px-1">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="op-card flex items-center gap-3.5 p-3" style={{ borderRadius: "1.4rem" }}>
              <SkeletonBlock className="h-[54px] w-[54px] rounded-full" />
              <div className="flex-1 space-y-2">
                <SkeletonBlock className="h-4 w-2/5 rounded-full" />
                <SkeletonBlock className="h-3 w-1/4 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="op-card">
          <ErrorState message={error.message} onRetry={refetch} />
        </div>
      ) : q === "" ? (
        /* search-first: before typing, just a quiet cue — no directory dump */
        <div className="op-card op-wash op-rise-2 flex flex-col items-center gap-3 p-7 text-center">
          <span className="op-gem">
            <Search className="h-6 w-6" strokeWidth={2.1} />
          </span>
          <p className="font-bricolage text-[15.5px] font-bold">Who are you looking for?</p>
          <p className="text-[11.5px]" style={{ color: "var(--muted-foreground)" }}>
            Name · initials · № — tap a result to open the chat
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            <button onClick={() => setDirectory("students")} className="op-chip py-1.5 px-3 text-[11px]">
              <GraduationCap className="h-3.5 w-3.5" strokeWidth={2.25} />
              <span className="op-num text-[13px]">{students.length}</span> students
            </button>
            <button onClick={() => setDirectory("staff")} className="op-chip py-1.5 px-3 text-[11px]">
              <Users className="h-3.5 w-3.5" strokeWidth={2.25} />
              <span className="op-num text-[13px]">{staff.length}</span> staff
            </button>
          </div>
        </div>
      ) : results.length === 0 ? (
        <div className="op-card">
          <EmptyState
            icon={Search}
            title="No matches"
            hint={`No ${directory === "students" ? "students" : "staff"} match “${query.trim()}”.`}
          />
        </div>
      ) : (
        <>
          <p className="op-num op-rise-1 px-1 pb-2 text-[10px] font-bold text-muted-foreground" aria-live="polite">
            {results.length} match{results.length === 1 ? "" : "es"}
          </p>
          <ul role="list" className="space-y-2.5 px-1">
            {results.map((c, i) => {
              const busy = openingId === c.userId;
              return (
                <motion.li
                  key={c.userId}
                  role="listitem"
                  initial={reduce ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={
                    reduce
                      ? { duration: 0 }
                      : { delay: Math.min(i * 0.03, 0.24), type: "spring", stiffness: 400, damping: 30 }
                  }
                >
                  <motion.button
                    onClick={() => openConversation.mutate(c.userId)}
                    disabled={busy}
                    whileTap={reduce ? undefined : { scale: 0.98 }}
                    className="op-card op-press flex w-full items-center gap-3.5 p-3 text-left disabled:opacity-60"
                    style={{ borderRadius: "1.4rem" }}
                    aria-label={`Message ${titleCaseName(c.displayName)}, ${contactSubtitle(c)}`}
                  >
                    <span className="relative shrink-0">
                      <InitialsAvatar name={c.displayName} color={c.avatarColor} size={54} />
                      {busy && (
                        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/35">
                          <Loader2 className="h-5 w-5 animate-spin text-white" />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="font-bricolage block truncate text-[15px] font-bold leading-tight">
                        {titleCaseName(c.displayName)}
                      </span>
                      {c.role === "STUDENT" ? (
                        <span className="op-chip mt-1.5 py-0.5 px-2 text-[10px] font-bold">{c.sectionLabel}</span>
                      ) : (
                        <span className="block truncate text-[12px] font-semibold" style={{ color: "var(--acc-deep)" }}>
                          {contactSubtitle(c)}
                        </span>
                      )}
                    </span>
                    {busy ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: "var(--acc)" }} aria-hidden />
                    ) : (
                      <MessageSquare
                        className="h-4 w-4 shrink-0"
                        style={{ color: "var(--muted-foreground)" }}
                        aria-hidden
                      />
                    )}
                  </motion.button>
                </motion.li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
