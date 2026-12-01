import { rollupSeverities, type SeverityCounts } from './status.js';

/**
 * Per-PR findings counts by severity, for the PR list's Findings column.
 *
 * Accumulated over EVERY review of the PR (every run, every agent), so the list
 * totals match what the Agent runs card shows across the PR's runs. A PR with no
 * findings is absent from the result; the route defaults reviewed PRs to zeros.
 */
export function countFindingsByPr(findingRows: { prId: string; severity: string }[]): Map<string, SeverityCounts> {
  const severitiesByPr = new Map<string, { severity: string }[]>();
  for (const f of findingRows) {
    const list = severitiesByPr.get(f.prId) ?? [];
    list.push({ severity: f.severity });
    severitiesByPr.set(f.prId, list);
  }
  const out = new Map<string, SeverityCounts>();
  for (const [prId, rows] of severitiesByPr) out.set(prId, rollupSeverities(rows));
  return out;
}
