import type { Container } from '../../platform/container.js';
import type { UnifiedDiff } from '@devdigest/shared';
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import * as schema from '../../db/schema.js';
import type { ReviewRepository, PullRow } from './repository/index.js';

/**
 * Load the unified diff for a PR. Prefers a real `git diff base...head`; falls
 * back to assembling a synthetic unified diff from the persisted pr_files
 * patches (so the reviewer works even before a clone completes / in tests).
 *
 * The local diff is only trusted when it covers the same files as the PR on
 * GitHub (`pr_files`). The clone's `<base>` ref is not refreshed before a
 * review, so a stale base makes `base...head` include already-merged work
 * (seen: 245 files vs the PR's 70), and findings then land on files the PR
 * page never shows. In that case the persisted GitHub patches win.
 */
export async function loadDiff(
  container: Container,
  repo: ReviewRepository,
  workspaceId: string,
  pull: Pick<PullRow, 'id' | 'base' | 'headSha'>,
  repoRow: Pick<typeof schema.repos.$inferSelect, 'owner' | 'name'>,
): Promise<UnifiedDiff> {
  const prFiles = await repo.getPrFiles(pull.id);
  try {
    const diff = await container.git.diff(
      { owner: repoRow.owner, name: repoRow.name },
      pull.base,
      pull.headSha,
    );
    if (diff.files.length > 0 && localDiffMatchesPr(diff, prFiles)) return diff;
  } catch {
    /* fall through to pr_files reconstruction */
  }
  return diffFromFiles(prFiles);
}

/**
 * True when the local diff's file set equals the PR's file list from GitHub.
 * With no persisted file list there is nothing to compare against, so the
 * local diff is trusted (previous behaviour).
 */
export function localDiffMatchesPr(
  diff: Pick<UnifiedDiff, 'files'>,
  prFiles: { path: string }[],
): boolean {
  if (prFiles.length === 0) return true;
  const expected = new Set(prFiles.map((f) => f.path));
  const actual = new Set(diff.files.map((f) => f.path));
  if (actual.size !== expected.size) return false;
  for (const p of actual) if (!expected.has(p)) return false;
  return true;
}

/** Reconstruct a UnifiedDiff from persisted pr_files patches. */
export async function diffFromPrFiles(repo: ReviewRepository, prId: string): Promise<UnifiedDiff> {
  return diffFromFiles(await repo.getPrFiles(prId));
}

function diffFromFiles(files: { path: string; patch: string | null }[]): UnifiedDiff {
  const parts: string[] = [];
  for (const f of files) {
    if (!f.patch) continue;
    parts.push(`diff --git a/${f.path} b/${f.path}`);
    parts.push(`--- a/${f.path}`);
    parts.push(`+++ b/${f.path}`);
    parts.push(f.patch);
  }
  return parseUnifiedDiff(parts.join('\n'));
}
