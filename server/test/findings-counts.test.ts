import { describe, it, expect } from 'vitest';
import { countFindingsByPr } from '../src/modules/pulls/findings-counts.js';

describe('countFindingsByPr', () => {
  it('accumulates findings across every review of a PR', () => {
    const rows = [
      { prId: 'pr1', severity: 'CRITICAL' },
      { prId: 'pr1', severity: 'CRITICAL' },
      { prId: 'pr1', severity: 'WARNING' }, // from an earlier run
      { prId: 'pr1', severity: 'SUGGESTION' }, // from a re-run
    ];
    expect(countFindingsByPr(rows).get('pr1')).toEqual({ critical: 2, warning: 1, suggestion: 1 });
  });

  it('counts each PR separately', () => {
    const out = countFindingsByPr([
      { prId: 'pr1', severity: 'WARNING' },
      { prId: 'pr2', severity: 'CRITICAL' },
    ]);
    expect(out.get('pr1')).toEqual({ critical: 0, warning: 1, suggestion: 0 });
    expect(out.get('pr2')).toEqual({ critical: 1, warning: 0, suggestion: 0 });
  });

  it('omits PRs that have no findings', () => {
    expect(countFindingsByPr([]).has('pr3')).toBe(false);
  });
});
