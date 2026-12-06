"use client";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, ChevronDown, Feather, ImagePlus, Loader2, Lock, Send, Star, X } from "lucide-react";
import { api, getClientSessionToken, useNav } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/* ==================================================================
   NEWS COMPOSE — the newsroom dispatch, sized for the story deck.
   A headline (≤ 60) and a few short lines (≤ 140) with live
   counters, plus up to five photographs chosen together — they
   ride POST /api/uploads and travel with the story. The first
   photograph is the cover. Category hides behind "More options".
   ================================================================== */

const NEWS_CATEGORIES = ["ACHIEVEMENT", "FAITH", "SPORT", "ACADEMIC", "COMMUNITY", "ADMISSIONS"];
const MAX_PHOTOS = 5;
const MAX_TITLE = 60;
const MAX_BODY = 140;
const catLabel = (c: string) => c.charAt(0) + c.slice(1).toLowerCase();

type Boot = { user: { role: string; teacher?: { canPostNews: boolean } | null } };
type Photo = { id: string; preview: string; url: string | null; uploading: boolean; error: string | null };

/** single-photo upload — FileAsset id → servable URL (same contract as the gallery composer) */
async function uploadPhoto(file: File): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  const token = getClientSessionToken();
  // FormData sets its own Content-Type — never set it manually here
  const res = await fetch("/api/uploads", {
    method: "POST",
    headers: token ? { "x-session-token": token } : undefined,
    body: fd,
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

export function NewsCompose() {
  const reduce = useReducedMotion();
  const nav = useNav();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  /* permission — admin trio always, teachers only when the director
     has granted canPostNews (the drawer gates the entry point, this
     is the belt-and-braces guard) */
  const bootQ = useQuery({
    queryKey: ["bootstrap"],
    queryFn: () => api<Boot>("/api/bootstrap"),
  });
  const user = bootQ.data?.user;
  const canPost =
    !user ||
    user.role === "ACADEMIC_ADMIN" ||
    user.role === "SUPER_ADMIN" ||
    user.role === "DIRECTOR" ||
    user.teacher?.canPostNews === true;

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("COMMUNITY");
  const [featured, setFeatured] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const anyUploading = photos.some((p) => p.uploading);
  const canSend = title.trim().length > 0 && body.trim().length > 0 && !sending && !anyUploading;

  /* multi-select: every chosen photo that fits uploads in place */
  async function onPick(files: FileList | null) {
    if (!files || files.length === 0) return;
    setNote(null);
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      setNote(`Up to ${MAX_PHOTOS} photos travel with one story.`);
      return;
    }
    const list = [...files].filter((f) => f.type.startsWith("image/")).slice(0, room);
    if (list.length === 0) {
      setNote("Those files are not photos.");
      return;
    }
    const tooBig = list.find((f) => f.size > 15 * 1024 * 1024);
    if (tooBig) {
      setNote("Too large — 15 MB max per photo.");
      return;
    }
    const staged: Photo[] = list.map((f, i) => ({
      id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
      preview: URL.createObjectURL(f),
      url: null,
      uploading: true,
      error: null,
    }));
    setPhotos((prev) => [...prev, ...staged].slice(0, MAX_PHOTOS));
    await Promise.all(
      list.map(async (file, i) => {
        const slot = staged[i];
        try {
          const url = await uploadPhoto(file);
          setPhotos((prev) => prev.map((p) => (p.id === slot.id ? { ...p, url, uploading: false } : p)));
        } catch (e) {
          setPhotos((prev) =>
            prev.map((p) =>
              p.id === slot.id
                ? { ...p, uploading: false, error: e instanceof Error ? e.message : "The photo could not be uploaded" }
                : p,
            ),
          );
        }
      }),
    );
    if (fileRef.current) fileRef.current.value = "";
  }

  function removePhoto(id: string) {
    setPhotos((prev) => {
      const p = prev.find((x) => x.id === id);
      if (p?.preview) URL.revokeObjectURL(p.preview);
      return prev.filter((x) => x.id !== id);
    });
  }

  /* any photograph can be promoted to the cover — it simply
     travels to the front of the stack */
  function makeCover(id: string) {
    setPhotos((prev) => {
      const i = prev.findIndex((p) => p.id === id);
      if (i <= 0) return prev;
      const next = [...prev];
      const [chosen] = next.splice(i, 1);
      return [chosen, ...next];
    });
  }

  /* ⌘/Ctrl + Enter sends the dispatch from either field */
  function sendFromKey(e: React.KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void send();
    }
  }

  async function send() {
    if (sending) return;
    if (!title.trim() || !body.trim()) {
      setError("A headline and a few words are needed.");
      return;
    }
    if (anyUploading) {
      setError("A photo is still uploading.");
      return;
    }
    const failed = photos.some((p) => !p.url);
    if (failed) {
      setError("Remove the photo that failed to upload, or try again.");
      return;
    }
    setError(null);
    setSending(true);
    try {
      const urls = photos.map((p) => p.url as string);
      await api("/api/admin/news", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim().slice(0, MAX_TITLE),
          body: body.trim().slice(0, MAX_BODY),
          category,
          featured,
          coverPhoto: urls[0] ?? "",
          photos: urls.slice(1),
        }),
      });
      toast({ title: "Dispatch sent", description: "The story is on the news deck." });
      void queryClient.invalidateQueries({ queryKey: ["news"] });
      void queryClient.invalidateQueries({ queryKey: ["feed-news"] });
      nav.navigate("news");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The story could not be published");
    } finally {
      setSending(false);
    }
  }

  /* ---------- tiny lock state for accounts without the keys ---------- */
  if (user && !canPost) {
    return (
      <div className="op-acc-gold mx-auto w-full max-w-xl px-4 pb-6 pt-7">
        <motion.section
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 26 }}
          className="op-card op-wash flex flex-col items-center gap-3.5 px-6 py-16 text-center"
        >
          <span className="op-gem op-pop">
            <Lock className="h-[18px] w-[18px]" strokeWidth={2.1} />
          </span>
          <div>
            <p className="text-[14px] font-bold">News posting is off for this account</p>
            <p className="mt-1 text-[11.5px] font-semibold text-muted-foreground">
              A director can switch it on from the staff console.
            </p>
          </div>
        </motion.section>
      </div>
    );
  }

  const tLen = title.trim().length;
  const bLen = body.trim().length;

  return (
    <div className="op-acc-gold relative mx-auto w-full max-w-xl px-4 pb-6 pt-7">
      {/* ============ masthead ============ */}
      <motion.header
        initial={reduce ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 340, damping: 26 }}
        className="op-card op-wash op-card-e2 p-4"
      >
        <div className="flex items-center gap-3.5">
          <span className="op-gem">
            <Feather className="h-[18px] w-[18px]" strokeWidth={2.1} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="op-rail-sub">Newsroom</p>
            <h1 className="font-bricolage text-[20px] font-extrabold leading-tight">Compose</h1>
          </div>
        </div>
      </motion.header>

      {/* ============ the composer ============ */}
      <motion.section
        initial={reduce ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.07, type: "spring", stiffness: 340, damping: 28 }}
        className="op-card mt-4 p-4"
      >
        {/* headline — short, with a live counter */}
        <div>
          <div className="mb-1.5 flex items-end justify-between gap-3">
            <label htmlFor="news-headline" className="op-rail-sub block" style={{ fontSize: 9.5 }}>
              Headline
            </label>
            <Counter value={tLen} max={MAX_TITLE} />
          </div>
          <input
            id="news-headline"
            className="op-input text-[14px] font-semibold"
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, MAX_TITLE))}
            onKeyDown={sendFromKey}
            placeholder="e.g. Comboni debaters take the regional title"
            maxLength={MAX_TITLE}
          />
        </div>

        {/* the short story — two or three lines, with a live counter */}
        <div className="mt-3.5">
          <div className="mb-1.5 flex items-end justify-between gap-3">
            <label htmlFor="news-body" className="op-rail-sub block" style={{ fontSize: 9.5 }}>
              Story
            </label>
            <Counter value={bLen} max={MAX_BODY} />
          </div>
          <textarea
            id="news-body"
            className="op-input resize-none text-[13.5px] leading-relaxed"
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, MAX_BODY))}
            onKeyDown={sendFromKey}
            placeholder="A few short lines — the card loves brevity."
            maxLength={MAX_BODY}
          />
        </div>

        {/* up to five photographs, chosen together */}
        <div className="mt-3.5">
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <p className="op-rail-sub" style={{ fontSize: 9.5 }}>
              Photographs · optional
            </p>
            <span className="op-num text-[9.5px] font-bold text-muted-foreground">{photos.length} / {MAX_PHOTOS}</span>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => { void onPick(e.target.files); }}
          />
          <div className="grid grid-cols-3 gap-2.5">
            <AnimatePresence initial={false}>
              {photos.map((p, i) => (
                <motion.div
                  key={p.id}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.18 }}
                  className="op-press relative aspect-square overflow-hidden rounded-xl border"
                  style={{ borderColor: p.error ? "color-mix(in srgb, #f43f5e 45%, transparent)" : "var(--op-edge-strong)" }}
                >
                  {/* plain <img> is intentional: blob previews, no optimizer needed */}
                  <img src={p.preview} alt={i === 0 ? "Cover photograph" : `Photograph ${i + 1}`} className="h-full w-full object-cover" draggable={false} />
                  {i === 0 && (
                    <span className="op-num absolute left-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.1em] text-white" style={{ background: "rgba(20,22,28,.72)" }}>
                      Cover
                    </span>
                  )}
                  {i > 0 && !p.uploading && (
                    <button
                      type="button"
                      onClick={() => makeCover(p.id)}
                      aria-label={`Make photograph ${i + 1} the cover`}
                      className="absolute left-1.5 bottom-1.5 grid h-6 w-6 place-items-center rounded-full text-amber-200 transition-transform active:scale-90"
                      style={{ background: "rgba(20,22,28,.72)" }}
                    >
                      <Star className="h-3.5 w-3.5" strokeWidth={2.4} />
                    </button>
                  )}
                  {p.uploading && (
                    <span className="absolute inset-0 grid place-items-center" style={{ background: "color-mix(in srgb, var(--card) 55%, transparent)" }}>
                      <Loader2 className="h-5 w-5 animate-spin" style={{ color: "var(--acc-deep)" }} />
                    </span>
                  )}
                  {!p.uploading && p.url && (
                    <span className="absolute bottom-1.5 right-1.5 grid h-4 w-4 place-items-center rounded-full" style={{ background: "#10b981" }} aria-label="Uploaded">
                      <Check className="h-2.5 w-2.5 text-white" strokeWidth={3.5} />
                    </span>
                  )}
                  {!p.uploading && p.error && (
                    <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1.5 py-0.5 text-[8.5px] font-bold text-white">{p.error}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => removePhoto(p.id)}
                    aria-label={i === 0 ? "Remove cover photograph" : `Remove photograph ${i + 1}`}
                    className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full text-white transition-transform active:scale-90"
                    style={{ background: "rgba(20,22,28,.72)" }}
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2.6} />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
            {photos.length < MAX_PHOTOS && (
              <motion.button
                initial={reduce ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.05 }}
                whileTap={reduce ? undefined : { scale: 0.96 }}
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed"
                style={{ borderColor: "color-mix(in srgb, var(--acc) 32%, transparent)", background: "var(--acc-soft)" }}
                aria-label={`Attach photographs — ${MAX_PHOTOS - photos.length} more possible`}
              >
                <span className="op-gem-sm">
                  <ImagePlus className="h-4 w-4" strokeWidth={2.2} />
                </span>
                <span className="text-[10.5px] font-bold" style={{ color: "var(--acc-deep)" }}>
                  Add photos
                </span>
              </motion.button>
            )}
          </div>
          {note && (
            <p className="mt-1.5 text-[11px] font-semibold" role="alert" style={{ color: "var(--muted-foreground)" }}>
              {note}
            </p>
          )}
        </div>

        {/* more options — category + gold star, tucked away by default */}
        <div className="mt-3.5 border-t pt-3" style={{ borderColor: "var(--op-edge)" }}>
          <button type="button" onClick={() => setMoreOpen(!moreOpen)} className="op-chip text-[11px]" aria-expanded={moreOpen}>
            More options
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", moreOpen && "rotate-180")} strokeWidth={2.5} />
          </button>
          <AnimatePresence initial={false}>
            {moreOpen && (
              <motion.div
                key="more"
                initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                className="overflow-hidden"
              >
                <div className="pt-3">
                  <p className="op-rail-sub mb-1.5" style={{ fontSize: 9.5 }}>
                    Category
                  </p>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Story category">
                    {NEWS_CATEGORIES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={category === c}
                        onClick={() => setCategory(c)}
                        className={cn("text-[11px]", category === c ? "op-chip op-chip-on" : "op-chip")}
                      >
                        {catLabel(c)}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold leading-tight">Gold star</p>
                      <p className="mt-0.5 text-[10.5px] font-semibold text-muted-foreground">Pin a star beside the card's date</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={featured}
                      aria-label="Feature with a gold star"
                      onClick={() => setFeatured(!featured)}
                      className="relative h-7 w-12 shrink-0 rounded-full transition-colors"
                      style={{
                        background: featured
                          ? "var(--acc-deep)"
                          : "color-mix(in srgb, var(--foreground) 14%, transparent)",
                      }}
                    >
                      <span
                        className="absolute top-0.5 h-6 w-6 rounded-full transition-all"
                        style={{ left: featured ? 22 : 2, background: "var(--card)", boxShadow: "0 1px 2px rgba(30,35,40,.25)" }}
                      />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {error && (
          <p className="mt-3 text-[12px] font-semibold" role="alert" style={{ color: "color-mix(in srgb, #f43f5e 85%, var(--foreground))" }}>
            {error}
          </p>
        )}

        {/* send */}
        <motion.button
          whileTap={reduce ? undefined : { scale: 0.97 }}
          type="button"
          onClick={() => void send()}
          disabled={!canSend}
          className="op-btn mt-4 h-12 w-full text-[15px]"
          style={{ opacity: canSend ? 1 : 0.55, cursor: canSend ? "pointer" : "not-allowed" }}
        >
          {sending ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <Send className="h-[18px] w-[18px]" strokeWidth={2.4} />}
          {sending ? "Sending…" : "Send"}
        </motion.button>
      </motion.section>
    </div>
  );
}

/* the live counter — quiet until the limit nears, then amber, then red */
function Counter({ value, max }: { value: number; max: number }) {
  const tone =
    value >= max ? "var(--danger, #e11d48)"
    : value >= max * 0.8 ? "var(--warning, #b45309)"
    : "var(--muted-foreground)";
  return (
    <span className="op-num text-[9.5px] font-bold tracking-[0.06em]" style={{ color: tone }} aria-live="polite">
      {value} / {max}
    </span>
  );
}
