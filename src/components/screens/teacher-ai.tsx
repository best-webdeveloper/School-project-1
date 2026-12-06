"use client";

import { AiChat, type AiChatConfig } from "@/components/ai/ai-chat";

/* ============================================================
   MENTOR — the Teacher AI. A full-screen conversation scoped
   to THIS teacher's world: their classes, their subjects,
   their marks, their homeroom. It can act — enter marks,
   publish results, take the register, message students —
   and nothing beyond their own classrooms.
   ============================================================ */

const CONFIG: AiChatConfig = {
  endpoint: "/api/teacher-ai/chat",
  uploadEndpoint: "/api/teacher-ai/upload",
  aiName: "MENTOR",
  aiTag: "Teacher AI",
  accent: "emerald",
  placeholder: "Ask about your classes, marks, attendance…",
  hint: "Upload a marks sheet or ask anything about your classes.",
  suggestions: [
    "What are my classes today?",
    "Which marks are still missing?",
    "Summarize my homeroom's attendance",
  ],
  footNote: "MENTOR acts only inside your own classrooms · every action is audited",
};

export function TeacherAi() {
  return <AiChat config={CONFIG} />;
}
