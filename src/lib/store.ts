"use client";
import { create } from "zustand";

export type Module =
  | "home" | "school-hub" | "class-hub" | "manage-hub" | "inbox" | "me-hub" | "feed"
  | "timetable" | "subjects" | "attendance" | "chat" | "notifications"
  | "gallery" | "news" | "events" | "announcements" | "requests" | "settings" | "report-card" | "progress"
  | "admin-dashboard" | "admin-students" | "admin-student" | "admin-teachers" | "admin-teacher"
  | "admin-sections" | "admin-results" | "admin-audit" | "admin-announcements" | "admin-news" | "admin-events"
  | "admin-gallery" | "admin-promotion" | "admin-intake" | "admin-analytics" | "admin-timetable" | "admin-attendance"
  | "teacher-results" | "teacher-attendance" | "teacher-family" | "guardian-child" | "timetables"
  | "teacher-section-results" | "contact" | "news-compose" | "admin-term-progress" | "admin-command" | "teacher-cockpit" | "top50"
  | "teacher-ai" | "teacher-finish";

export type NavParams = Record<string, string | number | undefined>;

type NavState = {
  module: Module;
  params: NavParams;
  navigate: (module: Module, params?: NavParams) => void;
  profileStudentId: string | null;
  setProfileStudentId: (id: string | null) => void;
  reset: () => void;
};

export const useNav = create<NavState>((set) => ({
  module: "home",
  params: {},
  navigate: (module, params = {}) => set({ module, params }),
  profileStudentId: null,
  setProfileStudentId: (id) => set({ profileStudentId: id }),
  reset: () => set({ module: "home", params: {}, profileStudentId: null }),
}));

// ---------- client-side session token (cookie-blocked context fallback) ----------
// When the app runs inside a cross-site iframe, browsers refuse to store/send
// the session cookie. The login response also returns the raw token, which we
// keep in sessionStorage and repeat on every API call via x-session-token.
const TOKEN_KEY = "comboni_session_token";

export function setClientSessionToken(token: string) {
  try { sessionStorage.setItem(TOKEN_KEY, token); } catch {}
}

export function clearClientSessionToken() {
  try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
}

export function getClientSessionToken(): string | null {
  try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
}

// ---------- fetch helper ----------
export async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const token = typeof window !== "undefined" ? getClientSessionToken() : null;
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "x-session-token": token } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {}
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

// ---------- school year (dynamic, promotion-aware) ----------
export const FALLBACK_YEAR = "";
export const FALLBACK_TERM = "";
