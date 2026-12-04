import type { Container } from '../../platform/container.js';
import { ConflictError, ValidationError } from '../../platform/errors.js';
import type {
  CreateSkillInput,
  Skill,
  SkillImportCommitResult,
  SkillImportDraft,
  SkillImportParseResult,
  SkillStats,
  SkillType,
  SkillUsage,
  SkillVersion,
  UpdateSkillInput,
} from '@devdigest/shared';
import { SkillsRepository, type SkillRow } from './repository.js';
import { buildSkillBlocks, hasDraftChanges, isUniqueViolation, toSkillDto, toSkillVersionDto } from './helpers.js';
import { MAX_ZIP_BYTES, ZipError, readZip } from './zip.js';
import { parseSkillMarkdown } from './markdown.js';

/**
 * Skills service — library CRUD, publish/restore, file import, and resolving an
 * agent's active skills into prompt blocks. Workspace-scoped.
 *
 * A skill is text only: nothing here executes or fetches skill content.
 */

const SKILL_SOURCE_MANUAL = 'manual' as const;
const SKILL_SOURCE_FILE = 'imported_file' as const;

export class SkillsService {
  private repo: SkillsRepository;

  constructor(private container: Container) {
    this.repo = new SkillsRepository(container.db);
  }

  /** All skills in the workspace, with draft flag and agent count. */
  async list(workspaceId: string): Promise<Skill[]> {
    const rows = await this.repo.list(workspaceId);
    return this.toDtos(rows);
  }

  async get(workspaceId: string, id: string): Promise<Skill | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    if (!row) return undefined;
    const dto = await this.toDto(row);
    return dto;
  }

  /** Create = publish version 1 immediately, so the skill can be linked. */
  async create(workspaceId: string, input: CreateSkillInput): Promise<Skill> {
    try {
      const row = await this.repo.insertPublished({
        workspaceId,
        name: input.name,
        description: input.description,
        type: input.type,
        source: SKILL_SOURCE_MANUAL,
        body: input.body,
      });
      const dto = await this.toDto(row);
      return dto;
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(`A skill named "${input.name}" already exists.`);
      throw err;
    }
  }

  async findByName(workspaceId: string, name: string): Promise<Skill | undefined> {
    const row = await this.repo.getByName(workspaceId, name);
    return row ? this.toDto(row) : undefined;
  }

  /**
   * Save a skill built from conventions. New name → published v1 (source
   * `extracted`). Existing name → fields updated and, when the body changed,
   * a new version is published.
   */
  async saveExtracted(
    workspaceId: string,
    input: { name: string; description: string; type: SkillType; enabled: boolean; body: string },
  ): Promise<Skill> {
    const existing = await this.repo.getByName(workspaceId, input.name);
    if (!existing) {
      const row = await this.repo.insertPublished({
        workspaceId,
        name: input.name,
        description: input.description,
        type: input.type,
        source: 'extracted',
        body: input.body,
      });
      const saved = input.enabled ? row : await this.repo.update(workspaceId, row.id, { enabled: false });
      return this.toDto(saved ?? row);
    }
    const updated = await this.repo.update(workspaceId, existing.id, {
      description: input.description,
      type: input.type,
      enabled: input.enabled,
      body: input.body,
    });
    if (!updated) throw new ConflictError('Skill disappeared while saving.');
    const published = (await this.repo.publishedVersions([existing.id])).get(existing.id);
    if (hasDraftChanges(updated, published)) await this.repo.publish(updated, 'Updated from conventions');
    const fresh = await this.repo.getById(workspaceId, existing.id);
    return this.toDto(fresh ?? updated);
  }

  /** Draft update (autosave). Never changes the published version. */
  async update(workspaceId: string, id: string, patch: UpdateSkillInput): Promise<Skill | undefined> {
    try {
      const row = await this.repo.update(workspaceId, id, patch);
      if (!row) return undefined;
      const dto = await this.toDto(row);
      return dto;
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError(`A skill named "${patch.name}" already exists.`);
      throw err;
    }
  }

  /** Publish the draft as the next version. Refuses when nothing changed. */
  async publish(workspaceId: string, id: string, note?: string): Promise<SkillVersion | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    if (!row) return undefined;
    const published = (await this.repo.publishedVersions([id])).get(id);
    if (!hasDraftChanges(row, published)) {
      throw new ConflictError('Nothing to publish: the draft matches the latest version.');
    }
    const version = await this.repo.publish(row, note?.trim() ? note.trim() : null);
    return toSkillVersionDto(version);
  }

  async listVersions(workspaceId: string, id: string): Promise<SkillVersion[] | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    if (!row) return undefined;
    const rows = await this.repo.listVersions(id);
    return rows.map(toSkillVersionDto);
  }

  async getVersion(workspaceId: string, id: string, version: number): Promise<SkillVersion | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    if (!row) return undefined;
    const v = await this.repo.getVersion(id, version);
    return v ? toSkillVersionDto(v) : undefined;
  }

  /**
   * Restore = publish the old version's text as a NEW version. The draft and the
   * published body both become that text, so reviews use it from the next run.
   * Earlier versions are never rewritten.
   */
  async restore(workspaceId: string, id: string, version: number): Promise<Skill | undefined> {
    const v = await this.getVersion(workspaceId, id, version);
    if (!v) return undefined;
    const row = await this.repo.update(workspaceId, id, {
      body: v.body,
      ...(v.description !== null ? { description: v.description } : {}),
    });
    if (!row) return undefined;
    await this.repo.publish(row, `Restored from v${version}`);
    return this.get(workspaceId, id);
  }

  /** Pull and accept figures for every skill in the library (one entry per skill). */
  async usage(workspaceId: string): Promise<SkillUsage[]> {
    const rows = await this.repo.list(workspaceId);
    return Promise.all(
      rows.map(async (row) => {
        const stats = await this.stats(workspaceId, row.id);
        return {
          id: row.id,
          pull_frequency: stats?.pull_frequency ?? null,
          accept_rate: stats?.accept_rate ?? null,
        };
      }),
    );
  }

  /** Usage stats for the Stats tab. Derived from runs, findings and agent links. */
  async stats(workspaceId: string, id: string): Promise<SkillStats | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    if (!row) return undefined;
    const agents = await this.repo.linkedAgents(id);
    const counts = await this.repo.usageCounts(
      workspaceId,
      row.name,
      agents.map((a) => a.id),
    );
    const decided = counts.findingsByCategory.reduce((n, c) => n + c.accepted + c.dismissed, 0);
    const accepted = counts.findingsByCategory.reduce((n, c) => n + c.accepted, 0);
    return {
      used_by_agents: agents,
      runs_with_skill: counts.runsWithSkill,
      pull_frequency: counts.runsOfAgents > 0 ? counts.runsWithSkill / counts.runsOfAgents : null,
      accept_rate: decided > 0 ? accepted / decided : null,
      findings_30d: counts.findingsByCategory.reduce((n, c) => n + c.recent, 0),
      findings_by_category: counts.findingsByCategory.map((c) => ({ category: c.category, count: c.total })),
    };
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    return this.repo.delete(workspaceId, id);
  }

  /**
   * Parse an uploaded `.md` or `.zip` into draft skills. Nothing is saved here.
   * Name clashes with existing skills are flagged per draft; duplicates inside
   * the same upload are reported as errors.
   */
  async parseImport(
    workspaceId: string,
    filename: string,
    contentBase64: string,
  ): Promise<SkillImportParseResult> {
    const lower = filename.toLowerCase();
    const buf = Buffer.from(contentBase64, 'base64');
    if (buf.length === 0) throw new ValidationError('The file is empty.');
    if (buf.length > MAX_ZIP_BYTES) throw new ValidationError('The file exceeds 2 MB.');

    const files: { path: string; text: string }[] = [];
    if (lower.endsWith('.md')) {
      files.push({ path: filename, text: buf.toString('utf8') });
    } else if (lower.endsWith('.zip')) {
      let entries;
      try {
        entries = readZip(buf);
      } catch (err) {
        throw new ValidationError(err instanceof ZipError ? err.message : 'Could not read the archive.');
      }
      for (const e of entries) {
        const base = (e.path.split('/').pop() ?? '').toLowerCase();
        if (!base.endsWith('.md') || base === 'readme.md') continue;
        files.push({ path: e.path, text: e.data.toString('utf8') });
      }
      if (files.length === 0) throw new ValidationError('The archive has no .md skill files.');
    } else {
      throw new ValidationError('Only .md and .zip files can be imported.');
    }

    const taken = await this.repo.namesIn(workspaceId);
    const seen = new Set<string>();
    const drafts: SkillImportDraft[] = [];
    const errors: { file: string; message: string }[] = [];

    for (const f of files) {
      const parsed = parseSkillMarkdown(f.path, f.text);
      if (!parsed.ok) {
        errors.push({ file: f.path, message: parsed.message });
        continue;
      }
      const { name, description, type, body } = parsed.value;
      if (seen.has(name)) {
        errors.push({ file: f.path, message: `Duplicate name "${name}" in this upload.` });
        continue;
      }
      seen.add(name);
      drafts.push({ name, description, type, body, source_file: f.path, name_taken: taken.has(name) });
    }
    return { drafts, errors };
  }

  /**
   * Save the drafts the user confirmed. Each becomes published version 1. A
   * draft whose name is taken is rejected with a reason; the others still save.
   */
  async commitImport(
    workspaceId: string,
    drafts: { name: string; description: string; type: SkillType; body: string }[],
  ): Promise<SkillImportCommitResult> {
    const created: Skill[] = [];
    const rejected: { name: string; reason: string }[] = [];
    for (const d of drafts) {
      try {
        const row = await this.repo.insertPublished({
          workspaceId,
          name: d.name,
          description: d.description,
          type: d.type,
          source: SKILL_SOURCE_FILE,
          body: d.body,
        });
        const dto = await this.toDto(row);
        created.push(dto);
      } catch (err) {
        if (isUniqueViolation(err)) rejected.push({ name: d.name, reason: 'A skill with this name already exists.' });
        else throw err;
      }
    }
    return { created, rejected };
  }

  /**
   * Prompt blocks for an agent's review: enabled + linked skills, link order,
   * latest published body. Empty array when none are active.
   */
  async activeBlocksForAgent(agentId: string): Promise<string[]> {
    const rows = await this.repo.activeForAgent(agentId);
    return buildSkillBlocks(rows);
  }

  private async toDto(row: SkillRow): Promise<Skill> {
    const [dto] = await this.toDtos([row]);
    if (!dto) throw new Error('skill DTO mapping returned nothing');
    return dto;
  }

  /** Assemble DTOs: one query each for published bodies and agent counts. */
  private async toDtos(rows: SkillRow[]): Promise<Skill[]> {
    const ids = rows.map((r) => r.id);
    const [published, counts] = await Promise.all([
      this.repo.publishedVersions(ids),
      this.repo.agentCounts(ids),
    ]);
    return rows.map((row) =>
      toSkillDto(row, {
        published: published.get(row.id),
        agentCount: counts.get(row.id) ?? 0,
      }),
    );
  }
}

