"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Feather, Loader2, Sparkles } from "lucide-react";
import { api } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

const NEWS_CATEGORIES = ["ACHIEVEMENT", "FAITH", "SPORT", "ACADEMIC", "COMMUNITY", "ADMISSIONS"];
const EVENT_CATEGORIES = ["FAITH", "ACADEMIC", "SPORT", "CULTURAL", "TRIP", "AWARD"];

/* ============================================================
   NEW STORY — the school newsroom editor
   ============================================================ */
export function NewStoryDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("COMMUNITY");
  const [excerpt, setExcerpt] = useState("");
  const [body, setBody] = useState("");
  const [featured, setFeatured] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (submitting) return;
    if (!title.trim() || !body.trim()) {
      setError("A headline and story body are required.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await api("/api/admin/news", {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), excerpt: excerpt.trim(), body: body.trim(), category, featured }),
      });
      toast({ title: "Story published", description: "The newsroom dispatch is live on the magazine." });
      setTitle(""); setExcerpt(""); setBody(""); setFeatured(false);
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["news"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The story could not be published");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Feather className="h-4 w-4" style={{ color: "var(--gold-600)" }} />
            Write a story
          </DialogTitle>
          <DialogDescription>Published instantly to the school magazine — every reader sees it on refresh.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-1">
          <div className="space-y-1.5">
            <Label htmlFor="story-title">Headline</Label>
            <Input id="story-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Comboni debaters take the regional title" maxLength={120} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger aria-label="Story category"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {NEWS_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{c.charAt(0) + c.slice(1).toLowerCase()}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2.5 pb-1">
              <Switch id="story-featured" checked={featured} onCheckedChange={setFeatured} aria-label="Feature as lead story" />
              <Label htmlFor="story-featured" className="type-caption cursor-pointer">Lead story slot</Label>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="story-excerpt">Standfirst <span className="type-caption" style={{ color: "var(--muted-foreground)" }}>(one-line intro)</span></Label>
            <Input id="story-excerpt" value={excerpt} onChange={(e) => setExcerpt(e.target.value)} placeholder="Optional — first line shown under the headline" maxLength={160} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="story-body">Story</Label>
            <Textarea id="story-body" value={body} onChange={(e) => setBody(e.target.value)} rows={6}
              placeholder="Dateline, then the story. Blank lines separate paragraphs." />
          </div>
          {error && <p className="type-caption" role="alert" style={{ color: "var(--danger)" }}>{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button onClick={submit} disabled={submitting} className="gap-2">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Publish story
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============================================================
   NEW EVENT — the calendar editor
   ============================================================ */
export function NewEventDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("ACADEMIC");
  const [location, setLocation] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (submitting) return;
    if (!title.trim() || !startDate) {
      setError("A title and start date are required.");
      return;
    }
    if (endDate && endDate < startDate) {
      setError("The end date cannot come before the start date.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await api("/api/admin/events", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category,
          location: location.trim() || "School Campus",
          startDate,
          endDate: endDate || undefined,
        }),
      });
      toast({ title: "Event on the calendar", description: "The whole school was notified automatically." });
      setTitle(""); setLocation(""); setDescription(""); setStartDate(""); setEndDate("");
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ["events"] });
      void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The event could not be created");
    } finally {
      setSubmitting(false);
    }
  }

  const dateInput = "h-9 w-full rounded-lg border border-input bg-card px-3 text-sm";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus className="h-4 w-4" style={{ color: "var(--gold-600)" }} />
            New event
          </DialogTitle>
          <DialogDescription>Added to the school calendar and announced to every account instantly.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-1">
          <div className="space-y-1.5">
            <Label htmlFor="event-title">Title</Label>
            <Input id="event-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Parents' General Assembly" maxLength={120} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger aria-label="Event category"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EVENT_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{c.charAt(0) + c.slice(1).toLowerCase()}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="event-location">Location</Label>
              <Input id="event-location" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="School Campus" maxLength={80} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="event-start">Starts</Label>
              <input type="date" id="event-start" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={dateInput} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="event-end" className="flex items-center gap-1">
                Ends <span className="type-caption" style={{ color: "var(--muted-foreground)" }}>(optional)</span>
              </Label>
              <input type="date" id="event-end" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={dateInput} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="event-desc">Description</Label>
            <Textarea id="event-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={4}
              placeholder="What happens, who should come, what to bring." />
          </div>
          {error && <p className="type-caption" role="alert" style={{ color: "var(--danger)" }}>{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button onClick={submit} disabled={submitting} className="gap-2">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarPlus className="h-4 w-4" />}
            Add to calendar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============================================================
   Admin trigger buttons (render only for admins)
   ============================================================ */
export function NewStoryButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 type-body-sm font-semibold animate-micro hover:elev-raised"
        style={{ color: "var(--gold-700)" }}
        aria-label="Write a news story"
      >
        <Feather className="h-4 w-4" strokeWidth={2} />
        New story
      </button>
      <NewStoryDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

export function NewEventButton({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={compact
          ? "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 type-caption font-bold animate-micro hover:elev-raised"
          : "inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 type-body-sm font-semibold animate-micro hover:elev-raised"}
        style={{ color: "var(--gold-700)" }}
        aria-label="Create an event"
      >
        <CalendarPlus className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} strokeWidth={2} />
        New event
      </button>
      <NewEventDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
