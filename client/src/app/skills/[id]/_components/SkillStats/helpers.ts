/** Share as a whole percent, e.g. 0.714 → "71%". */
export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

const PALETTE = ["var(--crit)", "var(--warn)", "var(--accent)", "var(--ok)", "var(--text-muted)"];

/** Stable colour per category position. Categories arrive sorted by count, so colours follow rank. */
export function categoryColor(index: number): string {
  return PALETTE[index % PALETTE.length]!;
}
