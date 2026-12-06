"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarHeart, GraduationCap, Landmark, Megaphone, Newspaper, Search,
  BookOpen, User, type LucideIcon,
} from "lucide-react";
import { api, useNav, type Module } from "@/lib/store";
import {
  Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput,
  CommandItem, CommandList, CommandSeparator,
} from "@/components/ui/command";
import { SkeletonBlock } from "@/components/school/atoms";
import type { SessionUser } from "@/lib/auth";

/* ---------- API payload ---------- */
type SearchHit = {
  kind: "STUDENT" | "TEACHER" | "SECTION" | "SUBJECT" | "NEWS" | "EVENT" | "ANNOUNCEMENT";
  id: string; title: string; subtitle: string;
  module: string; params?: Record<string, string>;
};
type SearchData = { groups: { key: string; label: string; results: SearchHit[] }[] };

const KIND_ICON: Record<SearchHit["kind"], LucideIcon> = {
  STUDENT: User,
  TEACHER: GraduationCap,
  SECTION: Landmark,
  SUBJECT: BookOpen,
  NEWS: Newspaper,
  EVENT: CalendarHeart,
  ANNOUNCEMENT: Megaphone,
};

const KIND_TINT: Record<SearchHit["kind"], string> = {
  STUDENT: "#10b981",
  TEACHER: "#d97706",
  SECTION: "#8b5cf6",
  SUBJECT: "#14b8a6",
  NEWS: "#fb7185",
  EVENT: "#ec4899",
  ANNOUNCEMENT: "#f59e0b",
};

/* quick links per role (shown when the query is empty) */
const QUICK_LINKS: Record<string, { label: string; module: Module; hint: string; params?: Record<string, string> }[]> = {
  STUDENT: [
    { label: "My timetable", module: "timetable", hint: "Today & full week" },
    { label: "My subjects", module: "subjects", hint: "Results & resources" },
    { label: "My attendance", module: "attendance", hint: "Calendar & rate" },
    { label: "Messages", module: "chat", hint: "Conversations" },
    { label: "Notices", module: "announcements", hint: "School announcements" },
    { label: "News & stories", module: "news", hint: "The school magazine" },
    { label: "Gallery", module: "gallery", hint: "School life in photos" },
  ],
  TEACHER: [
    { label: "Today", module: "home", hint: "Your day at a glance" },
    { label: "My timetable", module: "timetable", hint: "Full week" },
    { label: "Enter results", module: "teacher-results", hint: "Assessments & publishing" },
    { label: "Take attendance", module: "teacher-attendance", hint: "Daily register" },
    { label: "Family register", module: "teacher-family", hint: "Homeroom families & outreach" },
    { label: "My subjects", module: "subjects", hint: "Teaching portfolio" },
    { label: "Request queue", module: "requests", hint: "Review desk" },
    { label: "Messages", module: "chat", hint: "Conversations" },
  ],
  ADMIN: [
    { label: "Dashboard", module: "admin-dashboard", hint: "Command centre" },
    { label: "School pulse", module: "admin-analytics", hint: "Analytics & vital signs" },
    { label: "Students", module: "admin-students", hint: "Search & manage" },
    { label: "Results pipeline", module: "admin-results", hint: "Review & publish" },
    { label: "Classes", module: "admin-sections", hint: "All sections" },
    { label: "Teachers", module: "admin-teachers", hint: "Faculty" },
    { label: "Admissions", module: "admin-intake", hint: "Grade 9 intake desk" },
    { label: "Audit log", module: "admin-audit", hint: "Every action, recorded" },
    { label: "Messages", module: "chat", hint: "Conversations" },
  ],
  GUARDIAN: [
    { label: "My children", module: "home", hint: "The family gallery" },
    { label: "Messages", module: "chat", hint: "Talk to the class teachers" },
    { label: "Alerts", module: "notifications", hint: "Notifications" },
    { label: "Notices", module: "announcements", hint: "School announcements" },
    { label: "News & stories", module: "news", hint: "The school magazine" },
    { label: "Gallery", module: "gallery", hint: "School life in photos" },
  ],
};

/* deterministic quick-link dot color */
const DOT_COLORS = ["#f59e0b", "#fb7185", "#10b981", "#8b5cf6", "#14b8a6", "#ec4899", "#d97706", "#84cc16"];
function dotColorFor(label: string): string {
  let h = 0;
  for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) >>> 0;
  return DOT_COLORS[h % DOT_COLORS.length];
}

// ============================================================
// GLOBAL COMMAND PALETTE — ⌘K / Ctrl+K from anywhere
// White glass results · colorful icon chips.
// ============================================================
export function GlobalSearch({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const nav = useNav();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [debouncedQ, setDebouncedQ] = useState("");

  // global shortcut
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // debounce the query
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedQ(query.trim()), 250);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query]);

  const roleKey = user.role === "STUDENT" ? "STUDENT" : user.role === "TEACHER" || user.role === "CLASS_TEACHER" ? "TEACHER" : user.role === "GUARDIAN" ? "GUARDIAN" : "ADMIN";

  const { data, isFetching } = useQuery<SearchData>({
    queryKey: ["global-search", debouncedQ],
    queryFn: () => api<SearchData>(`/api/search?q=${encodeURIComponent(debouncedQ)}`),
    enabled: open && debouncedQ.length >= 2,
    staleTime: 30000,
  });

  const groups = data?.groups ?? [];
  const quickLinks = useMemo(() => {
    const base = QUICK_LINKS[roleKey] ?? [];
    // guardians get a per-child "open the file" quick link (session knows the children)
    if (roleKey === "GUARDIAN" && user.guardian?.children?.length) {
      const childLinks = user.guardian.children.map((c) => ({
        label: `${c.fullName.split(" ")[0]}'s file`,
        module: "guardian-child" as Module,
        hint: c.sectionLabel,
        params: { studentId: c.id },
      }));
      return [...childLinks, ...base];
    }
    return base;
  }, [roleKey, user.guardian]);

  function go(module: string, params?: Record<string, string>) {
    setOpen(false);
    setQuery("");
    setDebouncedQ("");
    nav.navigate(module as Module, params);
  }

  return (
    <>
      {/* trigger button (desktop) — white glass */}
      <button
        onClick={() => setOpen(true)}
        aria-label="Search (Ctrl+K)"
        className="hidden lg:flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 type-body-sm animate-micro"
        style={{ color: "var(--muted-foreground)" }}
      >
        <Search className="h-4 w-4" strokeWidth={2} />
        <span>Search…</span>
        <kbd
          className="ml-2 inline-flex h-5 items-center rounded-md border border-border bg-surface-flat px-1.5 font-data text-[10px] font-semibold"
          style={{ color: "var(--muted-foreground)" }}
        >
          Ctrl K
        </kbd>
      </button>

      {/* trigger button (mobile) */}
      <button
        onClick={() => setOpen(true)}
        aria-label="Search"
        className="lg:hidden relative p-2.5 rounded-xl bg-card border border-border  animate-micro"
      >
        <Search className="h-[18px] w-[18px]" strokeWidth={1.75} />
      </button>

      <CommandDialog
        open={open}
        onOpenChange={(v) => { setOpen(v); if (!v) { setQuery(""); setDebouncedQ(""); } }}
        title="Search Comboni OS"
        description="Jump to students, classes, subjects and school life"
        className="sm:max-w-xl"
      >
        <Command shouldFilter={false} className="[&_[cmdk-input]]:h-11">
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={roleKey === "STUDENT" ? "Search subjects, news, events…" : "Search students, teachers, classes, subjects…"}
          />
          <CommandList className="max-h-[70vh] scroll-slim py-1">
            {/* quick links when empty */}
            {debouncedQ.length < 2 && (
              <CommandGroup heading="Quick links">
                {quickLinks.map((l) => (
                  <CommandItem key={`${l.module}-${l.label}`} onSelect={() => go(l.module, l.params)} value={`go-${l.module}-${l.label}`}>
                    <QuickLinkRow label={l.label} hint={l.hint} />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {/* loading state */}
            {debouncedQ.length >= 2 && isFetching && (
              <div className="px-3 py-2 space-y-2">
                {[0, 1, 2].map((i) => <SkeletonBlock key={i} className="h-12 rounded-xl" />)}
              </div>
            )}

            {/* results */}
            {debouncedQ.length >= 2 && !isFetching && groups.length === 0 && (
              <CommandEmpty>
                Nothing found for “{debouncedQ}”.{roleKey === "STUDENT" ? "" : " Try a name, roll number or Student ID."}
              </CommandEmpty>
            )}

            {debouncedQ.length >= 2 && !isFetching && groups.map((g, gi) => (
              <div key={g.key}>
                {gi > 0 && <CommandSeparator />}
                <CommandGroup heading={g.label}>
                  {g.results.map((hit) => {
                    const Icon = KIND_ICON[hit.kind] ?? Search;
                    const tint = KIND_TINT[hit.kind] ?? "#10b981";
                    return (
                      <CommandItem
                        key={`${hit.kind}-${hit.id}`}
                        value={`${hit.kind}-${hit.id}-${hit.title}`}
                        onSelect={() => go(hit.module, hit.params)}
                      >
                        <span
                          className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                          style={{ background: `color-mix(in srgb, ${tint} 13%, transparent)`, color: tint, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${tint} 25%, transparent)` }}
                        >
                          <Icon className="h-4.5 w-4.5 h-[18px] w-[18px]" strokeWidth={1.9} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="type-body-sm font-semibold truncate">{titleCase(hit.title)}</p>
                          <p className="type-caption truncate" style={{ color: "var(--muted-foreground)" }}>{hit.subtitle}</p>
                        </div>
                        <span className="type-caption shrink-0 hidden sm:inline" style={{ color: "var(--muted-foreground)" }}>↵</span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </div>
            ))}

            {/* footer hint */}
            {debouncedQ.length < 2 && (
              <>
                <CommandSeparator />
                <p className="type-caption px-3 py-2 text-center" style={{ color: "var(--muted-foreground)" }}>
                  {roleKey === "STUDENT" ? "Search reaches subjects, news, events and notices"
                    : roleKey === "GUARDIAN" ? "Search reaches your children and school life"
                    : "Search reaches students, teachers, classes, subjects and school life"}
                </p>
              </>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}

function QuickLinkRow({ label, hint }: { label: string; hint: string }) {
  const c = dotColorFor(label);
  return (
    <div className="flex items-center gap-3 w-full">
      <span
        className="h-6 w-6 rounded-lg flex items-center justify-center shrink-0"
        style={{ background: `color-mix(in srgb, ${c} 13%, transparent)`, color: c }}
        aria-hidden
      >
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      </span>
      <span className="type-body-sm font-semibold">{label}</span>
      <span className="ml-auto type-caption" style={{ color: "var(--muted-foreground)" }}>{hint}</span>
    </div>
  );
}

function titleCase(name: string): string {
  return name
    .split(" ")
    .map((w) => (w.length > 2 ? w[0] + w.slice(1).toLowerCase() : w))
    .join(" ");
}
