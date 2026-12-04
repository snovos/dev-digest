import { and, asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { SkillSource, SkillType } from '@devdigest/shared';

/**
 * Skills data-access. Owns `skills` and `skill_versions`; reads (never writes)
 * the `agent_skills` link table for counts and prompt resolution.
 * Workspace-scoped throughout.
 */

export type SkillRow = typeof t.skills.$inferSelect;
export type SkillVersionRow = typeof t.skillVersions.$inferSelect;

export interface InsertSkill {
  workspaceId: string;
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  body: string;
}

export interface SkillPatch {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  enabled?: boolean;
}

/** Published body and description of a skill's current version. */
export interface PublishedVersion {
  body: string;
  description: string | null;
}

/** A linked, enabled skill's latest published body, in link order. */
export interface ActiveSkillRow {
  name: string;
  version: number;
  body: string;
}

/**
 * `<column> IN ($1::uuid, $2::uuid, …)`. Drizzle expands a JS array passed to
 * `sql` into separate params, so `= ANY(${ids}::uuid[])` breaks (one id becomes
 * `($2)::uuid[]`). Callers must pass a non-empty list.
 */
export function idIn(column: SQL, ids: string[]): SQL {
  return sql`${column} IN (${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )})`;
}

export class SkillsRepository {
  constructor(private db: Db) {}

  async list(workspaceId: string): Promise<SkillRow[]> {
    return this.db
      .select()
      .from(t.skills)
      .where(eq(t.skills.workspaceId, workspaceId))
      .orderBy(asc(t.skills.name));
  }

  async getById(workspaceId: string, id: string): Promise<SkillRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .limit(1);
    return row;
  }

  async getByName(workspaceId: string, name: string): Promise<SkillRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.name, name)))
      .limit(1);
    return row;
  }

  /** skill id → number of agents linked to it (only skills with links appear). */
  async agentCounts(skillIds: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (skillIds.length === 0) return out;
    const rows = await this.db
      .select({ skillId: t.agentSkills.skillId, n: sql<number>`count(*)::int` })
      .from(t.agentSkills)
      .where(inArray(t.agentSkills.skillId, skillIds))
      .groupBy(t.agentSkills.skillId);
    for (const r of rows) out.set(r.skillId, r.n);
    return out;
  }

  /** skill id → body and description of the skill's current published version. */
  async publishedVersions(skillIds: string[]): Promise<Map<string, PublishedVersion>> {
    const out = new Map<string, PublishedVersion>();
    if (skillIds.length === 0) return out;
    const rows = await this.db
      .select({
        skillId: t.skillVersions.skillId,
        body: t.skillVersions.body,
        description: t.skillVersions.description,
      })
      .from(t.skillVersions)
      .innerJoin(
        t.skills,
        and(eq(t.skillVersions.skillId, t.skills.id), eq(t.skillVersions.version, t.skills.version)),
      )
      .where(inArray(t.skillVersions.skillId, skillIds));
    for (const r of rows) out.set(r.skillId, { body: r.body, description: r.description });
    return out;
  }

  /** Names already used in the workspace (for import clash checks). */
  async namesIn(workspaceId: string): Promise<Set<string>> {
    const rows = await this.db
      .select({ name: t.skills.name })
      .from(t.skills)
      .where(eq(t.skills.workspaceId, workspaceId));
    return new Set(rows.map((r) => r.name));
  }

  /** Insert a skill and its version 1 (published) in one transaction. */
  async insertPublished(input: InsertSkill): Promise<SkillRow> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(t.skills)
        .values({
          workspaceId: input.workspaceId,
          name: input.name,
          description: input.description,
          type: input.type,
          source: input.source,
          body: input.body,
          enabled: true,
          version: 1,
        })
        .returning();
      if (!row) throw new Error('insert skill returned no row');
      await tx.insert(t.skillVersions).values({
        skillId: row.id,
        version: 1,
        body: input.body,
        description: input.description,
        note: null,
      });
      return row;
    });
  }

  async update(workspaceId: string, id: string, patch: SkillPatch): Promise<SkillRow | undefined> {
    const set: Partial<typeof t.skills.$inferInsert> = {};
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.description !== undefined) set.description = patch.description;
    if (patch.type !== undefined) set.type = patch.type;
    if (patch.body !== undefined) set.body = patch.body;
    if (patch.enabled !== undefined) set.enabled = patch.enabled;
    if (Object.keys(set).length === 0) return this.getById(workspaceId, id);
    const [row] = await this.db
      .update(t.skills)
      .set(set)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning();
    return row;
  }

  /**
   * Publish the current draft as the next version. Caller has checked that the
   * draft differs from the published body. Runs in one transaction.
   */
  async publish(skill: SkillRow, note: string | null): Promise<SkillVersionRow> {
    const next = skill.version + 1;
    return this.db.transaction(async (tx) => {
      const [version] = await tx
        .insert(t.skillVersions)
        .values({ skillId: skill.id, version: next, body: skill.body, description: skill.description, note })
        .returning();
      if (!version) throw new Error('insert skill version returned no row');
      await tx.update(t.skills).set({ version: next }).where(eq(t.skills.id, skill.id));
      return version;
    });
  }

  async listVersions(skillId: string): Promise<SkillVersionRow[]> {
    return this.db
      .select()
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId))
      .orderBy(desc(t.skillVersions.version));
  }

  async getVersion(skillId: string, version: number): Promise<SkillVersionRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.skillVersions)
      .where(and(eq(t.skillVersions.skillId, skillId), eq(t.skillVersions.version, version)))
      .limit(1);
    return row;
  }

  /** Agents currently linked to a skill (id + name, for the Stats list). */
  async linkedAgents(skillId: string): Promise<{ id: string; name: string }[]> {
    return this.db
      .select({ id: t.agents.id, name: t.agents.name })
      .from(t.agentSkills)
      .innerJoin(t.agents, eq(t.agentSkills.agentId, t.agents.id))
      .where(eq(t.agentSkills.skillId, skillId))
      .orderBy(asc(t.agents.name));
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning({ id: t.skills.id });
    return rows.length > 0;
  }

  /**
   * Raw counts behind the Stats tab. A "skill run" is a run of one of `agentIds`
   * whose saved trace lists the skill's prompt block (matched by name, any version).
   */
  async usageCounts(
    workspaceId: string,
    skillName: string,
    agentIds: string[],
  ): Promise<{
    runsWithSkill: number;
    runsOfAgents: number;
    findingsByCategory: { category: string; total: number; accepted: number; dismissed: number; recent: number }[];
  }> {
    if (agentIds.length === 0) return { runsWithSkill: 0, runsOfAgents: 0, findingsByCategory: [] };
    const needle = `### ${skillName} (v`;
    const skillRuns = sql`
      SELECT ar.id FROM agent_runs ar
      JOIN run_traces rt ON rt.run_id = ar.id
      WHERE ar.workspace_id = ${workspaceId}
        AND ${idIn(sql.raw('ar.agent_id'), agentIds)}
        AND strpos(coalesce(rt.trace->'prompt_assembly'->>'skills', ''), ${needle}) > 0`;
    const countRows = (await this.db.execute(
      sql`SELECT count(*)::int AS n FROM (${skillRuns}) s`,
    )) as unknown as { n: number }[];
    const runsOfAgentsRows = (await this.db.execute(sql`
      SELECT count(*)::int AS n FROM agent_runs
      WHERE workspace_id = ${workspaceId} AND ${idIn(sql.raw('agent_id'), agentIds)}`)) as unknown as { n: number }[];
    const findingRows = (await this.db.execute(sql`
      SELECT f.category AS category,
             count(*)::int AS total,
             count(*) FILTER (WHERE f.accepted_at IS NOT NULL)::int AS accepted,
             count(*) FILTER (WHERE f.dismissed_at IS NOT NULL)::int AS dismissed,
             count(*) FILTER (WHERE ar.ran_at >= now() - interval '30 days')::int AS recent
      FROM findings f
      JOIN reviews rv ON rv.id = f.review_id
      JOIN agent_runs ar ON ar.id = rv.run_id
      WHERE ar.id IN (${skillRuns})
      GROUP BY f.category
      ORDER BY total DESC, f.category ASC`)) as unknown as {
      category: string;
      total: number;
      accepted: number;
      dismissed: number;
      recent: number;
    }[];
    return {
      runsWithSkill: countRows[0]?.n ?? 0,
      runsOfAgents: runsOfAgentsRows[0]?.n ?? 0,
      findingsByCategory: findingRows,
    };
  }

  /**
   * Enabled skills linked to an agent, in link order, with the latest PUBLISHED
   * body. Skills with no published row are skipped (cannot happen once created,
   * but the join keeps the query honest).
   */
  async activeForAgent(agentId: string): Promise<ActiveSkillRow[]> {
    const rows = await this.db
      .select({ name: t.skills.name, version: t.skills.version, body: t.skillVersions.body })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
      .innerJoin(
        t.skillVersions,
        and(eq(t.skillVersions.skillId, t.skills.id), eq(t.skillVersions.version, t.skills.version)),
      )
      .where(and(eq(t.agentSkills.agentId, agentId), eq(t.skills.enabled, true)))
      .orderBy(asc(t.agentSkills.order));
    return rows;
  }
}
