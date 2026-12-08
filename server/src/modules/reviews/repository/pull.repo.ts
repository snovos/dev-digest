import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { IntentSource, PrMeta } from '@devdigest/shared';
import type { SmartDiffFileInput } from '@devdigest/reviewer-core';
import { IntentSource as IntentSourceSchema } from '@devdigest/shared';
import type { PullRow } from '../../../db/rows.js';
import type { StoredIntent, StoredIntentInput } from '../intent-service.js';

// ---- PR lookup (workspace-scoped) -----------------------------------------

export async function getPull(
  db: Db,
  workspaceId: string,
  prId: string,
): Promise<PullRow | undefined> {
  const [row] = await db
    .select()
    .from(t.pullRequests)
    .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
  return row;
}

export async function getRepo(
  db: Db,
  repoId: string,
): Promise<typeof t.repos.$inferSelect | undefined> {
  const [row] = await db.select().from(t.repos).where(eq(t.repos.id, repoId));
  return row;
}

export async function getPrFiles(
  db: Db,
  prId: string,
): Promise<(typeof t.prFiles.$inferSelect)[]> {
  return db.select().from(t.prFiles).where(eq(t.prFiles.prId, prId));
}

/**
 * Path + line counts of a PR's stored files, for the smart diff. Scoped to the
 * workspace through the PR row, so a PR id from another workspace returns `[]`.
 */
export async function getPrFileStats(
  db: Db,
  workspaceId: string,
  prId: string,
): Promise<SmartDiffFileInput[]> {
  // Two queries, not a join: the files keep the same (stored) order as `getPrFiles`.
  if (!(await getPull(db, workspaceId, prId))) return [];
  return db
    .select({ path: t.prFiles.path, additions: t.prFiles.additions, deletions: t.prFiles.deletions })
    .from(t.prFiles)
    .where(eq(t.prFiles.prId, prId));
}

/**
 * Upsert the PRs from a GitHub list sync: insert new rows, refresh title/head/
 * status/updatedAt of known ones (unique repo_id+number). Returns the ids of
 * the rows that were freshly inserted (`xmax = 0`), not conflict-updated.
 */
export async function upsertListedPulls(
  db: Db,
  workspaceId: string,
  repoId: string,
  pulls: PrMeta[],
): Promise<{ insertedIds: string[] }> {
  const insertedIds: string[] = [];
  for (const pr of pulls) {
    const updatedAt = pr.updated_at ? new Date(pr.updated_at) : null;
    const [row] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number: pr.number,
        title: pr.title,
        author: pr.author,
        branch: pr.branch,
        base: pr.base,
        headSha: pr.head_sha,
        additions: pr.additions,
        deletions: pr.deletions,
        filesCount: pr.files_count,
        status: pr.status,
        openedAt: pr.opened_at ? new Date(pr.opened_at) : null,
        updatedAt,
      })
      .onConflictDoUpdate({
        target: [t.pullRequests.repoId, t.pullRequests.number],
        set: { title: pr.title, headSha: pr.head_sha, status: pr.status, updatedAt },
      })
      // xmax = 0 only for a freshly inserted row (not a conflict update).
      .returning({ id: t.pullRequests.id, inserted: sql<boolean>`(xmax = 0)` });
    if (row?.inserted) insertedIds.push(row.id);
  }
  return { insertedIds };
}

/**
 * Record the commit a review just ran against, so the PR list can derive
 * `reviewed` vs `needs_review` (head moved since the last review) vs `stale`.
 */
export async function markReviewed(db: Db, prId: string, sha: string): Promise<void> {
  await db
    .update(t.pullRequests)
    .set({ lastReviewedSha: sha })
    .where(eq(t.pullRequests.id, prId));
}

// ---- intent ---------------------------------------------------------------

/** Write (or fully overwrite) the PR's intent row; returns the stored intent. */
export async function upsertIntent(
  db: Db,
  prId: string,
  data: StoredIntentInput,
): Promise<StoredIntent> {
  const values = {
    intent: data.intent,
    inScope: data.in_scope,
    outOfScope: data.out_of_scope,
    headSha: data.headSha,
    sources: data.sources,
    fallback: data.fallback,
    provider: data.provider,
    model: data.model,
    tokensIn: data.tokensIn,
    tokensOut: data.tokensOut,
    detectedAt: data.detectedAt ?? new Date(),
  };
  const [row] = await db
    .insert(t.prIntent)
    .values({ prId, ...values })
    .onConflictDoUpdate({ target: t.prIntent.prId, set: values })
    .returning();
  if (!row) throw new Error(`upsertIntent: no row returned for pr ${prId}`);
  return toStoredIntent(row);
}

export async function getIntent(db: Db, prId: string): Promise<StoredIntent | undefined> {
  const [row] = await db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId));
  return row ? toStoredIntent(row) : undefined;
}

function toStoredIntent(row: typeof t.prIntent.$inferSelect): StoredIntent {
  return {
    intent: row.intent,
    in_scope: row.inScope,
    out_of_scope: row.outOfScope,
    sources: row.sources.filter((s): s is IntentSource => IntentSourceSchema.safeParse(s).success),
    fallback: row.fallback,
    provider: row.provider,
    model: row.model,
    headSha: row.headSha,
    tokensIn: row.tokensIn,
    tokensOut: row.tokensOut,
    detectedAt: row.detectedAt,
  };
}

/** The PR's stored commit messages (empty for a PR only seen in the list sync). */
export async function getPrCommits(db: Db, prId: string): Promise<{ message: string }[]> {
  return db
    .select({ message: t.prCommits.message })
    .from(t.prCommits)
    .where(eq(t.prCommits.prId, prId));
}
