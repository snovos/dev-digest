/* intent.ts — pure display rules for a PR intent (no React, no I/O). */
// Type-only on purpose: a runtime import pulls `vendor/shared/index.ts` into the webpack
// bundle, and Next can't resolve its `./contracts/*.js` re-exports (see `feature-models.ts`).
import type { IntentSource } from "@devdigest/shared";

/** A source chip on the Intent card. `fallback` replaces Title + Diff structure. */
export type IntentChip = IntentSource | "fallback";

/**
 * Chip order on the card (spec: client/specs/pr-intent.md, Intent card §2).
 * Mirrors the `IntentSource` enum in the vendored contract; `intent.test.ts`
 * fails if the two drift apart.
 */
export const CHIP_ORDER: readonly IntentSource[] = [
  "description",
  "linked_issue",
  "ticket_ref",
  "linked_doc",
  "commits",
  "title",
  "diff_structure",
];

/**
 * Source chips in the documented order. When the intent is a diff-only
 * fallback, a single `fallback` chip replaces the Title and Diff structure chips.
 */
export function orderedSourceChips(sources: IntentSource[], fallback: boolean): IntentChip[] {
  const present = CHIP_ORDER.filter((s) => sources.includes(s));
  if (!fallback) return present;
  return [...present.filter((s) => s !== "title" && s !== "diff_structure"), "fallback"];
}
