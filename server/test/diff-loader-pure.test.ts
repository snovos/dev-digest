import { describe, it, expect } from 'vitest';
import { localDiffMatchesPr } from '../src/modules/reviews/diff-loader.js';

const diff = (...paths: string[]) => ({
  files: paths.map((path) => ({ path, additions: 1, deletions: 0, hunks: [] })),
});
const pr = (...paths: string[]) => paths.map((path) => ({ path }));

describe('localDiffMatchesPr', () => {
  it('trusts the local diff when it covers exactly the PR files', () => {
    expect(localDiffMatchesPr(diff('a.ts', 'b.ts'), pr('b.ts', 'a.ts'))).toBe(true);
  });

  it('rejects a local diff with extra files from a stale base (already-merged work)', () => {
    expect(localDiffMatchesPr(diff('a.ts', 'b.ts', 'merged-earlier.ts'), pr('a.ts', 'b.ts'))).toBe(false);
  });

  it('rejects a local diff missing PR files', () => {
    expect(localDiffMatchesPr(diff('a.ts'), pr('a.ts', 'b.ts'))).toBe(false);
  });

  it('trusts the local diff when no PR file list is stored', () => {
    expect(localDiffMatchesPr(diff('a.ts'), [])).toBe(true);
  });
});
