"use client";
import { useState } from "react";
import {
  Bell, CheckCircle2, Loader2, Mail, MapPin, Phone, Users, type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/store";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

/* ============ shared outreach metadata (admin workspace + teacher desk) ============ */

export const CHANNEL_META: Record<string, { icon: LucideIcon; label: string; color: string }> = {
  PHONE: { icon: Phone, label: "Phone call", color: "var(--info)" },
  MEETING: { icon: Users, label: "Meeting", color: "var(--brand-600)" },
  VISIT: { icon: MapPin, label: "Home visit", color: "var(--gold-600)" },
  LETTER: { icon: Mail, label: "Letter", color: "var(--muted-foreground)" },
};

export const OUTREACH_OUTCOME_META: Record<string, { label: string; color: string }> = {
  ACKNOWLEDGED: { label: "Acknowledged", color: "var(--success)" },
  FOLLOW_UP: { label: "Follow-up planned", color: "var(--warning)" },
  NO_CONTACT: { label: "No contact", color: "var(--danger)" },
  RESOLVED: { label: "Resolved", color: "var(--info)" },
};

/* ============ the log-entry dialog (shared) ============ */

export function OutreachDialog({ open, onOpenChange, studentId, guardianName, studentName, onLogged }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  studentId: string;
  guardianName: string;
  studentName?: string;
  onLogged: () => void;
}) {
  const { toast } = useToast();
  const [channel, setChannel] = useState("PHONE");
  const [outcome, setOutcome] = useState("ACKNOWLEDGED");
  const [summary, setSummary] = useState("");
  const [followUp, setFollowUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = summary.trim().length >= 3 && !submitting;

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await api(`/api/admin/students/${studentId}/outreach`, {
        method: "POST",
        body: JSON.stringify({ channel, outcome, summary: summary.trim(), followUp }),
      });
      toast({
        title: "Outreach logged",
        description: `${CHANNEL_META[channel]?.label ?? channel} with ${guardianName}${studentName ? ` (${studentName})` : ""} — recorded & audited.`,
      });
      onLogged();
      onOpenChange(false);
    } catch (e) {
      toast({ title: "Could not log outreach", description: e instanceof Error ? e.message : "Unknown error", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Phone className="h-5 w-5" strokeWidth={2} style={{ color: "var(--gold-600)" }} />
            Log guardian outreach
          </DialogTitle>
          <DialogDescription>
            Record a conversation with {guardianName}. The entry joins the student&apos;s file and the audit trail.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-[13px] font-semibold">Channel</Label>
              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger className="h-10 animate-micro"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(CHANNEL_META).map(([k, v]) => (
                    <SelectItem key={k} value={k}>{v.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[13px] font-semibold">Outcome</Label>
              <Select value={outcome} onValueChange={setOutcome}>
                <SelectTrigger className="h-10 animate-micro"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(OUTREACH_OUTCOME_META).map(([k, v]) => (
                    <SelectItem key={k} value={k}>{v.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="outreach-summary" className="text-[13px] font-semibold">What was discussed?</Label>
            <Textarea
              id="outreach-summary"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="e.g. Discussed the recent absences — the family confirmed a medical appointment…"
              rows={4}
              className="animate-micro focus-visible:ring-[color-mix(in_srgb,var(--brand-600)_35%,transparent)]"
            />
            {summary.length > 0 && summary.trim().length < 3 && (
              <p className="type-caption" style={{ color: "var(--danger)" }}>A little more detail, please — at least 3 characters.</p>
            )}
          </div>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3 cursor-pointer animate-micro" style={{ background: "var(--surface-flat)" }}>
            <span>
              <span className="block text-[13px] font-semibold">Follow-up needed</span>
              <span className="type-caption">Flag this conversation for a promised next step.</span>
            </span>
            <Switch checked={followUp} onCheckedChange={setFollowUp} />
          </label>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="animate-micro" disabled={submitting}>Cancel</Button>
          <Button onClick={submit} disabled={!canSubmit} className="gap-2 animate-micro font-semibold" style={{ background: "var(--brand-600)", color: "#fff" }}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} /> : <CheckCircle2 className="h-4 w-4" strokeWidth={2} />}
            {submitting ? "Saving…" : "Save to the file"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============ one ledger row (shared renderer) ============ */

export function OutreachRow({ entry, timeAgoFn }: {
  entry: {
    id: string; channel: string; summary: string; outcome: string; followUp: boolean; createdAt: string;
    by?: { displayName: string } | null;
    studentName?: string;
  };
  timeAgoFn: (iso: string) => string;
}) {
  const ch = CHANNEL_META[entry.channel] ?? { icon: Phone, label: entry.channel, color: "var(--muted-foreground)" };
  const out = OUTREACH_OUTCOME_META[entry.outcome] ?? { label: entry.outcome, color: "var(--muted-foreground)" };
  return (
    <li className="flex gap-3.5 px-5 py-4 animate-micro hover:bg-[color-mix(in_srgb,var(--brand-600)_4%,transparent)] transition-colors">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: `color-mix(in srgb, ${ch.color} 13%, transparent)` }}>
        <ch.icon className="h-4 w-4" strokeWidth={1.9} style={{ color: ch.color }} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] font-bold">{ch.label}</p>
          {entry.studentName && (
            <span className="text-[11.5px] font-semibold truncate" style={{ color: "var(--muted-foreground)" }}>· {entry.studentName}</span>
          )}
          <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold"
            style={{ background: `color-mix(in srgb, ${out.color} 14%, transparent)`, color: out.color }}>
            {out.label}
          </span>
          {entry.followUp && (
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold"
              style={{ background: "color-mix(in srgb, var(--gold-500) 16%, transparent)", color: "var(--gold-700)" }}>
              <Bell className="h-2.5 w-2.5" strokeWidth={2.4} /> follow-up
            </span>
          )}
        </div>
        <p className="type-body-sm mt-1">{entry.summary}</p>
        <p className="type-caption mt-1.5">
          {entry.by ? `${entry.by.displayName.split(",")[0]} · ` : ""}{timeAgoFn(entry.createdAt)}
        </p>
      </div>
    </li>
  );
}
