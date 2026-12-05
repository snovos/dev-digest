import type { Finding } from '@devdigest/shared';

/**
 * Scope filter — the gate that runs AFTER citation grounding when the PR has a
 * detected intent.
 *
 * - Findings tagged `scope: "in"` or untagged are kept.
 * - Findings tagged `scope: "out"` are dropped, except exactly ONE serious one
 *   (CRITICAL, or a `security` WARNING), kept with its true severity as the
 *   out-of-scope signal: highest severity, then highest confidence, then first.
 * - Without an intent, scope tags are ignored and nothing is filtered.
 *
 * The score is recomputed by the caller from `kept`.
 */

export interface ScopeFilterResult {
  kept: Finding[];
  dropped: Finding[];
  /** The serious out-of-scope finding that was kept, if any. */
  signal: Finding | null;
}

const SEVERITY_RANK: Record<Finding['severity'], number> = {
  CRITICAL: 3,
  WARNING: 2,
  SUGGESTION: 1,
};

export function isSeriousFinding(f: Finding): boolean {
  return f.severity === 'CRITICAL' || (f.category === 'security' && f.severity === 'WARNING');
}

export function applyScopeFilter(findings: Finding[], hasIntent: boolean): ScopeFilterResult {
  if (!hasIntent) return { kept: [...findings], dropped: [], signal: null };

  let signal: Finding | null = null;
  for (const f of findings) {
    if (f.scope !== 'out' || !isSeriousFinding(f)) continue;
    if (
      !signal ||
      SEVERITY_RANK[f.severity] > SEVERITY_RANK[signal.severity] ||
      (SEVERITY_RANK[f.severity] === SEVERITY_RANK[signal.severity] &&
        f.confidence > signal.confidence)
    ) {
      signal = f;
    }
  }

  const kept: Finding[] = [];
  const dropped: Finding[] = [];
  for (const f of findings) {
    if (f.scope !== 'out' || f === signal) kept.push(f);
    else dropped.push(f);
  }
  return { kept, dropped, signal };
}
