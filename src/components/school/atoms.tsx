"use client";
import {
  Sigma, Atom, FlaskConical, Dna, BookOpen, Scale, Globe2, Landmark, TrendingUp,
  Briefcase, Monitor, Volleyball, Church, Languages, CircleHelp, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ---------- subject icons (custom-feeling, one icon family) ----------
const SUBJECT_ICONS: Record<string, LucideIcon> = {
  Sigma, Atom, FlaskConical, Dna, BookOpen, Scale, Globe2, Landmark, TrendingUp,
  Briefcase, Monitor, Volleyball, Church, Languages,
};

export function SubjectIcon({ icon, className, style }: { icon: string; className?: string; style?: React.CSSProperties }) {
  const Icon = SUBJECT_ICONS[icon] ?? CircleHelp;
  return <Icon className={className} style={style} strokeWidth={1.75} />;
}

// ---------- initials avatar (synthetic photos) ----------
export function InitialsAvatar({
  name, color, size = 40, className, rounded = "full",
}: {
  name: string; color?: string | null; size?: number; className?: string; rounded?: "full" | "xl" | "lg";
}) {
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
  const radius = rounded === "full" ? "9999px" : rounded === "xl" ? "14px" : "10px";
  return (
    <div
      className={cn("flex items-center justify-center font-semibold text-white select-none shrink-0 spatial-avatar", className)}
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: color ?? "#0d9668",
        fontSize: Math.max(10, size * 0.36),
      }}
    >
      {initials}
    </div>
  );
}

// ---------- radial progress ring — 3D dial ----------
export function Ring({
  value, size = 120, stroke = 10, color = "var(--brand-600)", trackColor, label, sublabel, className,
}: {
  value: number; size?: number; stroke?: number; color?: string; trackColor?: string;
  label?: string; sublabel?: string; className?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90 relative">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={trackColor ?? "color-mix(in srgb, var(--muted-foreground) 16%, transparent)"} strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (pct / 100) * c}
          style={{ transition: "stroke-dashoffset var(--duration-standard) var(--ease-standard)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {label !== undefined && <span className="type-num font-semibold tabular-nums" style={{ fontSize: size * 0.22, color: "var(--foreground)" }}>{label}</span>}
        {sublabel && <span className="type-overline" style={{ fontSize: Math.max(8, size * 0.075) }}>{sublabel}</span>}
      </div>
    </div>
  );
}

// ---------- status pill ----------
export function StatusPill({ status, size = "md" }: { status: string; size?: "sm" | "md" }) {
  const map: Record<string, { bg: string; fg: string; label: string }> = {
    PRESENT: { bg: "var(--success-soft)", fg: "var(--success)", label: "Present" },
    ABSENT: { bg: "var(--danger-soft)", fg: "var(--danger)", label: "Absent" },
    LATE: { bg: "var(--warning-soft)", fg: "var(--warning)", label: "Late" },
    EXCUSED: { bg: "var(--info-soft)", fg: "var(--info)", label: "Excused" },
    DRAFT: { bg: "var(--muted)", fg: "var(--muted-foreground)", label: "Draft" },
    REVIEW: { bg: "var(--warning-soft)", fg: "var(--warning)", label: "In review" },
    PUBLISHED: { bg: "var(--success-soft)", fg: "var(--success)", label: "Published" },
    PENDING: { bg: "var(--warning-soft)", fg: "var(--warning)", label: "Pending" },
    UNDER_REVIEW: { bg: "var(--info-soft)", fg: "var(--info)", label: "Under review" },
    APPROVED: { bg: "var(--success-soft)", fg: "var(--success)", label: "Approved" },
    REJECTED: { bg: "var(--danger-soft)", fg: "var(--danger)", label: "Rejected" },
  };
  const v = map[status] ?? { bg: "var(--muted)", fg: "var(--muted-foreground)", label: status };
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 rounded-full font-semibold spatial-status", size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]")}
      style={{ background: v.bg, color: v.fg }}
    >
      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: v.fg }} />
      {v.label}
    </span>
  );
}

// ---------- subject chip ----------
export function SubjectChip({
  subject, size = "md",
}: {
  subject: { id?: string; name: string; color: string; icon?: string };
  size?: "sm" | "md" | "lg";
}) {
  const dims = size === "sm" ? { pad: "p-1.5", icon: "h-3.5 w-3.5", text: "text-xs" } : size === "lg" ? { pad: "p-2.5", icon: "h-5 w-5", text: "text-sm" } : { pad: "p-2", icon: "h-4 w-4", text: "text-[13px]" };
  return (
    <span
      className={cn("inline-flex items-center gap-2 rounded-2xl font-semibold spatial-subject-chip", dims.pad, dims.text)}
      style={{ background: `color-mix(in srgb, ${subject.color} 12%, transparent)`, color: subject.color }}
    >
      {subject.icon && <SubjectIcon icon={subject.icon} className={dims.icon} />}
      {subject.name}
    </span>
  );
}

// ---------- school crest / logo (real Comboni crest, background-free PNG) ----------
export function CrestMark({ size = 36, className }: { size?: number; className?: string }) {
  // 449×614 source — keep the natural shield aspect ratio
  const h = Math.round(size * (614 / 449));
  // plain <img> is intentional: static public asset, no optimizer needed
  return (
    <img
      src="/school/logo.png"
      alt="Comboni crest"
      width={size}
      height={h}
      className={cn("shrink-0 select-none pointer-events-none", className)}
      style={{ width: size, height: h }}
      draggable={false}
    />
  );
}

// ---------- premium centered screen header ----------
export function ScreenHeader({ overline, title, action }: {
  overline?: string; title: string; action?: React.ReactNode;
}) {
  return (
    <div className="spatial-screen-header grid grid-cols-[1fr_auto_1fr] items-center gap-2 rise-in">
      <span aria-hidden />
      <div className="text-center min-w-0">
        {overline && (
          <p className="type-overline" style={{ letterSpacing: "0.24em" }}>{overline}</p>
        )}
        <h1 className="font-bricolage font-extrabold mt-0.5 truncate" style={{ fontSize: "clamp(1.45rem, 4.5vw, 1.9rem)", letterSpacing: "-0.01em" }}>
          {title}
        </h1>
        <div className="mx-auto mt-1.5 h-px w-16 bg-border" aria-hidden />
      </div>
      <div className="flex justify-end min-w-0">{action}</div>
    </div>
  );
}

// ---------- empty / error states ----------
export function EmptyState({
  icon: Icon, title, hint, action,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; style?: React.CSSProperties }>;
  title: string; hint?: string; action?: React.ReactNode;
}) {
  return (
    <div className="spatial-empty flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <div className="spatial-empty-orb relative flex h-16 w-16 items-center justify-center rounded-2xl" style={{ background: "var(--surface-flat)" }}>
        <Icon className="h-7 w-7 relative" strokeWidth={1.5} style={{ color: "var(--muted-foreground)" }} />
      </div>
      <div>
        <p className="type-h3">{title}</p>
        {hint && <p className="type-body-sm mt-1 max-w-sm" style={{ color: "var(--muted-foreground)" }}>{hint}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: "var(--danger-soft)" }}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="var(--danger)" strokeWidth="1.75" strokeLinecap="round"><path d="M12 8v5M12 16.5v.01M10.3 3.9 2.4 17.4a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
      </div>
      <div>
        <p className="type-h3">Something went wrong</p>
        <p className="type-body-sm mt-1" style={{ color: "var(--muted-foreground)" }}>{message}</p>
      </div>
      {onRetry && (
        <button onClick={onRetry} className="rounded-lg px-4 py-2 text-sm font-semibold animate-micro" style={{ background: "var(--primary)", color: "var(--primary-foreground)" }}>
          Try again
        </button>
      )}
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg", className)} style={{ background: "var(--muted)" }} />;
}

// ---------- plain card wrapper (legacy tilt/sheen retired) ----------
export function TiltCard({ children, className }: { children: React.ReactNode; className?: string; max?: number }) {
  return (
    <div className={cn("relative", className)}>
      {children}
    </div>
  );
}

export function fmtClock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const ampm = h < 12 ? "AM" : "PM";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${String(hh).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Roster names are stored uppercase; display them beautifully. */
// acronyms that must stay upper-case even though they look like all-caps words
const TITLE_ACRONYMS = new Set(["CMS", "ICT", "NGO", "EPRDF"]);

export function titleCaseName(name: string): string {
  return name
    .split(" ")
    .map((p) => {
      if (!p) return p;
      // pure all-caps alphabetic word → Title case (e.g. DAWIT → Dawit)
      if (/^[A-Z]{3,}$/.test(p) && !TITLE_ACRONYMS.has(p)) {
        return p[0] + p.slice(1).toLowerCase();
      }
      // lone ALL-CAPS fragment inside mixed string (e.g. "Mrs. DAWIT")
      if (/^[A-Z]{2,}$/.test(p) && !TITLE_ACRONYMS.has(p)) {
        return p[0] + p.slice(1).toLowerCase();
      }
      return p;
    })
    .join(" ");
}
