/** Smart Diff classifier (spec client/specs/smart-diff.md, "Classification", AC4, AC24). */
import { describe, it, expect } from 'vitest';
import { SmartDiffRole } from '@devdigest/shared';
import { buildSmartDiff, classifyFileRole, isSensitivePath, ROLE_ORDER, SPLIT_TOO_BIG_LINES } from '../src/index.js';

describe('classifyFileRole', () => {
  // The spec's edge-case table, row for row.
  it.each([
    ['src/lib/index.ts', 'wiring'],
    ['src/config.ts', 'wiring'],
    ['vite.config.ts', 'wiring'],
    ['docs/config.md', 'docs'],
    ['src/__snapshots__/a.test.ts.snap', 'boilerplate'],
    ['src/ui/Button.snap', 'boilerplate'],
    ['pnpm-lock.yaml', 'boilerplate'],
    ['docs/guide.md', 'docs'],
    ['docs/foo.test.md', 'tests'],
    ['CHANGELOG.md', 'docs'],
    ['.github/workflows/ci.yml', 'wiring'],
    ['.github/README.md', 'wiring'],
    ['.claude/agents/x.md', 'wiring'],
    ['.claude/settings.json', 'wiring'],
    ['e2e/specs/checkout.flow.json', 'tests'],
    ['e2e/README.md', 'tests'],
    ['server/src/db/migrations/0001_init.sql', 'boilerplate'],
    ['src/api.generated.ts', 'boilerplate'],
    ['dist/x.js', 'boilerplate'],
    ['packages/foo/README.md', 'docs'],
    ['src/server.ts', 'wiring'],
    ['src/builder.ts', 'core'],
    ['src/billing.ts', 'core'],
  ])('%s → %s (AC4)', (path, role) => {
    expect(classifyFileRole(path)).toBe(role);
  });

  it('matches case-insensitively', () => {
    expect(classifyFileRole('Docs/Guide.MD')).toBe('docs');
    expect(classifyFileRole('SRC/A.Test.TS')).toBe('tests');
    expect(classifyFileRole('LICENSE')).toBe('docs');
  });
});

describe('isSensitivePath (AC27)', () => {
  it.each([
    ['.github/workflows/ci.yml', true],
    ['.claude/settings.json', true],
    ['.CLAUDE/agents/x.md', true],
    ['packages/api/.github/workflows/ci.yml', true],
    ['src/a.ts', false],
    ['src/my.github/x.ts', false],
    ['.github', false],
    ['docs/claude/notes.md', false],
  ])('%s → %s', (path, sensitive) => {
    expect(isSensitivePath(path)).toBe(sensitive);
  });
});

describe('ROLE_ORDER', () => {
  it('equals the contract enum order', () => {
    expect([...ROLE_ORDER]).toEqual(SmartDiffRole.options);
  });
});

describe('buildSmartDiff (AC24)', () => {
  it('groups in role order, keeps stored order, nulls summaries and sums lines', () => {
    const sd = buildSmartDiff([
      { path: 'pnpm-lock.yaml', additions: 5, deletions: 5 },
      { path: 'src/billing.ts', additions: 10, deletions: 2 },
      { path: 'README.md', additions: 1, deletions: 0 },
      { path: 'src/a.test.ts', additions: 3, deletions: 1 },
      { path: 'src/z.ts', additions: 1, deletions: 1 },
    ]);
    expect(sd.groups.map((g) => [g.role, g.files.map((f) => f.path)])).toEqual([
      ['core', ['src/billing.ts', 'src/z.ts']],
      ['tests', ['src/a.test.ts']],
      ['docs', ['README.md']],
      ['boilerplate', ['pnpm-lock.yaml']],
    ]);
    expect(sd.groups[0]!.files[0]).toEqual({
      path: 'src/billing.ts',
      pseudocode_summary: null,
      additions: 10,
      deletions: 2,
      finding_lines: [],
      sensitive: false,
    });
    expect(sd.split_suggestion).toEqual({ too_big: false, total_lines: 29, proposed_splits: [] });
  });

  it(`flags too_big only above ${SPLIT_TOO_BIG_LINES} changed lines`, () => {
    expect(buildSmartDiff([{ path: 'a.ts', additions: 400, deletions: 0 }]).split_suggestion.too_big).toBe(false);
    expect(buildSmartDiff([{ path: 'a.ts', additions: 400, deletions: 1 }]).split_suggestion.too_big).toBe(true);
  });

  it('marks every file sensitive or not (AC27)', () => {
    const sd = buildSmartDiff([
      { path: '.github/workflows/ci.yml', additions: 1, deletions: 0 },
      { path: 'src/a.ts', additions: 1, deletions: 0 },
    ]);
    const byPath = Object.fromEntries(sd.groups.flatMap((g) => g.files).map((f) => [f.path, f.sensitive]));
    expect(byPath).toEqual({ '.github/workflows/ci.yml': true, 'src/a.ts': false });
  });

  it('returns no groups for no files', () => {
    expect(buildSmartDiff([]).groups).toEqual([]);
  });
});
