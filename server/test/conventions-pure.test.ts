import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { locateSnippet, proveConventions, toConventionName } from '../src/modules/conventions/proof.js';
import { buildConventionSkill, conventionSkillName, fenceLanguage } from '../src/modules/conventions/skill-body.js';
import { ConventionsService } from '../src/modules/conventions/service.js';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import type { Container } from '../src/platform/container.js';

const USERS_TS = [
  "import { db } from '../db';",
  '',
  'export async function getUser(id: string) {',
  '  const user = await db.users.find(id);',
  '  const posts = await db.posts.findMany({ userId: id });',
  '  return { user, posts };',
  '}',
].join('\n');

describe('locateSnippet', () => {
  it('finds a snippet ignoring indentation and returns the file text and 1-based lines', () => {
    const hit = locateSnippet(USERS_TS, 'const user = await db.users.find(id);\nconst posts = await db.posts.findMany({ userId: id });');
    expect(hit).toEqual({
      startLine: 4,
      endLine: 5,
      text: '  const user = await db.users.find(id);\n  const posts = await db.posts.findMany({ userId: id });',
    });
  });

  it('ignores blank lines around the snippet and rejects text that is not in the file', () => {
    expect(locateSnippet(USERS_TS, '\n\nreturn { user, posts };\n')?.startLine).toBe(6);
    expect(locateSnippet(USERS_TS, 'const user = await db.users.findOne(id);')).toBeNull();
    expect(locateSnippet(USERS_TS, '   \n  ')).toBeNull();
  });
});

describe('proveConventions', () => {
  const files = new Map([['src/api/users.ts', USERS_TS]]);

  it('drops candidates whose file was not sampled or whose snippet is missing', () => {
    const { kept, dropped } = proveConventions(
      [
        { name: 'async-await', rule: 'Use async/await', evidence_path: 'src/api/users.ts', snippet: 'const user = await db.users.find(id);', confidence: 0.9 },
        { name: 'other', rule: 'Use x', evidence_path: 'src/not-sampled.ts', snippet: 'const user = await db.users.find(id);', confidence: 0.9 },
        { name: 'made-up', rule: 'Use y', evidence_path: 'src/api/users.ts', snippet: 'promise.then(fn)', confidence: 0.9 },
      ],
      files,
    );
    expect(dropped).toBe(2);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ name: 'async-await', evidenceStartLine: 4, evidenceEndLine: 4, confidence: 0.9 });
  });

  it('keeps one of two identical rules, makes names unique, and nulls out-of-range confidence', () => {
    const base = { evidence_path: 'src/api/users.ts', snippet: 'return { user, posts };' };
    const { kept, dropped } = proveConventions(
      [
        { ...base, name: 'Return Shape', rule: 'Return an object', confidence: 2 },
        { ...base, name: 'return-shape', rule: 'return  an OBJECT', confidence: 0.5 },
        { ...base, name: 'return-shape', rule: 'Something else', confidence: 0.5 },
      ],
      files,
    );
    expect(dropped).toBe(1);
    expect(kept.map((k) => k.name)).toEqual(['return-shape', 'return-shape-2']);
    expect(kept[0]!.confidence).toBeNull();
  });

  it('derives a kebab name from the rule when the model gives none', () => {
    expect(toConventionName('Always use async/await instead of .then() chains')).toBe(
      'always-use-async-await-instead-of-then-chains',
    );
  });
});

describe('buildConventionSkill', () => {
  it('builds the default name, description and body from accepted conventions', () => {
    const out = buildConventionSkill('payments-api', [
      {
        name: 'async-await-then-chains',
        rule: 'Always use async/await instead of .then() chains.',
        evidencePath: 'src/api/users.ts',
        evidenceSnippet: 'const user = await db.users.find(id);',
        evidenceStartLine: 23,
        evidenceEndLine: 31,
      },
    ]);
    expect(out.name).toBe('payments-api-conventions');
    expect(out.description).toBe('1 house convention extracted from payments-api');
    expect(out.body).toContain('# payments-api-conventions');
    expect(out.body).toContain('House conventions for `payments-api`.');
    expect(out.body).toContain('## async-await-then-chains\nAlways use async/await instead of .then() chains.');
    expect(out.body).toContain('Detected in `src/api/users.ts:23-31`:\n```ts\nconst user = await db.users.find(id);\n```');
  });

  it('slugs odd repo names and picks a fence language by extension', () => {
    expect(conventionSkillName('My.Repo_v2')).toBe('my-repo-v2-conventions');
    expect(fenceLanguage('a/b.tsx')).toBe('tsx');
    expect(fenceLanguage('Makefile')).toBe('');
  });
});

describe('ConventionsService.scan (hermetic)', () => {
  let clone: string;
  beforeAll(async () => {
    clone = await mkdtemp(join(tmpdir(), 'conv-'));
    await mkdir(join(clone, 'src/api'), { recursive: true });
    await writeFile(join(clone, 'src/api/users.ts'), USERS_TS);
    await writeFile(join(clone, 'src/api/other.ts'), 'export const x = 1;\n');
  });
  afterAll(async () => {
    await rm(clone, { recursive: true, force: true });
  });

  function setup(samples: string[]) {
    const llm = new MockLLMProvider('openai', {
      structured: {
        conventions: [
          { name: 'async-await', rule: 'Use async/await', evidence_path: 'src/api/users.ts', snippet: 'const user = await db.users.find(id);', confidence: 0.91 },
          { name: 'ghost', rule: 'Ghost rule', evidence_path: 'src/api/users.ts', snippet: 'not in the file', confidence: 0.5 },
        ],
      },
    });
    const saved: unknown[] = [];
    const container = {
      repoIntel: {
        getConventionSamples: async () => samples,
        getIndexState: async () => ({ lastIndexedSha: 'abc123' }),
      },
      llm: async () => llm,
    } as unknown as Container;
    const repo = {
      repo: async () => ({ id: 'r1', name: 'payments-api', clonePath: clone }),
      replaceForRepo: async (_w: string, _r: string, rows: Record<string, unknown>[]) => {
        saved.push(...rows);
        return rows.map((r, i) => ({ ...r, id: `c${i}`, status: 'pending', createdAt: new Date(0) }));
      },
      list: async () => [],
      getById: async () => undefined,
      update: async () => undefined,
      deselectAll: async () => undefined,
    };
    const service = new ConventionsService(container, {
      repo: repo as never,
      resolveModel: async () => ({ provider: 'openai', model: 'test-model' }),
    });
    return { service, llm, saved };
  }

  it('makes exactly one model call with exactly the sampled files, and saves only proven candidates', async () => {
    const { service, llm, saved } = setup(['src/api/users.ts', 'src/api/other.ts']);
    const res = await service.scan('w1', 'r1');

    const calls = llm.calls.filter((c) => c.method === 'completeStructured');
    expect(calls).toHaveLength(1);
    const prompt = JSON.stringify((calls[0]!.req as { messages: unknown }).messages);
    expect(prompt).toContain('### src/api/users.ts');
    expect(prompt).toContain('### src/api/other.ts');
    expect(prompt).toContain('<untrusted source=\\"file:src/api/users.ts\\">');

    expect(res).toMatchObject({ sampled_files: 2, returned: 2, dropped: 1, saved: 1 });
    expect(saved).toEqual([
      expect.objectContaining({
        name: 'async-await',
        evidenceStartLine: 4,
        evidenceSnippet: '  const user = await db.users.find(id);',
        commitSha: 'abc123',
        sampledFiles: 2,
      }),
    ]);
  });

  it('refuses an unindexed repo without calling the model', async () => {
    const { service, llm } = setup([]);
    await expect(service.scan('w1', 'r1')).rejects.toThrow(/Index the repo first/);
    expect(llm.calls).toHaveLength(0);
  });
});
