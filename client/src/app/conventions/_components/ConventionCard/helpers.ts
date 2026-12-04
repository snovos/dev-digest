/** Confidence bar colour: green ≥ 80%, amber 50–79%, red below 50%. */
export function confidenceColor(ratio: number): string {
  if (ratio >= 0.8) return "var(--ok)";
  if (ratio >= 0.5) return "var(--warn)";
  return "var(--crit)";
}

/** `path:start-end`, or `path:line` for a single line. */
export function evidenceLabel(path: string, start: number, end: number): string {
  return start === end ? `${path}:${start}` : `${path}:${start}-${end}`;
}
