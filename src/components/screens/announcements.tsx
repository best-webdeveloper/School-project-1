"use client";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Church, Megaphone, Pin, ShieldAlert, Trophy, Users2 } from "lucide-react";
import { api } from "@/lib/store";
import { useSchoolYear } from "@/lib/use-school-year";
import { SkeletonBlock, ErrorState, EmptyState } from "@/components/school/atoms";
import { cn } from "@/lib/utils";

/* ==================================================================
   ANNOUNCEMENTS — "THE NOTICE STRIP" · OPALINE (teal).
   Deep-link companion to News: the pinned notice is a
   full-width solid teal banner with a megaphone; every other
   notice is a white strip with a 4px category-coloured edge.
   Colour codes urgency at a glance.
   ================================================================== */

const CATEGORY_META: Record<string, { icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; color: string; label: string }> = {
  ACADEMIC: { icon: BookOpen, color: "#8b5cf6", label: "Academic" },
  FAITH: { icon: Church, color: "#d97706", label: "Faith" },
  SPORT: { icon: Trophy, color: "#10b981", label: "Sport" },
  DISCIPLINE: { icon: ShieldAlert, color: "#e11d48", label: "Discipline" },
  GENERAL: { icon: Megaphone, color: "#0d9488", label: "General" },
};

type Announcement = { id: string; title: string; body: string; category: string; audience: string; pinned: boolean; publishedAt: string; author: { displayName: string } };

/** colour reads as urgency: pinned or discipline = urgent; the rest = FYI */
type Priority = "high" | "normal" | "low";
const PRIORITY_BY_CATEGORY: Record<string, Priority> = {
  DISCIPLINE: "high",
  ACADEMIC: "normal",
  FAITH: "normal",
  SPORT: "low",
  GENERAL: "low",
};
const PRIORITY_LABEL: Record<Priority, string> = { high: "Urgent", normal: "Notice", low: "FYI" };
const PRIORITY_COLOR: Record<Priority, string> = { high: "#e11d48", normal: "#d97706", low: "#0d9488" };

const priorityOf = (n: Announcement): Priority => (n.pinned ? "high" : PRIORITY_BY_CATEGORY[n.category] ?? "low");

const audienceLabel = (aud: string) =>
  aud === "ALL" ? "Whole school" : aud === "SECTION" ? "Your section" : aud === "GRADE" ? "Your grade" : aud;

const fmtLong = (v: string) =>
  new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function AnnouncementsScreen() {
  const year = useSchoolYear();
  const { data, isLoading, error, refetch } = useQuery<{ announcements: Announcement[] }>({
    queryKey: ["announcements"],
    queryFn: () => api("/api/announcements"),
  });

  if (isLoading) return <NoticesSkeleton />;

  if (error) return <div className="p-6"><ErrorState message={error.message} onRetry={refetch} /></div>;

  const notices = data?.announcements ?? [];
  const pinned = notices.filter((n) => n.pinned);
  const rest = notices.filter((n) => !n.pinned);

  return (
    <div className="op-acc-teal mx-auto max-w-xl px-4 py-6 sm:px-6">
      {/* header */}
      <header className="op-rise relative text-center">
        <p className="op-rail-sub" style={{ color: "var(--acc-deep)" }}>Comboni School · {year.yearId}</p>
        <h1 className="font-bricolage op-text-grad mt-2 font-extrabold uppercase leading-[0.98] tracking-[0.01em] text-[clamp(1.85rem,6.6vw,2.5rem)]">
          The Notice Board
        </h1>
        <div className="mt-3 flex items-center justify-center gap-2.5">
          <span className="op-divider w-10" aria-hidden />
          <p className="op-num" style={{ fontSize: "10.5px", color: "var(--muted-foreground)" }}>
            {notices.length} {notices.length === 1 ? "notice" : "notices"} · office of the registrar
          </p>
          <span className="op-divider w-10" aria-hidden />
        </div>
      </header>

      {notices.length === 0 ? (
        <div className="op-rise-1 mt-8">
          <EmptyState icon={Megaphone} title="No announcements yet" hint="School office notices land here." />
        </div>
      ) : (
        <div className="relative mt-7 space-y-7">
          {/* ---- pinned banners (solid teal) ---- */}
          {pinned.length > 0 && (
            <section aria-label="Pinned notices" className="op-rise-1 space-y-4">
              {pinned.map((n, i) => (
                <PinnedBanner key={n.id} notice={n} index={i} />
              ))}
            </section>
          )}

          {/* ---- notice strips ---- */}
          {rest.length > 0 && (
            <section aria-label="Notices" className="op-rise-2 space-y-3">
              {rest.map((n, i) => (
                <NoticeStrip key={n.id} notice={n} index={i} />
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- pinned banner (solid deep teal) ---------------- */

function PinnedBanner({ notice, index }: { notice: Announcement; index: number }) {
  const meta = CATEGORY_META[notice.category] ?? CATEGORY_META.GENERAL;
  return (
    <article
      className="relative overflow-hidden rounded-3xl px-5 py-6 sm:px-6"
      style={{
        background: "#0f766e",
        boxShadow: "var(--op-e2)",
        animationDelay: `${index * 60}ms`,
      }}
    >
      <div className="relative flex items-start gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20">
          <Megaphone className="h-[22px] w-[22px] text-white" strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.18em] text-white">
              <Pin className="h-3 w-3" strokeWidth={2} /> Pinned · {meta.label}
            </span>
            <span className="op-num text-[9.5px] uppercase text-white/80" style={{ letterSpacing: "0.16em" }}>{fmtLong(notice.publishedAt)}</span>
          </div>
          <h2 className="font-bricolage mt-2.5 text-[clamp(1.15rem,4.6vw,1.45rem)] font-extrabold leading-[1.15] text-white">{notice.title}</h2>
          <p className="mt-2 text-[13px] leading-[1.55] text-white/90">{notice.body}</p>
          <p className="op-num mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 uppercase text-white/75" style={{ fontSize: "9px", letterSpacing: "0.16em" }}>
            <span className="inline-flex items-center gap-1.5"><Users2 className="h-3 w-3" strokeWidth={1.75} /> {audienceLabel(notice.audience)}</span>
            <span>{notice.author?.displayName ?? "School Office"}</span>
          </p>
        </div>
      </div>
    </article>
  );
}

/* ---------------- edge-coloured notice strip ---------------- */

function NoticeStrip({ notice, index }: { notice: Announcement; index: number }) {
  const meta = CATEGORY_META[notice.category] ?? CATEGORY_META.GENERAL;
  const priority = priorityOf(notice);
  const tone = meta.color;

  return (
    <article
      className={cn("op-card group relative block w-full animate-standard hover:-translate-y-0.5")}
      style={{
        borderLeft: `4px solid ${tone}`,
        borderColor: `color-mix(in srgb, ${tone} 30%, var(--border))`,
        borderLeftColor: tone,
        animationDelay: `${index * 50}ms`,
      }}
    >
      <div className="flex items-start gap-4 px-4 py-4 sm:px-5">
        {/* category icon chip */}
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ background: `color-mix(in srgb, ${tone} 13%, var(--card))`, color: tone }}
        >
          <meta.icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="op-num uppercase" style={{ fontSize: "9px", fontWeight: 700, letterSpacing: "0.2em", color: tone }}>{meta.label}</span>
            <span
              className="op-num rounded-full px-2 py-0.5 uppercase"
              style={{ fontSize: "8px", fontWeight: 700, letterSpacing: "0.16em", background: `color-mix(in srgb, ${PRIORITY_COLOR[priority]} 11%, transparent)`, color: PRIORITY_COLOR[priority] }}
            >
              {PRIORITY_LABEL[priority]}
            </span>
            <span className="op-num ml-auto uppercase text-muted-foreground" style={{ fontSize: "9px", letterSpacing: "0.14em" }}>{fmtLong(notice.publishedAt)}</span>
          </div>
          <h2 className="font-bricolage mt-1.5 text-[16px] font-bold leading-[1.2] text-foreground">{notice.title}</h2>
          <p className="mt-1.5 text-[12.5px] leading-[1.55] text-muted-foreground">{notice.body}</p>
          <p className="op-num mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 uppercase text-muted-foreground" style={{ fontSize: "8.5px", letterSpacing: "0.16em" }}>
            <span className="inline-flex items-center gap-1.5"><Users2 className="h-3 w-3" strokeWidth={1.75} /> {audienceLabel(notice.audience)}</span>
            <span>{notice.author?.displayName ?? "School Office"}</span>
          </p>
        </div>
      </div>
    </article>
  );
}

/* ---------------- loading skeleton ---------------- */

function NoticesSkeleton() {
  return (
    <div className="op-acc-teal mx-auto max-w-xl px-4 py-6 sm:px-6">
      <div className="space-y-2 text-center">
        <SkeletonBlock className="mx-auto h-2.5 w-44 rounded-full" />
        <SkeletonBlock className="mx-auto h-10 w-60 rounded-2xl" />
      </div>
      <SkeletonBlock className="mt-7 h-44 rounded-3xl" />
      {[...Array(2)].map((_, i) => (
        <SkeletonBlock key={i} className="mt-3 h-36 rounded-[1.5rem]" />
      ))}
    </div>
  );
}
