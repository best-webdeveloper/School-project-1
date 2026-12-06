"use client";

import { AiChat, type AiChatConfig } from "@/components/ai/ai-chat";

/* ============================================================
   LUMEN — the Director AI. Opens directly into a full-screen
   conversation: upload rosters (PDF/Word/CSV/images), command
   real changes, get credentials back. The chat IS the screen.
   ============================================================ */

const CONFIG: AiChatConfig = {
  endpoint: "/api/director-ai/chat",
  uploadEndpoint: "/api/director-ai/upload",
  aiName: "LUMEN",
  aiTag: "Director AI",
  accent: "gold",
  placeholder: "Command your school…",
  hint: "Attach a roster or ask for anything — LUMEN executes for real.",
  suggestions: [
    "School overview",
    "Import students from a PDF",
    "Who was absent today?",
  ],
  footNote: "LUMEN executes real, audited changes across the school",
};

export function DirectorAi() {
  return <AiChat config={CONFIG} />;
}
