"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import {
  Search, Hash, MoreHorizontal, ChevronRight, ExternalLink, MessageSquare,
  Table2, Rows3, Users, X, FileSpreadsheet, ArrowUpDown, ArrowUp, ArrowDown,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { useSchoolYear } from "@/lib/use-school-year";
import { InitialsAvatar, SkeletonBlock, ErrorState, EmptyState } from "@/components/school/atoms";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ---------------- types ---------------- */
type StudentRow = {
  id: string; fullName: string; sex: string; status: string; email: string;
  avatarColor: string | null; sectionId: string; sectionLabel: string; rollNumber: number | null;
};
type StudentsData = { students: StudentRow[]; total: number };

const GRADE_CHIPS = ["all", "9", "10", "11", "12"];
const SECTION_OPTIONS = ["9A", "9B", "10A", "10B", "11A", "11B", "11C", "11D", "11E", "12A", "12B"];

function padRoll(n: number | null): string {
  return n === null ? "—" : String(n).padStart(2, "0");
}

function csvEscape(v: string | number | null): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/* — status ink for the rail margin — */
const STATUS_STAMP_INK: Record<string, string> = {
  ACTIVE: "var(--success)",
  TRANSFERRED: "var(--muted-foreground)",
  GRADUATED: "var(--gold-600)",
  WITHDRAWN: "var(--danger)",
  SUSPENDED: "var(--warning)",
};

function StatusStamp({ status }: { status: string }) {
  const ink = STATUS_STAMP_INK[status] ?? "var(--muted-foreground)";
  return (
    <span
      className="inline-flex items-center text-[8px] font-bold tracking-[0.16em] px-1.5 py-[2px] rounded-full whitespace-nowrap"
      style={{
        color: ink,
        border: `1.5px solid color-mix(in srgb, ${ink} 42%, transparent)`,
        background: `color-mix(in srgb, ${ink} 9%, transparent)`,
      }}
    >
      {status}
    </span>
  );
}

/* ================================================================== */
/* OPALINE ROSTER — gold accent world. Search-first, op-card rails.    */
/* ================================================================== */
export function AdminStudents() {
  const year = useSchoolYear();
  const nav = useNav();
  const { toast } = useToast();
  const params = nav.params;

  const [qInput, setQInput] = useState(typeof params.q === "string" ? params.q : "");
  const [debouncedQ, setDebouncedQ] = useState(qInput);
  // sync with incoming navigation params (e.g. "Find a student" from the dashboard) —
  // adjusted during render so param changes apply without an effect
  const paramQ = typeof params.q === "string" ? params.q : "";
  const [syncedParamQ, setSyncedParamQ] = useState(paramQ);
  if (paramQ !== syncedParamQ) {
    setSyncedParamQ(paramQ);
    setQInput(paramQ);
    setDebouncedQ(paramQ);
  }
  const [grade, setGrade] = useState("all");
  const [section, setSection] = useState("all");
  const [roll, setRoll] = useState("");
  const [view, setView] = useState<"table" | "grouped">("table");
  const [rollSort, setRollSort] = useState<"none" | "asc" | "desc">("none");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const searchRef = useRef<HTMLInputElement>(null);

  // debounce search 300ms
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(qInput), 300);
    return () => clearTimeout(t);
  }, [qInput]);

  const queryStr = useMemo(() => {
    const sp = new URLSearchParams();
    if (debouncedQ.trim()) sp.set("q", debouncedQ.trim());
    if (grade !== "all") sp.set("grade", grade);
    if (section !== "all") sp.set("section", section);
    if (roll.trim()) sp.set("roll", roll.trim());
    return sp.toString();
  }, [debouncedQ, grade, section, roll]);

  const { data, isLoading, isFetching, error, refetch } = useQuery<StudentsData>({
    queryKey: ["admin-students", queryStr],
    queryFn: () => api<StudentsData>(`/api/admin/students${queryStr ? `?${queryStr}` : ""}`),
    placeholderData: keepPreviousData,
  });

  const rows = useMemo(() => {
    const list = data?.students ?? [];
    if (rollSort === "none") return list;
    const sorted = list.slice().sort((a, b) => (a.rollNumber ?? 999) - (b.rollNumber ?? 999));
    return rollSort === "asc" ? sorted : sorted.reverse();
  }, [data, rollSort]);

  const groups = useMemo(() => {
    const map = new Map<string, StudentRow[]>();
    for (const r of rows) {
      if (!map.has(r.sectionLabel)) map.set(r.sectionLabel, []);
      map.get(r.sectionLabel)!.push(r);
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, groupRows]) => [label, groupRows.slice().sort((a, b) => (a.rollNumber ?? 999) - (b.rollNumber ?? 999))] as [string, StudentRow[]]);
  }, [rows]);

  const total = data?.total ?? 0;
  const filterLabel = section !== "all"
    ? `in ${section}`
    : grade !== "all"
      ? `in Grade ${grade}`
      : "";

  const allShownSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const selectedCount = rows.filter((r) => selected.has(r.id)).length;

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allShownSelected) rows.forEach((r) => next.delete(r.id));
      else rows.forEach((r) => next.add(r.id));
      return next;
    });
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exportCsv() {
    const chosen = rows.filter((r) => selected.has(r.id));
    if (!chosen.length) return;
    const header = ["Student ID", "Full name", "Sex", "Grade/Section", "Roll No", "Status", "Email"];
    const lines = chosen.map((r) =>
      [r.id, r.fullName, r.sex, r.sectionLabel, r.rollNumber ?? "", r.status, r.email].map(csvEscape).join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `comboni-students-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast({ title: `Exported ${chosen.length} student${chosen.length === 1 ? "" : "s"}`, description: "CSV downloaded with roll numbers included." });
  }

  function clearFilters() {
    setQInput(""); setDebouncedQ(""); setGrade("all"); setSection("all"); setRoll("");
  }
  const hasFilters = debouncedQ.trim() !== "" || grade !== "all" || section !== "all" || roll.trim() !== "";

  const openWorkspace = (id: string) => nav.navigate("admin-student", { studentId: id });

  /* ---------- one roster rail row ---------- */
  function renderRailRow(r: StudentRow) {
    return (
      <li
        key={r.id}
        role="button"
        tabIndex={0}
        onClick={() => openWorkspace(r.id)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openWorkspace(r.id); } }}
        className="op-card op-lift flex items-center gap-3 px-3 py-2.5 cursor-pointer"
        aria-label={`${r.fullName}, ${r.sectionLabel}, roll ${padRoll(r.rollNumber)} — open workspace`}
      >
        {/* selection */}
        <span onClick={(e) => e.stopPropagation()} role="presentation">
          <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleOne(r.id)} aria-label={`Select ${r.fullName}`} />
        </span>
        {/* avatar — each student carries their own subject color */}
        <span className="relative grid shrink-0 place-items-center">
          <InitialsAvatar name={r.fullName} color={r.avatarColor} size={38} className="relative" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold truncate">{r.fullName}</p>
          <p className="text-[10.5px] text-muted-foreground truncate op-num">{r.id}</p>
        </div>
        {/* section chip */}
        <span className="op-chip shrink-0 py-1 px-2.5 text-[10px]">
          {r.sectionLabel}
        </span>
        {/* roll number — the big rail figure */}
        <span className="op-num shrink-0 text-[19px] font-extrabold w-9 text-right" style={{ color: "var(--acc-deep)" }} title="Roll number">
          {padRoll(r.rollNumber)}
        </span>
        {/* sex + status */}
        <span className="hidden sm:inline-flex shrink-0"><StatusStamp status={r.status} /></span>
        {/* actions */}
        <span className="shrink-0" onClick={(e) => e.stopPropagation()} role="presentation">
          <DropdownMenu>
            <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
              <button
                className="flex h-8 w-8 items-center justify-center rounded-xl op-press"
                aria-label={`Actions for ${r.fullName}`}
              >
                <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={() => openWorkspace(r.id)} className="gap-2.5">
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} /> Open workspace
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => nav.navigate("admin-student", { studentId: r.id, openRoll: "1" })} className="gap-2.5">
                <Hash className="h-3.5 w-3.5" strokeWidth={1.75} /> Adjust roll number
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => nav.navigate("chat")} className="gap-2.5">
                <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.75} /> Message parent
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </li>
    );
  }

  return (
    <div className="op-acc-gold pb-6">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 pt-6 space-y-4">

        {/* ============ masthead — the roster rail title ============ */}
        <header className="op-rail px-1 op-rise">
          <div className="min-w-0">
            <p className="op-rail-sub">School register · {year.yearId}</p>
            <h1 className="font-bricolage font-extrabold mt-1 leading-[1.02]" style={{ fontSize: "clamp(1.7rem,5.5vw,2.3rem)" }}>
              The <span className="dim-holo" style={{ "--acc": "#b45309", "--acc-2": "#fcd34d" } as React.CSSProperties}>Roster</span>
            </h1>
          </div>
          <div className="text-right shrink-0">
            <p className="op-num font-extrabold leading-none" style={{ fontSize: 38, color: "var(--acc-deep)" }}>{total}</p>
            <p className="text-[9px] font-bold tracking-[0.14em] uppercase text-muted-foreground mt-1">
              students{filterLabel ? ` ${filterLabel}` : ""}
              {selectedCount > 0 && <span> · <span className="op-chip op-chip-on mt-0.5 px-1.5 py-0.5 align-[1px]">{selectedCount} picked</span></span>}
            </p>
          </div>
        </header>

        {/* ============ search-first command bar ============ */}
        <section className="op-card p-4 space-y-3 op-rise op-rise-1" aria-label="Search and filters">
          <div className="flex flex-col sm:flex-row gap-2.5">
            {/* big rounded search */}
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px]" strokeWidth={2} style={{ color: "var(--acc-deep)" }} />
              <input
                ref={searchRef}
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
                placeholder="Search by name, Student ID or roll number…"
                aria-label="Search students"
                className="op-input h-12 pl-11! rounded-full!"
              />
            </div>
            {/* roll number */}
            <div className="relative w-full sm:w-36">
              <Hash className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4" strokeWidth={2} style={{ color: "var(--acc-deep)" }} />
              <input
                value={roll}
                onChange={(e) => setRoll(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="Roll no."
                aria-label="Search by roll number"
                inputMode="numeric"
                className="op-input h-12 pl-9! rounded-full! op-num tabular-nums"
              />
            </div>
            {/* view mode toggle */}
            <div className="grid grid-cols-2 gap-2 shrink-0" role="group" aria-label="View mode">
              {([
                { key: "table" as const, label: "List", icon: Table2 },
                { key: "grouped" as const, label: "By section", icon: Rows3 },
              ]).map((s) => {
                const on = view === s.key;
                return (
                  <button
                    key={s.key}
                    onClick={() => setView(s.key)}
                    className={cn("op-chip justify-center py-2.5 h-12 px-4 text-[12px] font-bold", on ? "op-chip-on" : "op-chip-ghost")}
                    aria-pressed={on}
                  >
                    <s.icon className="h-4 w-4" strokeWidth={2} /> {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* grade chips + section select + roll sort */}
          <div className="flex flex-wrap items-center gap-2">
            {GRADE_CHIPS.map((g) => {
              const active = grade === g;
              return (
                <button
                  key={g}
                  onClick={() => { setGrade(g); if (g !== "all" && section !== "all") setSection("all"); }}
                  className={cn("op-chip py-1.5 px-3 text-[12px] font-bold", active ? "op-chip-on" : "op-chip-ghost")}
                  aria-pressed={active}
                >
                  {g === "all" ? "All" : `Grade ${g}`}
                </button>
              );
            })}

            <Select value={section} onValueChange={(v) => { setSection(v); if (v !== "all" && grade !== "all") setGrade("all"); }}>
              <SelectTrigger className="w-[130px] h-9 rounded-full text-[11px] font-semibold" aria-label="Filter by section">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sections</SelectItem>
                {SECTION_OPTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>

            <button
              onClick={() => setRollSort((d) => (d === "none" ? "asc" : d === "asc" ? "desc" : "none"))}
              className="op-chip py-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.12em]"
              aria-label={`Sort by roll number (currently ${rollSort === "none" ? "unsorted" : rollSort})`}
            >
              {rollSort === "none" ? <ArrowUpDown className="h-3.5 w-3.5" strokeWidth={2} /> : rollSort === "asc" ? <ArrowUp className="h-3.5 w-3.5" strokeWidth={2} /> : <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} />}
              Roll
            </button>

            {hasFilters && (
              <button
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] font-bold px-2.5 py-1.5 rounded-full"
                style={{ color: "var(--danger)" }}
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} /> Clear
              </button>
            )}
            <div className="flex-1" />
            {selectedCount > 0 && (
              <div className="flex items-center gap-2">
                <button
                  onClick={exportCsv}
                  className="op-btn py-2 px-4 text-[10px] uppercase tracking-[0.12em]"
                >
                  <FileSpreadsheet className="h-4 w-4" strokeWidth={2} />
                  Export CSV <span className="tabular-nums">({selectedCount})</span>
                </button>
                <button onClick={() => setSelected(new Set())} className="op-chip py-1.5 px-2.5 text-[10px] font-bold" aria-label="Clear selection">
                  <X className="h-3.5 w-3.5" strokeWidth={2} /> Clear
                </button>
              </div>
            )}
          </div>
        </section>

        {/* ============ the rails ============ */}
        <div className={cn("op-rise op-rise-2", isFetching && "opacity-60")}>
          {error ? (
            <div className="op-card p-4"><ErrorState message={error.message} onRetry={refetch} /></div>
          ) : isLoading ? (
            <div className="space-y-2.5">
              {[...Array(9)].map((_, i) => <SkeletonBlock key={i} className="h-16 rounded-[1.5rem]" />)}
            </div>
          ) : rows.length === 0 ? (
            <div className="op-card">
              <EmptyState
                icon={Users}
                title="No students match"
                hint="No students match — try another search."
                action={hasFilters ? (
                  <button onClick={clearFilters} className="op-btn op-btn-soft px-4 py-2 text-[13px]">
                    <X className="h-4 w-4" strokeWidth={1.75} /> Clear all filters
                  </button>
                ) : undefined}
              />
            </div>
          ) : view === "table" ? (
            <ul className="space-y-2">
              {/* select-all rail */}
              <li className="op-card flex items-center gap-3 px-3 py-2">
                <Checkbox checked={allShownSelected} onCheckedChange={toggleAll} aria-label="Select all shown students" />
                <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-muted-foreground">Select all · <span className="op-chip op-chip-on px-1.5 py-0.5 align-[1px]">{rows.length} shown</span></span>
              </li>
              {rows.map(renderRailRow)}
            </ul>
          ) : (
            /* grouped by section */
            <div className="space-y-4">
              {groups.map(([label, groupRows]) => (
                <section key={label} aria-label={`Section ${label}`}>
                  <div className="op-rail mb-2.5 px-1">
                    <span className="op-chip-on op-chip py-1 px-3 text-[11px] font-bold">{label}</span>
                    <span className="op-num text-[10.5px] text-muted-foreground">{groupRows.length} students</span>
                    <span className="flex-1 h-px" style={{ background: "var(--border)" }} aria-hidden />
                  </div>
                  <ul className="space-y-2">
                    {groupRows.map(renderRailRow)}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>

        <p className="text-[11px] text-muted-foreground px-1 flex items-center gap-1.5 op-rise op-rise-3">
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          Tap a rail to open the student workspace — identity, academics, attendance and audit history.
        </p>
      </div>
    </div>
  );
}
