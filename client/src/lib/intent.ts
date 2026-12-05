/* intent.ts — pure display rules for a PR intent (no React, no I/O). */
import { IntentSource } from "@devdigest/shared";

/** A source chip on the Intent card. `fallback` replaces Title + Diff structure. */
export type IntentChip = IntentSource | "fallback";

/**
 * Chip order on the card (spec: client/specs/pr-intent.md, Intent card §2).
 * The contract enum is declared in that order, so the order is derived from it.
 */
const CHIP_ORDER: readonly IntentSource[] = IntentSource.options;

/**
 * Source chips in the documented order. When the intent is a diff-only
 * fallback, a single `fallback` chip replaces the Title and Diff structure chips.
 */
export function orderedSourceChips(sources: IntentSource[], fallback: boolean): IntentChip[] {
  const present = CHIP_ORDER.filter((s) => sources.includes(s));
  if (!fallback) return present;
  return [...present.filter((s) => s !== "title" && s !== "diff_structure"), "fallback"];
}
