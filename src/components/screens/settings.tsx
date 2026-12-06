"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Award, CalendarCheck, CalendarDays, Check, ChevronRight, Database, FileArchive, FileText,
  HardDriveDownload, KeyRound, Lock, LogOut, Megaphone, MessageSquare, Moon, Sun, User,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { api, useNav } from "@/lib/store";
import { PasswordForm } from "@/components/app/password-gate";
import { cn } from "@/lib/utils";

// ============================================================
// ONE CONSOLE ROW — 3D op-gem icon · label · right-aligned state
// ============================================================
type Tone = "green" | "gold" | "violet" | "rose" | "teal";

function ConsoleRow({
  icon: Icon, tone, title, hint, right, onClick,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; style?: React.CSSProperties }>;
  tone: Tone; title: string; hint?: string;
  right?: React.ReactNode; onClick?: () => void;
}) {
  const content = (
    <>
      <span className={cn("op-gem-sm shrink-0", "op-acc-" + tone)}>
        <Icon className="h-[17px] w-[17px]" strokeWidth={1.9} />
      </span>
      <div className="min-w-0 flex-1 text-left">
        <p className="text-[14.5px] font-semibold leading-tight">{title}</p>
        {hint && <p className="type-caption mt-0.5">{hint}</p>}
      </div>
      {right && <div className="shrink-0 flex items-center">{right}</div>}
    </>
  );
  if (onClick) {
    return (
      <button onClick={onClick} className="op-press w-full flex items-center gap-3.5 px-4 py-3.5 text-[color:inherit] rounded-[1.25rem]">
        {content}
      </button>
    );
  }
  return <div className="w-full flex items-center gap-3.5 px-4 py-3.5">{content}</div>;
}

// ============================================================
// CHIP TOGGLE — the opaline switch (op-chip-on = on)
// ============================================================
function ChipToggle({
  checked, onCheckedChange, label,
}: {
  checked: boolean; onCheckedChange: (v: boolean) => void; label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onCheckedChange(!checked)}
      className={cn("op-chip", checked ? "op-chip-on" : "op-chip-ghost")}
      style={{ fontSize: "10.5px", padding: "0.35rem 0.75rem" }}
    >
      {checked ? (
        <>
          <Check className="h-3 w-3" strokeWidth={2.6} /> On
        </>
      ) : (
        "Off"
      )}
    </button>
  );
}

/* ---------- right-aligned value chip ---------- */
function ValueTag({ children }: { children: React.ReactNode }) {
  return (
    <span className="op-chip op-chip-ghost" style={{ fontSize: "9px", letterSpacing: "0.14em", textTransform: "uppercase", padding: "0.3rem 0.7rem" }}>
      {children}
    </span>
  );
}

/* ---------- byte size formatter ---------- */
function fmtBytes(n?: number | null) {
  if (!n && n !== 0) return "—";
  const mb = n / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

/* ---------- source package metadata ---------- */
type SourceInfo = { available: boolean; sizeBytes: number; generatedAt: string | null; downloadUrl: string };

function useSourceInfo() {
  return useQuery<SourceInfo>({
    queryKey: ["source-info"],
    queryFn: async () => {
      const r = await fetch("/api/source-info");
      if (!r.ok) throw new Error("Source info unavailable");
      return r.json();
    },
    staleTime: 60_000,
    retry: 1,
  });
}

// ============================================================
// ONE SECTION — op-rail label + floating op-card
// ============================================================
function Section({ index, label, children }: { index: string; label: string; children: React.ReactNode }) {
  return (
    <section className="op-rise-2">
      <div className="op-rail px-1 mb-2.5">
        <p className="op-rail-sub">
          <span className="op-num" style={{ color: "var(--acc-deep)" }}>{index}</span> · {label}
        </p>
        <span className="op-divider flex-1" aria-hidden />
      </div>
      <div className="op-card overflow-hidden">
        <div className="divide-y divide-border">{children}</div>
      </div>
    </section>
  );
}

// ============================================================
// SCREEN — the console (opaline restyle)
// ============================================================
export function SettingsScreen() {
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const router = useRouter();
  const boot = useNav();
  const source = useSourceInfo();
  const [prefs, setPrefs] = useState({ results: true, announcements: true, events: true, messages: true, attendance: true, weekly: false });

  /* U3D — students and teachers keep school-issued credentials permanently:
     no self-serve password change, only the front office can reset. */
  const me = useQuery({
    queryKey: ["bootstrap"],
    queryFn: () => api<{ user: { role: string } }>("/api/bootstrap"),
  });
  const role = me.data?.user.role;
  const schoolManaged = role === "STUDENT" || role === "TEACHER" || role === "CLASS_TEACHER";

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.refresh();
  }

  return (
    <div className="op-acc-teal mx-auto w-full max-w-xl px-4 pb-6 sm:px-6">
      {/* ---------- header ---------- */}
      <header className="op-rise px-1 pt-6 pb-5">
        <p className="op-rail-sub">System · Preferences</p>
        <h1 className="font-bricolage op-text-grad mt-1 font-extrabold tracking-tight text-[clamp(1.7rem, 6vw, 2.2rem)]">
          Settings
        </h1>
      </header>

      <div className="space-y-6">
        {/* ============ 01 · ACCOUNT ============ */}
        <Section index="01" label="Account">
          <ConsoleRow
            icon={User}
            tone="green"
            title="Account details"
            hint="Name, class and credentials are held by the school office."
            right={<ValueTag>Office managed</ValueTag>}
          />
          <ConsoleRow
            icon={FileText}
            tone="gold"
            title="Request a change"
            hint="File a petition — corrections, documents, explanations."
            onClick={() => { boot.navigate("requests"); }}
            right={
              <span className="flex h-8 w-8 items-center justify-center rounded-full" style={{ background: "var(--acc-soft)" }}>
                <ChevronRight className="h-4 w-4" strokeWidth={2} style={{ color: "var(--acc-deep)" }} />
              </span>
            }
          />
        </Section>

        {/* ============ 02 · APPEARANCE ============ */}
        <Section index="02" label="Appearance">
          <ConsoleRow
            icon={Sun}
            tone="gold"
            title="Daylight"
            hint="Bright, paper-warm surfaces for daytime study."
            onClick={() => setTheme("light")}
            right={
              <span className={cn("op-chip", theme === "light" ? "op-chip-on" : "op-chip-ghost")} style={{ fontSize: "10px", padding: "0.3rem 0.7rem" }}>
                {theme === "light" && <Check className="h-3 w-3" strokeWidth={2.6} />}
                {theme === "light" ? "Active" : "Off"}
              </span>
            }
          />
          <ConsoleRow
            icon={Moon}
            tone="violet"
            title="Evening"
            hint="Evening mode is tuned first-class."
            onClick={() => setTheme("dark")}
            right={
              <span className={cn("op-chip", theme === "dark" ? "op-chip-on" : "op-chip-ghost")} style={{ fontSize: "10px", padding: "0.3rem 0.7rem" }}>
                {theme === "dark" && <Check className="h-3 w-3" strokeWidth={2.6} />}
                {theme === "dark" ? "Active" : "Off"}
              </span>
            }
          />
        </Section>

        {/* ============ 03 · NOTIFICATIONS ============ */}
        <Section index="03" label="Notifications">
          {[
            { key: "results", label: "Result published", hint: "Published assessment results", icon: Award, tone: "green" as Tone },
            { key: "announcements", label: "Announcements", hint: "School and section notices", icon: Megaphone, tone: "gold" as Tone },
            { key: "events", label: "Events", hint: "Calendar updates", icon: CalendarDays, tone: "violet" as Tone },
            { key: "messages", label: "Messages", hint: "From teachers and classmates", icon: MessageSquare, tone: "rose" as Tone },
            { key: "attendance", label: "Attendance updates", hint: "Absences and late arrivals", icon: CalendarCheck, tone: "teal" as Tone },
          ].map((row) => (
            <ConsoleRow
              key={row.key}
              icon={row.icon}
              tone={row.tone}
              title={row.label}
              hint={row.hint}
              right={
                <ChipToggle
                  checked={prefs[row.key as keyof typeof prefs]}
                  onCheckedChange={(v) => { setPrefs((p) => ({ ...p, [row.key]: v })); toast({ title: `${row.label} ${v ? "enabled" : "muted"}` }); }}
                  label={`${row.label} notifications`}
                />
              }
            />
          ))}
        </Section>

        {/* ============ 04 · SECURITY ============ */}
        <Section index="04" label="Security">
          <div className="px-4 py-3.5">
            <p className="type-caption">
              Sessions expire after 7 idle days.
            </p>
          </div>
          {schoolManaged ? (
            /* U3D — one quiet line instead of the form */
            <div className="flex items-center gap-3.5 px-4 py-3.5">
              <span className="op-gem-sm op-acc-teal shrink-0">
                <Lock className="h-[17px] w-[17px]" strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold leading-tight">Your password is managed by the school</p>
                <p className="type-caption mt-0.5">The front office issues a new one if you ever forget it.</p>
              </div>
            </div>
          ) : role === undefined ? null : (
            <div className="px-4 py-4" style={{ background: "var(--acc-soft)" }}>
              <div className="mb-3.5 flex items-center gap-3.5">
                <span className="op-gem-sm op-acc-rose">
                  <KeyRound className="h-[17px] w-[17px]" strokeWidth={1.9} />
                </span>
                <div className="min-w-0">
                  <p className="text-[14.5px] font-semibold leading-tight">Change password</p>
                  <p className="type-caption mt-0.5">Also signs out other devices.</p>
                </div>
              </div>
              <PasswordForm submitLabel="Update password" onDone={() => { toast({ title: "Password updated", description: "Other devices were signed out." }); }} />
            </div>
          )}
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="op-gem-sm op-acc-rose">
                <LogOut className="h-[17px] w-[17px]" strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold leading-tight">Sign out of this device</p>
                <p className="type-caption mt-0.5">Ends this browser&apos;s session.</p>
              </div>
            </div>
            <button
              onClick={logout}
              className="op-acc-coral op-btn op-btn-soft shrink-0"
              style={{ padding: "0.6rem 1.1rem", fontSize: "12px" }}
            >
              <LogOut className="h-4 w-4" strokeWidth={2} /> Sign out
            </button>
          </div>
        </Section>

        {/* ============ 05 · DATA & SOURCE ============ */}
        <Section index="05" label="Data & source">
          <div className="px-4 py-4" style={{ background: "var(--acc-soft)" }}>
            <div className="mb-3 flex items-center gap-3.5">
              <span className="op-gem-sm op-acc-teal">
                <FileArchive className="h-[17px] w-[17px]" strokeWidth={1.9} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-semibold leading-tight">App source package</p>
                <p className="type-caption mt-0.5">
                  {source.isLoading
                    ? "Checking bundle…"
                    : source.data?.available && source.data.generatedAt
                      ? `${fmtBytes(source.data.sizeBytes)} · snapshotted ${new Date(source.data.generatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
                      : "Bundle not built yet — run `bun run package:source`"}
                </p>
              </div>
              {source.data?.available && <ValueTag>Ready</ValueTag>}
            </div>

            <p className="type-caption mb-3.5">
              The complete, runnable project — application code, Prisma schema, a seeded database snapshot
              (412 students, real Grade-11 roster, demo accounts) and the real school photo library.
            </p>

            <div className="mb-3.5 flex flex-wrap gap-1.5">
              {[
                { icon: FileText, label: "Full TypeScript source" },
                { icon: Database, label: "Prisma + SQLite snapshot" },
                { icon: Check, label: "Dual theme" },
              ].map((chip) => (
                <span key={chip.label} className="op-chip op-chip-ghost inline-flex items-center gap-1.5" style={{ fontSize: "9.5px", letterSpacing: "0.1em", textTransform: "uppercase", padding: "0.35rem 0.7rem" }}>
                  <chip.icon className="h-3 w-3" strokeWidth={2.2} style={{ color: "var(--acc-deep)" }} />
                  {chip.label}
                </span>
              ))}
            </div>

            <a
              href={source.data?.downloadUrl ?? "#"}
              download
              onClick={(e) => {
                if (!source.data?.available) { e.preventDefault(); return; }
                toast({ title: "Source package", description: "Downloading comboni-school-os-src.zip — SETUP.md inside has the quick-start." });
              }}
              className="op-btn op-acc-teal w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-[13.5px]"
              style={source.data?.available ? undefined : { pointerEvents: "none", opacity: 0.55 }}
            >
              <HardDriveDownload className="h-4 w-4" strokeWidth={2} />
              Download full source · .zip
            </a>
          </div>
        </Section>
      </div>
    </div>
  );
}
