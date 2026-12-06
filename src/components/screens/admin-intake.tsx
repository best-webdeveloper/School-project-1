"use client";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  ArrowLeft, UserPlus, Users, Sparkles, Plus, X, Check, Copy, Loader2, CheckCircle2,
  Phone, ShieldCheck, DoorOpen, ClipboardList, KeyRound, Mail,
  ArrowUpRight, RotateCcw, Info, Venus, Mars, ClipboardPaste, AlertTriangle, ChevronRight, type LucideIcon,
} from "lucide-react";
import { api, useNav } from "@/lib/store";
import { useSchoolYear } from "@/lib/use-school-year";
import { InitialsAvatar, CrestMark, SkeletonBlock, ErrorState, EmptyState } from "@/components/school/atoms";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Eye, EyeOff } from "lucide-react";

/* ---------------- types (mirror /api/admin/intake) ---------------- */
type SectionView = {
  id: string; label: string; room: string; roster: number; girls: number; boys: number;
  capacity: number; freeSeats: number; classTeacher: { fullName: string; title: string } | null;
};
type DeskData = {
  year: { id: string; name: string };
  grade: { id: string; name: string; stream: string };
  sections: SectionView[];
  recommended: string;
  stats: { total: number; girls: number; boys: number; freeSeats: number; avgSize: number };
  nextIdPreview: string;
  recent: { id: string; fullName: string; sex: string; sectionId: string; sectionLabel: string; rollNumber: number; when: string; by: string }[];
  capacity: number;
};
type IssuedCard = {
  id: string; fullName: string; sex: string; email: string; tempPassword: string;
  sectionId: string; sectionLabel: string; rollNumber: number; guardianName: string; avatarColor: string;
};
type Applicant = {
  key: string; fullName: string; sex: string; guardianName: string; guardianPhone: string; address: string;
};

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

const NAME_RE = /^[A-Za-z][A-Za-z .'-]*$/;

const ROSE_GRAD = "var(--acc-deep)";

const WIZARD_STEPS = [
  { key: "applicant", label: "Applicant" },
  { key: "guardian", label: "Guardian" },
  { key: "placement", label: "Placement" },
] as const;

/* ================================================================== */
/* OPALINE ADMISSIONS DESK — rose accent world.                        */
/* op-chip stepper + op-input fields + op-card review.                 */
/* ================================================================== */
export function AdminIntake() {
  const nav = useNav();
  const year = useSchoolYear();
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery<DeskData>({
    queryKey: ["admin-intake"],
    queryFn: () => api<DeskData>("/api/admin/intake"),
    retry: 0,
  });

  /* ---------- form state ---------- */
  const [fullName, setFullName] = useState("");
  const [sex, setSex] = useState<"F" | "M">("F");
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [address, setAddress] = useState("");
  const [batch, setBatch] = useState<Applicant[]>([]);
  const [mode, setMode] = useState<"auto" | "pick">("auto");
  const [pickSection, setPickSection] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [issued, setIssued] = useState<IssuedCard[] | null>(null);
  /* wizard step */
  const [step, setStep] = useState<0 | 1 | 2>(0);

  /* ---------- client-side mirror of the server auto-balance ---------- */
  const assignment = useMemo(() => {
    if (!data) return new Map<string, number>();
    const counts = new Map<string, number>();
    for (const s of data.sections) counts.set(s.id, s.roster);
    if (mode === "pick" && pickSection) {
      counts.set(pickSection, (counts.get(pickSection) ?? 0) + batch.length);
      return counts;
    }
    for (const _ of batch) {
      const target = [...data.sections].sort(
        (a, b) => (counts.get(a.id) ?? 0) - (counts.get(b.id) ?? 0) || a.id.localeCompare(b.id),
      )[0];
      if (target) counts.set(target.id, (counts.get(target.id) ?? 0) + 1);
    }
    return counts;
  }, [batch, data, mode, pickSection]);

  function applicantPreviewSection(): string {
    if (!data) return "—";
    if (mode === "pick" && pickSection) {
      const s = data.sections.find((x) => x.id === pickSection);
      return s ? `Grade 9${s.id.slice(-1)}` : "—";
    }
    const target = [...data.sections].sort(
      (a, b) => (assignment.get(a.id) ?? a.roster) - (assignment.get(b.id) ?? b.roster) || a.id.localeCompare(b.id),
    )[0];
    return target ? `Grade 9${target.id.slice(-1)}` : "—";
  }

  const nameTrim = fullName.trim().replace(/\s+/g, " ");
  const nameValid = nameTrim.length >= 3 && nameTrim.length <= 80 && NAME_RE.test(nameTrim);
  const canAdd = nameValid;
  const step1Valid = nameValid;

  function addToBatch() {
    if (!canAdd) return;
    setBatch((b) => [
      ...b,
      { key: `${Date.now()}-${b.length}`, fullName: nameTrim, sex, guardianName: guardianName.trim(), guardianPhone: guardianPhone.trim(), address: address.trim() },
    ]);
    setFullName("");
    setGuardianName("");
    setGuardianPhone("");
    setAddress("");
    setSex("F");
    setStep(0);
  }

  function resetDesk() {
    setIssued(null);
    setBatch([]);
    setConfirmOpen(false);
    setMode("auto");
    setPickSection(null);
    setStep(0);
    qc.invalidateQueries({ queryKey: ["admin-intake"] });
    qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
    qc.invalidateQueries({ queryKey: ["bootstrap"] });
  }

  async function enroll() {
    if (!batch.length) return;
    setSubmitting(true);
    try {
      const res = await api<{ issued: IssuedCard[]; counts: { students: number; notifications: number; audits: number } }>(
        "/api/admin/intake",
        {
          method: "POST",
          body: JSON.stringify({
            applicants: batch.map((a) => ({
              fullName: a.fullName,
              sex: a.sex,
              guardianName: a.guardianName || undefined,
              guardianPhone: a.guardianPhone || undefined,
              address: a.address || undefined,
            })),
            mode,
            sectionId: mode === "pick" ? pickSection : undefined,
          }),
        },
      );
      setIssued(res.issued);
      setConfirmOpen(false);
      toast({
        title: `${res.counts.students} student${res.counts.students > 1 ? "s" : ""} enrolled`,
        description: `${res.counts.notifications} notifications sent · ${res.counts.audits} audit entries written.`,
      });
    } catch (e) {
      toast({ title: "Enrollment failed", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  }

  /* ================= issued credentials view ================= */
  if (issued) {
    return <IssuedView issued={issued} onReset={resetDesk} />;
  }

  /* ================= loading / error ================= */
  if (isLoading) return <DeskSkeleton />;
  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (!data) return null;

  const preview = assignment;

  return (
    <div className="op-acc-rose pb-6">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 py-6 space-y-5">

        {/* ============ header — the rose welcome desk ============ */}
        <header className="op-card op-card-e2 op-wash p-5 sm:p-6 op-rise">
          <button
            onClick={() => nav.navigate("admin-dashboard")}
            className="op-chip py-1.5 px-3 -ml-1 text-[12.5px] font-semibold"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} /> Dashboard
          </button>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="op-rail-sub flex items-center gap-1.5"><UserPlus className="h-3 w-3" strokeWidth={2.2} /> Front office · {year.yearId || data.year.id}</p>
              <h1 className="font-bricolage font-extrabold mt-1.5 leading-[1.02]" style={{ fontSize: "clamp(1.7rem,5.5vw,2.3rem)" }}>
                New <span className="op-text-grad">Admissions</span>
              </h1>
              <p className="text-[12.5px] mt-1.5 max-w-xl text-muted-foreground">
                Register incoming {data.grade.name.toLowerCase()} students — ID, account and class seat in one motion.
              </p>
            </div>
            <div className="flex items-center gap-2.5 rounded-full px-4 py-2.5 op-card">
              <span className="op-gem-sm">
                <ShieldCheck className="h-4 w-4" strokeWidth={1.9} />
              </span>
              <div className="leading-tight">
                <p className="text-[10px] font-bold tracking-[0.14em] uppercase text-muted-foreground">Next student ID</p>
                <p className="op-num text-[13.5px] font-bold tracking-wide">{data.nextIdPreview}</p>
              </div>
            </div>
          </div>

          {/* stats strip */}
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <HeadStat icon={Users} value={data.stats.total} label="in Grade 9" tone="var(--acc-deep)" />
            <HeadStat icon={Venus} value={data.stats.girls} label="girls" tone="#f59e0b" />
            <HeadStat icon={Mars} value={data.stats.boys} label="boys" tone="#14b8a6" />
            <HeadStat icon={DoorOpen} value={data.stats.freeSeats} label={`free seats of ${data.stats.total + data.stats.freeSeats}`} tone="var(--success)" />
          </div>
        </header>

        {/* ============ the workbench split ============ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* ---------- left: the rose wizard + batch ---------- */}
          <section className="lg:col-span-7 space-y-5 min-w-0">
            <div className="op-card overflow-hidden op-rise-1">
              {/* wizard stepper — opaline chips */}
              <div className="px-5 pt-4 pb-3">
                <div className="flex items-center gap-2">
                  {WIZARD_STEPS.map((s, i) => {
                    const active = step === i;
                    const done = step > i;
                    return (
                      <div key={s.key} className="flex items-center flex-1 last:flex-none">
                        <button
                          onClick={() => { if (i === 0 || step1Valid) setStep(i as 0 | 1 | 2); }}
                          className="flex items-center gap-2 group"
                          aria-current={active ? "step" : undefined}
                          aria-label={`Step ${i + 1}: ${s.label}`}
                        >
                          <span
                            className={cn(
                              "flex h-7 w-7 items-center justify-center rounded-full op-num text-[11px] font-bold group-hover:scale-110 transition-transform",
                              active ? "op-chip-on" : done ? "op-chip" : "op-chip op-chip-ghost",
                            )}
                            style={done ? { background: "var(--success)", color: "white", border: "none" } : undefined}
                          >
                            {done ? <Check className="h-3.5 w-3.5" strokeWidth={2.6} /> : i + 1}
                          </span>
                          <span className={cn("text-[12px] font-semibold whitespace-nowrap hidden sm:inline", active ? "" : done ? "text-[color:var(--success)]" : "text-[color:var(--muted-foreground)]")}>
                            {s.label}
                          </span>
                        </button>
                        {i < WIZARD_STEPS.length - 1 && (
                          <span className="mx-1.5 h-[3px] flex-1 rounded-full transition-all duration-500" style={{ background: step > i ? ROSE_GRAD : "var(--surface-flat)" }} aria-hidden />
                        )}
                      </div>
                    );
                  })}
                </div>
                {/* the progress ribbon */}
                <div className="mt-3 h-2 rounded-full overflow-hidden" style={{ background: "var(--surface-flat)" }} role="progressbar" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={3}>
                  <div className="h-full rounded-full" style={{ width: `${((step + 1) / 3) * 100}%`, background: ROSE_GRAD }} />
                </div>
              </div>

              <div className="px-5 pb-5 space-y-4">
                {/* ---- step 1: applicant ---- */}
                {step === 0 && (
                  <div className="space-y-4">
                    <FieldRow num={1} label="Full name" hint="As it should appear on the register">
                      <input
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Abeba Tolera Chala"
                        className="op-input h-12"
                        aria-label="Applicant full name"
                        autoFocus
                      />
                    </FieldRow>
                    <FieldRow num={2} label="Sex" hint="Used for balanced class placement">
                      <div className="flex gap-2 h-12">
                        <SexButton active={sex === "F"} onClick={() => setSex("F")} icon={Venus} label="Girl" />
                        <SexButton active={sex === "M"} onClick={() => setSex("M")} icon={Mars} label="Boy" />
                      </div>
                    </FieldRow>
                    {fullName.length > 0 && !nameValid && (
                      <p className="text-[11px] text-muted-foreground" style={{ color: "var(--danger)" }}>
                        Full name must be 3–80 characters — letters, spaces, apostrophes and hyphens only.
                      </p>
                    )}
                    <div className="flex justify-end">
                      <button
                        onClick={() => setStep(1)}
                        disabled={!step1Valid}
                        className="op-btn h-11 px-5 gap-1.5 disabled:opacity-50"
                      >
                        Next — guardian <ChevronRight className="h-4 w-4" strokeWidth={2} />
                      </button>
                    </div>
                  </div>
                )}

                {/* ---- step 2: guardian ---- */}
                {step === 1 && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FieldRow num={3} label="Guardian name" hint="Primary contact on file" optional>
                        <input
                          value={guardianName}
                          onChange={(e) => setGuardianName(e.target.value)}
                          placeholder="e.g. Mrs. Tolera"
                          className="op-input h-12"
                          aria-label="Guardian name"
                        />
                      </FieldRow>
                      <FieldRow num={4} label="Guardian phone" hint="For outreach & emergencies" optional>
                        <input
                          value={guardianPhone}
                          onChange={(e) => setGuardianPhone(e.target.value)}
                          placeholder="+251 9…"
                          className="op-input h-12"
                          aria-label="Guardian phone"
                        />
                      </FieldRow>
                    </div>
                    <FieldRow num={5} label="Home address" hint="Kept in the student file" optional>
                      <input
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Hawassa, sub-city…"
                        className="op-input h-12"
                        aria-label="Home address"
                      />
                    </FieldRow>
                    <div className="flex items-center justify-between">
                      <button onClick={() => setStep(0)} className="op-btn op-btn-soft h-11 px-5">Back</button>
                      <button onClick={() => setStep(2)} className="op-btn h-11 px-5 gap-1.5">
                        Next — placement <ChevronRight className="h-4 w-4" strokeWidth={2} />
                      </button>
                    </div>
                  </div>
                )}

                {/* ---- step 3: placement + live preview card ---- */}
                {step === 2 && (
                  <div className="space-y-4">
                    {/* the live student preview card */}
                    <div className="op-card op-wash p-4 flex items-center gap-4">
                      <div className="rounded-[38%] p-1 shrink-0" style={{ background: "color-mix(in srgb, var(--acc) 22%, var(--card))" }}>
                        <InitialsAvatar name={nameTrim || "New Student"} color="#fb7185" size={52} rounded="full" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="op-rail-sub">Student preview</p>
                        <p className="font-bricolage font-extrabold text-[16px] truncate">{nameTrim || "—"}</p>
                        <p className="text-[11px] mt-0.5 text-muted-foreground op-num">
                          {sex === "F" ? "Girl" : "Boy"} · {data.nextIdPreview} · lands in <span className="font-bold" style={{ color: "var(--acc-deep)" }}>{applicantPreviewSection()}</span>
                        </p>
                        {guardianName.trim() && <p className="text-[11px] text-muted-foreground mt-0.5">Guardian: {guardianName.trim()}</p>}
                      </div>
                      <CrestMark size={30} className="ml-auto shrink-0 opacity-80" />
                    </div>

                    {/* placement control */}
                    <div className="rounded-2xl p-4" style={{ background: "var(--surface-flat)" }}>
                      <p className="text-[11px] font-semibold text-muted-foreground">Class placement</p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <ModeButton
                          active={mode === "auto"}
                          onClick={() => { setMode("auto"); setPickSection(null); }}
                          icon={Sparkles}
                          label="Auto-balance"
                        />
                        {data.sections.map((s) => (
                          <ModeButton
                            key={s.id}
                            active={mode === "pick" && pickSection === s.id}
                            onClick={() => { setMode("pick"); setPickSection(s.id); }}
                            icon={Users}
                            label={`Grade 9${s.id.slice(-1)} · ${preview.get(s.id) ?? s.roster}`}
                          />
                        ))}
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-2.5 flex items-start gap-1.5">
                        <Info className="h-3.5 w-3.5 mt-px shrink-0" strokeWidth={1.9} style={{ color: "var(--info)" }} />
                        {mode === "auto"
                          ? "Auto-balance places each applicant into the currently smallest class, keeping 9A and 9B even."
                          : `Every applicant in this batch will be enrolled into Grade 9${pickSection?.slice(-1) ?? ""}.`}
                      </p>
                    </div>

                    {/* add + nav */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button onClick={() => setStep(1)} className="op-btn op-btn-soft h-11 px-5">Back</button>
                      <button
                        onClick={addToBatch}
                        disabled={!canAdd}
                        className="op-btn h-11 px-6 gap-2 disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" strokeWidth={2.2} /> Add to batch
                      </button>
                    </div>
                    {!canAdd && (
                      <p className="text-[11px]" style={{ color: "var(--danger)" }}>A valid full name is required before adding.</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* ---------- batch queue ---------- */}
            <div className="op-card overflow-hidden op-rise-2">
              <div className="px-5 pt-4 pb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="op-rail-sub">Enrollment batch</p>
                  <h2 className="font-bricolage font-bold text-[17px] mt-1">{batch.length === 0 ? "No applicants yet" : `${batch.length} applicant${batch.length > 1 ? "s" : ""} ready`}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setPasteOpen(true)}
                    className="op-btn op-btn-soft h-10 px-4 gap-2 text-[12px] font-semibold"
                  >
                    <ClipboardPaste className="h-4 w-4" strokeWidth={1.9} /> Paste roster
                  </button>
                  <button
                    onClick={() => setConfirmOpen(true)}
                    disabled={!batch.length}
                    className="op-btn h-10 px-4 gap-2 text-[12px] font-bold disabled:opacity-50"
                  >
                    <ClipboardList className="h-4 w-4" strokeWidth={2} /> Enroll {batch.length || ""} student{batch.length === 1 ? "" : "s"}
                  </button>
                </div>
              </div>
              {batch.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={UserPlus}
                    title="The desk is clear"
                    hint="Fill the application form and add applicants — they queue here until you enroll them."
                  />
                </div>
              ) : (
                <ul>
                  {batch.map((a, i) => (
                    <li key={a.key}>
                      {i > 0 && <div className="op-divider" />}
                      <div className="flex items-center gap-3.5 px-5 py-3">
                        <span className="op-num w-6 text-center text-[13px] font-bold text-muted-foreground">{i + 1}</span>
                        <InitialsAvatar name={a.fullName} color={i % 2 === 0 ? "#fb7185" : "#fda4af"} size={34} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-semibold">{a.fullName}</p>
                          <p className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-2">
                            <span>{a.sex === "F" ? "Girl" : "Boy"}</span>
                            {a.guardianName && <><span aria-hidden>·</span><span>{a.guardianName}</span></>}
                            {a.guardianPhone && <><span aria-hidden>·</span><span className="op-num">{a.guardianPhone}</span></>}
                          </p>
                        </div>
                        <span className="op-chip-on op-chip hidden sm:inline-flex items-center gap-1.5 py-1 px-2.5 text-[11px] font-bold">
                          {mode === "pick" && pickSection ? `Grade 9${pickSection.slice(-1)}` : applicantPreviewSection()}
                        </span>
                        <button
                          onClick={() => setBatch((b) => b.filter((x) => x.key !== a.key))}
                          className="rounded-xl p-2"
                          style={{ color: "var(--danger)" }}
                          aria-label={`Remove ${a.fullName} from batch`}
                        >
                          <X className="h-4 w-4" strokeWidth={2} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* ---------- right: balance board + recent ledger ---------- */}
          <aside className="lg:col-span-5 space-y-5 min-w-0">
            <div className="op-card overflow-hidden op-rise-2">
              <div className="px-5 pt-4 pb-3">
                <p className="op-rail-sub">Grade 9 balance board</p>
                <h2 className="font-bricolage font-bold text-[17px] mt-1">Where the seats are</h2>
              </div>
              <div className="p-4 space-y-3">
                {data.sections.map((s) => {
                  const projected = preview.get(s.id) ?? s.roster;
                  const fill = Math.min(100, Math.round((projected / s.capacity) * 100));
                  const isRec = s.id === data.recommended;
                  const isPicked = mode === "pick" && pickSection === s.id;
                  return (
                    <button
                      key={s.id}
                      onClick={() => { setMode("pick"); setPickSection(s.id); }}
                      className={cn(
                        "w-full text-left rounded-2xl border p-3.5 op-press",
                        isPicked && "op-lift",
                      )}
                      style={{
                        borderColor: isRec
                          ? "color-mix(in srgb, #f59e0b 55%, var(--border))"
                          : isPicked
                            ? "color-mix(in srgb, var(--acc) 45%, var(--border))"
                            : "var(--border)",
                        background: isRec ? "color-mix(in srgb, #f59e0b 10%, var(--card))" : "var(--card)",
                      }}
                      aria-label={`Place applicants into ${s.label}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[14.5px] font-bold font-bricolage">{s.label}</p>
                        {isRec && (
                          <span className="op-acc-gold op-chip-on op-chip py-0.5 px-2 text-[10px] font-bold">
                            <Sparkles className="h-2.5 w-2.5" strokeWidth={2.4} /> recommended
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2">
                        <span className="inline-flex items-center gap-1"><DoorOpen className="h-3 w-3" strokeWidth={1.9} /> {s.room}</span>
                        {s.classTeacher && <><span aria-hidden>·</span><span>{s.classTeacher.title} {s.classTeacher.fullName}</span></>}
                      </p>
                      {/* capacity bar */}
                      <div className="mt-2.5">
                        <div className="h-2.5 rounded-full overflow-hidden flex" style={{ background: "color-mix(in srgb, var(--muted) 40%, transparent)" }} role="img" aria-label={`${projected} of ${s.capacity} seats filled`}>
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${fill}%`,
                              background: projected !== s.roster
                                ? "var(--warning)"
                                : ROSE_GRAD,
                            }}
                          />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between">
                          <p className="op-num text-[11px] text-muted-foreground">
                            {projected}/{s.capacity} seats
                            {projected !== s.roster && (
                              <span className="ml-1.5 font-bold" style={{ color: "#b45309" }}>+{projected - s.roster} from batch</span>
                            )}
                          </p>
                          <p className="op-num text-[11px] text-muted-foreground">
                            {s.girls}♀ · {s.boys}♂
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
                <p className="text-[11px] text-muted-foreground pt-1 flex items-start gap-1.5">
                  <Info className="h-3.5 w-3.5 mt-px shrink-0" strokeWidth={1.9} style={{ color: "var(--info)" }} />
                  Clicking a class pins placement to it. The gold band on a bar shows this batch&apos;s projected seats.
                </p>
              </div>
            </div>

            {/* recent registrations ledger */}
            <div className="op-card overflow-hidden op-rise-3">
              <div className="px-5 pt-4 pb-3">
                <p className="op-rail-sub">Registration ledger</p>
                <h2 className="font-bricolage font-bold text-[17px] mt-1">Recent intakes</h2>
              </div>
              {data.recent.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={ClipboardList}
                    title="No registrations yet"
                    hint="Students enrolled through this desk appear here, newest first — with who registered them."
                  />
                </div>
              ) : (
                <ul className="max-h-80 overflow-y-auto scroll-slim">
                  {data.recent.map((r) => (
                    <li key={r.id + r.when}>
                      {r !== data.recent[0] && <div className="op-divider" />}
                      <button
                        onClick={() => nav.navigate("admin-student", { studentId: r.id })}
                        className="w-full text-left flex items-center gap-3 px-5 py-3 group"
                      >
                        <InitialsAvatar name={r.fullName} color="#fb7185" size={30} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-semibold">{r.fullName}</p>
                          <p className="text-[10.5px] text-muted-foreground op-num">{r.id} · {r.sectionLabel} · Roll {String(r.rollNumber).padStart(2, "0")}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[10.5px] text-muted-foreground op-num">{timeAgo(r.when)}</p>
                          <p className="text-[10.5px] text-muted-foreground">by {r.by.split(",")[0]}</p>
                        </div>
                        <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 shrink-0 transition-opacity" strokeWidth={2} style={{ color: "var(--acc-deep)" }} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>

        {/* ============ paste-roster dialog ============ */}
        {pasteOpen && (
          <PasteRosterDialog
            open
            onOpenChange={setPasteOpen}
            existingCount={batch.length}
            onAdd={(rows) => {
              setBatch((b) => [
                ...b,
                ...rows.map((r, i) => ({
                  key: `paste-${Date.now()}-${i}`,
                  fullName: r.fullName,
                  sex: r.sex,
                  guardianName: r.guardianName,
                  guardianPhone: "",
                  address: "",
                })),
              ]);
              setPasteOpen(false);
            }}
          />
        )}

        {/* ============ confirm dialog ============ */}
        <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 font-bricolage">
                <span className="op-gem-sm">
                  <UserPlus className="h-4 w-4" strokeWidth={2.2} />
                </span>
                Enroll {batch.length} student{batch.length === 1 ? "" : "s"}?
              </DialogTitle>
              <DialogDescription>
                Each student receives a permanent ID, an account with a one-time password, a class seat and a welcome notification.
                Class teachers are notified. This action is written to the audit log.
              </DialogDescription>
            </DialogHeader>
            <ul className="max-h-56 overflow-y-auto scroll-slim rounded-2xl border border-border divide-y divide-border">
              {batch.map((a, i) => (
                <li key={a.key} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="op-num w-5 text-center text-[12px] font-bold text-muted-foreground">{i + 1}</span>
                  <span className="text-[13.5px] font-medium truncate flex-1">{a.fullName}</span>
                  <span className="op-chip-on op-chip text-[11px] font-bold">
                    {mode === "pick" && pickSection ? `Grade 9${pickSection.slice(-1)}` : "auto"}
                  </span>
                </li>
              ))}
            </ul>
            <DialogFooter className="gap-2 sm:gap-0">
              <button onClick={() => setConfirmOpen(false)} className="op-btn op-btn-soft py-2.5 px-4 text-[13px]">Not yet</button>
              <button onClick={enroll} disabled={submitting} className="op-btn py-2.5 px-4 gap-2 text-[13px] font-bold disabled:opacity-50">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} /> : <CheckCircle2 className="h-4 w-4" strokeWidth={2} />}
                {submitting ? "Enrolling…" : "Enroll & issue IDs"}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}

/* ================= issued credentials view ================= */
function IssuedView({ issued, onReset }: { issued: IssuedCard[]; onReset: () => void }) {
  const nav = useNav();
  const { toast } = useToast();

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${what} copied`, description: text.length > 60 ? text.slice(0, 57) + "…" : text });
    } catch {
      toast({ title: "Copy failed", description: "Select the text and copy manually.", variant: "destructive" });
    }
  }

  function copyAll() {
    const text = issued
      .map((s) => `${s.fullName} · ${s.id} · ${s.sectionLabel} · Roll ${String(s.rollNumber).padStart(2, "0")}\n  email: ${s.email}\n  password: ${s.tempPassword}`)
      .join("\n\n");
    copy(text, `${issued.length} credential${issued.length > 1 ? "s" : ""}`);
  }

  return (
    <div className="op-acc-rose mx-auto max-w-4xl px-4 sm:px-6 py-6 space-y-5">
      <header className="op-card op-card-e3 op-wash p-5 sm:p-6 text-center op-rise">
        <div className="relative">
          <div className="mx-auto op-gem-lg">
            <Check className="h-7 w-7" strokeWidth={2.4} />
          </div>
          <p className="op-rail-sub mt-4">Registration complete</p>
          <h1 className="font-bricolage font-extrabold mt-1.5">{issued.length} student{issued.length > 1 ? "s" : ""} enrolled</h1>
          <p className="text-[12.5px] mt-2 max-w-md mx-auto text-muted-foreground">
            Hand each credential to its owner — the one-time password is shown only here. At first sign-in the student sets a personal password of their own.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            <button onClick={copyAll} className="op-btn op-btn-soft h-10 gap-2 text-[12.5px] font-semibold">
              <Copy className="h-4 w-4" strokeWidth={1.9} /> Copy all credentials
            </button>
            <button onClick={() => nav.navigate("admin-students")} className="op-btn op-btn-soft h-10 gap-2 text-[12.5px] font-semibold">
              <Users className="h-4 w-4" strokeWidth={1.9} /> Open the register
            </button>
            <button onClick={onReset} className="op-btn h-10 gap-2 text-[12.5px] font-semibold">
              <RotateCcw className="h-4 w-4" strokeWidth={2} /> Next applicant
            </button>
          </div>
        </div>
      </header>

      <div className={cn("grid gap-4", issued.length === 1 ? "sm:grid-cols-1 max-w-md mx-auto" : "sm:grid-cols-2")}>
        {issued.map((s, i) => (
          <motion.article
            key={s.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i * 0.06, 0.3), type: "spring", stiffness: 340, damping: 26 }}
            className="op-card overflow-hidden"
          >
            <div className="h-1.5 w-full" style={{ background: ROSE_GRAD }} aria-hidden />
            <div className="p-5">
              <div className="flex items-center gap-3.5">
                <div className="rounded-[38%] p-1 shrink-0" style={{ background: "color-mix(in srgb, var(--acc) 16%, var(--card))" }}>
                  <InitialsAvatar name={s.fullName} color={s.avatarColor} size={44} rounded="full" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-bricolage font-bold text-[17px] truncate">{s.fullName}</h2>
                  <p className="text-[11px] text-muted-foreground op-num">{s.id} · {s.sex === "F" ? "Girl" : "Boy"}</p>
                </div>
                <CrestMark size={34} className="ml-auto shrink-0 opacity-80" />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl px-3 py-2.5 text-center" style={{ background: "var(--acc-soft)" }}>
                  <p className="text-[10px] font-bold tracking-[0.14em] uppercase text-muted-foreground">Class</p>
                  <p className="text-[13.5px] font-bold font-bricolage">{s.sectionLabel}</p>
                </div>
                <div className="rounded-2xl px-3 py-2.5 text-center" style={{ background: "color-mix(in srgb, #f59e0b 12%, transparent)" }}>
                  <p className="text-[10px] font-bold tracking-[0.14em] uppercase text-muted-foreground">Roll number</p>
                  <p className="op-num text-[13.5px] font-bold">{String(s.rollNumber).padStart(2, "0")}</p>
                </div>
              </div>

              <div className="mt-4 space-y-2 pt-3.5" style={{ borderTop: "1px dashed var(--border)" }}>
                <CredRow icon={Mail} label="email" value={s.email} onCopy={() => copy(s.email, "Email")} />
                <CredRow icon={KeyRound} label="one-time password" value={s.tempPassword} onCopy={() => copy(s.tempPassword, "Password")} mono secret />
                {s.guardianName && s.guardianName !== "—" && (
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 pt-1">
                    <Phone className="h-3 w-3" strokeWidth={1.9} /> Guardian on file: {s.guardianName}
                  </p>
                )}
              </div>

              <button
                onClick={() => nav.navigate("admin-student", { studentId: s.id })}
                className="op-btn op-btn-soft mt-4 w-full py-2.5 gap-2 text-[13px] font-semibold"
              >
                Open student record <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.2} />
              </button>
            </div>
          </motion.article>
        ))}
      </div>
    </div>
  );
}

/* ================= paste-roster dialog (bulk import) ================= */

const SEX_TOKENS: Record<string, "F" | "M"> = {
  f: "F", m: "M", female: "F", male: "M", girl: "F", boy: "M", w: "F",
};

type ParsedRow = { fullName: string; sex: "F" | "M"; guardianName: string } | { error: string; line: string };

function parseRoster(text: string): ParsedRow[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.map((line) => {
    // split on comma / pipe / tab runs: Name, Sex[, Guardian]
    const parts = line.split(/\s*(?:,|\||\t)\s*/).filter((p) => p !== "");
    if (parts.length < 2) return { error: "needs a sex column (Name, F)", line };
    const sexTok = parts[1].toLowerCase().replace(/[.;]/g, "");
    const sex = SEX_TOKENS[sexTok];
    if (!sex) return { error: `sex "${parts[1]}" not recognised — use F or M`, line };
    const name = parts[0].trim().replace(/\s+/g, " ");
    if (name.length < 3 || name.length > 80 || !NAME_RE.test(name)) {
      return { error: "name must be 3–80 letters", line };
    }
    const guardian = parts.slice(2).join(" ").trim();
    return { fullName: name, sex, guardianName: guardian };
  });
}

function PasteRosterDialog({ open, onOpenChange, existingCount, onAdd }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  existingCount: number;
  onAdd: (rows: { fullName: string; sex: "F" | "M"; guardianName: string }[]) => void;
}) {
  const [text, setText] = useState("");
  const parsed = useMemo(() => parseRoster(text), [text]);
  const good = parsed.filter((p): p is Extract<typeof p, { fullName: string }> => "fullName" in p);
  const bad = parsed.filter((p) => "error" in p);
  const room = Math.max(0, 40 - existingCount);
  const toAdd = good.slice(0, room);
  const overflow = good.length - toAdd.length;
  const girls = toAdd.filter((r) => r.sex === "F").length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-bricolage">
            <span className="op-gem-sm">
              <ClipboardPaste className="h-4 w-4" strokeWidth={2.2} />
            </span>
            Paste a roster
          </DialogTitle>
          <DialogDescription>
            One applicant per line — <span className="font-semibold">Full Name, Sex</span> (and optionally a guardian column).
            Commas, pipes or tabs all work.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={7}
          placeholder={"Abeba Tolera Chala, F\nKebede Fikru Alemu, M\nSara Bekele Wonda, F, Mrs. Bekele"}
          className="op-num text-[12.5px] leading-relaxed rounded-2xl"
          aria-label="Roster lines"
        />

        {parsed.length > 0 && (
          <div className="rounded-2xl border overflow-hidden" style={{ background: "var(--surface-flat)" }}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3.5 py-2.5">
              <p className="text-[12px] font-bold font-bricolage">
                {toAdd.length} ready
                {overflow > 0 && <span className="font-normal" style={{ color: "var(--warning)" }}> ({overflow} over the 40 limit)</span>}
              </p>
              <span className="text-[11px] text-muted-foreground">
                {girls} girl{girls === 1 ? "" : "s"} · {toAdd.length - girls} boy{toAdd.length - girls === 1 ? "" : "s"}
              </span>
              {bad.length > 0 && (
                <span className="text-[11px] inline-flex items-center gap-1" style={{ color: "var(--danger)" }}>
                  <AlertTriangle className="h-3 w-3" strokeWidth={2.2} /> {bad.length} line{bad.length > 1 ? "s" : ""} skipped
                </span>
              )}
            </div>
            <ul className="max-h-40 overflow-y-auto scroll-slim divide-y divide-border">
              {toAdd.map((r, i) => (
                <li key={i} className="flex items-center gap-2.5 px-3.5 py-2">
                  <span className="op-num w-5 text-center text-[11px] font-bold text-muted-foreground">{i + 1}</span>
                  <span className="text-[13px] font-medium truncate flex-1">{r.fullName}</span>
                  {r.guardianName && <span className="text-[11px] text-muted-foreground truncate max-w-[120px] hidden sm:inline">{r.guardianName}</span>}
                  <span className={cn("op-chip-on op-chip text-[10px] font-bold", r.sex === "M" && "op-acc-teal")}>
                    {r.sex === "F" ? "Girl" : "Boy"}
                  </span>
                </li>
              ))}
              {bad.map((r, i) => (
                <li key={`bad-${i}`} className="flex items-center gap-2.5 px-3.5 py-2" style={{ background: "color-mix(in srgb, var(--danger) 6%, transparent)" }}>
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} style={{ color: "var(--danger)" }} />
                  <span className="text-[12px] truncate flex-1 text-muted-foreground">{r.line}</span>
                  <span className="text-[11px] font-semibold shrink-0" style={{ color: "var(--danger)" }}>{r.error}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <button onClick={() => onOpenChange(false)} className="op-btn op-btn-soft py-2.5 px-4 text-[13px]">Cancel</button>
          <button
            onClick={() => onAdd(toAdd.map(({ fullName, sex, guardianName }) => ({ fullName, sex, guardianName, guardianPhone: "", address: "" })))}
            disabled={toAdd.length === 0}
            className="op-btn py-2.5 px-4 gap-2 text-[13px] font-semibold disabled:opacity-50"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            Add {toAdd.length || ""} to batch
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ================= small parts ================= */
function HeadStat({ icon: Icon, value, label, tone }: { icon: LucideIcon; value: number; label: string; tone: string }) {
  return (
    <div className="op-card flex items-center gap-3 px-3.5 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: `color-mix(in srgb, ${tone} 12%, transparent)`, color: tone }}>
        <Icon className="h-4 w-4" strokeWidth={1.9} />
      </span>
      <div className="min-w-0">
        <p className="op-num text-[19px] font-extrabold leading-none" style={{ color: tone }}>{value}</p>
        <p className="text-[10.5px] text-muted-foreground mt-1 truncate">{label}</p>
      </div>
    </div>
  );
}

function FieldRow({ num, label, hint, optional, children }: {
  num: number; label: string; hint?: string; optional?: boolean; children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-2 text-[13px] font-semibold font-bricolage">
        <span className="op-chip py-0.5 px-2 text-[10.5px] font-bold">{num}</span>
        {label}
        {optional && <span className="text-[10.5px] font-normal text-muted-foreground">(optional)</span>}
      </Label>
      {children}
      {hint && <p className="text-[10.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function SexButton({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: LucideIcon; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex-1 h-full inline-flex items-center justify-center gap-2 rounded-2xl text-[13px] font-semibold",
        active ? "op-chip-on" : "op-chip op-chip-ghost",
      )}
    >
      <Icon className="h-4 w-4" strokeWidth={2} /> {label}
    </button>
  );
}

function ModeButton({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: LucideIcon; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold",
        active ? "op-chip-on border-transparent" : "bg-card",
      )}
      style={active ? undefined : { borderColor: "var(--border)" }}
    >
      <Icon className="h-3.5 w-3.5" strokeWidth={2} /> {label}
    </button>
  );
}

function CredRow({ icon: Icon, label, value, onCopy, mono, secret }: {
  icon: LucideIcon; label: string; value: string; onCopy: () => void; mono?: boolean; secret?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="flex items-center gap-2.5 rounded-xl px-2.5 py-2" style={{ background: "var(--surface-flat)" }}>
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} style={{ color: "var(--muted-foreground)" }} />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] text-muted-foreground leading-none">{label}</p>
        <p className={cn("text-[13px] font-semibold truncate mt-0.5", mono && "op-num tracking-wide")}>
          {secret && !revealed ? "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" : value}
        </p>
      </div>
      {secret && (
        <button
          onClick={() => setRevealed((r) => !r)}
          className="rounded-lg p-1.5"
          aria-label={revealed ? `Hide ${label}` : `Reveal ${label}`}
        >
          {revealed
            ? <EyeOff className="h-3.5 w-3.5" strokeWidth={1.9} style={{ color: "var(--muted-foreground)" }} />
            : <Eye className="h-3.5 w-3.5" strokeWidth={1.9} style={{ color: "var(--muted-foreground)" }} />}
        </button>
      )}
      <button
        onClick={() => { onCopy(); setCopied(true); setTimeout(() => setCopied(false), 1600); }}
        className="rounded-lg p-1.5"
        aria-label={`Copy ${label}`}
      >
        {copied
          ? <Check className="h-3.5 w-3.5" strokeWidth={2.4} style={{ color: "var(--success)" }} />
          : <Copy className="h-3.5 w-3.5" strokeWidth={1.9} style={{ color: "var(--muted-foreground)" }} />}
      </button>
    </div>
  );
}

function DeskSkeleton() {
  return (
    <div className="op-acc-rose mx-auto max-w-5xl px-4 sm:px-6 py-6 space-y-5">
      <SkeletonBlock className="h-52 rounded-[1.5rem]" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-5">
          <SkeletonBlock className="h-96 rounded-[1.5rem]" />
          <SkeletonBlock className="h-40 rounded-[1.5rem]" />
        </div>
        <div className="lg:col-span-5 space-y-5">
          <SkeletonBlock className="h-64 rounded-[1.5rem]" />
          <SkeletonBlock className="h-48 rounded-[1.5rem]" />
        </div>
      </div>
    </div>
  );
}
