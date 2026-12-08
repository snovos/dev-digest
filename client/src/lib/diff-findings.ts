/**
 * Findings on the diff (Smart Diff, Files changed tab): which files carry a
 * finding chip, which rendered lines carry a severity bar and tint, and which
 * line anchors each finding's icon button. Findings cite new-side line numbers
 * only (the grounding gate checks new-side lines), so old-side (deleted) lines
 * never get a marker.
 */
import type { FindingRecord } from "@devdigest/shared";

export type FindingSeverity = FindingRecord["severity"];

/** Lower = more severe. Mirrors the Findings tab sort order. */
const SEVERITY_RANK: Record<FindingSeverity, number> = {
  CRITICAL: 0,
  WARNING: 1,
  SUGGESTION: 2,
};

type MarkerInput = Pick<FindingRecord, "file" | "start_line" | "end_line" | "severity" | "dismissed_at">;
type FindingInput = MarkerInput & Pick<FindingRecord, "id" | "title">;

export interface FindingRange<T extends FindingInput = FindingRecord> {
  start: number;
  end: number;
  severity: FindingSeverity;
  finding: T;
}

export interface FileFindingMarkers<T extends FindingInput = FindingRecord> {
  /** Non-dismissed findings on the file (drives the header chip, even when no line matches). */
  count: number;
  ranges: FindingRange<T>[];
}

/** Markers keyed by file path. */
export type FindingMarkers<T extends FindingInput = FindingRecord> = Map<string, FileFindingMarkers<T>>;

export interface LineMarker {
  severity: FindingSeverity;
}

export interface FindingSummary {
  count: number;
  /** The most severe severity among the counted findings. */
  severity: FindingSeverity;
}

function moreSevere(a: FindingSeverity, b: FindingSeverity): boolean {
  return SEVERITY_RANK[a] < SEVERITY_RANK[b];
}

/** Build per-file markers from findings, skipping dismissed ones. */
export function buildFindingMarkers<T extends FindingInput>(findings: T[]): FindingMarkers<T> {
  const out: FindingMarkers<T> = new Map();
  for (const f of findings) {
    if (f.dismissed_at) continue;
    const entry = out.get(f.file) ?? { count: 0, ranges: [] };
    entry.count += 1;
    entry.ranges.push({
      start: Math.min(f.start_line, f.end_line),
      end: Math.max(f.start_line, f.end_line),
      severity: f.severity,
      finding: f,
    });
    out.set(f.file, entry);
  }
  return out;
}

/**
 * Total count and most severe severity across files (file chip, section count).
 * Findings that match no rendered line are included. Null when there are none.
 */
export function summarizeFindings<T extends FindingInput>(
  entries: (FileFindingMarkers<T> | undefined)[],
): FindingSummary | null {
  let count = 0;
  let severity: FindingSeverity | null = null;
  for (const e of entries) {
    if (!e) continue;
    count += e.ranges.length;
    for (const r of e.ranges) {
      if (severity == null || moreSevere(r.severity, severity)) severity = r.severity;
    }
  }
  return count > 0 && severity ? { count, severity } : null;
}

/**
 * Section count: the number of files with at least one non-dismissed finding,
 * and the most severe severity among them. Null when no file has a finding.
 */
export function summarizeFindingFiles<T extends FindingInput>(
  entries: (FileFindingMarkers<T> | undefined)[],
): FindingSummary | null {
  const withFindings = entries.filter((e): e is FileFindingMarkers<T> => !!e && e.count > 0);
  const summary = summarizeFindings(withFindings);
  return summary ? { count: withFindings.length, severity: summary.severity } : null;
}

/** Index of the first rendered line inside the range, or -1. */
function firstLineOf(r: { start: number; end: number }, newLineNos: (number | undefined)[]): number {
  return newLineNos.findIndex((n) => n != null && n >= r.start && n <= r.end);
}

/**
 * Per-line markers for one file. `newLineNos[i]` is the new-side line number of
 * the i-th rendered line, or undefined for lines with no new side (deleted, hunk).
 * The most severe covering finding sets the marker (bar and tint).
 */
export function lineMarkersFor<T extends FindingInput>(
  markers: FileFindingMarkers<T> | undefined,
  newLineNos: (number | undefined)[],
): (LineMarker | null)[] {
  const out: (LineMarker | null)[] = newLineNos.map(() => null);
  if (!markers || markers.ranges.length === 0) return out;
  newLineNos.forEach((n, i) => {
    if (n == null) return;
    let best: FindingSeverity | null = null;
    for (const r of markers.ranges) {
      if (n < r.start || n > r.end) continue;
      if (best == null || moreSevere(r.severity, best)) best = r.severity;
    }
    if (best) out[i] = { severity: best };
  });
  return out;
}

/**
 * Findings anchored on each rendered line: a finding sits on the first rendered
 * line of its range, most severe first. Findings with no rendered line appear nowhere.
 */
export function lineFindingsFor<T extends FindingInput>(
  markers: FileFindingMarkers<T> | undefined,
  newLineNos: (number | undefined)[],
): T[][] {
  const out: T[][] = newLineNos.map(() => []);
  if (!markers) return out;
  for (const r of markers.ranges) {
    const i = firstLineOf(r, newLineNos);
    if (i >= 0) out[i]!.push(r.finding);
  }
  for (const list of out) list.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  return out;
}
