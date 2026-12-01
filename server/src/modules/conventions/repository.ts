import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { ConventionStatus } from '@devdigest/shared';

/** Conventions data-access. Workspace-scoped throughout. */

export type ConventionRow = typeof t.conventions.$inferSelect;
export type InsertConvention = Omit<typeof t.conventions.$inferInsert, 'id' | 'createdAt' | 'status'>;

export class ConventionsRepository {
  constructor(private db: Db) {}

  /** A repo's conventions, highest confidence first. */
  async list(workspaceId: string, repoId: string): Promise<ConventionRow[]> {
    return this.db
      .select()
      .from(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)))
      .orderBy(desc(sql`coalesce(${t.conventions.confidence}, 0)`), asc(t.conventions.name));
  }

  async getById(workspaceId: string, id: string): Promise<ConventionRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .limit(1);
    return row;
  }

  /** Full reset: delete every convention of the repo, then insert the new scan's rows. */
  async replaceForRepo(workspaceId: string, repoId: string, rows: InsertConvention[]): Promise<ConventionRow[]> {
    return this.db.transaction(async (tx) => {
      await tx
        .delete(t.conventions)
        .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)));
      if (rows.length === 0) return [];
      return tx.insert(t.conventions).values(rows).returning();
    });
  }

  async update(
    workspaceId: string,
    id: string,
    patch: { rule?: string; status?: ConventionStatus },
  ): Promise<ConventionRow | undefined> {
    const [row] = await this.db
      .update(t.conventions)
      .set(patch)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .returning();
    return row;
  }

  async deselectAll(workspaceId: string, repoId: string): Promise<void> {
    await this.db
      .update(t.conventions)
      .set({ status: 'pending' })
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          eq(t.conventions.status, 'accepted'),
        ),
      );
  }

  async repo(workspaceId: string, repoId: string): Promise<typeof t.repos.$inferSelect | undefined> {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)))
      .limit(1);
    return row;
  }
}
