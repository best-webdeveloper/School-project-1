"use client";
import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  GraduationCap, Loader2, LockKeyhole, Mail, ShieldCheck, ArrowRight, Zap, FileArchive,
  HeartHandshake, X, Eye, CalendarClock, Crown,
} from "lucide-react";
import { CrestMark } from "@/components/school/atoms";
import { TimetableBrowser } from "@/components/school/timetable-browser";
import { api, setClientSessionToken } from "@/lib/store";
import type { SessionUser } from "@/lib/auth";

type DemoAccount = { role: string; name: string; detail: string; email: string };

const FALLBACK_ACCOUNTS: DemoAccount[] = [
  { role: "Student", name: "Dagim Dawit Darimo", detail: "Grade 11A · Roll No. 07 · ST-2026-0007", email: "dagim.darimo@student.csss.edu.et" },
  { role: "Teacher", name: "Mr. Yonas Girma", detail: "Physics · Class teacher of 11A", email: "yonas.girma@csss.edu.et" },
  { role: "Director", name: "Mr. Getachew Bekele", detail: "Sees everything · Results read-only", email: "director@csss.edu.et" },
  { role: "Super Admin", name: "Sr. Lucia Disconsi", detail: "Principal · Full access", email: "sr.lucia@csss.edu.et" },
  { role: "Guardian", name: "Mrs. Ejigu Lema", detail: "Guardian · 3 children (9A, 9B, 10A)", email: "ejigu.lema@parent.csss.edu.et" },
];

const STAFF_ICON = { Teacher: GraduationCap, Director: Crown, "Super Admin": ShieldCheck, Guardian: HeartHandshake } as const;
const ROLE_ACCENT: Record<string, { bg: string; ink: string }> = {
  Teacher: { bg: "#059669", ink: "#047857" },
  Director: { bg: "#d97706", ink: "#a16207" },
  "Super Admin": { bg: "#6d28d9", ink: "#6d28d9" },
  Guardian: { bg: "#be123c", ink: "#be123c" },
};

export function LoginScreen({ onAuthenticated }: { onAuthenticated?: (user: SessionUser) => void }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1 } } }));
  return (
    <QueryClientProvider client={client}>
      <LoginScreenInner onAuthenticated={onAuthenticated} />
    </QueryClientProvider>
  );
}

function LoginScreenInner({ onAuthenticated }: { onAuthenticated?: (user: SessionUser) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [codeOpen, setCodeOpen] = useState(false);
  const [schoolName, setSchoolName] = useState("");
  const [schoolCode, setSchoolCode] = useState("");
  const [schoolRole, setSchoolRole] = useState<"STUDENT" | "TEACHER">("STUDENT");
  const [loading, setLoading] = useState(false);
  const [quickLoading, setQuickLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<DemoAccount[]>(FALLBACK_ACCOUNTS);
  const [staffOpen, setStaffOpen] = useState(false);
  const [ttOpen, setTtOpen] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    fetch("/api/auth/demo-accounts")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.accounts?.length) setAccounts(d.accounts); })
      .catch(() => {});
  }, []);

  const student = accounts.find((a) => a.role === "Student") ?? FALLBACK_ACCOUNTS[0];
  const teacher = accounts.find((a) => a.role === "Teacher") ?? FALLBACK_ACCOUNTS[1];
  const director = accounts.find((a) => a.role === "Director") ?? FALLBACK_ACCOUNTS[2];
  const staff = accounts.filter((a) => a.role !== "Student");

  async function login(quickEmail?: string, quickPassword?: string, e?: React.FormEvent) {
    e?.preventDefault();
    if (quickEmail) setQuickLoading(true); else setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: quickEmail ?? email, password: quickPassword ?? password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Login failed");
      if (data.token) setClientSessionToken(data.token);
      toast({ title: `Welcome, ${data.user.displayName.split(",")[0]}`, description: "Always more, always better." });
      if (onAuthenticated) {
        try {
          const me = await api<{ user: SessionUser | null }>("/api/auth/me");
          if (me.user) {
            onAuthenticated(me.user);
            return;
          }
        } catch {
          // fall through to a hard navigation below
        }
        window.location.assign("/");
      } else {
        window.location.assign("/");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
      setQuickLoading(false);
      setLoading(false);
    }
  }

  async function loginByCode(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: schoolName, code: schoolCode, role: schoolRole }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Code sign-in failed");
      if (data.token) setClientSessionToken(data.token);
      const me = await api<{ user: SessionUser | null }>("/api/auth/me");
      if (!me.user) throw new Error("Session could not be created");
      setCodeOpen(false);
      onAuthenticated?.(me.user);
      if (!onAuthenticated) window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Code sign-in failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative h-dvh overflow-hidden flex flex-col op-acc-gold spatial-login login-canvas">
      {/* ===== content — one screen, no scroll ===== */}
      <div className="relative flex-1 flex flex-col items-center justify-center px-6 z-10 min-h-0">
        <span className="type-overline mb-4 tracking-[0.3em]">Digital Campus · Hawassa</span>

        {/* crest */}
        <div className="op-rise">
          <CrestMark size={88} />
        </div>

        {/* wordmark */}
        <div className="mt-5 text-center op-rise-1">
          <h1 className="font-bricolage text-foreground" style={{ fontSize: "clamp(2rem, 7.5vw, 2.9rem)", letterSpacing: "0.01em", fontWeight: 800 }}>
            COMBONI
          </h1>
          <div className="mx-auto mt-2 h-px w-24 bg-border" />
          <p className="type-overline mt-2.5" style={{ letterSpacing: "0.3em" }}>SCHOOL&nbsp;OS</p>
        </div>

        {/* ===== STUDENT — the front door ===== */}
        <div className="w-full max-w-xs mt-8 op-rise-2">
          <button
            onClick={() => { setSchoolRole("STUDENT"); setSchoolName(student.name); setSchoolCode("STUDENT2026"); setCodeOpen(true); setError(null); }}
            disabled={quickLoading || loading}
            className="op-btn rounded-xl w-full flex items-center justify-center gap-3 px-6 py-[15px] text-[15px] tracking-wide"
            style={{ background: "var(--gold-600)", borderColor: "var(--gold-700)" }}
          >
            {quickLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Zap className="h-5 w-5" strokeWidth={2.25} />}
            STUDENT ACCESS
            {!quickLoading && <ArrowRight className="h-[18px] w-[18px] opacity-90" />}
          </button>
          <p className="type-caption text-center mt-2.5">
            {student.name.split(" ").slice(0, 2).join(" ")} · Grade 11A
          </p>
        </div>

        {/* ===== secondary access ===== */}
        <div className="w-full max-w-xs mt-5 grid grid-cols-2 gap-2.5 op-rise-3">
          <button
            onClick={() => { setSchoolRole("TEACHER"); setSchoolName(teacher.name); setSchoolCode("TEACHER2026"); setCodeOpen(true); setError(null); }}
            disabled={quickLoading || loading}
            className="op-card op-lift op-acc-green flex flex-col items-center gap-1.5 py-3.5 px-2 rounded-xl"
            aria-label={`Teacher access — ${teacher.name}`}
          >
            {loading && !quickLoading ? <Loader2 className="h-5 w-5 animate-spin" style={{ color: "var(--acc-deep)" }} /> : <GraduationCap className="h-5 w-5" strokeWidth={1.9} style={{ color: "var(--acc-deep)" }} />}
            <span className="text-[11px] font-bold tracking-[0.14em]" style={{ color: "var(--acc-deep)" }}>TEACHER</span>
          </button>
          <button
            onClick={() => login(director.email, "comboni2026")}
            disabled={quickLoading || loading}
            className="op-card op-lift op-acc-gold flex flex-col items-center gap-1.5 py-3.5 px-2 rounded-xl"
            aria-label={`Director access — ${director.name}`}
          >
            <Crown className="h-5 w-5" strokeWidth={1.9} style={{ color: "var(--acc-deep)" }} />
            <span className="text-[11px] font-bold tracking-[0.14em]" style={{ color: "var(--acc-deep)" }}>DIRECTOR</span>
          </button>
        </div>
      </div>

      {/* ===== bottom ===== */}
      <div className="relative z-10 pb-[max(1.3rem,env(safe-area-inset-bottom))] pt-2 flex flex-col items-center gap-2.5 op-rise-4">
        <button
          onClick={() => setTtOpen(true)}
          className="op-btn op-btn-soft rounded-full px-5 py-2.5 inline-flex items-center gap-2 text-[12px]"
        >
          <CalendarClock className="h-4 w-4" />
          Class Timetable
        </button>
        <button
          onClick={() => setStaffOpen(true)}
          className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.18em] uppercase animate-micro hover:brightness-125 active:scale-95 px-3 py-1 text-muted-foreground"
        >
          <Eye className="h-3 w-3" />
          Staff sign-in
        </button>
        <p className="text-[10px] font-semibold tracking-[0.22em] uppercase text-muted-foreground">Est. 1991 · Hawassa</p>
        <a
          href="/downloads/comboni-school-os-src.zip"
          download
          className="inline-flex items-center gap-1.5 text-[9.5px] font-bold tracking-[0.2em] uppercase animate-micro hover:brightness-125 active:scale-95 px-3 py-1 text-muted-foreground/80"
        >
          <FileArchive className="h-3 w-3" />
          Download source · .zip
        </a>
      </div>

      {/* ===== school code sheet ===== */}
      {codeOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center" role="dialog" aria-label="School code sign-in">
          <div className="absolute inset-0 backdrop-in" style={{ background: "rgba(23,26,30,0.45)" }} onClick={() => setCodeOpen(false)} />
          <div className="sheet-up relative w-full sm:max-w-md rounded-t-[28px] sm:rounded-[24px] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] op-glass">
            <button onClick={() => setCodeOpen(false)} className="absolute top-4 right-4 p-2 rounded-xl animate-micro hover:bg-surface-flat" aria-label="Close"><X className="h-4 w-4 text-muted-foreground" /></button>
            <div className="text-center mt-2"><div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl" style={{ background: schoolRole === "STUDENT" ? "var(--gold-600)" : "var(--primary)" }}><LockKeyhole className="h-5 w-5 text-white" /></div><h2 className="font-bricolage text-xl font-bold mt-3">School Sign-in</h2><p className="type-caption mt-1">Use the name + code issued by the school.</p></div>
            <div className="mt-5 grid grid-cols-2 rounded-xl border border-border bg-surface-flat p-1"><button type="button" onClick={() => setSchoolRole("STUDENT")} className={`rounded-lg px-3 py-2 text-[10px] font-extrabold ${schoolRole === "STUDENT" ? "bg-card shadow-sm" : "text-muted-foreground"}`}>Student</button><button type="button" onClick={() => setSchoolRole("TEACHER")} className={`rounded-lg px-3 py-2 text-[10px] font-extrabold ${schoolRole === "TEACHER" ? "bg-card shadow-sm" : "text-muted-foreground"}`}>Teacher</button></div>
            <form onSubmit={loginByCode} className="mt-4 space-y-3"><input required value={schoolName} onChange={(e) => setSchoolName(e.target.value)} className="op-input w-full h-12" placeholder={schoolRole === "STUDENT" ? "Full student name" : "Teacher name"} autoComplete="name" /><input required minLength={6} value={schoolCode} onChange={(e) => setSchoolCode(e.target.value.toUpperCase())} className="op-input w-full h-12 font-mono tracking-[.2em]" placeholder="School code" autoComplete="one-time-code" />{error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-[10px] font-bold text-rose-700">{error}</p>}<button type="submit" disabled={loading} className="op-btn op-btn-gold w-full h-12 rounded-xl">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />} Enter</button></form>
          </div>
        </div>
      )}

      {/* ===== public timetable sheet ===== */}
      {ttOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center" role="dialog" aria-label="Class timetable">
          <div className="absolute inset-0 backdrop-in" style={{ background: "rgba(23,26,30,0.45)" }} onClick={() => setTtOpen(false)} />
          <div className="sheet-up relative w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[24px] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto scroll-slim op-glass">
            <div className="sm:hidden absolute top-2.5 left-1/2 -translate-x-1/2 h-1 w-10 rounded-full bg-muted" />
            <button onClick={() => setTtOpen(false)} className="absolute top-4 right-4 p-2 rounded-xl animate-micro hover:bg-surface-flat z-10" aria-label="Close">
              <X className="h-4 w-4 text-muted-foreground" />
            </button>
            <div className="text-center mb-4 mt-1">
              <h2 className="font-bricolage text-lg font-extrabold tracking-[0.04em]">CLASS TIMETABLE</h2>
              <p className="type-caption">Pick your class & section — no sign-in needed</p>
            </div>
            <TimetableBrowser />
          </div>
        </div>
      )}

      {/* ===== staff sheet ===== */}
      {staffOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center" role="dialog" aria-label="Staff sign-in">
          <div className="absolute inset-0 backdrop-in" style={{ background: "rgba(23,26,30,0.45)" }} onClick={() => setStaffOpen(false)} />
          <div className="sheet-up relative w-full sm:max-w-md rounded-t-[28px] sm:rounded-[24px] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-h-[90dvh] overflow-y-auto scroll-slim op-glass">
            <div className="sm:hidden absolute top-2.5 left-1/2 -translate-x-1/2 h-1 w-10 rounded-full bg-muted" />
            <button onClick={() => setStaffOpen(false)} className="absolute top-4 right-4 p-2 rounded-xl animate-micro hover:bg-surface-flat" aria-label="Close">
              <X className="h-4 w-4 text-muted-foreground" />
            </button>

            <div className="text-center mt-2">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl" style={{ background: "var(--gold-600)" }}>
                <LockKeyhole className="h-5 w-5 text-white" />
              </div>
              <h2 className="font-bricolage text-xl font-bold mt-3">Staff Sign-in</h2>
              <p className="type-caption mt-1">Teachers · Directors · Administrators · Guardians</p>
            </div>

            <form onSubmit={(e) => login(undefined, undefined, e)} className="mt-5 space-y-3">
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  id="staff-email" type="email" required autoComplete="email" value={email}
                  onChange={(e) => setEmail(e.target.value)} placeholder="you@csss.edu.et"
                  className="op-input w-full rounded-xl pl-10"
                />
              </div>
              <div className="relative">
                <LockKeyhole className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  id="staff-password" type="password" required autoComplete="current-password" value={password}
                  onChange={(e) => setPassword(e.target.value)} placeholder="••••••••"
                  className="op-input w-full rounded-xl pl-10"
                />
              </div>
              {error && (
                <p className="type-body-sm rounded-lg px-3 py-2 text-white" style={{ background: "var(--danger)" }}>{error}</p>
              )}
              <button
                type="submit" disabled={loading || quickLoading}
                className="op-btn w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-[14px]"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                Continue
              </button>
            </form>

            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-border" />
              <span className="type-overline">demo</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <div className="space-y-2">
              {staff.map((a) => {
                const Icon = STAFF_ICON[a.role as keyof typeof STAFF_ICON] ?? ShieldCheck;
                const accent = ROLE_ACCENT[a.role] ?? ROLE_ACCENT["Super Admin"];
                return (
                  <button
                    key={a.email}
                    onClick={() => login(a.email, "comboni2026")}
                    disabled={loading || quickLoading}
                    className="op-card w-full flex items-center gap-3.5 p-3 rounded-xl text-left animate-micro hover:brightness-[0.97] active:scale-[0.98] disabled:opacity-60"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg shrink-0" style={{ background: accent.bg }}>
                      <Icon className="h-4 w-4" strokeWidth={1.75} style={{ color: "#fff" }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-bold" style={{ color: accent.ink }}>{a.role} · {a.name}</p>
                      <p className="text-[11px] truncate text-muted-foreground">{a.detail}</p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
