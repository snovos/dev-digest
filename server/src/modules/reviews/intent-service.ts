import { createHash } from 'node:crypto';
import PQueue from 'p-queue';
import type {
  FeatureModelChoice,
  FeatureModelId,
  GitClient,
  GitHubClient,
  Intent,
  IntentSource,
  LLMProvider,
  PrDetail,
  PrIntentResponse,
  PrIntentView,
  PrMeta,
  Provider,
  RepoRef,
  UnifiedDiff,
} from '@devdigest/shared';
import {
  classifyIntent,
  extractDocPaths,
  extractHunkHeaders,
  extractIssueRefs,
  hunkHeaderLines,
  INTENT_CAPS,
  isLinkedDocPath,
  isSafeRepoPath,
  type IntentFileInput,
} from '@devdigest/reviewer-core';
import type { PinoLike, RunLogger } from '../../platform/run-logger.js';
import { NotFoundError } from '../../platform/errors.js';

/**
 * PR intent: detect `{intent, in_scope, out_of_scope}` with ONE cheap-model call
 * (Settings → Feature Models → `review_intent`) and store it with its sources.
 *
 * Inputs come from the PR row, GitHub (best effort) and the local clone (linked
 * doc contents, read AT THE PR HEAD through `GitClient.readFileAt` after
 * `isSafeRepoPath`). External URLs are passed as text only and NEVER fetched.
 * Diff bodies never leave this service — only hunk header lines are sent.
 *
 * Detection runs automatically once when a PR is first inserted
 * (`importListedPulls` → `detectInBackground`), as a safety net at review start
 * (`ensureForRun`), or manually (`detect`). Re-detection is manual only.
 */

// ---- domain types + ports ---------------------------------------------------

/** The PR fields intent detection uses (mapped from the DB row at the repository edge). */
export interface IntentPull {
  id: string;
  workspaceId: string;
  repoId: string;
  number: number;
  title: string;
  body: string | null;
  branch: string;
  base: string;
  headSha: string;
}

/** A PR's stored intent plus how and when it was detected (domain shape). */
export interface StoredIntent extends Intent {
  sources: IntentSource[];
  fallback: boolean;
  provider: string | null;
  model: string | null;
  headSha: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  detectedAt: Date;
}

/** What a detection writes. `detectedAt` defaults to now. */
export type StoredIntentInput = Omit<StoredIntent, 'detectedAt'> & { detectedAt?: Date };

/** Persistence port for intent detection; implemented by `ReviewRepository`. */
export interface IntentRepository {
  getPull(workspaceId: string, prId: string): Promise<IntentPull | undefined>;
  getRepo(repoId: string): Promise<RepoRef | undefined>;
  getPrCommits(prId: string): Promise<{ message: string }[]>;
  getIntent(prId: string): Promise<StoredIntent | undefined>;
  upsertIntent(prId: string, data: StoredIntentInput): Promise<StoredIntent>;
  /**
   * Upsert the PRs from a GitHub list sync (insert new, refresh title/head/
   * status of known ones). Returns the ids of rows that were newly inserted.
   */
  upsertListedPulls(workspaceId: string, repoId: string, pulls: PrMeta[]): Promise<{ insertedIds: string[] }>;
}

export type IntentTrigger = 'import' | 'manual' | 'review';

/** Narrow ports the service needs; wired once in `platform/container.ts`. */
export interface IntentDeps {
  repo: IntentRepository;
  github: () => Promise<GitHubClient>;
  git: Pick<GitClient, 'fetchPullHead' | 'readFileAt'>;
  llm: (provider: Provider) => Promise<LLMProvider>;
  tokenizer: { count(text: string): number };
  resolveModel: (workspaceId: string, feature: FeatureModelId) => Promise<FeatureModelChoice>;
  loadDiff: (workspaceId: string, pull: IntentPull, repo: RepoRef) => Promise<UnifiedDiff>;
  now?: () => number;
  concurrency?: number;
  /**
   * Reviewer's language for the intent text. The app ships one locale (`en`), so this
   * defaults to English; it is never derived from PR content.
   */
  language?: string;
  /** Default structured logger when a call passes none. */
  log?: PinoLike;
}

const SILENT: PinoLike = { info() {}, warn() {}, error() {}, debug() {} };

export function toIntentView(s: StoredIntent): PrIntentView {
  return {
    intent: s.intent,
    in_scope: s.in_scope,
    out_of_scope: s.out_of_scope,
    sources: s.sources,
    fallback: s.fallback,
    provider: s.provider,
    model: s.model,
    head_sha: s.headSha,
    tokens_in: s.tokensIn,
    tokens_out: s.tokensOut,
    detected_at: s.detectedAt.toISOString(),
  };
}

function toIntent(s: StoredIntent): Intent {
  return { intent: s.intent, in_scope: s.in_scope, out_of_scope: s.out_of_scope };
}

const SAFE_TOKEN = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

/**
 * A safe classification of an error for logs: its class name plus a known
 * code/status. The message is never used — provider and parse errors can echo
 * model output or PR text.
 */
export function errorKind(err: unknown): { name: string; code?: string } {
  if (!(err instanceof Error)) return { name: 'UnknownError' };
  const name = SAFE_TOKEN.test(err.name) ? err.name : 'Error';
  const e = err as { code?: unknown; status?: unknown };
  const code =
    typeof e.code === 'string' && SAFE_TOKEN.test(e.code)
      ? e.code
      : typeof e.status === 'number'
        ? String(e.status)
        : undefined;
  return code ? { name, code } : { name };
}

export class IntentService {
  private repo: IntentRepository;
  private now: () => number;
  private log: PinoLike;
  private queue: PQueue;
  /** Detections queued or running, by PR id; awaited by `ensureForRun`/`detect`. */
  private inFlight = new Map<string, Promise<void>>();

  constructor(private deps: IntentDeps) {
    this.repo = deps.repo;
    this.now = deps.now ?? Date.now;
    this.log = deps.log ?? SILENT;
    this.queue = new PQueue({ concurrency: deps.concurrency ?? 2 });
  }

  /** The stored intent with its `stale` flag; `intent: null` when none. */
  async get(workspaceId: string, prId: string): Promise<PrIntentResponse> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const stored = await this.repo.getIntent(prId);
    if (!stored) return { intent: null, stale: false };
    return { intent: toIntentView(stored), stale: stored.headSha !== pull.headSha };
  }

  /**
   * Detect now (replacing any stored intent) and return it. Errors propagate.
   * When a background detection for this PR is in flight, its result is
   * returned instead of making a second model call.
   */
  async detect(
    workspaceId: string,
    prId: string,
    trigger: IntentTrigger,
    log: PinoLike = this.log,
  ): Promise<PrIntentResponse> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const pending = this.inFlight.get(prId);
    if (pending) {
      await pending;
      const stored = await this.repo.getIntent(prId);
      if (stored?.headSha === pull.headSha) {
        return { intent: toIntentView(stored), stale: false };
      }
    }
    const { stored } = await this.detectForPull(workspaceId, pull, trigger, log);
    return { intent: toIntentView(stored), stale: stored.headSha !== pull.headSha };
  }

  /**
   * Review safety net: reuse any stored intent (fresh or stale — re-detection
   * is manual) with no model call; otherwise detect once. A background
   * detection already in flight is awaited, not repeated. Never throws: on
   * failure the run log says why (a fixed message + error class, never the
   * raw error text) and the review runs without intent.
   */
  async ensureForRun(
    workspaceId: string,
    pull: IntentPull,
    runLog: Pick<RunLogger, 'info'>,
    log: PinoLike = this.log,
  ): Promise<Intent | null> {
    try {
      const pending = this.inFlight.get(pull.id);
      if (pending) await pending;
      const stored = await this.repo.getIntent(pull.id);
      if (stored) {
        runLog.info(
          `Using stored PR intent${stored.headSha !== pull.headSha ? ' (stale — re-detect from the PR page)' : ''}`,
        );
        return toIntent(stored);
      }
      const { stored: fresh, summary } = await this.detectForPull(workspaceId, pull, 'review', log);
      runLog.info(
        `Intent detected — sources: ${summary.sources.join(', ') || 'none'}; model: ${summary.provider}/${summary.model}; ~${summary.tokenEstimate ?? '?'} tokens`,
      );
      return toIntent(fresh);
    } catch (err) {
      const kind = errorKind(err);
      log.warn({ prId: pull.id, err: kind }, 'intent: detection at review start failed');
      runLog.info(`Intent unavailable (${kind.name}) — reviewing without scope filtering`);
      return null;
    }
  }

  /**
   * Upsert the PRs from a GitHub list sync and queue background intent
   * detection for the newly inserted ones (fire-and-forget: never awaited,
   * never fails the caller). Returns how many PRs were synced.
   */
  async importListedPulls(
    workspaceId: string,
    repoId: string,
    pulls: PrMeta[],
    log: PinoLike = this.log,
  ): Promise<{ synced: number; insertedIds: string[] }> {
    const { insertedIds } = await this.repo.upsertListedPulls(workspaceId, repoId, pulls);
    if (insertedIds.length > 0) void this.detectInBackground(workspaceId, insertedIds, 'import', log);
    return { synced: pulls.length, insertedIds };
  }

  /**
   * Background detection for newly inserted PRs. At most `concurrency` (2) run
   * at once; a PR already queued or running is not queued twice. Errors are
   * logged (class name only), never thrown. Callers do NOT await this; tests
   * may await the returned idle promise.
   */
  detectInBackground(
    workspaceId: string,
    prIds: string[],
    trigger: IntentTrigger,
    log: PinoLike = this.log,
  ): Promise<void> {
    for (const prId of prIds) {
      if (this.inFlight.has(prId)) continue;
      const task: Promise<void> = this.queue
        .add(async () => {
          try {
            const pull = await this.repo.getPull(workspaceId, prId);
            if (!pull) throw new NotFoundError('Pull request not found');
            await this.detectForPull(workspaceId, pull, trigger, log);
          } catch (err) {
            log.warn({ prId, trigger, err: errorKind(err) }, 'intent: background detection failed');
          }
        })
        .then(
          () => undefined,
          () => undefined,
        );
      this.inFlight.set(prId, task);
      void task.finally(() => {
        if (this.inFlight.get(prId) === task) this.inFlight.delete(prId);
      });
    }
    return this.queue.onIdle();
  }

  // ---- detection ----------------------------------------------------------

  private async detectForPull(
    workspaceId: string,
    pull: IntentPull,
    trigger: IntentTrigger,
    log: PinoLike,
  ): Promise<{
    stored: StoredIntent;
    summary: { sources: string[]; provider: string; model: string; tokenEstimate: number | null };
  }> {
    const started = this.now();
    const repoInfo = await this.repo.getRepo(pull.repoId);
    if (!repoInfo) throw new NotFoundError('Repository not found');
    const ref: RepoRef = { owner: repoInfo.owner, name: repoInfo.name };

    let gh: GitHubClient | null | undefined;
    const github = async (): Promise<GitHubClient | null> => {
      if (gh !== undefined) return gh;
      try {
        gh = await this.deps.github();
      } catch (err) {
        log.warn({ prId: pull.id, err: (err as Error).message }, 'intent: GitHub unavailable');
        gh = null;
      }
      return gh;
    };

    // 1. Description + commits from the row; a just-inserted PR has neither,
    //    so read them from the GitHub detail (best effort, in memory only).
    let body = pull.body ?? '';
    let commits = (await this.repo.getPrCommits(pull.id)).map((c) => c.message);
    let detail: PrDetail | null = null;
    if (!body.trim() || commits.length === 0) {
      const client = await github();
      if (client) {
        try {
          detail = await client.getPullRequest(ref, pull.number);
          if (!body.trim()) body = detail.body ?? '';
          if (commits.length === 0) commits = detail.commits.map((c) => c.message);
        } catch (err) {
          log.warn({ prId: pull.id, err: (err as Error).message }, 'intent: PR detail fetch skipped');
        }
      }
    }

    // 2. Linked GitHub issue: the first referenced number, best effort.
    let issue: { number: number; title: string; body?: string | null } | null = null;
    const issueNo = extractIssueRefs(body)[0];
    if (issueNo !== undefined) {
      const client = await github();
      if (client) {
        try {
          const meta = await client.getIssue(ref, issueNo);
          issue = { number: meta.number, title: meta.title, body: meta.body ?? null };
        } catch (err) {
          log.warn({ prId: pull.id, issue: issueNo, err: (err as Error).message }, 'intent: issue fetch skipped');
        }
      }
    }

    // 3. Changed files + hunk headers (never bodies).
    const files = await this.changedFiles(workspaceId, pull, ref, detail);

    // 4. Linked docs: mentioned Markdown paths + changed doc files, read from
    //    the clone AT THE PR HEAD (so docs added or changed by the PR are read
    //    as the PR has them). Unsafe paths are rejected before any read.
    const candidates = [
      ...extractDocPaths(pull.title, body, ...commits),
      ...files.map((f) => f.path).filter(isLinkedDocPath),
    ].filter((p, i, all) => all.indexOf(p) === i && isSafeRepoPath(p));
    const docs: { path: string; content: string }[] = [];
    if (candidates.length > 0) {
      // Best effort: bring the head commit into the clone (creates `pr-<n>`).
      // A missing clone or offline fetch just means the reads below fail.
      try {
        await this.deps.git.fetchPullHead(ref, pull.number);
      } catch (err) {
        log.warn({ prId: pull.id, err: errorKind(err) }, 'intent: PR head fetch skipped');
      }
    }
    for (const path of candidates) {
      if (docs.length >= INTENT_CAPS.docs) break;
      try {
        const content = await this.deps.git.readFileAt(ref, pull.headSha, path);
        if (content.trim()) docs.push({ path, content });
      } catch {
        /* no clone / head not fetched / file missing at head → skipped */
      }
    }

    // 5. The ONE model call, with the workspace's `review_intent` model.
    const choice = await this.deps.resolveModel(workspaceId, 'review_intent');
    const llm = await this.deps.llm(choice.provider);
    const tokenizer = this.deps.tokenizer;
    const result = await classifyIntent(
      llm,
      choice.model,
      { title: pull.title, description: body, branch: pull.branch, commits, issue, files, docs },
      { countTokens: (s) => tokenizer.count(s), language: this.deps.language },
    );

    const stored = await this.repo.upsertIntent(pull.id, {
      ...result.intent,
      sources: result.sources,
      fallback: result.fallback,
      provider: choice.provider,
      model: choice.model,
      headSha: pull.headSha,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
    });

    // One structured entry: sizes, counts and hashes only — never the
    // description, doc contents or diff lines.
    log.info(
      {
        prId: pull.id,
        headSha: pull.headSha,
        trigger,
        provider: choice.provider,
        model: choice.model,
        components: result.components.map((c) => ({ name: c.name, chars: c.chars, tokens: c.tokens ?? null })),
        tokenEstimate: result.tokenEstimate,
        sources: result.sources,
        fallback: result.fallback,
        docs: result.docs,
        durationMs: this.now() - started,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        descriptionLen: body.length,
        descriptionSha: createHash('sha256').update(body).digest('hex').slice(0, 12),
      },
      'intent: detected',
    );

    return {
      stored,
      summary: {
        sources: result.sources,
        provider: choice.provider,
        model: choice.model,
        tokenEstimate: result.tokenEstimate,
      },
    };
  }

  private async changedFiles(
    workspaceId: string,
    pull: IntentPull,
    ref: RepoRef,
    detail: PrDetail | null,
  ): Promise<IntentFileInput[]> {
    try {
      const diff = await this.deps.loadDiff(workspaceId, pull, ref);
      if (diff.files.length > 0) {
        const headers = new Map(extractHunkHeaders(diff.raw).map((h) => [h.path, h.headers]));
        return diff.files.map((f) => ({
          path: f.path,
          additions: f.additions,
          deletions: f.deletions,
          hunkHeaders: headers.get(f.path) ?? [],
        }));
      }
    } catch {
      /* fall through to the GitHub detail's patches */
    }
    return (detail?.files ?? []).map((f) => ({
      path: f.path,
      additions: f.additions,
      deletions: f.deletions,
      hunkHeaders: f.patch ? hunkHeaderLines(f.patch) : [],
    }));
  }
}
