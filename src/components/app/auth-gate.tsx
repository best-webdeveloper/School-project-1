"use client";
import { useState } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { LoginScreen } from "@/components/app/login";
import { ComboniApp } from "@/components/app/shell";
import { api, getClientSessionToken, clearClientSessionToken } from "@/lib/store";
import { CrestMark } from "@/components/school/atoms";
import type { SessionUser } from "@/lib/auth";

/* ============================================================
   AUTH GATE — the single entry point of the app.

   The server renders the user it can see from the session
   cookie. When cookies are blocked (the app embedded in a
   cross-site iframe — preview panels), the server sees nobody,
   so the gate bootstraps from the session token kept in
   sessionStorage (sent as x-session-token on every API call).
   Result: entry works in EVERY context.
   ============================================================ */
export function AuthGate({ serverUser }: { serverUser: SessionUser | null }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } })
  );
  return (
    <QueryClientProvider client={client}>
      <GateInner serverUser={serverUser} />
    </QueryClientProvider>
  );
}

function GateInner({ serverUser }: { serverUser: SessionUser | null }) {
  const [user, setUser] = useState<SessionUser | null>(serverUser);

  // Session bootstrap for cookie-less contexts: if a client token exists,
  // ask /api/auth/me for the full profile (the header carries the token).
  // Runs only on the client (enabled guard) — server render stays "pending",
  // which renders the splash, so there is no hydration mismatch.
  const { data: me, isSuccess } = useQuery<{ user: SessionUser | null }>({
    queryKey: ["session-bootstrap"],
    queryFn: async () => {
      const token = getClientSessionToken();
      if (!token) return { user: null };
      try {
        const d = await api<{ user: SessionUser | null }>("/api/auth/me");
        if (!d.user) clearClientSessionToken();
        return d;
      } catch {
        clearClientSessionToken();
        return { user: null };
      }
    },
    enabled: user === null && typeof window !== "undefined",
    staleTime: Infinity,
    retry: false,
  });

  if (user) return <ComboniApp initialUser={user} />;
  if (isSuccess && me?.user) return <ComboniApp initialUser={me.user} />;
  if (isSuccess) return <LoginScreen onAuthenticated={(u) => setUser(u)} />;
  return <BootSplash />;
}

/* ---------- branded boot splash ---------- */
function BootSplash() {
  return (
    <div
      className="relative h-dvh flex flex-col items-center justify-center overflow-hidden bg-background"
      role="status"
      aria-label="Opening Comboni School OS"
    >
      <div className="relative op-rise">
        <CrestMark size={84} />
      </div>
      <p className="type-overline mt-6 tracking-[0.3em]">
        OPENING SCHOOL OS
      </p>
      <div className="mt-4 flex gap-1.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-2 w-2 rounded-full animate-pulse"
            style={{ background: ["#a16207", "#be123c", "#047857"][i], animationDelay: `${i * 0.18}s` }}
          />
        ))}
      </div>
    </div>
  );
}
