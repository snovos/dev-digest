import type { SmartDiffResponse } from '@devdigest/shared';
import { buildSmartDiff, type SmartDiffFileInput } from '@devdigest/reviewer-core';
import { NotFoundError } from '../../platform/errors.js';

/**
 * Smart Diff: a PR's changed files grouped by role (core, tests, wiring, docs,
 * boilerplate) for the Files changed tab. Built from the stored `pr_files`
 * with the pure reviewer-core classifier — no LLM call, no GitHub call.
 * See spec `client/specs/smart-diff.md`, "API (server)".
 */

// ---- ports -------------------------------------------------------------------

/**
 * Persistence port for the smart diff; implemented by `ReviewRepository`.
 * Returns domain data only (no Drizzle rows); both reads are workspace-scoped.
 */
export interface SmartDiffRepository {
  getPull(workspaceId: string, prId: string): Promise<{ id: string } | undefined>;
  getPrFileStats(workspaceId: string, prId: string): Promise<SmartDiffFileInput[]>;
}

export interface SmartDiffDeps {
  repo: SmartDiffRepository;
}

// ---- service -----------------------------------------------------------------

export class SmartDiffService {
  private repo: SmartDiffRepository;

  constructor(deps: SmartDiffDeps) {
    this.repo = deps.repo;
  }

  /** The PR's smart diff; `NotFoundError` when the PR is not in the workspace. */
  async get(workspaceId: string, prId: string): Promise<SmartDiffResponse> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const files = await this.repo.getPrFileStats(workspaceId, prId);
    return buildSmartDiff(files);
  }
}
