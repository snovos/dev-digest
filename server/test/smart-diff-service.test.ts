/**
 * SmartDiffService — hermetic (no DB): an in-memory repo. Spec
 * client/specs/smart-diff.md, "API (server)" (AC24, AC25, AC27).
 */
import { describe, it, expect } from 'vitest';
import { SmartDiffResponse } from '@devdigest/shared';
import { buildSmartDiff, type SmartDiffFileInput } from '@devdigest/reviewer-core';
import { SmartDiffService, type SmartDiffRepository } from '../src/modules/reviews/smart-diff-service.js';

const WS = 'ws-1';
const FILES: SmartDiffFileInput[] = [
  { path: 'pnpm-lock.yaml', additions: 30, deletions: 4 },
  { path: 'src/billing.ts', additions: 10, deletions: 2 },
  { path: 'README.md', additions: 3, deletions: 0 },
  { path: 'src/a.test.ts', additions: 8, deletions: 1 },
];

function memRepo(files: SmartDiffFileInput[] = FILES): SmartDiffRepository {
  const pulls = new Map([['pr-1', { id: 'pr-1', workspaceId: WS }]]);
  return {
    async getPull(workspaceId, prId) {
      const p = pulls.get(prId);
      return p && p.workspaceId === workspaceId ? { id: p.id } : undefined;
    },
    async getPrFileStats(workspaceId, prId) {
      return prId === 'pr-1' && workspaceId === WS ? files : [];
    },
  };
}

describe('SmartDiffService.get', () => {
  it('returns the classifier output for the stored files, in role order (AC24)', async () => {
    const service = new SmartDiffService({ repo: memRepo() });
    const sd = await service.get(WS, 'pr-1');
    expect(sd).toEqual(buildSmartDiff(FILES));
    expect(() => SmartDiffResponse.parse(sd)).not.toThrow();
    expect(sd.groups.map((g) => g.role)).toEqual(['core', 'tests', 'docs', 'boilerplate']);
    expect(sd.groups[0]!.files[0]).toMatchObject({
      path: 'src/billing.ts',
      additions: 10,
      deletions: 2,
      pseudocode_summary: null,
      finding_lines: [],
      sensitive: false,
    });
    expect(sd.split_suggestion).toEqual({ too_big: false, total_lines: 58, proposed_splits: [] });
  });

  it('marks CI and agent config files sensitive (AC27)', async () => {
    const service = new SmartDiffService({
      repo: memRepo([
        { path: '.github/workflows/ci.yml', additions: 2, deletions: 0 },
        { path: 'src/a.ts', additions: 1, deletions: 0 },
      ]),
    });
    const sd = await service.get(WS, 'pr-1');
    const byPath = Object.fromEntries(sd.groups.flatMap((g) => g.files).map((f) => [f.path, f.sensitive]));
    expect(byPath).toEqual({ '.github/workflows/ci.yml': true, 'src/a.ts': false });
  });

  it('throws 404 for an unknown PR or a PR in another workspace (AC25)', async () => {
    const service = new SmartDiffService({ repo: memRepo() });
    await expect(service.get(WS, 'missing')).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.get('other-ws', 'pr-1')).rejects.toMatchObject({ statusCode: 404 });
  });
});
