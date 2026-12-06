"use client";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { Transition, Variants } from "framer-motion";
import {
  Check, ChevronLeft, ChevronRight, Images, Loader2, Plus, RotateCcw, Sparkles, X,
} from "lucide-react";
import { api, getClientSessionToken } from "@/lib/store";
import { CrestMark, EmptyState, ErrorState } from "@/components/school/atoms";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ==================================================================
   GALLERY — HOUSE STYLE v5 · a clean school photo gallery.
   Flat background, a typographic header, and a responsive grid of
   album cards: cover photograph (object-cover), a hairline caption
   bar with title, date and photo count, "+N" on the cover. Tapping
   the cover photograph pops it full-screen from its exact position
   (shared-element morph); tapping the caption opens the collection.
   The collection viewer is the same idea: a 2/3/4 column grid of
   flat photo cards. The lightbox is a plain dark backdrop with a
   centred image, caption, prev/next and keyboard navigation.

   The composer (photos first, details after) is unchanged for
   directors/admins and teachers granted canPostGallery.
   ================================================================== */

type Album = {
  id: string;
  title: string;
  description: string;
  category: string;
  coverPhoto: string;
  photos: string[];
  featured: boolean;
  eventDate: string | null;
};

type GalleryPayload = { albums: Album[]; categories: string[] };

type BootUser = { role: string; teacher?: { canPostGallery?: boolean } | null };

type LightboxState = { album: Album; index: number; origin: string; dir: 1 | -1 };

type Draft = {
  key: string;
  file: File;
  preview: string;
  status: "uploading" | "done" | "error";
  url: string | null;
  message: string | null;
};

const fmtShot = (v: string | null) =>
  v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" }) : "";

const photoAlt = (a: Album, i: number) => `${a.title} — photograph ${i + 1} of ${a.photos.length}, Comboni School gallery`;
const photoCount = (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`;
/** the shared-element id — one per physical photograph in the grid */
const photoLayoutId = (a: Album, i: number) => `ph-${a.id}-${i}`;

/** the shared pop — one spring for every layoutId morph */
const SHARED_SPRING: Transition = { type: "spring", stiffness: 380, damping: 36, mass: 0.9 };

/** each photograph's own aspect ratio, remembered across pops */
const aspectCache = new Map<string, number>();

export function GalleryScreen() {
  const [selected, setSelected] = useState<Album | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const navLightbox = (dir: 1 | -1) =>
    setLightbox((l) =>
      l ? { ...l, dir, index: (l.index + dir + l.album.photos.length) % l.album.photos.length } : l);

  const { data, isLoading, error, refetch } = useQuery<GalleryPayload>({
    queryKey: ["gallery"],
    queryFn: () => api("/api/gallery"),
  });

  /* who may publish — the admin trio always, plus teachers granted the flag */
  const { data: boot } = useQuery<{ user: BootUser }>({
    queryKey: ["bootstrap"],
    queryFn: () => api<{ user: BootUser }>("/api/bootstrap"),
    staleTime: 30_000,
  });
  const user = boot?.user;
  const canCompose =
    !!user &&
    (user.role === "ACADEMIC_ADMIN" || user.role === "SUPER_ADMIN" || user.role === "DIRECTOR" || !!user.teacher?.canPostGallery);

  /* lightbox keys: ← → navigate, Esc closes; lock body scroll while popped */
  useEffect(() => {
    if (!lightbox) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
      else if (e.key === "ArrowRight") navLightbox(1);
      else if (e.key === "ArrowLeft") navLightbox(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [lightbox]);

  /** pop a photograph in place — origin is frozen so the close morph returns to the tapped card */
  const openPhoto = (album: Album, index: number) =>
    setLightbox({ album, index, origin: photoLayoutId(album, index), dir: 1 });

  if (isLoading) return <GallerySkeleton />;

  if (error) {
    return (
      <div className="op-acc-rose mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <ErrorState message={error instanceof Error ? error.message : "The gallery could not be loaded."} onRetry={refetch} />
      </div>
    );
  }

  const albums = data?.albums ?? [];
  const totalPhotos = albums.reduce((n, a) => n + a.photos.length, 0);

  if (albums.length === 0) {
    return (
      <div className="op-acc-rose mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <header className="op-rise flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <CrestMark size={40} />
            <div className="min-w-0">
              <p className="op-rail-sub">Gallery</p>
              <h1 className="font-bricolage mt-1 truncate text-[clamp(1.35rem,6.4vw,2.05rem)] font-extrabold leading-[1.05] text-foreground">
                The Gallery
              </h1>
            </div>
          </div>
          {canCompose ? <ComposerGem onClick={() => setComposerOpen(true)} /> : null}
        </header>
        <div className="op-rise op-rise-2 mt-8">
          <EmptyState icon={Images} title="No albums yet" hint="School life photographs land here." />
        </div>
        <AlbumComposer open={composerOpen} onOpenChange={setComposerOpen} />
      </div>
    );
  }

  return (
    <div className="op-acc-rose w-full min-h-[calc(100dvh-3.5rem)] bg-background">
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">
        <GalleryHeader
          albumCount={albums.length}
          totalPhotos={totalPhotos}
          action={canCompose ? <ComposerGem onClick={() => setComposerOpen(true)} /> : null}
        />

        {/* the wall rail — one hairline, the count as data */}
        <div className="op-rise op-rise-2 mb-4 mt-8 flex items-center gap-3">
          <p className="op-rail-sub">Collections</p>
          <span aria-hidden className="op-divider h-px flex-1" />
          <span className="op-num text-[11px] font-semibold text-muted-foreground">
            {albums.length} {albums.length === 1 ? "collection" : "collections"}
          </span>
        </div>

        {/* the wall — a responsive grid of flat album cards */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
          {albums.map((a, i) => (
            <AlbumCard
              key={a.id}
              album={a}
              index={i}
              onOpenAlbum={() => setSelected(a)}
              onPopPhoto={(idx) => openPhoto(a, idx)}
            />
          ))}
        </div>
      </div>

      {/* the album viewer — the whole screen given over to one collection:
          its photographs morph in from their wall positions (shared element
          + stagger) and fill a clean grid */}
      <Dialog open={!!selected} onOpenChange={(o) => { if (!o) setSelected(null); }}>
        <DialogContent
          showCloseButton={false}
          className="fixed inset-0 top-0 left-0 z-50 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-background p-0"
          onEscapeKeyDown={(e) => { if (lightbox) e.preventDefault(); }}
          onPointerDownOutside={(e) => { if (lightbox) e.preventDefault(); }}
          onFocusOutside={(e) => { if (lightbox) e.preventDefault(); }}
        >
          {selected && <AlbumViewer album={selected} onClose={() => setSelected(null)} onOpenPhoto={(index) => openPhoto(selected, index)} />}
        </DialogContent>
      </Dialog>

      {/* the album composer — photos first, details after */}
      <AlbumComposer open={composerOpen} onOpenChange={setComposerOpen} />

      {/* the in-place lightbox — the photograph itself grows from its card.
          Portaled to body: the screen <main> keeps a stacking context (screen-enter
          fill-mode) that would otherwise trap z-[70] under the sheet portal. */}
      {lightbox && typeof document !== "undefined" &&
        createPortal(
          <PhotoLightbox
            album={lightbox.album}
            index={lightbox.index}
            origin={lightbox.origin}
            dir={lightbox.dir}
            onClose={() => setLightbox(null)}
            onNav={navLightbox}
          />,
          document.body,
        )}
    </div>
  );
}

/* ================================================================
   THE HEADER — crest, title, one quiet data line, the publish
   action. Typography only: no plate, no ornament.
   ================================================================ */

function GalleryHeader({
  albumCount, totalPhotos, action,
}: { albumCount: number; totalPhotos: number; action?: ReactNode }) {
  return (
    <header className="op-rise flex items-center justify-between gap-4 pt-1">
      <div className="flex min-w-0 items-center gap-3.5">
        <CrestMark size={40} />
        <div className="min-w-0">
          <p className="op-rail-sub">Gallery · Comboni School</p>
          <h1 className="font-bricolage mt-1 truncate text-[clamp(1.35rem,6.4vw,2.05rem)] font-extrabold leading-[1.05] text-foreground">
            The Gallery
          </h1>
          {albumCount > 0 && (
            <p className="op-num mt-1 text-[11px] font-bold text-muted-foreground">
              {totalPhotos.toLocaleString()} moments · {albumCount} {albumCount === 1 ? "collection" : "collections"}
            </p>
          )}
        </div>
      </div>
      {action}
    </header>
  );
}

/* ---------------- composer entry (publishers only) ---------------- */

function ComposerGem({ onClick }: { onClick: () => void }) {
  const reduce = !!useReducedMotion();
  return (
    <motion.button
      onClick={onClick}
      whileTap={reduce ? undefined : { scale: 0.9 }}
      className="op-gem"
      aria-label="Create a new album"
    >
      <Plus className="h-5 w-5" strokeWidth={2.25} />
    </motion.button>
  );
}

/* ================================================================
   THE ALBUM CARD — the wall's atom. A flat op-card: the cover
   photograph (object-cover, 4:3) with a "+N" badge for the rest,
   and a hairline caption bar beneath it — title, date or category,
   and the photo count as data. Tapping the photograph pops it
   full-screen; tapping the caption opens the collection.
   ================================================================ */

function AlbumCard({ album, index, onOpenAlbum, onPopPhoto }: {
  album: Album; index: number; onOpenAlbum: () => void; onPopPhoto: (idx: number) => void;
}) {
  const reduce = !!useReducedMotion();
  const count = album.photos.length;
  const date = album.eventDate ? fmtShot(album.eventDate) : "";
  const cover = album.photos[0] ?? album.coverPhoto;
  const tileDelay = Math.min(index * 0.05, 0.34);

  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: tileDelay, duration: 0.28, ease: "easeOut" }}
      className="op-card overflow-hidden"
      aria-label={`${album.title} — ${photoCount(count)}`}
    >
      {/* the cover photograph — pops full-screen from this exact card */}
      <div className="relative aspect-[4/3] w-full">
        <motion.button
          type="button"
          layoutId={photoLayoutId(album, 0)}
          onClick={count > 0 ? () => onPopPhoto(0) : onOpenAlbum}
          whileTap={reduce ? undefined : { scale: 0.97 }}
          aria-label={count > 0 ? `Open photograph 1 of ${count} — ${album.title}` : `Open collection ${album.title}`}
          className="block h-full w-full p-0"
        >
          <img
            src={cover}
            alt={photoAlt(album, 0)}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="h-full w-full select-none object-cover"
          />
        </motion.button>

        {/* "+N" — the photographs behind the cover, anchored to one corner, always legible */}
        {count > 1 && (
          <span
            className="op-num absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[10.5px] font-bold text-white"
            aria-label={`${count - 1} more photographs inside`}
          >
            +{count - 1}
          </span>
        )}
      </div>

      {/* the caption bar — its own reserved row, opens the collection */}
      <button
        type="button"
        onClick={onOpenAlbum}
        className="block w-full border-t px-3 py-2.5 text-left"
        style={{ borderColor: "var(--op-edge)" }}
        aria-label={`Open collection ${album.title}`}
      >
        <p className="font-bricolage truncate text-[13.5px] font-bold leading-tight text-foreground">
          {album.title}
        </p>
        <p className="mt-1 flex items-center justify-between gap-2">
          <span className="op-num truncate text-[10.5px] font-semibold text-muted-foreground">
            {date || album.category}
          </span>
          <span className="op-num shrink-0 text-[10.5px] font-semibold text-muted-foreground">
            {photoCount(count)}
          </span>
        </p>
      </button>
    </motion.article>
  );
}

/* ================================================================
   THE ALBUM VIEWER — the whole screen given over to one collection.
   A flat header (title, description, date · count, close) over a
   clean 2/3/4-column grid of photo cards; the first photograph
   morphs in from its wall card. Tapping any photograph pops it
   full-screen.
   ================================================================ */

function AlbumViewer({ album, onClose, onOpenPhoto }: {
  album: Album; onClose: () => void; onOpenPhoto: (index: number) => void;
}) {
  const reduce = !!useReducedMotion();
  const count = album.photos.length;
  const shot = album.eventDate ? fmtShot(album.eventDate) : "";

  return (
    <>
      <div
        className="relative shrink-0 border-b px-5 pb-4 pt-[max(1.1rem,env(safe-area-inset-top))] pr-16"
        style={{ borderColor: "var(--op-edge)", background: "var(--card)" }}
      >
        <motion.button
          onClick={onClose}
          whileTap={reduce ? undefined : { scale: 0.9 }}
          className="absolute right-4 top-[max(1.1rem,env(safe-area-inset-top))] z-10 grid h-11 w-11 place-items-center rounded-full border bg-card text-foreground"
          style={{ borderColor: "var(--op-edge-strong)" }}
          aria-label="Close collection"
        >
          <X className="h-[18px] w-[18px]" strokeWidth={2} />
        </motion.button>

        <p className="op-rail-sub">From the gallery</p>
        <DialogTitle asChild className="mt-1.5">
          <h2 className="font-bricolage text-[clamp(1.4rem,5.5vw,1.9rem)] font-bold leading-tight text-foreground">
            {album.title}
          </h2>
        </DialogTitle>
        {album.description && (
          <DialogDescription className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">
            {album.description}
          </DialogDescription>
        )}
        <p className="op-num mt-1.5 text-[11px] font-semibold text-muted-foreground">
          {shot ? `${shot} · ` : ""}{photoCount(count)}
        </p>
      </div>

      {/* the spread — a clean responsive grid of flat photo cards */}
      <div className="scroll-slim flex-1 overflow-y-auto overscroll-contain px-4 pb-12 pt-4 sm:px-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {album.photos.map((src, i) => (
            <motion.div
              key={`${src}-${i}`}
              className="relative"
              initial={reduce ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.04, 0.4), duration: 0.25, ease: "easeOut" }}
            >
              <motion.button
                type="button"
                layoutId={photoLayoutId(album, i)}
                onClick={() => onOpenPhoto(i)}
                whileTap={reduce ? undefined : { scale: 0.97 }}
                aria-label={`Open photograph ${i + 1} of ${count} — ${album.title}`}
                className="block aspect-[4/3] w-full overflow-hidden rounded-xl border p-0"
                style={{ borderColor: "var(--op-edge)", boxShadow: "var(--op-e1)" }}
              >
                <img
                  src={src}
                  alt={photoAlt(album, i)}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="h-full w-full select-none object-cover"
                />
              </motion.button>
            </motion.div>
          ))}
        </div>
      </div>
    </>
  );
}

/* ================================================================
   THE LIGHTBOX — a plain dark backdrop, the photograph centred
   (it grows out of the exact card that was tapped and settles to
   its own aspect ratio), a small caption with the position counter,
   prev/next buttons, swipe, and keyboard navigation from the parent.
   ================================================================ */

function PhotoLightbox({
  album, index, origin, dir, onClose, onNav,
}: {
  album: Album;
  index: number;
  origin: string;
  dir: 1 | -1;
  onClose: () => void;
  onNav: (dir: 1 | -1) => void;
}) {
  const reduce = !!useReducedMotion();
  const total = album.photos.length;
  const [ratio, setRatio] = useState<number>(() => aspectCache.get(album.photos[index]) ?? 4 / 3);

  const go = (d: 1 | -1) => {
    if (total > 1) onNav(d);
  };

  const onImgLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth && img.naturalHeight) {
      const r = img.naturalWidth / img.naturalHeight;
      aspectCache.set(album.photos[index], r);
      setRatio(r);
    }
  };

  const photoVariants: Variants = {
    enter: (d: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: d * 52 }),
    center: { opacity: 1, x: 0, transition: { duration: reduce ? 0 : 0.26, ease: "easeOut" } },
    exit: { opacity: 0, transition: { duration: 0.14 } },
  };

  return (
    <motion.div
      className="pointer-events-auto fixed inset-0 z-[70] flex flex-col items-center justify-center px-4"
      style={{ background: "rgba(0,0,0,.85)" }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduce ? 0 : 0.2 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Photograph"
    >
      {/* close */}
      <button
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        className="absolute right-3 top-[max(0.9rem,env(safe-area-inset-top))] flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white transition-colors hover:bg-black/75"
        aria-label="Close photo"
      >
        <X className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>

      {/* the stage — the shared element; it grows out of the tapped card
          and settles to the photograph's own aspect ratio */}
      <motion.div
        layoutId={origin}
        className="relative overflow-hidden rounded-xl"
        style={{
          width: `min(92vw, 880px, calc(76dvh * ${ratio}))`,
          aspectRatio: String(ratio),
          background: "#000",
          boxShadow: "0 18px 44px -18px rgba(0,0,0,.7)",
        }}
        transition={reduce ? { duration: 0 } : SHARED_SPRING}
        onClick={(e) => e.stopPropagation()}
      >
        <AnimatePresence initial={false} custom={dir}>
          <motion.img
            key={`${album.id}-${index}`}
            src={album.photos[index]}
            alt={photoAlt(album, index)}
            custom={dir}
            variants={photoVariants}
            initial="enter"
            animate="center"
            exit="exit"
            onLoad={onImgLoad}
            drag={total > 1 ? "x" : false}
            dragDirectionLock
            dragElastic={0.2}
            dragMomentum={false}
            dragConstraints={{ left: 0, right: 0 }}
            onDragEnd={(_, info) => {
              if (info.offset.x < -72 || info.velocity.x < -480) go(1);
              else if (info.offset.x > 72 || info.velocity.x > 480) go(-1);
            }}
            className="absolute inset-0 h-full w-full touch-pan-y select-none object-cover"
            draggable={false}
            decoding="async"
          />
        </AnimatePresence>

        {/* chevrons flank the photograph, fading in after the pop */}
        {total > 1 && (
          <>
            <motion.button
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: reduce ? 0 : 0.26, duration: reduce ? 0 : 0.2 }}
              onClick={(e) => { e.stopPropagation(); go(-1); }}
              className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white transition-colors hover:bg-black/75"
              aria-label="Previous photo"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={2.25} />
            </motion.button>
            <motion.button
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: reduce ? 0 : 0.26, duration: reduce ? 0 : 0.2 }}
              onClick={(e) => { e.stopPropagation(); go(1); }}
              className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white transition-colors hover:bg-black/75"
              aria-label="Next photo"
            >
              <ChevronRight className="h-5 w-5" strokeWidth={2.25} />
            </motion.button>
          </>
        )}
      </motion.div>

      {/* the caption — album title and position counter, under the photograph */}
      <div className="mt-3 flex max-w-[92vw] items-center justify-center gap-3 px-2 text-center">
        <p className="truncate text-[12.5px] font-semibold text-white/85">{album.title}</p>
        {total > 1 && (
          <span className="op-num shrink-0 text-[11px] font-semibold text-white/55">
            {index + 1} / {total}
          </span>
        )}
      </div>
    </motion.div>
  );
}

/* ---------------- the composer — photos first, details after ---------------- */

async function uploadPhoto(file: File, signal: AbortSignal): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  const token = getClientSessionToken();
  // FormData sets its own Content-Type — never set it manually here
  const res = await fetch("/api/uploads", {
    method: "POST",
    headers: token ? { "x-session-token": token } : undefined,
    body: fd,
    signal,
  });
  if (!res.ok) {
    let message = "The photo could not be uploaded";
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {}
    throw new Error(message);
  }
  const asset = (await res.json()) as { id: string };
  return `/api/files/${asset.id}`;
}

function AlbumComposer({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const reduce = !!useReducedMotion();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<{ key: string; file: File }[]>([]);
  const runningRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const done = drafts.filter((d) => d.status === "done" && d.url);
  const uploadingCount = drafts.filter((d) => d.status === "uploading").length;

  function addFiles(files: FileList | File[]) {
    const fresh: Draft[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) continue;
      const tooBig = file.size > 15 * 1024 * 1024;
      const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      fresh.push({
        key,
        file,
        preview: URL.createObjectURL(file),
        status: tooBig ? "error" : "uploading",
        url: null,
        message: tooBig ? "Too large — 15 MB max" : null,
      });
      if (!tooBig) queueRef.current.push({ key, file });
    }
    if (fresh.length === 0) return;
    setDrafts((ds) => [...ds, ...fresh]);
    if (fresh.some((d) => d.status === "uploading")) void runQueue();
  }

  /** photos go up strictly one at a time, chips flip uploading → done */
  async function runQueue() {
    if (runningRef.current) return;
    runningRef.current = true;
    abortRef.current = new AbortController();
    try {
      while (queueRef.current.length) {
        const job = queueRef.current.shift()!;
        try {
          const url = await uploadPhoto(job.file, abortRef.current.signal);
          setDrafts((ds) => ds.map((d) => (d.key === job.key ? { ...d, status: "done", url } : d)));
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") break;
          const message = e instanceof Error ? e.message : "The photo could not be uploaded";
          setDrafts((ds) => ds.map((d) => (d.key === job.key ? { ...d, status: "error", message } : d)));
        }
      }
    } finally {
      runningRef.current = false;
    }
  }

  function retry(key: string) {
    const draft = drafts.find((d) => d.key === key);
    if (!draft) return;
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, status: "uploading", message: null } : d)));
    queueRef.current.push({ key, file: draft.file });
    void runQueue();
  }

  function removeDraft(key: string) {
    setDrafts((ds) => {
      const target = ds.find((d) => d.key === key);
      if (target) URL.revokeObjectURL(target.preview);
      return ds.filter((d) => d.key !== key);
    });
    queueRef.current = queueRef.current.filter((j) => j.key !== key);
  }

  function resetComposer() {
    abortRef.current?.abort();
    queueRef.current = [];
    setDrafts((ds) => {
      ds.forEach((d) => URL.revokeObjectURL(d.preview));
      return [];
    });
    setTitle("");
    setCaption("");
    setError(null);
    setSubmitting(false);
    setDragOver(false);
  }

  function requestClose(v: boolean) {
    if (!v) resetComposer();
    onOpenChange(v);
  }

  async function publish() {
    if (submitting) return;
    if (done.length === 0) { setError("Add at least one photo first."); return; }
    if (!title.trim()) { setError("Give the album a title."); return; }
    if (uploadingCount > 0) { setError("Still uploading — one moment."); return; }
    setError(null);
    setSubmitting(true);
    try {
      await api("/api/admin/gallery", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          description: caption.trim(),
          coverPhoto: done[0].url,
          photos: done.map((d) => d.url),
        }),
      });
      toast({ title: "Album published", description: `${photoCount(done.length)} added to The Gallery for the whole school.` });
      resetComposer();
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["gallery"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The album could not be published");
    } finally {
      setSubmitting(false);
    }
  }

  const hint = submitting
    ? ""
    : uploadingCount > 0
      ? `${uploadingCount} ${uploadingCount === 1 ? "photo" : "photos"} still uploading`
      : done.length === 0
        ? "Add photos to publish"
        : !title.trim()
          ? "Add a title next"
          : `${photoCount(done.length)} ready`;

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      <DialogContent
        className="op-sheet fixed inset-x-0 bottom-0 top-auto z-50 mx-auto flex max-h-[92dvh] w-full max-w-xl translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden p-0"
      >
        <div className="op-wash relative shrink-0 border-b p-5 pr-14" style={{ borderColor: "var(--op-edge)" }}>
          <p className="op-rail-sub" style={{ color: "var(--acc-deep)" }}>Gallery</p>
          <DialogTitle asChild className="mt-1.5">
            <h2 className="font-bricolage text-[clamp(1.3rem,4.8vw,1.6rem)] font-bold leading-tight text-foreground">New album</h2>
          </DialogTitle>
          <DialogDescription className="mt-1 text-[12.5px] text-muted-foreground">
            Photos first — the details take seconds.
          </DialogDescription>
        </div>

        <div className="scroll-slim flex-1 overflow-y-auto p-4 pb-6 sm:p-5">
          {/* ① the drop zone — first and biggest action */}
          <motion.button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files) addFiles(e.dataTransfer.files); }}
            whileTap={reduce ? undefined : { scale: 0.985 }}
            className="flex min-h-[176px] w-full flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed"
            style={{
              borderColor: dragOver ? "var(--acc)" : "color-mix(in srgb, var(--acc) 45%, transparent)",
              background: dragOver ? "color-mix(in srgb, var(--acc) 16%, transparent)" : "var(--acc-soft)",
              transition: "border-color 160ms ease, background 160ms ease",
            }}
            aria-label="Add photos — opens the photo picker"
          >
            <span className="op-gem op-gem-lg">
              <Images className="h-6 w-6" strokeWidth={1.9} />
            </span>
            <span className="font-bricolage text-[16px] font-bold text-foreground">Add photos</span>
            <span className="text-[11.5px] text-muted-foreground">Tap to choose — up to 15 MB each</span>
          </motion.button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
            aria-hidden
          />

          {/* per-photo progress chips */}
          {drafts.length > 0 && (
            <div className="mt-4 grid grid-cols-4 gap-2">
              {drafts.map((d) => (
                <div
                  key={d.key}
                  className="bg-surface-flat relative aspect-square overflow-hidden rounded-xl border"
                  style={{ borderColor: "var(--op-edge)", boxShadow: "var(--op-e1)" }}
                >
                  <img src={d.preview} alt={d.file.name} className="h-full w-full object-cover" draggable={false} />
                  {d.status === "uploading" && (
                    <div className="absolute inset-0 grid place-items-center bg-black/50">
                      <Loader2 className="h-5 w-5 animate-spin text-white" aria-label="Uploading" />
                    </div>
                  )}
                  {d.status === "done" && (
                    <span className="absolute bottom-1 left-1 grid h-5 w-5 place-items-center rounded-full" style={{ background: "var(--success)", color: "var(--success-foreground)" }}>
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                  {d.status === "error" && (
                    <button
                      type="button"
                      onClick={() => retry(d.key)}
                      className="absolute inset-0 grid place-items-center"
                      style={{ background: "rgba(190,18,60,0.62)" }}
                      aria-label={`Retry uploading ${d.file.name}${d.message ? ` — ${d.message}` : ""}`}
                      title={d.message ?? "Retry"}
                    >
                      <RotateCcw className="h-4 w-4 text-white" strokeWidth={2} />
                    </button>
                  )}
                  {d.status !== "uploading" && (
                    <button
                      type="button"
                      onClick={() => removeDraft(d.key)}
                      className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/55 text-white"
                      aria-label={`Remove ${d.file.name}`}
                    >
                      <X className="h-3 w-3" strokeWidth={2.5} />
                    </button>
                  )}
                </div>
              ))}
              {/* add more */}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="grid aspect-square place-items-center rounded-xl border-2 border-dashed"
                style={{ borderColor: "color-mix(in srgb, var(--acc) 40%, transparent)", color: "var(--acc-deep)" }}
                aria-label="Add more photos"
              >
                <Plus className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>
          )}

          {/* ② details — revealed once the photos exist */}
          {done.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: reduce ? 0 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduce ? 0 : 0.3 }}
              className="mt-5 space-y-4"
            >
              <input
                className="op-input font-bricolage"
                placeholder="Album title — e.g. Sports Day"
                value={title}
                maxLength={80}
                onChange={(e) => setTitle(e.target.value)}
                aria-label="Album title"
              />
              <textarea
                className="op-input resize-none"
                placeholder="Caption (optional)"
                value={caption}
                rows={2}
                maxLength={220}
                onChange={(e) => setCaption(e.target.value)}
                aria-label="Album caption"
              />
            </motion.div>
          )}

          {error && (
            <p role="alert" className="mt-4 text-center text-[12px] font-semibold" style={{ color: "var(--danger)" }}>
              {error}
            </p>
          )}
        </div>

        {/* ③ publish — the one big op */}
        <div
          className="shrink-0 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          style={{ borderColor: "var(--op-edge)" }}
        >
          <button
            type="button"
            onClick={() => void publish()}
            disabled={submitting || done.length === 0 || !title.trim() || uploadingCount > 0}
            className="op-btn h-14 w-full text-[15px]"
            style={submitting || done.length === 0 || !title.trim() || uploadingCount > 0 ? { filter: "saturate(0.4) opacity(0.62)" } : undefined}
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" strokeWidth={1.9} />}
            {submitting ? "Publishing…" : "Publish album"}
          </button>
          {hint && (
            <p className="mt-2 text-center text-[11px]" style={{ color: "var(--muted-foreground)" }}>
              {hint}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- loading skeleton (same shape as the real wall) ---------------- */

function Sk({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div aria-hidden className={cn("animate-pulse rounded-md", className)} style={{ background: "var(--surface-flat)", ...style }} />;
}

function GallerySkeleton() {
  return (
    <div className="op-acc-rose w-full min-h-[calc(100dvh-3.5rem)] bg-background">
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">
        <div className="flex items-center gap-3.5">
          <Sk className="h-12 w-9 shrink-0" style={{ borderRadius: 6 }} />
          <div className="flex-1 space-y-2.5">
            <Sk className="h-2.5 w-44" />
            <Sk className="h-7 w-60 max-w-full" />
            <Sk className="h-2.5 w-40" />
          </div>
        </div>
        <Sk className="mt-8 h-2.5 w-28" />
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="op-card overflow-hidden">
              <Sk className="aspect-[4/3] w-full rounded-none" />
              <div className="space-y-2 p-3">
                <Sk className="h-3 w-2/3" />
                <Sk className="h-2 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
