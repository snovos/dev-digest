import { describe, it, expect } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { parseSkillMarkdown, slugify, MAX_SKILL_BODY_BYTES } from '../src/modules/skills/markdown.js';
import { readZip, ZipError, MAX_ZIP_BYTES } from '../src/modules/skills/zip.js';
import { buildSkillBlocks, formatSkillBlock, hasDraftChanges, isUniqueViolation, toSkillDto } from '../src/modules/skills/helpers.js';
import type { SkillRow } from '../src/modules/skills/repository.js';

/** Build a minimal zip (no CRC check needed by our reader). */
function makeZip(
  files: { name: string; data: Buffer; deflate?: boolean; flags?: number }[],
): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const method = f.deflate ? 8 : 0;
    const comp = f.deflate ? deflateRawSync(f.data) : f.data;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(f.flags ?? 0, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(f.data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, comp);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(f.flags ?? 0, 8);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(f.data.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);
    offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

describe('slugify', () => {
  it('makes kebab-case from headings and filenames', () => {
    expect(slugify('PR Quality Rubric')).toBe('pr-quality-rubric');
    expect(slugify('  Secret  Leakage!! Gate ')).toBe('secret-leakage-gate');
    expect(slugify('***')).toBe('');
  });
});

describe('parseSkillMarkdown', () => {
  it('takes the name from the first heading and the description from the first prose line', () => {
    const r = parseSkillMarkdown('x.md', '# PR Quality Rubric\n\nEvaluate the pull request.\n\n## Tests\n- a');
    expect(r).toEqual({
      ok: true,
      value: {
        name: 'pr-quality-rubric',
        description: 'Evaluate the pull request.',
        type: 'custom',
        body: '# PR Quality Rubric\n\nEvaluate the pull request.\n\n## Tests\n- a',
      },
    });
  });

  it('falls back to the filename when there is no heading, and to the name when there is no prose', () => {
    const r = parseSkillMarkdown('folder/no-heading.md', '- only a list');
    expect(r.ok && r.value.name).toBe('no-heading');
    expect(r.ok && r.value.description).toBe('- only a list');
    const r2 = parseSkillMarkdown('a.md', '# Only Heading');
    expect(r2.ok && r2.value.description).toBe('only-heading');
  });

  it('rejects empty files, bodies over the cap, and names that cannot be derived', () => {
    expect(parseSkillMarkdown('a.md', '   \n ')).toEqual({ ok: false, message: 'File is empty.' });
    const big = 'x'.repeat(MAX_SKILL_BODY_BYTES + 1);
    expect(parseSkillMarkdown('a.md', big)).toEqual({ ok: false, message: 'Skill body exceeds 100 KB.' });
    expect(parseSkillMarkdown('!!!.md', '# ***\n\ntext')).toEqual({
      ok: false,
      message: 'Could not derive a skill name.',
    });
  });
});

describe('readZip', () => {
  it('reads stored and deflated entries, skipping directories', () => {
    const zip = makeZip([
      { name: 'skills/', data: Buffer.alloc(0) },
      { name: 'skills/a.md', data: Buffer.from('# A\n'), deflate: false },
      { name: 'skills/b.md', data: Buffer.from('# B\n'.repeat(50)), deflate: true },
    ]);
    const entries = readZip(zip);
    expect(entries.map((e) => e.path)).toEqual(['skills/a.md', 'skills/b.md']);
    expect(entries[0]!.data.toString()).toBe('# A\n');
    expect(entries[1]!.data.toString()).toBe('# B\n'.repeat(50));
  });

  it('rejects non-zip input', () => {
    expect(() => readZip(Buffer.from('not a zip at all, just text'))).toThrow(ZipError);
  });

  it('rejects encrypted entries and path traversal', () => {
    expect(() => readZip(makeZip([{ name: 'a.md', data: Buffer.from('x'), flags: 1 }]))).toThrow(/Encrypted/);
    expect(() => readZip(makeZip([{ name: '../evil.md', data: Buffer.from('x') }]))).toThrow(/Unsafe path/);
    expect(() => readZip(makeZip([{ name: '/abs.md', data: Buffer.from('x') }]))).toThrow(/Unsafe path/);
  });

  it('rejects archives over the size cap before parsing', () => {
    expect(() => readZip(Buffer.alloc(MAX_ZIP_BYTES + 1))).toThrow(/exceeds 2 MB/);
  });
});

describe('prompt blocks', () => {
  it('formats one skill with its version in the header, keeping link order', () => {
    expect(formatSkillBlock({ name: 'no-then-chains', version: 3, body: '  Use async/await.\n' })).toBe(
      '### no-then-chains (v3)\n\nUse async/await.',
    );
    expect(
      buildSkillBlocks([
        { name: 'first', version: 1, body: 'A' },
        { name: 'second', version: 2, body: 'B' },
      ]),
    ).toEqual(['### first (v1)\n\nA', '### second (v2)\n\nB']);
    expect(buildSkillBlocks([])).toEqual([]);
  });
});

describe('toSkillDto', () => {
  const row = {
    id: 's1',
    name: 'x',
    description: 'd',
    type: 'custom',
    source: 'manual',
    body: 'draft',
    enabled: true,
    version: 2,
    evidenceFiles: null,
    workspaceId: 'w',
    createdAt: new Date(),
  } as unknown as SkillRow;

  it('flags a draft when the body differs from the published body', () => {
    expect(toSkillDto(row, { published: { body: 'published', description: 'd' }, agentCount: 2 }).has_draft).toBe(true);
    expect(toSkillDto(row, { published: { body: 'draft', description: 'd' }, agentCount: 0 }).has_draft).toBe(false);
  });

  it('counts a missing published row as a draft to publish', () => {
    expect(toSkillDto(row, { published: undefined, agentCount: 0 }).has_draft).toBe(true);
  });

  it('flags a draft when only the description changed', () => {
    expect(hasDraftChanges({ body: 'b', description: 'new' }, { body: 'b', description: 'old' })).toBe(true);
    expect(hasDraftChanges({ body: 'b', description: 'same' }, { body: 'b', description: 'same' })).toBe(false);
  });

  it('ignores the description for versions published before it was versioned', () => {
    expect(hasDraftChanges({ body: 'b', description: 'anything' }, { body: 'b', description: null })).toBe(false);
  });
});

describe('isUniqueViolation', () => {
  it('recognises 23505 directly and inside a wrapped cause', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
    expect(isUniqueViolation({ cause: { code: '23505' } })).toBe(true);
    expect(isUniqueViolation({ code: '23503' })).toBe(false);
    expect(isUniqueViolation(new Error('x'))).toBe(false);
  });
});

describe('idIn (raw SQL id list)', () => {
  it('renders one param per id, for one id and for many', async () => {
    const { PgDialect } = await import('drizzle-orm/pg-core');
    const { sql } = await import('drizzle-orm');
    const { idIn } = await import('../src/modules/skills/repository.js');
    const dialect = new PgDialect();
    expect(dialect.sqlToQuery(idIn(sql.raw('ar.agent_id'), ['a1']))).toMatchObject({
      sql: 'ar.agent_id IN ($1::uuid)',
      params: ['a1'],
    });
    expect(dialect.sqlToQuery(idIn(sql.raw('agent_id'), ['a1', 'a2']))).toMatchObject({
      sql: 'agent_id IN ($1::uuid, $2::uuid)',
      params: ['a1', 'a2'],
    });
  });
});
