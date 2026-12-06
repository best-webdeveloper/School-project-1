"use client";

import * as React from "react";

/**
 * PRISM ENGINE v6 — dimensional decor components.
 * Dust motes, holographic rings, gem beads, pedestals, light beams
 * and sparkle stars — real layered 3D atmosphere (reduced-motion
 * handled by the CSS layer).
 */

/** Floating dust motes — soft colored orbs drifting upward in a zone. */
export function DimMotes({ count = 8, color = "rgba(245, 158, 11, .8)", className }: {
  count?: number; className?: string; color?: string;
}) {
  const beads = React.useMemo(
    () => Array.from({ length: count }, (_, i) => ({
      left: `${(i * 37 + 13) % 96}%`,
      top: `${(i * 53 + 9) % 82}%`,
      size: 3 + ((i * 7) % 4),
      delay: `${(i * 0.7) % 5}s`,
      dur: `${5 + ((i * 3) % 4)}s`,
      op: 0.35 + ((i * 13) % 40) / 100,
    })),
    [count],
  );
  return (
    <span aria-hidden className={`dim-motes pointer-events-none absolute inset-0 overflow-hidden ${className ?? ""}`}>
      {beads.map((b, i) => (
        <span
          key={i}
          className="pr-mote absolute rounded-full"
          style={{
            left: b.left, top: b.top, width: b.size, height: b.size,
            background: `radial-gradient(circle at 32% 30%, rgba(255,255,255,.9), ${color} 55%)`,
            boxShadow: `0 0 ${b.size * 2.5}px ${color}`,
            opacity: b.op,
            animation: `pr-mote-float ${b.dur} ease-in-out ${b.delay} infinite alternate`,
          }}
        />
      ))}
    </span>
  );
}

/** A rotating conic iridescent ring — holographic halo. */
export function HoloRing({ size = 120, className, width = 3, opacity = 0.85, duration = 9 }: {
  size?: number; className?: string; width?: number; opacity?: number; duration?: number;
}) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute grid place-items-center rounded-full ${className ?? ""}`}
      style={{ width: size, height: size, opacity }}
    >
      <span
        className="absolute inset-0 rounded-full"
        style={{
          background: "conic-gradient(from 0deg, #f59e0b, #34d399, #14b8a6, #a78bfa, #fb7185, #f59e0b)",
          mask: `radial-gradient(farthest-side, transparent calc(100% - ${width + 1}px), #000 calc(100% - ${width}px))`,
          WebkitMask: `radial-gradient(farthest-side, transparent calc(100% - ${width + 1}px), #000 calc(100% - ${width}px))`,
          filter: "blur(0.4px) saturate(1.4)",
          animation: `pr-spin ${duration}s linear infinite`,
        }}
      />
      <span
        className="absolute inset-0 rounded-full"
        style={{
          boxShadow: `0 0 ${size / 4}px rgba(167, 139, 250, .35), inset 0 0 ${size / 6}px rgba(20, 184, 166, .3)`,
        }}
      />
    </span>
  );
}

/** A faceted gem bead — a small crystal orb with specular fire. */
export function GemBead({ color, deep, size = 14, glow }: {
  color: string; deep: string; size?: number; glow?: string;
}) {
  return (
    <span
      aria-hidden
      className="pointer-events-none relative inline-block rounded-full"
      style={{
        width: size, height: size,
        background: `radial-gradient(circle at 34% 28%, rgba(255,255,255,.95), ${color} 42%, ${deep} 92%)`,
        boxShadow: `inset 0 -${Math.max(1, size / 7)}px ${Math.max(2, size / 5)}px rgba(0,0,0,.3), 0 ${Math.max(2, size / 6)}px ${Math.max(4, size / 2.4)}px ${glow ?? color}66`,
      }}
    />
  );
}

/** A grounding pedestal disc — makes floating objects feel seated. */
export function Pedestal({ className, color = "rgba(0,0,0,.24)" }: {
  className?: string; color?: string;
}) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-[50%] ${className ?? ""}`}
      style={{
        width: "72%", height: "12%",
        background: `radial-gradient(50% 50% at 50% 50%, ${color}, transparent 72%)`,
        filter: "blur(3px)",
      }}
    />
  );
}

/** A volumetric light beam — a soft cone from above. */
export function LightBeam({ className, color = "rgba(245, 158, 11, .22)", rotate = 0 }: {
  className?: string; color?: string; rotate?: number;
}) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute ${className ?? ""}`}
      style={{
        width: "34%", height: "80%",
        top: "-8%", right: "8%",
        background: `linear-gradient(200deg, ${color}, transparent 70%)`,
        clipPath: "polygon(38% 0, 100% 0, 68% 100%, 0 100%)",
        filter: "blur(10px)",
        transform: `rotate(${rotate}deg)`,
        animation: "pr-beam 7s ease-in-out infinite alternate",
      }}
    />
  );
}

/** A twinkling four-point sparkle star. */
export function SparkleStar({ size = 14, color = "#fcd34d", className, delay = 0 }: {
  size?: number; color?: string; className?: string; delay?: number;
}) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute ${className ?? ""}`}
      style={{
        width: size, height: size,
        background: color,
        clipPath: "polygon(50% 0, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0 50%, 39% 39%)",
        filter: `drop-shadow(0 0 ${Math.max(3, size / 2.4)}px ${color})`,
        animation: `pr-twinkle 2.6s ease-in-out ${delay}s infinite`,
      }}
    />
  );
}
