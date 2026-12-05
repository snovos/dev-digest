/**
 * IntentService — hermetic (no DB): MockLLMProvider, MockGitHubClient, a stub
 * GitClient (`fetchPullHead` + `readFileAt`) and an in-memory repo. Spec
 * client/specs/pr-intent.md (AC1, AC3–AC6, AC9, AC10, AC15, AC16, AC24, AC25).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { LLMProvider, StructuredResult, UnifiedDiff } from '@devdigest/shared';
import { MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import {
  IntentService,
  type IntentDeps,
  type IntentPull,
  type StoredIntent,
  type StoredIntentInput,
} from '../src/modules/reviews/intent-service.js';
import type { RunLogger } from '../src/platform/run-logger.js';

const WS = 'ws-1';
const CLASSIFICATION = {
  summary: 'Add refunds API',
  in_scope: ['refunds endpoint', 'refunds endpoint'],
  out_of_scope: ['billing'],
};
const DIFF_RAW = [
  'diff --git a/src/refund.ts b/src/refund.ts',
  '--- a/src/refund.ts',
  '+++ b/src/refund.ts',
  '@@ -1,2 +1,3 @@ export function refund()',
  ' const a = 1;',
  '+const DIFF_BODY_ADDED = 2;',
  '-const DIFF_BODY_REMOVED = 3;',
  'diff --git a/specs/refunds.plan.md b/specs/refunds.plan.md',
  '--- /dev/null',
  '+++ b/specs/refunds.plan.md',
  '@@ -0,0 +1,1 @@',
  '+PLAN_DIFF_LINE',
].join('\n');

function pull(over: Partial<IntentPull> = {}): IntentPull {
  return {
    id: 'pr-1',
    workspaceId: WS,
    repoId: 'repo-1',
    number: 7,
    title: 'Refunds',
    branch: 'feat/PAY-123-refunds',
    base: 'main',
    headSha: 'head-1',
    body:
      'SECRET_DESCRIPTION_TEXT adds refunds. Closes #12. See docs/specs/payments.md, ' +
      '../../etc/passwd.md, /etc/x.md and https://example.com/design',
    ...over,
  };
}

function memRepo(pulls: IntentPull[], commits: string[] = ['feat: refunds']) {
  const intents = new Map<string, StoredIntent>();
  return {
    intents,
    async getPull(ws: string, id: string) {
      return pulls.find((p) => p.workspaceId === ws && p.id === id);
    },
    async getRepo() {
      return { owner: 'acme', name: 'payments-api' };
    },
    async upsertListedPulls(): Promise<{ insertedIds: string[] }> {
      return { insertedIds: [] };
    },
    async getPrCommits() {
      return commits.map((message) => ({ message }));
    },
    async getIntent(id: string) {
      return intents.get(id);
    },
    async upsertIntent(id: string, data: StoredIntentInput) {
      const stored = { ...data, detectedAt: data.detectedAt ?? new Date('2026-12-01T00:00:00Z') };
      intents.set(id, stored);
      return stored;
    },
  };
}

function setup(opts: {
  pulls?: IntentPull[];
  llm?: LLMProvider;
  files?: Record<string, string>;
  repo?: ReturnType<typeof memRepo>;
  deps?: Partial<IntentDeps>;
} = {}) {
  const pulls = opts.pulls ?? [pull()];
  const repo = opts.repo ?? memRepo(pulls);
  const llm = opts.llm ?? new MockLLMProvider('openai', { structured: CLASSIFICATION });
  const gh = new MockGitHubClient();
  const getIssue = vi.spyOn(gh, 'getIssue');
  // Files exist only AT the head ref (`readFileAt`), like a doc the PR adds.
  const readFileAt = vi.fn(async (_repo: unknown, _ref: string, path: string) => {
    const content = (opts.files ?? {})[path];
    if (content === undefined) throw new Error('ENOENT');
    return content;
  });
  const fetchPullHead = vi.fn(async () => undefined);
  const llmFor = vi.fn(async () => llm);
  const logs: { obj: unknown; msg?: string }[] = [];
  const log = {
    info: (obj: unknown, msg?: string) => logs.push({ obj, msg }),
    warn: (obj: unknown, msg?: string) => logs.push({ obj, msg }),
    error: (obj: unknown, msg?: string) => logs.push({ obj, msg }),
    debug: () => {},
  };
  const resolveModel = vi.fn(async () => ({ provider: 'openrouter' as const, model: 'cheap/model' }));
  const service = new IntentService({
    repo,
    github: async () => gh,
    git: { fetchPullHead, readFileAt },
    llm: llmFor,
    tokenizer: { count: (s: string) => Math.ceil(s.length / 4) },
    resolveModel,
    loadDiff: async (): Promise<UnifiedDiff> => parseUnifiedDiff(DIFF_RAW),
    log,
    ...opts.deps,
  });
  return { service, repo, llm, llmFor, readFileAt, fetchPullHead, getIssue, logs, resolveModel };
}

function promptOf(llm: MockLLMProvider): string {
  const req = llm.calls.find((c) => c.method === 'completeStructured')!.req as {
    messages: { content: string }[];
  };
  return req.messages.map((m) => m.content).join('\n');
}

function fakeRunLog() {
  const lines: string[] = [];
  return { lines, runLog: { info: (m: string) => lines.push(m) } as unknown as RunLogger };
}

afterEach(() => vi.restoreAllMocks());

describe('IntentService.detect', () => {
  it('makes exactly one call with the review_intent model and stores the result (AC1, AC24)', async () => {
    const { service, llm, llmFor, resolveModel, repo, getIssue } = setup({
      files: { 'docs/specs/payments.md': 'PAYMENTS SPEC', 'specs/refunds.plan.md': 'REFUNDS PLAN' },
    });
    const res = await service.detect(WS, 'pr-1', 'manual');

    const m = llm as MockLLMProvider;
    expect(m.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(1);
    expect(resolveModel).toHaveBeenCalledWith(WS, 'review_intent');
    expect(llmFor).toHaveBeenCalledWith('openrouter');
    expect((m.calls[0]!.req as { model: string }).model).toBe('cheap/model');
    expect(getIssue).toHaveBeenCalledWith(expect.anything(), 12);

    const prompt = promptOf(m);
    for (const s of ['Refunds', 'SECRET_DESCRIPTION_TEXT', 'feat: refunds', 'Issue #12', 'src/refund.ts', '@@ -1,2 +1,3 @@ export function refund()']) {
      expect(prompt).toContain(s);
    }
    expect(prompt).not.toContain('DIFF_BODY_ADDED');
    expect(prompt).not.toContain('DIFF_BODY_REMOVED');
    expect(prompt).not.toContain('PLAN_DIFF_LINE');

    expect(res.stale).toBe(false);
    expect(res.intent).toMatchObject({
      intent: 'Add refunds API',
      in_scope: ['refunds endpoint'],
      out_of_scope: ['billing'],
      provider: 'openrouter',
      model: 'cheap/model',
      head_sha: 'head-1',
      fallback: false,
    });
    expect(res.intent!.sources).toEqual([
      'description',
      'linked_issue',
      'ticket_ref',
      'linked_doc',
      'commits',
      'title',
      'diff_structure',
    ]);
    expect(repo.intents.get('pr-1')?.headSha).toBe('head-1');
  });

  it('sends PAY-123 as ticket text without any tracker call (AC3)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { service, llm } = setup();
    await service.detect(WS, 'pr-1', 'manual');
    expect(promptOf(llm as MockLLMProvider)).toContain('PAY-123');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reads mentioned and changed docs into separate blocks, never unsafe paths (AC4, AC5)', async () => {
    const { service, llm, readFileAt } = setup({
      files: {
        'docs/specs/payments.md': 'PAYMENTS SPEC'.padEnd(6000, 'p'),
        'specs/refunds.plan.md': 'REFUNDS PLAN',
        '../../etc/passwd.md': 'ROOT_SECRET',
        '/etc/x.md': 'ETC_SECRET',
      },
    });
    await service.detect(WS, 'pr-1', 'manual');
    const read = readFileAt.mock.calls.map((c) => c[2]);
    expect(read).toEqual(expect.arrayContaining(['docs/specs/payments.md', 'specs/refunds.plan.md']));
    expect(read).not.toContain('../../etc/passwd.md');
    expect(read).not.toContain('/etc/x.md');
    const prompt = promptOf(llm as MockLLMProvider);
    expect(prompt).toContain('REFUNDS PLAN');
    expect(prompt).toContain('PAYMENTS SPEC');
    expect(prompt).not.toContain('p'.repeat(4001));
    expect(prompt).not.toContain('ROOT_SECRET');
    expect(prompt.match(/<untrusted source="linked-doc-/g)).toHaveLength(2);
  });

  it('fetches the PR head and reads docs at the head SHA, including a doc only the PR adds', async () => {
    // `specs/refunds.plan.md` is added by the PR (`--- /dev/null` in DIFF_RAW):
    // it exists only at head, so a working-tree read would miss it.
    const { service, llm, readFileAt, fetchPullHead } = setup({
      files: { 'specs/refunds.plan.md': 'PLAN ONLY AT HEAD' },
    });
    await service.detect(WS, 'pr-1', 'manual');
    expect(fetchPullHead).toHaveBeenCalledWith({ owner: 'acme', name: 'payments-api' }, 7);
    expect(readFileAt).toHaveBeenCalledWith(
      { owner: 'acme', name: 'payments-api' },
      'head-1',
      'specs/refunds.plan.md',
    );
    expect(readFileAt.mock.calls.every((c) => c[1] === 'head-1')).toBe(true);
    expect(promptOf(llm as MockLLMProvider)).toContain('PLAN ONLY AT HEAD');
  });

  it('still detects when the head fetch fails (best effort)', async () => {
    const { service, fetchPullHead, llm } = setup({ files: { 'specs/refunds.plan.md': 'PLAN' } });
    fetchPullHead.mockRejectedValueOnce(new Error('offline'));
    const res = await service.detect(WS, 'pr-1', 'manual');
    expect(res.intent?.intent).toBe('Add refunds API');
    expect((llm as MockLLMProvider).calls).toHaveLength(1);
  });

  it('passes URL text and never fetches it (AC6)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { service, llm } = setup();
    await service.detect(WS, 'pr-1', 'manual');
    expect(promptOf(llm as MockLLMProvider)).toContain('https://example.com/design');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('logs sizes and sources but no description, doc text or diff line (AC25)', async () => {
    const { service, logs } = setup({ files: { 'docs/specs/payments.md': 'DOC_CONTENT_SECRET' } });
    await service.detect(WS, 'pr-1', 'manual');
    const entry = logs.find((l) => l.msg === 'intent: detected');
    expect(entry).toBeDefined();
    expect(entry!.obj).toMatchObject({
      prId: 'pr-1',
      headSha: 'head-1',
      trigger: 'manual',
      provider: 'openrouter',
      model: 'cheap/model',
      fallback: false,
      docs: [{ path: 'docs/specs/payments.md', chars: 'DOC_CONTENT_SECRET'.length }],
    });
    const obj = entry!.obj as { components: { tokens: number }[]; tokenEstimate: number; descriptionSha: string };
    expect(obj.components.length).toBeGreaterThan(0);
    expect(obj.components.every((c) => typeof c.tokens === 'number')).toBe(true);
    expect(obj.tokenEstimate).toBeGreaterThan(0);
    expect(obj.descriptionSha).toHaveLength(12);
    const serialized = JSON.stringify(logs);
    expect(serialized).not.toContain('SECRET_DESCRIPTION_TEXT');
    expect(serialized).not.toContain('DOC_CONTENT_SECRET');
    expect(serialized).not.toContain('DIFF_BODY_ADDED');
  });

  it('throws NotFound for a PR in another workspace (AC28)', async () => {
    const { service } = setup();
    await expect(service.detect('other-ws', 'pr-1', 'manual')).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.get('other-ws', 'pr-1')).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('IntentService.get', () => {
  it('flags stale when the PR head moved, without detecting (AC12)', async () => {
    const { service, llm, repo } = setup();
    await service.detect(WS, 'pr-1', 'manual');
    const moved = memRepo([pull({ headSha: 'head-2' })]);
    moved.intents.set('pr-1', repo.intents.get('pr-1')!);
    const { service: s2, llm: llm2 } = setup({ repo: moved, pulls: [pull({ headSha: 'head-2' })] });
    const res = await s2.get(WS, 'pr-1');
    expect(res.stale).toBe(true);
    expect((llm2 as MockLLMProvider).calls).toHaveLength(0);
    expect((await service.get(WS, 'pr-1')).stale).toBe(false);
    expect((llm as MockLLMProvider).calls).toHaveLength(1);
  });
});

describe('IntentService.ensureForRun', () => {
  it('reuses a stored intent (even stale) with no model call (AC15)', async () => {
    const repo = memRepo([pull({ headSha: 'head-2' })]);
    repo.intents.set('pr-1', {
      intent: 'stored',
      in_scope: [],
      out_of_scope: [],
      sources: ['title'],
      fallback: true,
      provider: 'openrouter',
      model: 'm',
      headSha: 'head-1',
      tokensIn: 1,
      tokensOut: 1,
      detectedAt: new Date(),
    });
    const { service, llm } = setup({ repo, pulls: [pull({ headSha: 'head-2' })] });
    const { runLog } = fakeRunLog();
    const intent = await service.ensureForRun(WS, pull({ headSha: 'head-2' }), runLog);
    expect(intent).toEqual({ intent: 'stored', in_scope: [], out_of_scope: [] });
    expect((llm as MockLLMProvider).calls).toHaveLength(0);
  });

  it('detects once when none is stored and writes a summary line to the run log', async () => {
    const { service, llm } = setup();
    const { runLog, lines } = fakeRunLog();
    const intent = await service.ensureForRun(WS, pull(), runLog);
    expect(intent?.intent).toBe('Add refunds API');
    expect((llm as MockLLMProvider).calls).toHaveLength(1);
    expect(lines.some((l) => l.startsWith('Intent detected'))).toBe(true);
  });

  it('returns null and logs a fixed "Intent unavailable" line with no raw error text (AC16)', async () => {
    class ProviderError extends Error {
      constructor(message: string) {
        super(message);
        this.name = 'ProviderError';
      }
    }
    const failing = new MockLLMProvider('openai', { structured: CLASSIFICATION });
    vi.spyOn(failing, 'completeStructured').mockRejectedValue(
      new ProviderError('upstream said: MODEL_ECHO SECRET_DESCRIPTION_TEXT'),
    );
    const { service, logs } = setup({ llm: failing });
    const { runLog, lines } = fakeRunLog();
    await expect(service.ensureForRun(WS, pull(), runLog)).resolves.toBeNull();
    expect(lines).toContain('Intent unavailable (ProviderError) — reviewing without scope filtering');
    const all = JSON.stringify({ lines, logs });
    expect(all).not.toContain('MODEL_ECHO');
    expect(all).not.toContain('SECRET_DESCRIPTION_TEXT');
    expect(logs.find((l) => l.msg === 'intent: detection at review start failed')?.obj).toMatchObject({
      err: { name: 'ProviderError' },
    });
  });

  it('awaits an in-flight background detection instead of calling the model again', async () => {
    const { service, llm, repo } = setup();
    const idle = service.detectInBackground(WS, ['pr-1'], 'import');
    const { runLog, lines } = fakeRunLog();
    const intent = await service.ensureForRun(WS, pull(), runLog);
    await idle;
    expect(intent?.intent).toBe('Add refunds API');
    expect((llm as MockLLMProvider).calls.filter((c) => c.method === 'completeStructured')).toHaveLength(1);
    expect(lines.some((l) => l.startsWith('Using stored PR intent'))).toBe(true);
    expect(repo.intents.get('pr-1')?.headSha).toBe('head-1');
  });

  it('manual detect during a background detection reuses its result (one model call)', async () => {
    const { service, llm } = setup();
    const idle = service.detectInBackground(WS, ['pr-1'], 'import');
    const res = await service.detect(WS, 'pr-1', 'manual');
    await idle;
    expect(res.intent?.intent).toBe('Add refunds API');
    expect((llm as MockLLMProvider).calls.filter((c) => c.method === 'completeStructured')).toHaveLength(1);
  });
});

describe('IntentService.detectInBackground', () => {
  function slowLlm() {
    let active = 0;
    let maxActive = 0;
    let calls = 0;
    const llm: LLMProvider = {
      id: 'openrouter',
      async completeStructured<T>(req: { model: string }): Promise<StructuredResult<T>> {
        calls++;
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 15));
        active--;
        return {
          data: CLASSIFICATION as unknown as T,
          model: req.model,
          tokensIn: 1,
          tokensOut: 1,
          costUsd: 0,
          raw: '',
          attempts: 1,
        };
      },
      async listModels() {
        return [];
      },
      async complete() {
        throw new Error('unused');
      },
      async embed() {
        return [];
      },
    };
    return { llm, stats: () => ({ calls, maxActive }) };
  }

  it('runs at most 2 at a time and de-duplicates a PR already queued (AC10)', async () => {
    const pulls = Array.from({ length: 5 }, (_, i) => pull({ id: `pr-${i}` }));
    const { llm, stats } = slowLlm();
    const { service } = setup({ pulls, llm });
    const ids = pulls.map((p) => p.id);
    const idle = service.detectInBackground(WS, ids, 'import');
    void service.detectInBackground(WS, ['pr-0', 'pr-1'], 'import');
    await idle;
    expect(stats().calls).toBe(5);
    expect(stats().maxActive).toBe(2);
  });

  it('swallows and logs errors (AC9)', async () => {
    const failing = new MockLLMProvider('openai', { structured: CLASSIFICATION });
    vi.spyOn(failing, 'completeStructured').mockRejectedValue(new Error('boom MODEL_ECHO'));
    const { service, logs } = setup({ llm: failing });
    await expect(service.detectInBackground(WS, ['pr-1'], 'import')).resolves.toBeUndefined();
    const entry = logs.find((l) => l.msg === 'intent: background detection failed');
    expect(entry?.obj).toMatchObject({ prId: 'pr-1', err: { name: 'Error' } });
    expect(JSON.stringify(logs)).not.toContain('MODEL_ECHO');
  });
});

describe('IntentService.importListedPulls', () => {
  it('upserts the list, queues detection only for new rows and returns the synced count', async () => {
    const pulls = [pull({ id: 'pr-new' }), pull({ id: 'pr-old', number: 8 })];
    const repo = memRepo(pulls);
    const upsert = vi.fn(async () => ({ insertedIds: ['pr-new'] }));
    repo.upsertListedPulls = upsert;
    const { service, llm } = setup({ pulls, repo });
    const listed = [{ number: 7 }, { number: 8 }] as never[];
    const res = await service.importListedPulls(WS, 'repo-1', listed);
    expect(res).toEqual({ synced: 2, insertedIds: ['pr-new'] });
    expect(upsert).toHaveBeenCalledWith(WS, 'repo-1', listed);
    await service.detectInBackground(WS, [], 'import');
    expect((llm as MockLLMProvider).calls).toHaveLength(1);
    expect(repo.intents.has('pr-new')).toBe(true);
    expect(repo.intents.has('pr-old')).toBe(false);
  });
});
