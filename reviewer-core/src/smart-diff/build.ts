import type { SmartDiff, SmartDiffFile, SmartDiffRole } from '@devdigest/shared';
import { ROLE_ORDER, SPLIT_TOO_BIG_LINES } from './constants.js';
import { classifyFileRole, isSensitivePath } from './roles.js';

/** One stored changed file (the caller reads these from `pr_files`). */
export interface SmartDiffFileInput {
  path: string;
  additions: number;
  deletions: number;
}

/**
 * buildSmartDiff — groups a PR's changed files by role, in `ROLE_ORDER`, with
 * empty groups dropped and the input order kept inside each group. Per-file
 * summaries and finding lines are not computed here (`null` / `[]`), and no
 * split is proposed; only the `too_big` flag is set. Every file gets `sensitive`.
 */
export function buildSmartDiff(files: readonly SmartDiffFileInput[]): SmartDiff {
  const byRole = new Map<SmartDiffRole, SmartDiffFile[]>();
  let totalLines = 0;
  for (const f of files) {
    totalLines += f.additions + f.deletions;
    const role = classifyFileRole(f.path);
    const list = byRole.get(role) ?? [];
    list.push({
      path: f.path,
      pseudocode_summary: null,
      additions: f.additions,
      deletions: f.deletions,
      finding_lines: [],
      sensitive: isSensitivePath(f.path),
    });
    byRole.set(role, list);
  }
  return {
    groups: ROLE_ORDER.filter((role) => byRole.has(role)).map((role) => ({ role, files: byRole.get(role)! })),
    split_suggestion: {
      too_big: totalLines > SPLIT_TOO_BIG_LINES,
      total_lines: totalLines,
      proposed_splits: [],
    },
  };
}
