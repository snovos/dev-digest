import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[conventions] Docker not available — skipping integration tests.');
}

/** Conventions against real Postgres: status toggles, deselect all, rejected edits, skill create/update. */
d('conventions', () => {
  let pg: PgFixture;
  let repoId: string;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [repo] = await pg.handle.db.select().from(t.repos).limit(1);
    repoId = repo!.id;
    workspaceId = repo!.workspaceId;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    return buildApp({ config, db: pg.handle.db, overrides: { git: new MockGitClient(), github: new MockGitHubClient() } });
  }

  async function insert(names: string[]) {
    await pg.handle.db.delete(t.conventions);
    return pg.handle.db
      .insert(t.conventions)
      .values(
        names.map((name, i) => ({
          workspaceId,
          repoId,
          name,
          rule: `Rule ${name}`,
          evidencePath: 'src/a.ts',
          evidenceSnippet: `line ${i}`,
          evidenceStartLine: i + 1,
          evidenceEndLine: i + 1,
          commitSha: 'abc',
          confidence: 0.8,
          sampledFiles: 12,
        })),
      )
      .returning();
  }

  it('toggles status freely, refuses edits on rejected ones, and deselects all', async () => {
    const app = await makeApp();
    const [a, b] = await insert(['alpha', 'bravo']);
    expect((await app.inject({ method: 'PATCH', url: `/conventions/${a!.id}`, payload: { status: 'accepted' } })).json().status).toBe('accepted');
    expect((await app.inject({ method: 'PATCH', url: `/conventions/${a!.id}`, payload: { status: 'pending' } })).json().status).toBe('pending');
    await app.inject({ method: 'PATCH', url: `/conventions/${b!.id}`, payload: { status: 'rejected' } });
    const edit = await app.inject({ method: 'PATCH', url: `/conventions/${b!.id}`, payload: { rule: 'new text' } });
    expect(edit.statusCode).toBe(409);

    await app.inject({ method: 'PATCH', url: `/conventions/${a!.id}`, payload: { status: 'accepted', rule: 'Edited rule' } });
    const list = (await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/deselect-all` })).json();
    expect(list.accepted).toBe(0);
    expect(list.conventions.find((c: { id: string }) => c.id === a!.id)).toMatchObject({ status: 'pending', rule: 'Edited rule' });
    expect(list.conventions.find((c: { id: string }) => c.id === b!.id).status).toBe('rejected');
  });

  it('builds the skill only from accepted conventions, then publishes v2 on update', async () => {
    const app = await makeApp();
    const [a, b] = await insert(['alpha', 'bravo']);
    expect((await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions/skill-draft` })).statusCode).toBe(409);

    await app.inject({ method: 'PATCH', url: `/conventions/${a!.id}`, payload: { status: 'accepted' } });
    await app.inject({ method: 'PATCH', url: `/conventions/${b!.id}`, payload: { status: 'rejected' } });
    const draft = (await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions/skill-draft` })).json();
    expect(draft).toMatchObject({ accepted_count: 1, type: 'convention', next_version: 1, existing_skill_id: null });
    expect(draft.body).toContain('## alpha');
    expect(draft.body).not.toContain('## bravo');

    const payload = { name: draft.name, description: draft.description, type: 'convention', enabled: true, body: draft.body };
    const v1 = (await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/skill`, payload })).json();
    expect(v1).toMatchObject({ version: 1, source: 'extracted' });

    const v2 = (
      await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/skill`, payload: { ...payload, body: draft.body + '\nMore.' } })
    ).json();
    expect(v2).toMatchObject({ id: v1.id, version: 2, has_draft: false });
  });

  it('returns 404 for a convention in another workspace', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'PATCH', url: '/conventions/00000000-0000-4000-8000-000000000000', payload: { status: 'accepted' } });
    expect(res.statusCode).toBe(404);
  });
});
