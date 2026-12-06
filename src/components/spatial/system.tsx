"use client";

import * as React from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * HOUSE STYLE v5 — the spatial system, quieted.
 * Screens are plain surfaces with real typography; the animated
 * blobs, orbs, crystals and clusters are retired. Components keep
 * their names and props so existing imports stay valid.
 */

export type SpatialTone = "emerald" | "gold" | "violet" | "teal" | "coral" | "rose" | "graphite" | "indigo";

const TONES: Record<SpatialTone, { a: string; b: string; ink: string }> = {
  emerald: { a: "#0e8a5f", b: "#047857", ink: "#047857" },
  gold: { a: "#d97706", b: "#a16207", ink: "#a16207" },
  violet: { a: "#7c3aed", b: "#6d28d9", ink: "#6d28d9" },
  teal: { a: "#0f766e", b: "#0d9488", ink: "#0f766e" },
  coral: { a: "#e11d48", b: "#be123c", ink: "#be123c" },
  rose: { a: "#be123c", b: "#e11d48", ink: "#be123c" },
  graphite: { a: "#475569", b: "#334155", ink: "#334155" },
  indigo: { a: "#4f46e5", b: "#4338ca", ink: "#4338ca" },
};

/** Retired — renders nothing. */
export function SpatialBackground(_props: { tone?: SpatialTone; compact?: boolean }) {
  return null;
}

/** A plain circular accent disc — used where a simple visual anchor is needed. */
export function FloatingOrb({ tone = "emerald", size = 96, className, label, sublabel }: {
  tone?: SpatialTone; size?: number; className?: string; label?: React.ReactNode; sublabel?: string;
}) {
  const t = TONES[tone];
  return (
    <div
      className={cn("spatial-orb", className)}
      style={{ width: size, height: size, background: `color-mix(in srgb, ${t.a} 14%, transparent)`, borderColor: `color-mix(in srgb, ${t.a} 26%, transparent)` }}
    >
      {(label || sublabel) && <span className="relative z-10 text-center leading-none"><b>{label}</b>{sublabel && <small>{sublabel}</small>}</span>}
    </div>
  );
}

/** Retired — renders nothing. */
export function ClayBlob(_props: { tone?: SpatialTone; className?: string; children?: React.ReactNode }) {
  return null;
}

/** A flat card surface. */
export function GlassSurface({ className, children, elevated = false }: { className?: string; children: React.ReactNode; elevated?: boolean }) {
  return (
    <div className={cn("spatial-surface spatial-glass", elevated && "spatial-surface-elevated", className)}>
      {children}
    </div>
  );
}

/** A flat paper surface. */
export function PaperSurface({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("spatial-surface spatial-paper", className)}>
      {children}
    </div>
  );
}

/** A flat quiet surface. */
export function SoftSurface({ className, children }: { className?: string; children?: React.ReactNode; tone?: SpatialTone }) {
  return (
    <div className={cn("spatial-surface spatial-soft", className)}>
      {children}
    </div>
  );
}

/** A flat stat card. */
export function SpatialStat({ value, label, tone = "emerald", detail }: { value: React.ReactNode; label: string; tone?: SpatialTone; detail?: React.ReactNode }) {
  return (
    <div className="spatial-stat" style={{ "--surface-ink": TONES[tone].ink } as React.CSSProperties}>
      <div className="relative z-10"><strong>{value}</strong><span>{label}</span>{detail && <small>{detail}</small>}</div>
    </div>
  );
}

/** A quiet editorial hero: flat panel, typography first. */
export function SpatialHero({ overline, title, subtitle, tone = "emerald", children, className }: {
  overline?: string; title: React.ReactNode; subtitle?: React.ReactNode; tone?: SpatialTone; children?: React.ReactNode; className?: string;
}) {
  return (
    <section className={cn("spatial-hero", className)} style={{ "--hero-a": TONES[tone].a, "--hero-b": TONES[tone].b } as React.CSSProperties}>
      <div className="relative z-10 grid gap-7 lg:grid-cols-[1.2fr_.8fr] lg:items-end">
        <div className="max-w-3xl">
          {overline && <p className="spatial-overline">{overline}</p>}
          <h1 className="spatial-title">{title}</h1>
          {subtitle && <p className="spatial-subtitle">{subtitle}</p>}
        </div>
        {children && <div className="relative min-h-[155px]">{children}</div>}
      </div>
    </section>
  );
}

/** A flat square icon button. */
export function SpatialIconButton({ label, children, className, onClick, type = "button" }: {
  label: string; children: React.ReactNode; className?: string; onClick?: () => void; type?: "button" | "submit";
}) {
  return (
    <button type={type} aria-label={label} title={label} onClick={onClick} className={cn("spatial-icon-button", className)}>
      <span>{children}</span>
    </button>
  );
}

/** A quiet outline action button. */
export function SpatialAction({ label, icon: Icon = ArrowUpRight, tone = "emerald", className, onClick }: {
  label: string; icon?: React.ComponentType<{ size?: number; strokeWidth?: number }>; tone?: SpatialTone; className?: string; onClick?: () => void;
}) {
  const t = TONES[tone];
  return (
    <button onClick={onClick} className={cn("spatial-action", className)} style={{ "--button-a": t.a, "--button-b": t.b } as React.CSSProperties}>
      <span>{label}</span><Icon size={16} strokeWidth={2.2} />
    </button>
  );
}

/** A solid accent pill. */
export function SpatialBadge({ children, tone = "gold", className }: { children: React.ReactNode; tone?: SpatialTone; className?: string }) {
  const t = TONES[tone];
  return <span className={cn("spatial-badge", className)} style={{ "--badge-a": t.a } as React.CSSProperties}>{children}</span>;
}

/** A plain screen canvas — no atmosphere, no noise. */
export function SpatialScreen({ children, className }: { children: React.ReactNode; tone?: SpatialTone; className?: string }) {
  return (
    <div className={cn("spatial-screen", className)}>
      <div className="relative">{children}</div>
    </div>
  );
}

/** Retired — renders nothing. */
export function SpatialObjectCluster(_props: { tone?: SpatialTone; className?: string }) {
  return null;
}

/** A modest loading state. */
export function SpatialLoading(_props: { tone?: SpatialTone }) {
  return <div className="spatial-loading"><div className="spatial-loading-line" /><div className="spatial-loading-line short" /></div>;
}

// allow legacy tone prop on SpatialScreen


/** A hairline focus frame. */
export function SpatialFocusFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("spatial-focus-frame", className)}>{children}<span className="spatial-focus-corner a" /><span className="spatial-focus-corner b" /></div>;
}

export const SpatialMagic = ArrowUpRight;
