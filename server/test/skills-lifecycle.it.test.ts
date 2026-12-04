import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import { SkillsService } from '../src/modules/skills/service.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[skills-lifecycle] Docker not available — skipping integration tests.');
}

/**
 * Skills lifecycle against real Postgres: draft vs published, publish/restore,
 * name uniqueness, link order + enabled filter for review prompts, cascade on
 * delete, and the workspace guard on agent links.
 */
d('skills lifecycle', () => {
  let pg: PgFixture;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    return buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
  }

  const rubric = {
    name: 'pr-quality-rubric',
    description: 'Rubric for PR quality.',
    type: 'rubric' as const,
    body: '# PR Quality\n\nFind real issues only.',
  };

  it('create publishes v1; autosaved drafts do not change what reviews see', async () => {
    const app = await makeApp();
    const created = await app.inject({ method: 'POST', url: '/skills', payload: rubric });
    expect(created.statusCode).toBe(201);
    const skill = created.json();
    expect(skill.version).toBe(1);
    expect(skill.has_draft).toBe(false);

    const draft = await app.inject({
      method: 'PUT',
      url: `/skills/${skill.id}`,
      payload: { body: '# PR Quality\n\nDraft wording.' },
    });
    expect(draft.json()).toMatchObject({ version: 1, has_draft: true });

    const versions = await app.inject({ method: 'GET', url: `/skills/${skill.id}/versions` });
    expect(versions.json()).toHaveLength(1);
    expect(versions.json()[0].body).toBe(rubric.body);
  });

  it('publish writes version 2 with a note; publishing an unchanged draft is a 409', async () => {
    const app = await makeApp();
    const skill = (await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'publish-me' } })).json();
    await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { body: '# Changed\n\nNew rule.' } });

    const pub = await app.inject({
      method: 'POST',
      url: `/skills/${skill.id}/publish`,
      payload: { note: 'Tightened the rule' },
    });
    expect(pub.statusCode).toBe(201);
    expect(pub.json()).toMatchObject({ version: 2, note: 'Tightened the rule' });

    const again = await app.inject({ method: 'POST', url: `/skills/${skill.id}/publish`, payload: {} });
    expect(again.statusCode).toBe(409);
  });

  it('a description-only edit is a draft that can be published as a new version', async () => {
    const app = await makeApp();
    const skill = (await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'describe-me' } })).json();
    const edited = (
      await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { description: 'Sharper description.' } })
    ).json();
    expect(edited.has_draft).toBe(true);
    const pub = await app.inject({ method: 'POST', url: `/skills/${skill.id}/publish`, payload: {} });
    expect(pub.statusCode).toBe(201);
    expect(pub.json()).toMatchObject({ version: 2, description: 'Sharper description.' });
    expect((await app.inject({ method: 'GET', url: `/skills/${skill.id}` })).json().has_draft).toBe(false);
  });

  it('restore publishes the old text as a new current version and keeps history', async () => {
    const app = await makeApp();
    const skill = (await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'restore-me' } })).json();
    await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { body: '# Second\n\nVersion two.' } });
    await app.inject({ method: 'POST', url: `/skills/${skill.id}/publish`, payload: {} });

    const restored = await app.inject({ method: 'POST', url: `/skills/${skill.id}/versions/1/restore` });
    expect(restored.json()).toMatchObject({ version: 3, has_draft: false, body: rubric.body });

    const versions = await app.inject({ method: 'GET', url: `/skills/${skill.id}/versions` });
    expect(versions.json()).toHaveLength(3);
    expect(versions.json()[0]).toMatchObject({ version: 3, note: 'Restored from v1' });
  });

  it('names are unique per workspace, on create, rename and import commit', async () => {
    const app = await makeApp();
    const first = await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'unique-name' } });
    expect(first.statusCode).toBe(201);
    const dup = await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'unique-name' } });
    expect(dup.statusCode).toBe(409);

    const other = (await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'other-name' } })).json();
    const rename = await app.inject({ method: 'PUT', url: `/skills/${other.id}`, payload: { name: 'unique-name' } });
    expect(rename.statusCode).toBe(409);

    const commit = await app.inject({
      method: 'POST',
      url: '/skills/import/commit',
      payload: {
        drafts: [
          { name: 'unique-name', description: 'x', type: 'custom', body: 'x' },
          { name: 'fresh-name', description: 'x', type: 'custom', body: 'x' },
        ],
      },
    });
    expect(commit.json().created.map((s: { name: string }) => s.name)).toEqual(['fresh-name']);
    expect(commit.json().rejected).toEqual([
      { name: 'unique-name', reason: 'A skill with this name already exists.' },
    ]);
  });

  it('review prompts get only enabled, linked skills in link order, with the published body', async () => {
    const app = await makeApp();
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Lifecycle Agent', provider: 'openai', model: 'gpt-4o-mini', system_prompt: 'Review.' },
      })
    ).json();
    const a = (await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'alpha' } })).json();
    const b = (await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'bravo' } })).json();
    const c = (await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'charlie' } })).json();

    // Link b then a (order = link order), c disabled globally.
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [b.id, a.id] } });
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_id: c.id } });
    await app.inject({ method: 'PUT', url: `/skills/${c.id}`, payload: { enabled: false } });

    // A draft edit on `a` must not reach the prompt.
    await app.inject({ method: 'PUT', url: `/skills/${a.id}`, payload: { body: 'UNPUBLISHED' } });

    const blocks = await new SkillsService(app.container).activeBlocksForAgent(agent.id);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toContain('### bravo (v1)');
    expect(blocks[1]).toContain('### alpha (v1)');
    expect(blocks.join('\n')).not.toContain('UNPUBLISHED');
    expect(blocks.join('\n')).not.toContain('charlie');
  });

  it('linking a skill from another workspace is refused', async () => {
    const app = await makeApp();
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Guard Agent', provider: 'openai', model: 'gpt-4o-mini', system_prompt: 'Review.' },
      })
    ).json();
    const [foreign] = await pg.handle.db
      .insert(t.workspaces)
      .values({ name: 'Other workspace' } as typeof t.workspaces.$inferInsert)
      .returning();
    const [foreignSkill] = await pg.handle.db
      .insert(t.skills)
      .values({
        workspaceId: foreign!.id,
        name: 'foreign-skill',
        description: 'x',
        type: 'custom',
        source: 'manual',
        body: 'x',
        version: 1,
      })
      .returning();
    const res = await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/skills`,
      payload: { skill_id: foreignSkill!.id },
    });
    expect(res.statusCode).toBe(404);
  });

  it('stats count runs, findings and decisions from runs whose trace lists the skill', async () => {
    const app = await makeApp();
    const db = pg.handle.db;
    const [ws] = await db.select().from(t.workspaces).limit(1);
    const [pr] = await db.select().from(t.pullRequests).limit(1);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Stats Agent', provider: 'openai', model: 'gpt-4o-mini', system_prompt: 'Review.' },
      })
    ).json();
    const skill = (await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'stats-skill' } })).json();
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_id: skill.id } });

    // Run A used the skill; run B did not. Both belong to the linked agent.
    const runs = await db
      .insert(t.agentRuns)
      .values([
        { workspaceId: ws!.id, agentId: agent.id, prId: pr!.id, status: 'done' },
        { workspaceId: ws!.id, agentId: agent.id, prId: pr!.id, status: 'done' },
      ])
      .returning();
    const [withSkill, withoutSkill] = runs as [typeof runs[number], typeof runs[number]];
    await db.insert(t.runTraces).values([
      { runId: withSkill.id, trace: { prompt_assembly: { skills: '### stats-skill (v1)\n\nbody' } } },
      { runId: withoutSkill.id, trace: { prompt_assembly: { skills: null } } },
    ]);
    const reviews = await db
      .insert(t.reviews)
      .values([
        { workspaceId: ws!.id, prId: pr!.id, agentId: agent.id, runId: withSkill.id, kind: 'review' },
        { workspaceId: ws!.id, prId: pr!.id, agentId: agent.id, runId: withoutSkill.id, kind: 'review' },
      ])
      .returning();
    const base = {
      file: 'a.ts',
      startLine: 1,
      endLine: 2,
      severity: 'WARNING',
      title: 't',
      rationale: 'r',
      confidence: 0.9,
    };
    await db.insert(t.findings).values([
      { ...base, reviewId: reviews[0]!.id, category: 'security', acceptedAt: new Date() },
      { ...base, reviewId: reviews[0]!.id, category: 'security', dismissedAt: new Date() },
      { ...base, reviewId: reviews[1]!.id, category: 'bug' }, // not from a skill run
    ]);

    const res = await app.inject({ method: 'GET', url: `/skills/${skill.id}/stats` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      used_by_agents: [{ id: agent.id, name: 'Stats Agent' }],
      runs_with_skill: 1,
      pull_frequency: 0.5,
      accept_rate: 0.5,
      findings_30d: 2,
      findings_by_category: [{ category: 'security', count: 2 }],
    });
  });

  it('delete removes the skill, its versions and its agent links', async () => {
    const app = await makeApp();
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Delete Agent', provider: 'openai', model: 'gpt-4o-mini', system_prompt: 'Review.' },
      })
    ).json();
    const skill = (await app.inject({ method: 'POST', url: '/skills', payload: { ...rubric, name: 'to-delete' } })).json();
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_id: skill.id } });

    const del = await app.inject({ method: 'DELETE', url: `/skills/${skill.id}` });
    expect(del.statusCode).toBe(200);
    const links = await app.inject({ method: 'GET', url: `/agents/${agent.id}/skills` });
    expect(links.json()).toEqual([]);
    const versions = await app.inject({ method: 'GET', url: `/skills/${skill.id}/versions` });
    expect(versions.statusCode).toBe(404);
  });
});
