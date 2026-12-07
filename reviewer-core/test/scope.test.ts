/** Scope filter (spec client/specs/pr-intent.md, "Review with intent" §3). */
import { describe, it, expect } from 'vitest';
import type { Finding } from '@devdigest/shared';
import { applyScopeFilter } from '../src/scope.js';

function f(id: string, over: Partial<Finding> = {}): Finding {
  return {
    id,
    severity: 'WARNING',
    category: 'style',
    title: id,
    file: 'a.ts',
    start_line: 1,
    end_line: 1,
    rationale: 'r',
    confidence: 0.5,
    ...over,
  };
}

describe('applyScopeFilter', () => {
  it('keeps everything without an intent, even out-tagged findings', () => {
    const all = [f('a', { scope: 'out' }), f('b')];
    const r = applyScopeFilter(all, false);
    expect(r.kept).toEqual(all);
    expect(r.dropped).toEqual([]);
    expect(r.signal).toBeNull();
  });

  it('keeps in-tagged and untagged findings, drops a non-serious out finding', () => {
    const r = applyScopeFilter([f('in', { scope: 'in' }), f('none'), f('out', { scope: 'out' })], true);
    expect(r.kept.map((x) => x.id)).toEqual(['in', 'none']);
    expect(r.dropped.map((x) => x.id)).toEqual(['out']);
    expect(r.signal).toBeNull();
  });

  it('keeps exactly one serious out finding: severity, then confidence', () => {
    const bug = f('bug', { scope: 'out', severity: 'CRITICAL', category: 'bug', confidence: 0.6 });
    const sec = f('sec', { scope: 'out', severity: 'CRITICAL', category: 'security', confidence: 0.9 });
    const secWarn = f('secw', { scope: 'out', severity: 'WARNING', category: 'security', confidence: 1 });
    const r = applyScopeFilter([bug, secWarn, sec], true);
    expect(r.kept).toEqual([sec]);
    expect(r.kept[0]!.severity).toBe('CRITICAL');
    expect(r.signal).toBe(sec);
    expect(r.dropped.map((x) => x.id)).toEqual(['bug', 'secw']);
  });

  it('treats a security WARNING as serious and picks the first on a tie', () => {
    const a = f('a', { scope: 'out', category: 'security', confidence: 0.7 });
    const b = f('b', { scope: 'out', category: 'security', confidence: 0.7 });
    const r = applyScopeFilter([a, b], true);
    expect(r.signal).toBe(a);
    expect(r.kept).toEqual([a]);
  });
});
