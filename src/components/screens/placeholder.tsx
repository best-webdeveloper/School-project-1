"use client";
import { Sparkles } from "lucide-react";
import type { Module } from "@/lib/store";

/* ==================================================================
   PLACEHOLDER — OPALINE · gold.
   One floating card, one 3D gem, one short line.
   ================================================================== */
export function PlaceholderScreen({ module, title, subtitle }: { module?: Module; title?: string; subtitle?: string }) {
  const heading = title ?? (module ? module.charAt(0).toUpperCase() + module.slice(1) : "Comboni");
  return (
    <div className="op-acc-gold relative mx-auto w-full max-w-xl px-4 py-24">
      <div className="op-card op-card-e2 op-wash op-rise flex flex-col items-center gap-4 p-8 text-center">
        <span className="op-gem-lg">
          <Sparkles className="h-7 w-7" strokeWidth={1.75} />
        </span>
        <div>
          <p className="op-rail-sub">Coming soon</p>
          <h1 className="font-bricolage op-text-grad mt-1.5 font-extrabold text-[clamp(1.6rem,6vw,2.1rem)]">
            {heading}
          </h1>
        </div>
        <p className="type-body-sm" style={{ color: "var(--muted-foreground)" }}>
          {subtitle ?? "On the roadmap."}
        </p>
      </div>
    </div>
  );
}
