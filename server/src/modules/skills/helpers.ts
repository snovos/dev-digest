import type { Skill, SkillSource, SkillType, SkillVersion } from '@devdigest/shared';
import type { ActiveSkillRow, SkillRow, SkillVersionRow } from './repository.js';

/**
 * Pure helpers for the skills module: row ⇄ DTO mapping and the prompt block
 * format. No I/O.
 */

export function toSkillDto(
  row: SkillRow,
  extras: { publishedBody: string | undefined; agentCount: number },
): Skill {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type as SkillType,
    source: row.source as SkillSource,
    body: row.body,
    enabled: row.enabled,
    version: row.version,
    // No published row yet would also count as "has a draft to publish".
    has_draft: extras.publishedBody === undefined || extras.publishedBody !== row.body,
    agent_count: extras.agentCount,
    evidence_files: row.evidenceFiles ?? null,
  };
}

export function toSkillVersionDto(row: SkillVersionRow): SkillVersion {
  return {
    skill_id: row.skillId,
    version: row.version,
    body: row.body,
    note: row.note ?? null,
    created_at: row.createdAt.toISOString(),
  };
}

/**
 * One skill as the reviewing agent receives it. The header carries the version
 * so a run trace shows exactly which text was used.
 */
export function formatSkillBlock(skill: Pick<ActiveSkillRow, 'name' | 'version' | 'body'>): string {
  return `### ${skill.name} (v${skill.version})\n\n${skill.body.trim()}`;
}

/**
 * The `skills` input for reviewer-core: one string per active skill, in link
 * order. Empty array when no skill is active (the caller then passes nothing).
 */
export function buildSkillBlocks(rows: ActiveSkillRow[]): string[] {
  return rows.map(formatSkillBlock);
}

/** Map a Postgres unique-violation (23505) from drizzle/postgres.js. */
export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
}
