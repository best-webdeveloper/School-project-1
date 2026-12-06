"use client";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, KeyRound, Loader2, Lock, ShieldCheck, Check, X, Sparkles } from "lucide-react";
import { api } from "@/lib/store";
import { CrestMark } from "@/components/school/atoms";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ============================================================
   PASSWORD GATE — the first sign-in checkpoint.
   One-time (intake-issued) passwords lead here; nothing else
   in the app is reachable until a personal password is set.
   Bright card + gold gradient submit.
   ============================================================ */
export function PasswordGate({ displayName }: { displayName: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [done, setDone] = useState(false);

  async function handleDone() {
    await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    toast({
      title: "Welcome to Comboni",
      description: "Your password is yours alone — the school office has no copy of it.",
    });
    setDone(true);
    router.refresh();
  }

  return (
    <div className="op-acc-gold min-h-screen flex flex-col items-center justify-center px-4 py-10 relative overflow-hidden" style={{ background: "var(--background)" }}>
      <div className="relative w-full max-w-md animate-in fade-in slide-in-from-bottom-3 duration-400">
        {/* card head */}
        <div className="op-card overflow-hidden">
          <div className="relative px-6 pt-6 pb-5 border-b" style={{ borderColor: "var(--border)", background: "var(--card)" }}>
            <div className="relative flex items-center gap-4">
              <CrestMark size={48} />
              <div className="min-w-0">
                <p className="type-overline flex items-center gap-1.5"><KeyRound className="h-3 w-3" strokeWidth={2.2} /> First sign-in</p>
                <h1 className="font-bricolage text-[22px] font-extrabold mt-0.5 w-text-grad">Set your password</h1>
                <p className="type-caption mt-1 truncate">Hi {displayName.split(" ")[0]} — one last step before your desk.</p>
              </div>
            </div>
          </div>

          <div className="px-6 py-6">
            <div className="mb-5 flex gap-2.5 rounded-2xl border border-border p-3.5 bg-surface-flat">
              <ShieldCheck className="h-[18px] w-[18px] shrink-0 mt-0.5 " strokeWidth={1.9} aria-hidden />
              <p className="type-caption leading-relaxed">
                You signed in with a <strong>one-time password</strong> issued at registration.
                Choose a password only you know — it takes over from here, everywhere.
              </p>
            </div>
            <PasswordForm onDone={handleDone} submitLabel="Save password & continue" />
          </div>
        </div>

        <p className="type-caption text-center mt-5" style={{ color: "var(--muted-foreground)" }}>
          Saint Daniel Comboni Catholic Secondary & Preparatory School · Hawassa
        </p>
      </div>
      {done && <span className="sr-only" role="status">Password saved. Loading your workspace.</span>}
    </div>
  );
}

/* ============================================================
   PASSWORD FORM — shared by the forced gate and the settings card.
   ============================================================ */
export function PasswordForm({ onDone, submitLabel }: { onDone?: () => void | Promise<void>; submitLabel?: string }) {
  const { toast } = useToast();
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = useMemo(() => scoreStrength(newPw), [newPw]);
  const matches = confirmPw.length > 0 && newPw === confirmPw;
  const mismatch = confirmPw.length > 0 && newPw !== confirmPw;
  const canSubmit = !busy && currentPw.length > 0 && newPw.length >= 8 && matches;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      setCurrentPw(""); setNewPw(""); setConfirmPw("");
      await onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the new password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {/* current */}
      <Field
        label="Current password"
        hint="The one-time password you were issued"
        value={currentPw}
        onChange={setCurrentPw}
        show={showCurrent}
        onToggle={() => setShowCurrent((v) => !v)}
        autoComplete="current-password"
      />

      {/* new + strength meter */}
      <div>
        <Field
          label="New password"
          hint="At least 8 characters — make it memorable, make it yours"
          value={newPw}
          onChange={setNewPw}
          show={showNew}
          onToggle={() => setShowNew((v) => !v)}
          autoComplete="new-password"
        />
        <div className="mt-2.5 flex items-center gap-2" aria-hidden>
          <div className="flex gap-1 flex-1">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className="h-1.5 flex-1 rounded-full transition-all duration-300"
                style={{
                  background: newPw.length === 0
                    ? "var(--surface-flat)"
                    : i < strength.score ? strength.color : "var(--surface-flat)",
                  boxShadow: i < strength.score && newPw.length > 0 ? `inset 0 0 0 1px color-mix(in srgb, ${strength.color} 40%, transparent)` : "inset 0 0 0 1px var(--border)",
                }}
              />
            ))}
          </div>
          <span className="type-caption w-14 text-right font-semibold" style={{ color: newPw.length ? strength.color : "var(--muted-foreground)" }}>
            {newPw.length ? strength.label : ""}
          </span>
        </div>
        <p className="sr-only" aria-live="polite">{newPw.length > 0 ? `Password strength: ${strength.label}` : ""}</p>
      </div>

      {/* confirm */}
      <div>
        <label className="type-caption font-semibold block mb-1.5" htmlFor="pw-confirm">Repeat the new password</label>
        <input
          id="pw-confirm"
          type="password"
          value={confirmPw}
          onChange={(e) => setConfirmPw(e.target.value)}
          autoComplete="new-password"
          className={cn(
            "w-full h-11 rounded-xl border bg-card px-3.5 text-[13.5px] outline-none transition-shadow animate-micro",
            mismatch ? "border-[var(--danger)]" : "border-border focus:border-[var(--gold-600)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--gold-500)_22%,transparent)]"
          )}
          style={{ color: "var(--card-foreground)" }}
          aria-describedby={mismatch ? "pw-confirm-mismatch" : undefined}
        />
        {mismatch && (
          <p id="pw-confirm-mismatch" className="type-caption mt-1.5 flex items-center gap-1.5" style={{ color: "var(--danger)" }}>
            <X className="h-3.5 w-3.5" strokeWidth={2.2} /> The two don&apos;t match yet
          </p>
        )}
        {matches && (
          <p className="type-caption mt-1.5 flex items-center gap-1.5" style={{ color: "var(--success)" }} role="status">
            <Check className="h-3.5 w-3.5" strokeWidth={2.2} /> They match
          </p>
        )}
      </div>

      {error && (
        <p className="rounded-xl px-3.5 py-2.5 type-caption" style={{ background: "var(--danger-soft)", color: "var(--danger)" }} role="alert">
          {error}
        </p>
      )}

      {/* gold gradient submit */}
      <button
        type="submit"
        disabled={!canSubmit}
        className={cn(
          "w-full h-12 rounded-2xl text-[14px] font-bold flex items-center justify-center gap-2 animate-micro transition-all",
          canSubmit ? "text-white" : "opacity-60 cursor-not-allowed",
        )}
        style={canSubmit
          ? { background: "var(--gold-600)", color: "#fff" }
          : { background: "var(--surface-flat)", color: "var(--muted-foreground)" }}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} /> : canSubmit ? <Sparkles className="h-4 w-4" strokeWidth={2} /> : <Lock className="h-4 w-4" strokeWidth={1.9} />}
        {submitLabel ?? "Save new password"}
      </button>
    </form>
  );
}

/* ---------- one labelled field with eye toggle ---------- */
function Field({ label, hint, value, onChange, show, onToggle, autoComplete }: {
  label: string; hint: string; value: string; onChange: (v: string) => void;
  show: boolean; onToggle: () => void; autoComplete: string;
}) {
  const id = `pw-${label.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <div>
      <label className="type-caption font-semibold block mb-1.5" htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          className="w-full h-11 rounded-xl border border-border bg-card px-3.5 pr-11 text-[13.5px] outline-none transition-shadow animate-micro focus:border-[var(--gold-600)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--gold-500)_22%,transparent)]"
          style={{ color: "var(--card-foreground)" }}
        />
        <button
          type="button"
          onClick={onToggle}
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg animate-micro hover:bg-[color-mix(in_srgb,var(--gold-500)_10%,transparent)]"
        >
          {show ? <EyeOff className="h-4 w-4" style={{ color: "var(--muted-foreground)" }} strokeWidth={1.9} /> : <Eye className="h-4 w-4" style={{ color: "var(--muted-foreground)" }} strokeWidth={1.9} />}
        </button>
      </div>
      <p className="type-caption mt-1" style={{ color: "var(--muted-foreground)" }}>{hint}</p>
    </div>
  );
}

/* ---------- strength scoring ---------- */
function scoreStrength(pw: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  const variety = /[^a-zA-Z0-9]/.test(pw) && /\d/.test(pw);
  if (variety) score++;
  if (pw.length > 0 && score === 0) score = 1;
  if (pw.length < 8) score = Math.min(score, 2);
  if (score >= 4) return { score: 4, label: "Strong", color: "var(--success)" };
  if (score === 3) return { score: 3, label: "Solid", color: "#10b981" };
  if (score === 2) return { score: 2, label: "Getting there", color: "var(--warning)" };
  return { score: 1, label: "Too simple", color: "var(--danger)" };
}
