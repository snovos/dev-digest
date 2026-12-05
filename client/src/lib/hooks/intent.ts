/* hooks/intent.ts — React Query hooks for the PR Intent card. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { PrIntentResponse } from "@devdigest/shared";

export const prIntentKey = (prId: string | null | undefined) => ["pr-intent", prId];

/** The PR's stored intent + `stale` flag. Reading never triggers detection. */
export function usePrIntent(prId: string | null | undefined) {
  return useQuery({
    queryKey: prIntentKey(prId),
    queryFn: () => api.get<PrIntentResponse>(`/pulls/${prId}/intent`),
    enabled: !!prId,
  });
}

/** Detect (or re-detect) now — one model call on the server. */
export function useDetectIntent(prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PrIntentResponse>(`/pulls/${prId}/intent/detect`),
    onSuccess: (data) => qc.setQueryData(prIntentKey(prId), data),
  });
}

/** Mark the PR's intent stale so the Intent card refetches (e.g. after a review run). */
export function useInvalidatePrIntent(prId: string | null | undefined) {
  const qc = useQueryClient();
  return () => {
    if (prId) void qc.invalidateQueries({ queryKey: prIntentKey(prId) });
  };
}
