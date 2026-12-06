"use client";
import { useQuery } from "@tanstack/react-query";
import { api, FALLBACK_YEAR, FALLBACK_TERM } from "@/lib/store";

type Boot = {
  user: unknown;
  year?: { id: string; termLabel: string };
};

/**
 * The current academic year + term, promotion-aware.
 * Shares the bootstrap query so every consumer reads one cached fetch.
 */
export function useSchoolYear(): { yearId: string; termLabel: string; yearLabel: string } {
  const { data } = useQuery<Boot>({
    queryKey: ["bootstrap"],
    queryFn: () => api<Boot>("/api/bootstrap"),
    staleTime: 30_000,
  });
  const yearId = data?.year?.id ?? FALLBACK_YEAR;
  const termLabel = data?.year?.termLabel ?? FALLBACK_TERM;
  return { yearId, termLabel, yearLabel: `${yearId} · ${termLabel}` };
}
