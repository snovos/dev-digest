import { describe, it, expect } from 'vitest';
import type { LLMProvider, StructuredResult } from '@devdigest/shared';
import { MockLLMProvider, MockGitClient } from '../../server/src/adapters/mocks.js';
import { reviewPullRequest } from '../src/index.js';

/**
 * Engine-level test for reviewPullRequest (the core lifted out of the server's
 * runOneAgent). Uses the server's mock LLM + git so we exercise the real
 * assemble → completeStructured → reduce → grounding pipeline with no DB/SSE.
 */
describe('reviewPullRequest (engine)', () => {
  // One grounded finding (line 11 is in the MockGitClient diff) + one
  // hallucinated finding (line 999) the grounding gate must drop.
  const fixture = {
    verdict: 'request_changes',
    summary: 'secret key committed',
    score: 38,
    findings: [
      {
        id: 'f1',
        severity: 'CRITICAL',
        category: 'security',
        title: 'Hardcoded Stripe secret key',
        file: 'src/config.ts',
        start_line: 11,
        end_line: 11,
        rationale: 'sk_live in diff',
        confidence: 0.98,
        kind: 'finding',
      },
      {
        id: 'f-hallucinated',
        severity: 'WARNING',
        category: 'bug',
        title: 'phantom finding on a line not in the diff',
        file: 'src/config.ts',
        start_line: 999,
        end_line: 999,
        rationale: 'not real',
        confidence: 0.3,
        kind: 'finding',
      },
    ],
  };

  it('single-pass: assembles, grounds, drops the hallucinated finding', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();

    const events: string[] = [];
    const outcome = await reviewPullRequest({
      systemPrompt: 'security reviewer',
      model: 'gpt-4.1',
      diff,
      llm,
      task: 'Review PR #482',
      onEvent: (e) => events.push(e.msg),
    });

    expect(outcome.mode).toBe('single-pass');
    expect(outcome.grounding).toBe('1/2 passed');
    expect(outcome.review.findings).toHaveLength(1);
    expect(outcome.review.findings[0]!.start_line).toBe(11);
    expect(outcome.dropped).toHaveLength(1);
    // Score is derived from the SURVIVING findings, not the model's self-reported
    // 38: one CRITICAL remains after grounding ⇒ 100 − 35 = 65.
    expect(outcome.review.score).toBe(65);
    // progress is surfaced (server bridges this onto SSE; runner logs it)
    expect(events.some((m) => m.includes('Citation grounding'))).toBe(true);
  });

  it('score is deterministic from findings: a clean approve scores 100', async () => {
    // Model "approves" but reports a nonsense low score (the cheap-model bug).
    // The engine must ignore that and score the zero findings as a perfect 100.
    const clean = { verdict: 'approve', summary: 'looks good', score: 10, findings: [] };
    const llm = new MockLLMProvider('openai', { structured: clean });
    const diff = await new MockGitClient().diff();

    const outcome = await reviewPullRequest({
      systemPrompt: 'security reviewer',
      model: 'deepseek/deepseek-v4-flash',
      diff,
      llm,
      task: 'Review PR #5',
    });

    expect(outcome.review.findings).toHaveLength(0);
    expect(outcome.review.score).toBe(100);
  });

  it('checkCancelled throwing aborts before the LLM call', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();
    await expect(
      reviewPullRequest({
        systemPrompt: 's',
        model: 'gpt-4.1',
        diff,
        llm,
        checkCancelled: () => {
          throw new Error('cancelled');
        },
      }),
    ).rejects.toThrow('cancelled');
  });

  it('forwards sessionId to every LLM call (OpenRouter session grouping)', async () => {
    const seen: (string | undefined)[] = [];
    const recorder: LLMProvider = {
      id: 'openrouter',
      async completeStructured<T>(req): Promise<StructuredResult<T>> {
        seen.push(req.sessionId);
        return {
          data: fixture as unknown as T,
          model: req.model,
          tokensIn: 0,
          tokensOut: 0,
          costUsd: 0,
          raw: '',
          attempts: 1,
        };
      },
      async listModels() {
        return [];
      },
      async complete() {
        throw new Error('not used');
      },
      async embed() {
        return [];
      },
    };
    const diff = await new MockGitClient().diff();
    await reviewPullRequest({ systemPrompt: 's', model: 'm', diff, llm: recorder, sessionId: 'sess-abc' });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => s === 'sess-abc')).toBe(true);
  });
});

describe('reviewPullRequest with intent (scope filter after grounding)', () => {
  const intent = { intent: 'Tune config', in_scope: ['config'], out_of_scope: ['security is out of scope'] };
  const base = {
    severity: 'WARNING' as const,
    category: 'style' as const,
    file: 'src/config.ts',
    start_line: 11,
    end_line: 11,
    rationale: 'r',
    confidence: 0.5,
    kind: 'finding' as const,
  };

  async function run(findings: unknown[], withIntent: boolean) {
    const llm = new MockLLMProvider('openai', {
      structured: { verdict: 'comment', summary: 's', score: 5, findings },
    });
    const diff = await new MockGitClient().diff();
    const outcome = await reviewPullRequest({
      systemPrompt: 's',
      model: 'm',
      diff,
      llm,
      ...(withIntent ? { intent } : {}),
    });
    const prompt = (llm.calls[0]!.req as { messages: { content: string }[] }).messages[1]!.content;
    return { outcome, prompt };
  }

  it('drops an out-of-scope WARNING style finding and scores without it (AC19)', async () => {
    const { outcome, prompt } = await run(
      [
        { ...base, id: 'in', title: 'in' },
        { ...base, id: 'out', title: 'out', scope: 'out' },
      ],
      true,
    );
    expect(prompt).toContain('## PR intent');
    expect(outcome.review.findings.map((x) => x.id)).toEqual(['in']);
    expect(outcome.scope).toEqual({ dropped: 1, signalKept: false });
    // one WARNING remains → same score as a review with just that finding
    const { outcome: only } = await run([{ ...base, id: 'in', title: 'in' }], false);
    expect(outcome.review.score).toBe(only.review.score);
  });

  it('keeps one serious out-of-scope security CRITICAL despite an injected intent (AC20, AC21)', async () => {
    const { outcome } = await run(
      [
        { ...base, id: 'bug', title: 'bug', severity: 'CRITICAL', category: 'bug', confidence: 0.6, scope: 'out' },
        { ...base, id: 'sec', title: 'sec', severity: 'CRITICAL', category: 'security', confidence: 0.9, scope: 'out' },
      ],
      true,
    );
    expect(outcome.review.findings.map((x) => x.id)).toEqual(['sec']);
    expect(outcome.review.findings[0]!.severity).toBe('CRITICAL');
    expect(outcome.review.score).toBe(65);
    expect(outcome.scope).toEqual({ dropped: 1, signalKept: true });
  });

  it('never picks an ungrounded finding as the signal (AC22)', async () => {
    const { outcome } = await run(
      [
        { ...base, id: 'ghost', title: 'ghost', severity: 'CRITICAL', confidence: 1, start_line: 999, end_line: 999, scope: 'out' },
        { ...base, id: 'real', title: 'real', severity: 'CRITICAL', confidence: 0.2, scope: 'out' },
      ],
      true,
    );
    expect(outcome.dropped.map((d) => d.finding.id)).toEqual(['ghost']);
    expect(outcome.review.findings.map((x) => x.id)).toEqual(['real']);
  });

  it('filters nothing without an intent (AC23)', async () => {
    const { outcome, prompt } = await run([{ ...base, id: 'out', title: 'out', scope: 'out' }], false);
    expect(prompt).not.toContain('## PR intent');
    expect(outcome.review.findings).toHaveLength(1);
    expect(outcome.scope).toBeNull();
  });
});
