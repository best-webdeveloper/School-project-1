"use client";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  BookUser, ChevronDown, Phone, Search, CalendarCheck, Loader2,
} from "lucide-react";
import { api } from "@/lib/store";
import {
  SkeletonBlock, ErrorState, EmptyState, InitialsAvatar, titleCaseName,
} from "@/components/school/atoms";
import { OutreachDialog } from "@/components/school/outreach";
import { cn } from "@/lib/utils";

/* ---------- exact API payload shape (verified against route) ---------- */
type RegisterStudent = {
  id: string; fullName: string; rollNumber: number;
  attendanceRate: number; attendanceTotal: number; atRisk: boolean;
  guardianName: string | null; guardianPhone: string | null;
  lastOutreachAt: string | null; outreachCount: number; average: number | null;
};
type RegisterData = {
  section: { id: string; label: string; room: string; studentCount: number } | null;
  students: RegisterStudent[];
};

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/* ============================================================
   SCREEN — the families roster: student names + their family
   info, a name search, alphabet rails, sticky letters.
   ============================================================ */
export function TeacherFamily() {
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery<RegisterData>({
    queryKey: ["teacher-outreach"],
    queryFn: () => api<RegisterData>("/api/teacher/outreach"),
  });
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialogFor, setDialogFor] = useState<{ id: string; name: string; guardian: string } | null>(null);
  const groupRefs = useRef<Record<string, HTMLElement | null>>({});

  const rows = useMemo(() => {
    if (!data?.section) return [] as RegisterStudent[];
    let list = [...data.students];
    const needle = q.trim().toLowerCase();
    if (needle) {
      list = list.filter((s) =>
        s.fullName.toLowerCase().includes(needle) ||
        (s.guardianName ?? "").toLowerCase().includes(needle)
      );
    }
    list.sort((a, b) => a.fullName.localeCompare(b.fullName));
    return list;
  }, [data, q]);

  // group the roster by first letter — the rails
  const groups = useMemo(() => {
    const map = new Map<string, RegisterStudent[]>();
    for (const s of rows) {
      const letter = s.fullName.trim()[0]?.toUpperCase() ?? "#";
      const key = /[A-Z]/.test(letter) ? letter : "#";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  const lettersPresent = new Set(groups.map((g) => g[0]));

  if (isLoading) return <RegisterSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data?.section) {
    return (
      <div className="op-acc-gold mx-auto w-full max-w-xl px-4 pb-6 pt-7">
        <div className="op-card p-6">
          <EmptyState
            icon={BookUser}
            title="No homeroom this year"
            hint="The family register belongs to class teachers."
          />
        </div>
      </div>
    );
  }

  function jumpToLetter(letter: string) {
    groupRefs.current[letter]?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="op-acc-gold relative mx-auto w-full max-w-xl px-4 pb-6 pt-7">
      {/* ============ masthead ============ */}
      <motion.header
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05, type: "spring", stiffness: 340, damping: 26 }}
        className="px-1 pb-4"
      >
        <p className="op-rail-sub">My class</p>
        <h1 className="font-bricolage mt-1 text-[clamp(1.9rem,7.4vw,2.5rem)] font-extrabold leading-[1.02]">Families</h1>
      </motion.header>

      {/* ============ search ============ */}
      <div className="op-rise-1">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: "var(--muted-foreground)" }} strokeWidth={2.25} aria-hidden />
          <span className="sr-only">Search names</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search names…"
            className="op-input w-full text-[13px]"
            style={{ borderRadius: 999, height: 42, paddingLeft: "2.6rem" }}
          />
        </label>
      </div>

      {/* ============ the rails: alphabet rail + roster with sticky letters ============ */}
      <div className="op-rise-2 mt-4 flex gap-2">
        {/* alphabet rail */}
        <nav aria-label="Jump to surname letter" className="sticky top-16 max-h-[70vh] w-7 shrink-0 self-start overflow-y-auto py-1 scroll-slim">
          <ul className="flex flex-col items-center gap-[3px]">
            {ALPHABET.map((letter) => {
              const has = lettersPresent.has(letter);
              return (
                <li key={letter}>
                  <button
                    onClick={() => has && jumpToLetter(letter)}
                    disabled={!has}
                    className={cn(
                      "op-num flex h-4 w-5 items-center justify-center rounded-md text-[9px] font-bold op-press",
                      has ? "hover:opacity-75" : "cursor-default opacity-25",
                    )}
                    style={{ color: has ? "var(--acc-deep)" : "var(--muted-foreground)" }}
                    aria-label={`Jump to ${letter}`}
                    tabIndex={has ? 0 : -1}
                  >
                    {letter}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* roster — student names with their family info */}
        <section className="min-w-0 flex-1" aria-label="Families roster">
          {rows.length === 0 ? (
            <div className="op-card p-6 text-center">
              <p className="text-[13px] text-muted-foreground">
                {q ? <>No name matches “{q}”.</> : "No families yet."}
              </p>
            </div>
          ) : (
            <div className="op-card overflow-hidden">
              <div className="max-h-[68vh] overflow-y-auto scroll-slim">
                {groups.map(([letter, students]) => (
                  <section key={letter} aria-label={`Families starting with ${letter}`}>
                    {/* sticky letter header */}
                    <div
                      className="sticky top-0 z-10 flex items-center gap-2 px-4 py-1.5 backdrop-blur-sm"
                      style={{ background: "color-mix(in srgb, var(--acc) 10%, var(--card))" }}
                    >
                      <span className="op-rail-sub" style={{ color: "var(--acc-deep)" }}>{letter}</span>
                      <span className="h-[2px] flex-1 rounded-full" style={{ background: "color-mix(in srgb, var(--acc) 18%, transparent)" }} aria-hidden />
                      <span className="op-num text-[9.5px] font-bold text-muted-foreground">{students.length}</span>
                    </div>
                    <ul>
                      {students.map((s) => {
                        const open = openId === s.id;
                        return (
                          <li key={s.id} className="border-b last:border-b-0" style={{ borderColor: "var(--op-edge)" }}>
                            <div ref={(el) => { groupRefs.current[letter] = el; }} />
                            {/* row head — tap to expand the family */}
                            <button
                              onClick={() => { setOpenId(open ? null : s.id); }}
                              aria-expanded={open}
                              className="flex w-full items-center gap-3 px-4 py-3 text-left op-press"
                              aria-label={`${titleCaseName(s.fullName)}, roll ${s.rollNumber}`}
                            >
                              <span className="op-num w-7 shrink-0 text-[12px] font-bold text-muted-foreground">
                                {String(s.rollNumber).padStart(2, "0")}
                              </span>
                              <InitialsAvatar name={s.fullName} size={38} />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[13px] font-bold">{titleCaseName(s.fullName)}</p>
                                <p className="mt-0.5 truncate text-[10.5px] font-semibold text-muted-foreground">
                                  {s.guardianName ? titleCaseName(s.guardianName) : "No guardian on file"}
                                </p>
                              </div>
                              <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform op-press", open && "rotate-180")} strokeWidth={2.5} />
                            </button>

                            {/* expanded: family drawer */}
                            {open && (
                              <div className="op-wash border-t px-4 py-3.5" style={{ borderColor: "var(--op-edge)" }}>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="op-rail-sub">Guardian</span>
                                  <span className="text-[13px] font-bold">{s.guardianName ? titleCaseName(s.guardianName) : "—"}</span>
                                  {s.guardianPhone && (
                                    <a
                                      href={`tel:${s.guardianPhone}`}
                                      className="op-chip py-1.5 px-3 text-[11.5px] font-bold"
                                      title={`Call ${s.guardianName ? titleCaseName(s.guardianName) : "the guardian"}`}
                                    >
                                      <Phone className="h-3 w-3" strokeWidth={2.5} /> {s.guardianPhone}
                                    </a>
                                  )}
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                                  <span className="op-num flex items-center gap-1 text-[10.5px] text-muted-foreground">
                                    <CalendarCheck className="h-3 w-3" strokeWidth={2} />
                                    {s.lastOutreachAt ? `${timeAgo(s.lastOutreachAt)} · ×${s.outreachCount}` : "never contacted"}
                                  </span>
                                </div>
                                <button
                                  onClick={() => setDialogFor({ id: s.id, name: s.fullName, guardian: s.guardianName ?? "the guardian" })}
                                  className="op-btn mt-3 h-10 px-5 text-[12.5px]"
                                >
                                  <Phone className="h-4 w-4" strokeWidth={2.5} /> Log outreach
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {dialogFor && (
        <OutreachDialog
          open
          onOpenChange={(v) => { if (!v) setDialogFor(null); }}
          studentId={dialogFor.id}
          studentName={titleCaseName(dialogFor.name)}
          guardianName={dialogFor.guardian}
          onLogged={() => queryClient.invalidateQueries({ queryKey: ["teacher-outreach"] })}
        />
      )}
    </div>
  );
}

/* ============ shared time formatting ============ */
function timeAgo(iso: string): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/* ============ skeleton ============ */
function RegisterSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-6 pt-7" aria-busy="true" aria-label="Opening the families roster">
      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Opening the roster…
      </div>
      <SkeletonBlock className="mt-4 h-11 rounded-full" />
      <SkeletonBlock className="mt-4 h-[420px] rounded-[1.5rem]" />
    </div>
  );
}
