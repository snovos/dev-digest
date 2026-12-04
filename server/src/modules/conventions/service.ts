import type { Container } from '../../platform/container.js';
import { ConflictError, ExternalServiceError, NotFoundError, ValidationError } from '../../platform/errors.js';
import { readContainedFile } from '../../platform/contained-read.js';
import type {
  ConventionCandidate,
  ConventionList,
  ConventionScanResult,
  ConventionSkillDraft,
  ConventionStatus,
  SaveConventionSkillInput,
  Skill,
} from '@devdigest/shared';
import { resolveFeatureModel } from '../settings/feature-models.js';
import { SkillsService } from '../skills/service.js';
import { ConventionsRepository, type ConventionRow } from './repository.js';
import { proveConventions } from './proof.js';
import {
  CONVENTION_SAMPLE_SIZE,
  ConventionExtraction,
  buildConventionMessages,
  truncateLines,
} from './prompt.js';
import { buildConventionSkill } from './skill-body.js';

/** Per-file read cap off the clone (the prompt keeps only the first 200 lines anyway). */
const MAX_SAMPLE_BYTES = 256 * 1024;

export function toConventionDto(row: ConventionRow): ConventionCandidate {
  return {
    id: row.id,
    name: row.name,
    rule: row.rule,
    evidence_path: row.evidencePath,
    evidence_snippet: row.evidenceSnippet,
    evidence_start_line: row.evidenceStartLine,
    evidence_end_line: row.evidenceEndLine,
    commit_sha: row.commitSha,
    confidence: row.confidence ?? null,
    status: row.status as ConventionStatus,
    created_at: row.createdAt.toISOString(),
  };
}

/**
 * Conventions service. A scan samples files with `getConventionSamples`, makes
 * ONE structured model call, keeps only candidates with proof (checked in code),
 * and replaces the repo's conventions. Accepted ones become one skill.
 */
type RepoPort = Pick<
  ConventionsRepository,
  'list' | 'getById' | 'replaceForRepo' | 'update' | 'deselectAll' | 'repo'
>;

/** Optional seams for hermetic tests; production uses the defaults. */
export interface ConventionsDeps {
  repo?: RepoPort;
  resolveModel?: typeof resolveFeatureModel;
}

export class ConventionsService {
  private repo: RepoPort;
  private resolveModel: typeof resolveFeatureModel;

  constructor(
    private container: Container,
    deps: ConventionsDeps = {},
  ) {
    this.repo = deps.repo ?? new ConventionsRepository(container.db);
    this.resolveModel = deps.resolveModel ?? resolveFeatureModel;
  }

  async list(workspaceId: string, repoId: string): Promise<ConventionList | undefined> {
    const repo = await this.repo.repo(workspaceId, repoId);
    if (!repo) return undefined;
    const rows = await this.repo.list(workspaceId, repoId);
    const newest = rows.reduce<ConventionRow | undefined>(
      (a, r) => (!a || r.createdAt > a.createdAt ? r : a),
      undefined,
    );
    return {
      conventions: rows.map(toConventionDto),
      sampled_files: newest?.sampledFiles ?? null,
      last_scan_at: newest ? newest.createdAt.toISOString() : null,
      accepted: rows.filter((r) => r.status === 'accepted').length,
      total: rows.length,
    };
  }

  async scan(workspaceId: string, repoId: string): Promise<ConventionScanResult | undefined> {
    const repo = await this.repo.repo(workspaceId, repoId);
    if (!repo) return undefined;
    if (!repo.clonePath) throw new ValidationError('Clone the repo first.');

    // 1. Candidate files come only from repo-intel. Nothing sampled → no model call.
    const paths = await this.container.repoIntel.getConventionSamples(repoId, CONVENTION_SAMPLE_SIZE);
    if (paths.length === 0) throw new ValidationError('Index the repo first: no sample files are available.');

    // 2. Read each sample safely from the clone; keep the first 200 lines.
    const files: { path: string; content: string }[] = [];
    for (const path of paths) {
      const raw = await readContainedFile(repo.clonePath, path, { maxBytes: MAX_SAMPLE_BYTES });
      if (raw !== null && raw.trim().length > 0) files.push({ path, content: truncateLines(raw) });
    }
    if (files.length === 0) throw new ValidationError('None of the sample files could be read from the clone.');

    const state = await this.container.repoIntel.getIndexState(repoId);
    const commitSha = state.lastIndexedSha;

    // 3. The ONE model call of the scan.
    const choice = await this.resolveModel(this.container, workspaceId, 'conventions');
    const llm = await this.container.llm(choice.provider);
    let extraction: ConventionExtraction;
    try {
      const res = await llm.completeStructured({
        model: choice.model,
        schema: ConventionExtraction,
        schemaName: 'ConventionExtraction',
        messages: buildConventionMessages(files),
        temperature: 0,
        maxTokens: 4000,
      });
      extraction = res.data;
    } catch (err) {
      throw new ExternalServiceError(`Convention extraction failed: ${(err as Error).message}`);
    }

    // 4. Proof check in code: snippet must be found in the cited sampled file.
    const contents = new Map(files.map((f) => [f.path, f.content]));
    const { kept, dropped } = proveConventions(extraction.conventions, contents);

    // 5. Full reset, then save the proven candidates as pending.
    const saved = await this.repo.replaceForRepo(
      workspaceId,
      repoId,
      kept.map((c) => ({
        workspaceId,
        repoId,
        ...c,
        commitSha,
        sampledFiles: files.length,
      })),
    );
    return {
      sampled_files: files.length,
      returned: extraction.conventions.length,
      dropped,
      saved: saved.length,
      conventions: saved.map(toConventionDto),
    };
  }

  async update(
    workspaceId: string,
    id: string,
    patch: { rule?: string; status?: ConventionStatus },
  ): Promise<ConventionCandidate | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    if (!row) return undefined;
    const nextStatus = patch.status ?? row.status;
    if (patch.rule !== undefined && nextStatus === 'rejected') {
      throw new ConflictError('A rejected convention cannot be edited.');
    }
    const updated = await this.repo.update(workspaceId, id, patch);
    return updated ? toConventionDto(updated) : undefined;
  }

  async deselectAll(workspaceId: string, repoId: string): Promise<ConventionList | undefined> {
    const repo = await this.repo.repo(workspaceId, repoId);
    if (!repo) return undefined;
    await this.repo.deselectAll(workspaceId, repoId);
    return this.list(workspaceId, repoId);
  }

  /** Prefilled dialog values from the repo's accepted conventions (page order). */
  async skillDraft(workspaceId: string, repoId: string): Promise<ConventionSkillDraft | undefined> {
    const repo = await this.repo.repo(workspaceId, repoId);
    if (!repo) return undefined;
    const accepted = (await this.repo.list(workspaceId, repoId)).filter((r) => r.status === 'accepted');
    if (accepted.length === 0) throw new ConflictError('Accept at least one convention first.');
    const built = buildConventionSkill(repo.name, accepted);
    const existing = await new SkillsService(this.container).findByName(workspaceId, built.name);
    return {
      ...built,
      type: 'convention',
      enabled: true,
      accepted_count: accepted.length,
      existing_skill_id: existing?.id ?? null,
      next_version: existing ? existing.version + 1 : 1,
    };
  }

  async saveSkill(workspaceId: string, repoId: string, input: SaveConventionSkillInput): Promise<Skill> {
    const repo = await this.repo.repo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    const accepted = (await this.repo.list(workspaceId, repoId)).filter((r) => r.status === 'accepted');
    if (accepted.length === 0) throw new ConflictError('Accept at least one convention first.');
    return new SkillsService(this.container).saveExtracted(workspaceId, input);
  }
}
