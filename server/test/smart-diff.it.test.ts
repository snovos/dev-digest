/**
 * GET /pulls/:id/smart-diff against real Postgres (Testcontainers). Spec
 * client/specs/smart-diff.md, "API (server)" (AC24, AC25, AC27).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { ReviewRepository } from '../src/modules/reviews/repository/index.js';
import { SmartDiffResponse } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

let repoSeq = 0;
async function setupPr(
  db: PgFixture['handle']['db'],
  workspaceId: string,
  files: { path: string; additions: number; deletions: number }[],
) {
  const name = `smart-diff-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 7,
      title: 'Billing change',
      author: 'marisa.koch',
      branch: 'feat/billing',
      base: 'main',
      headSha: 'a1b2c3d4',
      additions: files.reduce((n, f) => n + f.additions, 0),
      deletions: files.reduce((n, f) => n + f.deletions, 0),
      filesCount: files.length,
      status: 'needs_review',
    })
    .returning();
  for (const f of files) await db.insert(t.prFiles).values({ prId: pr!.id, ...f, patch: null });
  return pr!;
}

d('GET /pulls/:id/smart-diff (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const app = () =>
    buildApp({ config: config(), db: pg.handle.db, overrides: { embedder: new MockEmbedder() } });

  it('returns the files grouped by role with summed lines (AC24)', async () => {
    const pr = await setupPr(pg.handle.db, workspaceId, [
      { path: 'src/billing.ts', additions: 10, deletions: 2 },
      { path: 'src/a.test.ts', additions: 4, deletions: 0 },
      { path: 'README.md', additions: 1, deletions: 1 },
      { path: 'pnpm-lock.yaml', additions: 20, deletions: 3 },
    ]);
    const a = await app();
    const res = await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const body = SmartDiffResponse.parse(res.json());
    expect(body.groups.map((g) => g.role)).toEqual(['core', 'tests', 'docs', 'boilerplate']);
    expect(body.groups[0]!.files).toEqual([
      {
        path: 'src/billing.ts',
        additions: 10,
        deletions: 2,
        pseudocode_summary: null,
        finding_lines: [],
        sensitive: false,
      },
    ]);
    expect(body.split_suggestion).toEqual({ too_big: false, total_lines: 41, proposed_splits: [] });

    const big = await setupPr(pg.handle.db, workspaceId, [{ path: 'src/big.ts', additions: 401, deletions: 0 }]);
    const bigRes = await a.inject({ method: 'GET', url: `/pulls/${big.id}/smart-diff` });
    expect(SmartDiffResponse.parse(bigRes.json()).split_suggestion.too_big).toBe(true);
    await a.close();
  });

  it('marks a CI workflow file sensitive and a source file not (AC27)', async () => {
    const pr = await setupPr(pg.handle.db, workspaceId, [
      { path: '.github/workflows/ci.yml', additions: 3, deletions: 1 },
      { path: 'src/a.ts', additions: 2, deletions: 0 },
    ]);
    const a = await app();
    const res = await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const files = SmartDiffResponse.parse(res.json()).groups.flatMap((g) => g.files);
    expect(Object.fromEntries(files.map((f) => [f.path, f.sensitive]))).toEqual({
      '.github/workflows/ci.yml': true,
      'src/a.ts': false,
    });
    await a.close();
  });

  it('returns 404 for another workspace or an unknown id, 422 for a bad id (AC25)', async () => {
    const [otherWs] = await pg.handle.db.insert(t.workspaces).values({ name: 'other-smart-diff' }).returning();
    const foreign = await setupPr(pg.handle.db, otherWs!.id, [{ path: 'src/x.ts', additions: 1, deletions: 0 }]);
    const a = await app();
    expect((await a.inject({ method: 'GET', url: `/pulls/${foreign.id}/smart-diff` })).statusCode).toBe(404);
    // The port read itself is workspace-scoped, not only the 404 lookup.
    const repo = new ReviewRepository(pg.handle.db);
    expect(await repo.getPrFileStats(workspaceId, foreign.id)).toEqual([]);
    expect(await repo.getPrFileStats(otherWs!.id, foreign.id)).toEqual([{ path: 'src/x.ts', additions: 1, deletions: 0 }]);
    expect(
      (await a.inject({ method: 'GET', url: '/pulls/00000000-0000-4000-8000-000000000000/smart-diff' })).statusCode,
    ).toBe(404);
    expect((await a.inject({ method: 'GET', url: '/pulls/not-a-uuid/smart-diff' })).statusCode).toBe(422);
    await a.close();
  });
});
