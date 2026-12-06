"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import {
  Award, CalendarHeart, ChevronLeft, ChevronRight, Church, Map, Megaphone,
  Newspaper, Sparkles, TrendingUp, Trophy, Users, Volleyball, X,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/store";
import { cn } from "@/lib/utils";

/* ============================================================
   NEWS — STUDENT MODE · THE READING ROOM.
   A flat editorial news reader on the plain canvas: one story
   at a time as a clean card — category chip, serif headline,
   date, summary, a hero photograph and a flat strip of the
   story's other pictures. The neighbouring stories rest left
   and right, dimmed and square to the grid. The student walks
   the carousel with a drag, the dock buttons, the arrow keys
   or the wheel. The data shape is mapped here (id / title /
   summary / date / category / images) and the backend is left
   exactly as it is.

   · a flat horizontal track — translateX only, never 3D
   · one index per card-width of travel; release snaps with a
     light spring; the loop is infinite
   · each category keeps its accent — a 3px top bar on the
     card and a coloured dot in the dock (cf-m-* / cf-thumb-*)
   · only transform + opacity ever animate
   ============================================================ */

type Article = {
  id: string; title: string; excerpt: string; body: string; category: string;
  coverPhoto: string; photos?: string | null; featured: boolean;
  relatedEventId: string | null; publishedAt: string;
};
type SchoolEvent = {
  id: string; title: string; category: string; location: string;
  startDate: string; coverPhoto: string | null; galleryPhotoIds: string | null;
};

/* the student-facing card — the spec's own shape */
type NewsCard = {
  id: string;
  kind: "article" | "event";
  title: string;
  summary: string;
  date: string;
  category: string;
  images: string[];
};

/* ---------- the five accents ---------- */
type MaterialName = "leather" | "kraft" | "holo" | "festival" | "ticket";
const MATERIALS: MaterialName[] = ["leather", "kraft", "holo", "festival", "ticket"];

/* accent by news category (event cards are celebrations by nature) */
const CAT_MATERIAL: Record<string, MaterialName> = {
  ACHIEVEMENT: "leather", AWARD: "leather",
  COMMUNITY: "kraft", FAITH: "kraft", SPORT: "kraft",
  ACADEMIC: "holo",
  EVENT: "festival", CULTURAL: "festival", TRIP: "festival",
  ADMISSIONS: "ticket", ANNOUNCEMENT: "ticket",
};
function materialFor(card: NewsCard, i: number): MaterialName {
  if (card.kind === "event") return "festival";
  return CAT_MATERIAL[card.category] ?? MATERIALS[((i % 5) + 5) % 5];
}

const CAT_ICON: Record<string, LucideIcon> = {
  ACHIEVEMENT: Award, AWARD: Trophy, FAITH: Church, SPORT: Volleyball,
  COMMUNITY: Users, ACADEMIC: TrendingUp, ADMISSIONS: Megaphone,
  EVENT: CalendarHeart, CULTURAL: Sparkles, TRIP: Map,
};

/* ---------- carousel geometry (flat: one card width per step) ---------- */
const CARD_MAX_W = 560;
const SNAP = { type: "spring" as const, stiffness: 210, damping: 22, mass: 1.02 };
const MAX_CARDS = 12;
/** px of track travel per index — a card's width plus a gutter */
const spacingFor = (w: number) => Math.max(260, Math.min(w * 0.74, CARD_MAX_W + 48));
/* NOTE: the carousel never advances by itself — the student walks it
   with a drag, the dock buttons, the arrow keys or the wheel, and a
   story's photographs stay put until they are tapped.  */

const fmtDay = (v: string | Date) =>
  new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const fmtDayWeek = (v: string | Date) =>
  new Date(v).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** wrapped offset of v on a ring of n — the signed short way round */
function wrap(v: number, n: number): number {
  if (n < 1) return 0;
  const m = ((v % n) + n) % n;
  return m > n / 2 ? m - n : m;
}

/* ---------- photos: the cover plus the attached set, at most all ---------- */
function parseExtraPhotos(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as unknown[]).filter((p): p is string => typeof p === "string" && p.startsWith("/"));
  } catch {
    return [];
  }
}
function photosOf(a: Article): string[] {
  const out: string[] = [];
  if (a.coverPhoto && a.coverPhoto.startsWith("/")) out.push(a.coverPhoto);
  parseExtraPhotos(a.photos).forEach((p) => { if (!out.includes(p)) out.push(p); });
  return out;
}
function photosOfEvent(e: SchoolEvent): string[] {
  const out: string[] = [];
  if (e.coverPhoto && e.coverPhoto.startsWith("/")) out.push(e.coverPhoto);
  parseExtraPhotos(e.galleryPhotoIds).forEach((p) => { if (!out.includes(p)) out.push(p); });
  return out;
}

/** a capacity / deadline / seat line for the story, when the words carry one */
function seatInfo(text: string): { label: string; pct: number } | null {
  const m = text.match(/(\d+)\s*(?:of|\/)\s*(\d+)\s*(seats?|places?|slots?|students?)/i);
  if (m) return { label: `${m[1]} of ${m[2]} ${m[3].toLowerCase()}`, pct: Math.min(1, +m[1] / +m[2]) };
  const d = text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}\b/i);
  if (d) return { label: `Deadline ${d[0]}`, pct: 1 };
  const s = text.match(/(\d+)\s*(seats?|places?|slots?)/i);
  if (s) return { label: `${s[1]} ${s[2].toLowerCase()} left`, pct: 1 };
  return null;
}

/* ================================================================
   THE SCREEN
   ================================================================ */
export function StudentNewsCoverflow() {
  const reduce = !!useReducedMotion();

  const [cur, setCur] = useState(0);          /* rounded position — dock, counter */
  const [base, setBase] = useState(0);        /* the mounted-set anchor */
  const [viewer, setViewer] = useState<{ card: NewsCard; index: number } | null>(null);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [availH, setAvailH] = useState(0);

  const stageRef = useRef<HTMLElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const guardRef = useRef(false);                /* one swallowed click after a drag */

  /* the continuous carousel position — index units, may be fractional */
  const pos = useMotionValue(0);
  const stageWMV = useMotionValue(340);

  const newsQ = useQuery<{ articles: Article[] }>({ queryKey: ["feed-news"], queryFn: () => api("/api/news") });
  const eventsQ = useQuery<{ events: SchoolEvent[] }>({
    queryKey: ["feed-events"],
    queryFn: () => api("/api/events?scope=upcoming"),
  });

  /* the deck: articles by recency, upcoming events woven in — exactly
     the room the students already know, capped at twelve cards */
  const deck = useMemo<NewsCard[]>(() => {
    const articles = [...(newsQ.data?.articles ?? [])].sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    );
    const events = [...(eventsQ.data?.events ?? [])].sort(
      (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime(),
    );
    const eventCard = (e: SchoolEvent): NewsCard => ({
      id: e.id, kind: "event", title: e.title,
      summary: `${fmtDayWeek(e.startDate)} · ${e.location}`.slice(0, 140),
      date: e.startDate, category: e.category, images: photosOfEvent(e),
    });
    const items: NewsCard[] = [];
    let ei = 0;
    articles.forEach((a, ai) => {
      const text = (a.excerpt || a.body || "").replace(/\s+/g, " ").trim();
      items.push({
        id: a.id, kind: "article", title: a.title,
        summary: text.length > 140 ? `${text.slice(0, 139)}…` : text,
        date: a.publishedAt, category: a.category, images: photosOf(a),
      });
      if ((ai - 1) % 3 === 0 && ei < events.length) items.push(eventCard(events[ei++]));
    });
    while (ei < events.length) items.push(eventCard(events[ei++]));
    return items.slice(0, MAX_CARDS);
  }, [newsQ.data, eventsQ.data]);

  const n = deck.length;
  const loading = newsQ.isLoading;
  const error = newsQ.error;
  const current = n > 0 ? deck[Math.min(cur, n - 1)] : null;
  const currentMat = current ? materialFor(current, Math.min(cur, n - 1)) : "ticket";

  /* the position feeds two quiet states — the rounded index, and the
     mounted-set anchor, which drifts ahead of the motion */
  useEffect(() => {
    if (n < 1) return;
    const unsub = pos.on("change", (p) => {
      const r = Math.round(p);
      const ci = ((r % n) + n) % n;
      setCur((c) => (c === ci ? c : ci));
      setBase((b) => (Math.abs(p - b) > 0.55 ? r : b));
    });
    return () => unsub();
  }, [pos, n]);

  /* the snap — remembers its target so rapid steps accumulate cleanly
     instead of collapsing into whatever the spring is passing through */
  const pendingRef = useRef<number | null>(null);
  const snapTo = useCallback((target: number) => {
    pendingRef.current = target;
    const ctrl = reduce
      ? animate(pos, target, { duration: 0.16, ease: "easeOut" })
      : animate(pos, target, SNAP);
    void ctrl.then(() => { if (pendingRef.current === target) pendingRef.current = null; }).catch(() => {});
  }, [pos, reduce]);
  const anchor = useCallback(() => pendingRef.current ?? Math.round(pos.get()), [pos]);

  const go = useCallback((dir: 1 | -1) => {
    if (n < 2) return;
    snapTo(anchor() + dir);
  }, [n, snapTo, anchor]);

  const goTo = useCallback((i: number) => {
    const from = anchor();
    snapTo(from + wrap(i - from, n));
  }, [n, snapTo, anchor]);

  /* the room never scrolls while the reader is up */
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  /* keyboard — arrows walk the carousel */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (viewer) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") go(-1);
      else if (e.key === "ArrowRight" || e.key === "ArrowDown") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewer, go]);

  /* the wheel / trackpad walks too — a nudge accumulates into a step */
  const wheel = useRef({ acc: 0, until: 0 });
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (viewer) return;
      const now = performance.now();
      if (now < wheel.current.until) { e.preventDefault(); return; }
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 2) return;
      wheel.current.acc += d;
      if (Math.abs(wheel.current.acc) > 50) {
        go(wheel.current.acc > 0 ? 1 : -1);
        wheel.current.acc = 0;
        wheel.current.until = now + 380;
        e.preventDefault();
      }
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, [viewer, go]);

  /* the stage's width, measured — the track's own unit */
  useEffect(() => {
    const el = flowRef.current;
    if (!el) return;
    const measure = () => stageWMV.set(Math.max(el.offsetWidth, 220));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stageWMV]);

  /* how much vertical room the flow really has (header + dock removed) */
  useEffect(() => {
    const sec = stageRef.current;
    if (!sec) return;
    const measure = () => {
      const header = (sec.querySelector("header") as HTMLElement | null)?.offsetHeight ?? 0;
      const dock = (sec.querySelector(".cf-dock-wrap") as HTMLElement | null)?.offsetHeight ?? 0;
      setAvailH(Math.max(220, sec.clientHeight - header - dock));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(sec);
    return () => ro.disconnect();
  }, [n, loading, !!error]);

  /* the pan — the whole stage is the handle; the track follows the
     finger one card width per card width of travel */
  const pan = useRef({ active: false, start: 0, moved: 0 });
  const spacingPx = useCallback(() => spacingFor(stageWMV.get()), [stageWMV]);
  const onPanStart = useCallback(() => {
    if (viewer) return;
    pan.current = { active: true, start: pos.get(), moved: 0 };
  }, [viewer, pos]);
  const onPan = useCallback((_e: unknown, info: { offset: { x: number; y: number } }) => {
    if (!pan.current.active || viewer) return;
    pan.current.moved = Math.max(pan.current.moved, Math.abs(info.offset.x) + Math.abs(info.offset.y));
    pos.set(pan.current.start - info.offset.x / spacingPx());
  }, [viewer, pos, spacingPx]);
  const onPanEnd = useCallback((_e: unknown, info: { velocity: { x: number } }) => {
    if (!pan.current.active) return;
    pan.current.active = false;
    guardRef.current = pan.current.moved >= 8;
    if (viewer || pan.current.moved < 8) return;
    const flick = Math.max(-1.2, Math.min(1.2, (-info.velocity.x / spacingPx()) * 0.5));
    snapTo(anchor() + Math.round(Math.max(-1.2, Math.min(1.2, flick))));
  }, [viewer, snapTo, anchor, spacingPx]);

  /* preload the photographs of the neighbours */
  useEffect(() => {
    if (typeof window === "undefined" || n < 1) return;
    [cur - 1, cur, cur + 1].forEach((k) => {
      const card = deck[((k % n) + n) % n];
      card?.images.forEach((src) => { const img = new window.Image(); img.src = src; });
    });
  }, [cur, deck, n]);

  /* the mounted set — only the cards near the centre exist; the
     opacity transform makes anything beyond two positions invisible */
  const mounted = useMemo(() => {
    if (n < 1) return [] as number[];
    const out: number[] = [];
    const seen = new Set<number>();
    for (let k = 0; k <= 3; k++) {
      for (const s of k === 0 ? [0] : [k, -k]) {
        const idx = (((base + s) % n) + n) % n;
        if (!seen.has(idx)) { seen.add(idx); out.push(idx); }
        if (seen.size >= Math.min(n, 7)) break;
      }
    }
    return out;
  }, [base, n]);

  /* the stage's height: the tallest card, plus air */
  const maxH = useMemo(() => Math.max(320, ...Object.values(heights)), [heights]);
  const stageMin = Math.min(maxH + 56, availH || maxH + 56);
  const onHeight = useCallback((id: string, h: number) => {
    setHeights((prev) => (prev[id] === h ? prev : { ...prev, [id]: h }));
  }, []);

  return (
    <section
      ref={stageRef}
      className="cf-stage deck-no-touch relative mx-auto flex h-[calc(100dvh-166px)] w-full max-w-3xl flex-col overflow-hidden lg:h-[calc(100dvh-140px)]"
      role="region"
      aria-roledescription="carousel"
      aria-label="News stories"
    >
      {/* ============ the masthead ============ */}
      <header className="relative z-10 flex items-center justify-between px-5 pb-1 pt-3.5">
        <p className="cf-brand">NEWS · Comboni School</p>
        {n > 1 && <span className="cf-count" aria-hidden>{cur + 1}/{n}</span>}
        {n > 0 && <span className="sr-only" aria-live="polite">Story {cur + 1} of {n}</span>}
      </header>

      {/* ============ THE FLOW ============ */}
      <motion.div
        ref={flowRef}
        className="cf-flow relative z-10 flex-1"
        style={{ minHeight: stageMin }}
        onPanStart={onPanStart}
        onPan={onPan}
        onPanEnd={onPanEnd}
        aria-busy={loading}
      >
        {error ? (
          <NoticeCard
            title="The news didn't arrive"
            hint="The school's feed could not be reached just now."
            action={
              <button
                type="button"
                onClick={() => { void newsQ.refetch(); void eventsQ.refetch(); }}
                className="op-btn mt-4 h-11 px-5 text-[12px]"
              >
                Try again
              </button>
            }
          />
        ) : loading ? (
          <FlowSkeleton />
        ) : n === 0 ? (
          <NoticeCard
            title="No news yet"
            hint="Stories appear here as the school publishes them — achievements, campus life, results and events."
            action={null}
          />
        ) : (
          mounted.map((i) => (
            <CfCard
              key={deck[i].id}
              card={deck[i]}
              index={i}
              n={n}
              pos={pos}
              stageWMV={stageWMV}
              front={i === cur}
              guardRef={guardRef}
              onSnap={goTo}
              onOpenViewer={(index) => setViewer({ card: deck[i], index })}
              onHeight={onHeight}
            />
          ))
        )}
      </motion.div>

      {/* ============ THE DOCK ============ */}
      {current && !error && (
        <div className="cf-dock-wrap relative z-10 px-4 pb-2.5">
          <div className="cf-dock" role="group" aria-label="News carousel controls">
            {n > 1 && (
              <button type="button" className="cf-dock-btn" onClick={() => go(-1)} aria-label="Previous story">
                <ChevronLeft className="h-5 w-5" strokeWidth={2.4} />
              </button>
            )}
            <div className="cf-dock-chip">
              <span className={cn("cf-thumb", `cf-thumb-${currentMat}`)} aria-hidden />
              <div className="cf-dock-meta">
                <p className="cf-dock-title">{current.title}</p>
                <p className="cf-dock-date">{fmtDay(current.date)}</p>
              </div>
            </div>
            {n > 1 && (
              <button type="button" className="cf-dock-btn" onClick={() => go(1)} aria-label="Next story">
                <ChevronRight className="h-5 w-5" strokeWidth={2.4} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* the photograph, alone, full-screen */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {viewer && (
            <CfViewer
              key="cf-photo-viewer"
              photos={viewer.card.images}
              start={viewer.index}
              caption={viewer.card.title}
              onClose={() => setViewer(null)}
            />
          )}
        </AnimatePresence>,
        document.body,
      )}
    </section>
  );
}

/* ================================================================
   THE CARD — one editorial story on the track. Its whole pose
   is a single translateX driven straight from the carousel
   position; neighbours sit square beside it, dimmed by their
   own opacity, never by a filter or a plate.
   ================================================================ */
function CfCard({
  card, index, n, pos, stageWMV, front, guardRef, onSnap, onOpenViewer, onHeight,
}: {
  card: NewsCard; index: number; n: number;
  pos: MotionValue<number>;
  stageWMV: MotionValue<number>;
  front: boolean;
  guardRef: React.RefObject<boolean>;
  onSnap: (i: number) => void; onOpenViewer: (index: number) => void;
  onHeight: (id: string, h: number) => void;
}) {
  const i = index;
  const mat = materialFor(card, i);
  const rootRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLDivElement>(null);

  /* the whole pose, in one string — only this ever animates */
  const transform = useTransform([pos, stageWMV], (latest: number[]) => {
    const [p, w] = latest as [number, number];
    const o = wrap(i - p, n);
    return `translateX(${(o * spacingFor(w)).toFixed(1)}px)`;
  });

  /* the front card is fully inked; neighbours rest at half; beyond
     two positions a card fades out on its own opacity */
  const opacity = useTransform(pos, (p) => {
    const a = Math.abs(wrap(i - p, n));
    if (a < 0.35) return 1;
    if (a <= 2) return 0.45;
    return Math.max(0, 0.45 - (a - 2) * 0.45);
  });

  /* measure the card — its height feeds the stage; re-measured when
     fonts land and on resize */
  useEffect(() => {
    const el = faceRef.current;
    if (!el) return;
    const measure = () => onHeight(card.id, el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const fonts = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
    void fonts?.ready?.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, [card.id, onHeight]);

  const title = card.title.replace(/\s+/g, " ").trim();
  const summary = card.summary.replace(/\s+/g, " ").trim();
  const meter = mat === "ticket" ? seatInfo(`${title} ${summary}`) : null;
  const hero = card.images[0] ?? null;
  const strip = card.images.slice(1, 5);
  const more = card.images.length - 5;
  const CatIcon = CAT_ICON[card.category] ?? Newspaper;

  /* one tap handler for every photograph control on the card */
  const tapPhoto = (e: React.MouseEvent, photoIndex: number) => {
    e.stopPropagation();
    if (guardRef.current) { guardRef.current = false; return; }
    if (!front) { onSnap(i); return; }
    onOpenViewer(photoIndex);
  };

  return (
    <motion.div
      ref={rootRef}
      className="cf-card"
      style={{
        transform,
        opacity,
        position: "absolute",
        inset: 0,
        margin: "auto",
        width: `min(100% - 24px, ${CARD_MAX_W}px)`,
        maxHeight: "100%",
        willChange: front ? "transform" : "auto",
        zIndex: front ? 30 : 20,
        cursor: front ? "grab" : "pointer",
      }}
      role="group"
      aria-roledescription="slide"
      aria-label={`${i + 1} of ${n}: ${title}`}
      aria-hidden={!front}
      onClick={() => {
        if (guardRef.current) { guardRef.current = false; return; }
        if (!front) onSnap(i);
      }}
    >
      {/* ---- the face: the story itself ---- */}
      <div ref={faceRef} className={cn("cf-face", `cf-m-${mat}`)}>
        <div className="cf-row">
          <span className="cf-pill" style={{ gap: 6 }}>
            <CatIcon className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden />
            {card.kind === "event" ? "Event" : card.category}
          </span>
          <span className="cf-date">{fmtDay(card.date)}</span>
        </div>
        <h3 className="cf-title">{title}</h3>

        {/* the lead photograph, flat and square to the card */}
        {hero && (
          <button
            type="button"
            className="mt-3 block w-full overflow-hidden rounded-xl border"
            style={{ borderColor: "var(--op-edge)" }}
            onClick={(e) => tapPhoto(e, 0)}
            tabIndex={front ? 0 : -1}
            aria-hidden={!front}
            aria-label={`Open the lead photograph of ${title}`}
          >
            <CardImg src={hero} alt="" className="h-40 w-full select-none object-cover sm:h-52" />
          </button>
        )}

        <p className="cf-sum">{summary}</p>

        {meter && (
          <div className="cf-meter">
            <span className="cf-meter-label">{meter.label}</span>
            <div className="cf-meter-track">
              <div className="cf-meter-fill" style={{ width: `${Math.round(meter.pct * 100)}%` }} />
            </div>
          </div>
        )}

        {/* the story's other photographs — a flat strip of thumbnails */}
        {strip.length > 0 && (
          <div
            className="mt-3.5 flex items-center gap-2 overflow-x-auto pb-0.5"
            aria-label={`${card.images.length} photographs`}
          >
            {strip.map((src, k) => (
              <button
                key={`${src}-${k}`}
                type="button"
                className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border"
                style={{ borderColor: "var(--op-edge)" }}
                onClick={(e) => tapPhoto(e, k + 1)}
                tabIndex={front ? 0 : -1}
                aria-hidden={!front}
                aria-label={`Photograph ${k + 2} of ${card.images.length}`}
              >
                <CardImg src={src} alt="" className="h-full w-full select-none object-cover" />
              </button>
            ))}
            {more > 0 && (
              <button
                type="button"
                className="op-num grid h-14 w-14 shrink-0 place-items-center rounded-lg border text-[12px] font-extrabold"
                style={{ borderColor: "var(--op-edge)", color: "var(--muted-foreground)" }}
                onClick={(e) => tapPhoto(e, 5)}
                tabIndex={front ? 0 : -1}
                aria-hidden={!front}
                aria-label={`${more} more photographs`}
              >
                +{more}
              </button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}

/* a photograph that fades in once it has arrived */
function CardImg({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      decoding="async"
      onLoad={() => setLoaded(true)}
      className={className}
      style={{ opacity: loaded ? 1 : 0, transition: "opacity .35s ease", background: "var(--surface-flat)" }}
    />
  );
}

/* ================================================================
   THE VIEWER — one photograph alone, full-screen. Swipe to move
   between that story's photographs; tap outside or the small
   close control to return.
   ================================================================ */
function CfViewer({
  photos, start, caption, onClose,
}: { photos: string[]; start: number; caption?: string; onClose: () => void }) {
  const reduce = !!useReducedMotion();
  const [cur, setCur] = useState(Math.min(Math.max(start, 0), photos.length - 1));
  const [dir, setDir] = useState(1);
  /* the frame hugs each photograph's own aspect — the print fills the
     width it is given, never letterboxed inside a fixed portrait box */
  const [ratio, setRatio] = useState(1.33);

  const step = (d: number) => {
    const nx = Math.min(Math.max(cur + d, 0), photos.length - 1);
    if (nx !== cur) { setDir(d); setCur(nx); }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <motion.div
      className="fixed inset-0 z-[95] flex flex-col items-center justify-center gap-4"
      style={{ background: "rgba(10, 12, 14, 0.96)" }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.18 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Photograph viewer"
    >
      <motion.div
        className="relative"
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.22}
        onDragEnd={(_, info) => {
          if (info.offset.x < -60 || info.velocity.x < -420) step(1);
          else if (info.offset.x > 60 || info.velocity.x > 420) step(-1);
        }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: `min(94vw, 720px, calc(80dvh * ${ratio.toFixed(4)}))`,
          aspectRatio: String(ratio.toFixed(4)),
          cursor: "grab",
        }}
      >
        <AnimatePresence initial={false}>
          <motion.img
            key={cur}
            src={photos[cur]}
            alt=""
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setRatio((r) => (Math.abs(r - img.naturalWidth / img.naturalHeight) < 0.01 ? r : img.naturalWidth / img.naturalHeight));
              }
            }}
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: dir > 0 ? 64 : -64 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: dir > 0 ? -64 : 64 }}
            transition={reduce ? { duration: 0.12 } : { type: "spring", stiffness: 330, damping: 34 }}
            className="absolute inset-0 h-full w-full select-none rounded-xl bg-[#111219] object-contain"
          />
        </AnimatePresence>
      </motion.div>

      {caption && (
        <p className="max-w-[80vw] px-4 text-center text-[12.5px] font-semibold text-white/70" onClick={(e) => e.stopPropagation()}>
          {caption}
        </p>
      )}

      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        className="absolute right-3 top-[max(0.9rem,env(safe-area-inset-top))] z-10 grid h-11 w-11 place-items-center rounded-full text-white transition-colors hover:bg-white/25"
        style={{ background: "rgba(255, 255, 255, 0.12)" }}
        aria-label="Close photograph"
      >
        <X className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>

      {photos.length > 1 && (
        <div
          className="absolute bottom-[max(0.9rem,env(safe-area-inset-bottom))] left-1/2 flex -translate-x-1/2 gap-1.5"
          aria-label={`Photograph ${cur + 1} of ${photos.length}`}
        >
          {photos.map((_, k) => (
            <span
              key={k}
              className="h-1.5 rounded-full transition-all"
              style={{ width: k === cur ? 16 : 6, background: k === cur ? "rgba(255,255,255,.9)" : "rgba(255,255,255,.28)" }}
            />
          ))}
        </div>
      )}
    </motion.div>
  );
}

/* ================================================================
   THE NOTICE CARD — empty and error states arrive as one centred
   editorial card.
   ================================================================ */
function NoticeCard({ title, hint, action }: { title: string; hint: string; action: React.ReactNode }) {
  return (
    <div
      className="cf-card"
      style={{ position: "absolute", inset: 0, margin: "auto", width: `min(100% - 24px, ${CARD_MAX_W}px)` }}
    >
      <div className="cf-face cf-m-ticket">
        <div className="cf-row">
          <span className="cf-pill">News</span>
        </div>
        <h3 className="cf-title">{title}</h3>
        <p className="cf-sum">{hint}</p>
        {action}
      </div>
    </div>
  );
}

/* ================================================================
   THE SKELETON — one quiet card taking the story's shape.
   ================================================================ */
function FlowSkeleton() {
  return (
    <div
      className="cf-sk absolute inset-0 m-auto flex flex-col gap-3 p-5"
      style={{ width: `min(100% - 24px, ${CARD_MAX_W}px)`, height: "min(100%, 400px)" }}
      aria-hidden
    >
      <div className="cf-sk-bar" style={{ width: 96, height: 11 }} />
      <div className="cf-sk-bar" style={{ width: "68%", height: 20 }} />
      <div className="cf-sk-bar" style={{ width: "45%", height: 11 }} />
      <div className="cf-sk-bar mt-2" style={{ height: 130 }} />
      <div className="cf-sk-bar" style={{ width: "58%", height: 10 }} />
    </div>
  );
}
