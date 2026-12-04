import { z } from 'zod';

/**
 * Conformance, Onboarding, Eval, Memory, Conventions, Skills,
 * Agents and their DTOs.
 */

// ---- Conformance ----
export const ConformanceStatus = z.enum(['implemented', 'missing', 'out_of_scope']);
export type ConformanceStatus = z.infer<typeof ConformanceStatus>;

export const ConformanceItem = z.object({
  requirement: z.string(),
  status: ConformanceStatus,
  evidence_file: z.string().nullish(),
  notes: z.string().nullish(),
});
export type ConformanceItem = z.infer<typeof ConformanceItem>;

export const Conformance = z.object({
  spec_id: z.string(),
  spec_title: z.string(),
  items: z.array(ConformanceItem),
  completeness_pct: z.number().min(0).max(100),
});
export type Conformance = z.infer<typeof Conformance>;

// ---- Onboarding ----
export const OnboardingLink = z.object({
  label: z.string(),
  path: z.string(),
});
export type OnboardingLink = z.infer<typeof OnboardingLink>;

export const OnboardingSection = z.object({
  kind: z.string(),
  title: z.string(),
  body: z.string(), // markdown
  diagram: z.string().nullish(), // mermaid
  links: z.array(OnboardingLink),
});
export type OnboardingSection = z.infer<typeof OnboardingSection>;

export const Onboarding = z.object({
  sections: z.array(OnboardingSection),
});
export type Onboarding = z.infer<typeof Onboarding>;

// ---- Eval ----
export const EvalPerTrace = z.object({
  name: z.string(),
  pass: z.boolean(),
  expected: z.unknown(),
  actual: z.unknown(),
});
export type EvalPerTrace = z.infer<typeof EvalPerTrace>;

export const EvalRun = z.object({
  recall: z.number().min(0).max(1),
  precision: z.number().min(0).max(1),
  citation_accuracy: z.number().min(0).max(1),
  traces_passed: z.number().int(),
  traces_total: z.number().int(),
  duration_ms: z.number().int(),
  cost_usd: z.number().nullable(),
  per_trace: z.array(EvalPerTrace),
});
export type EvalRun = z.infer<typeof EvalRun>;

export const EvalOwnerKind = z.enum(['skill', 'agent']);
export type EvalOwnerKind = z.infer<typeof EvalOwnerKind>;

export const EvalCase = z.object({
  id: z.string(),
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  name: z.string(),
  input_diff: z.string(),
  input_files: z.unknown(),
  input_meta: z.unknown(),
  expected_output: z.unknown(),
  notes: z.string().nullish(),
});
export type EvalCase = z.infer<typeof EvalCase>;

// ---- Memory ----
export const MemoryScope = z.enum(['repo', 'global', 'team']);
export type MemoryScope = z.infer<typeof MemoryScope>;

export const MemoryKind = z.enum([
  'decision',
  'convention',
  'preference',
  'fact',
  'learning',
]);
export type MemoryKind = z.infer<typeof MemoryKind>;

export const MemorySource = z.object({
  pr: z.number().int().nullish(),
  context: z.string(),
});
export type MemorySource = z.infer<typeof MemorySource>;

export const MemoryItem = z.object({
  content: z.string(),
  scope: MemoryScope,
  kind: MemoryKind,
  confidence: z.number().min(0).max(1),
  sources: z.array(MemorySource),
});
export type MemoryItem = z.infer<typeof MemoryItem>;

// ---- Skills ----
export const SkillType = z.enum(['rubric', 'convention', 'security', 'custom']);
export type SkillType = z.infer<typeof SkillType>;

export const SkillSource = z.enum([
  'manual',
  'imported_file',
  'imported_url',
  'extracted',
  'community',
]);
export type SkillSource = z.infer<typeof SkillSource>;

/** Skill name: kebab-case, unique per workspace. */
export const SkillName = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/, 'kebab-case, max 80 chars');

export const Skill = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  type: SkillType,
  source: SkillSource,
  /** Working draft (what the editor shows). Reviews never read this. */
  body: z.string(),
  enabled: z.boolean(),
  /** Latest PUBLISHED version number. */
  version: z.number().int(),
  /** True when the draft body differs from the latest published version. */
  has_draft: z.boolean(),
  /** Number of agents this skill is linked to. */
  agent_count: z.number().int(),
  evidence_files: z.array(z.string()).nullish(),
});
export type Skill = z.infer<typeof Skill>;

export const SkillVersion = z.object({
  skill_id: z.string(),
  version: z.number().int(),
  body: z.string(),
  /** Description at publish time; null for versions from before descriptions were versioned. */
  description: z.string().nullable(),
  note: z.string().nullable(),
  created_at: z.string(),
});
export type SkillVersion = z.infer<typeof SkillVersion>;

export const CreateSkillInput = z.object({
  name: SkillName,
  description: z.string().min(1),
  type: SkillType.default('custom'),
  body: z.string().min(1).max(100_000),
});
export type CreateSkillInput = z.infer<typeof CreateSkillInput>;

/** Draft update (autosave). Never changes the published version. */
export const UpdateSkillInput = z.object({
  name: SkillName.optional(),
  description: z.string().min(1).optional(),
  type: SkillType.optional(),
  body: z.string().min(1).max(100_000).optional(),
  enabled: z.boolean().optional(),
});
export type UpdateSkillInput = z.infer<typeof UpdateSkillInput>;

export const PublishSkillInput = z.object({
  note: z.string().max(500).optional(),
});
export type PublishSkillInput = z.infer<typeof PublishSkillInput>;

/** One skill parsed from an imported file, before it is saved. */
/** Usage stats for one skill, derived from runs, findings and agent links. */
export const SkillStats = z.object({
  used_by_agents: z.array(z.object({ id: z.string(), name: z.string() })),
  runs_with_skill: z.number().int(),
  /** runs with the skill ÷ all runs of linked agents; null when there are no such runs. */
  pull_frequency: z.number().nullable(),
  /** accepted ÷ (accepted + dismissed) findings from skill runs; null when none decided. */
  accept_rate: z.number().nullable(),
  findings_30d: z.number().int(),
  findings_by_category: z.array(z.object({ category: z.string(), count: z.number().int() })),
});
export type SkillStats = z.infer<typeof SkillStats>;

/** Per-card usage figures for the Skills library (same definitions as SkillStats). */
export const SkillUsage = z.object({
  id: z.string(),
  pull_frequency: z.number().nullable(),
  accept_rate: z.number().nullable(),
});
export type SkillUsage = z.infer<typeof SkillUsage>;

export const SkillImportDraft = z.object({
  name: SkillName,
  description: z.string(),
  type: SkillType,
  body: z.string(),
  source_file: z.string(),
  /** Existing skill in the workspace with this name, if any. */
  name_taken: z.boolean(),
});
export type SkillImportDraft = z.infer<typeof SkillImportDraft>;

export const SkillImportParseResult = z.object({
  drafts: z.array(SkillImportDraft),
  errors: z.array(z.object({ file: z.string(), message: z.string() })),
});
export type SkillImportParseResult = z.infer<typeof SkillImportParseResult>;

export const SkillImportCommitInput = z.object({
  drafts: z
    .array(
      z.object({
        name: SkillName,
        description: z.string().min(1),
        type: SkillType,
        body: z.string().min(1),
      }),
    )
    .min(1)
    .max(200),
});
export type SkillImportCommitInput = z.infer<typeof SkillImportCommitInput>;

export const SkillImportCommitResult = z.object({
  created: z.array(Skill),
  rejected: z.array(z.object({ name: z.string(), reason: z.string() })),
});
export type SkillImportCommitResult = z.infer<typeof SkillImportCommitResult>;

export const CommunitySkill = z.object({
  name: z.string(),
  repo: z.string(),
  stars: z.number().int(),
  lang: z.string(),
  desc: z.string(),
});
export type CommunitySkill = z.infer<typeof CommunitySkill>;

// ---- Conventions ----
export const ConventionStatus = z.enum(['pending', 'accepted', 'rejected']);
export type ConventionStatus = z.infer<typeof ConventionStatus>;

/** A saved convention: its snippet and lines were verified against a sampled file. */
export const ConventionCandidate = z.object({
  id: z.string(),
  name: z.string(),
  rule: z.string(),
  evidence_path: z.string(),
  evidence_snippet: z.string(),
  evidence_start_line: z.number().int(),
  evidence_end_line: z.number().int(),
  commit_sha: z.string(),
  confidence: z.number().min(0).max(1).nullable(),
  status: ConventionStatus,
  created_at: z.string(),
});
export type ConventionCandidate = z.infer<typeof ConventionCandidate>;

export const ConventionList = z.object({
  conventions: z.array(ConventionCandidate),
  /** Files sampled in the last scan; null before the first scan. */
  sampled_files: z.number().int().nullable(),
  last_scan_at: z.string().nullable(),
  accepted: z.number().int(),
  total: z.number().int(),
});
export type ConventionList = z.infer<typeof ConventionList>;

export const ConventionScanResult = z.object({
  sampled_files: z.number().int(),
  returned: z.number().int(),
  dropped: z.number().int(),
  saved: z.number().int(),
  conventions: z.array(ConventionCandidate),
});
export type ConventionScanResult = z.infer<typeof ConventionScanResult>;

export const UpdateConventionInput = z
  .object({
    rule: z.string().trim().min(1).max(500).optional(),
    status: ConventionStatus.optional(),
  })
  .refine((b) => b.rule !== undefined || b.status !== undefined, {
    message: 'Provide rule and/or status',
  });
export type UpdateConventionInput = z.infer<typeof UpdateConventionInput>;

/** Prefilled values for the "Create skill from conventions" dialog. */
export const ConventionSkillDraft = z.object({
  name: z.string(),
  description: z.string(),
  type: SkillType,
  enabled: z.boolean(),
  body: z.string(),
  accepted_count: z.number().int(),
  /** When a skill with `name` exists, its id and the version a save would publish. */
  existing_skill_id: z.string().nullable(),
  next_version: z.number().int(),
});
export type ConventionSkillDraft = z.infer<typeof ConventionSkillDraft>;

export const SaveConventionSkillInput = z.object({
  name: SkillName,
  description: z.string().min(1),
  type: SkillType,
  enabled: z.boolean(),
  body: z.string().min(1).max(100_000),
});
export type SaveConventionSkillInput = z.infer<typeof SaveConventionSkillInput>;

// ---- Agents ----
// 'openrouter' routes through the OpenAI-compatible API (OpenAIProvider with a
// custom baseURL) — used by the CI runner for cheap models (DeepSeek/GLM/MiniMax).
export const Provider = z.enum(['openai', 'anthropic', 'openrouter']);
export type Provider = z.infer<typeof Provider>;

// Review execution strategy (matches @devdigest/reviewer-core's ReviewStrategy):
//  - single-pass: send the WHOLE diff in ONE model call (default)
//  - map-reduce:  one model call PER changed file (for very large diffs)
//  - auto:        single-pass, switching to map-reduce when the diff is large
export const ReviewStrategy = z.enum(['single-pass', 'map-reduce', 'auto']);
export type ReviewStrategy = z.infer<typeof ReviewStrategy>;

// CI gate policy — when a review should BLOCK (REQUEST_CHANGES + fail the check)
// vs just comment. Deterministic from finding severities, NOT the model's verdict:
//  - never:    never block, always comment (advisory only)
//  - critical: block iff >=1 CRITICAL finding (default)
//  - warning:  block iff >=1 WARNING or CRITICAL finding
//  - any:      block iff >=1 finding of any severity
export const CiFailOn = z.enum(['never', 'critical', 'warning', 'any']);
export type CiFailOn = z.infer<typeof CiFailOn>;

export const Agent = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  provider: Provider,
  model: z.string(),
  system_prompt: z.string(),
  output_schema: z.unknown().nullish(),
  enabled: z.boolean(),
  version: z.number().int(),
  strategy: ReviewStrategy.default('single-pass'),
  ci_fail_on: CiFailOn.default('critical'),
  // Inject repo-intel context (repo skeleton + callers + rank note) into this
  // agent's review prompt. Default on; gated again by the global flag.
  repo_intel: z.boolean().default(true),
});
export type Agent = z.infer<typeof Agent>;

/** Per-card figures for the Agents list (same meaning as the agent card footer). */
export const AgentUsage = z.object({
  id: z.string(),
  skill_count: z.number().int(),
  runs: z.number().int(),
  /** accepted ÷ (accepted + dismissed) findings of this agent's reviews; null when none decided. */
  accept_rate: z.number().nullable(),
  /** Mean derived run cost in USD over runs with a known price; null when none priced. */
  avg_cost: z.number().nullable(),
});
export type AgentUsage = z.infer<typeof AgentUsage>;

export const AgentSkillLink = z.object({
  agent_id: z.string(),
  skill_id: z.string(),
  order: z.number().int(),
});
export type AgentSkillLink = z.infer<typeof AgentSkillLink>;

// The immutable config snapshot captured in `agent_versions` whenever an agent's
// config changes (everything but `enabled`). Mirrors the shape written by the
// agents repository — provider/model/prompt/output_schema/strategy/gate/repo_intel
// plus the ordered skill ids linked at snapshot time. Used for reproducibility
// (eval replays a past version) and for surfacing an agent's edit history.
export const AgentVersionConfig = z.object({
  provider: Provider,
  model: z.string(),
  system_prompt: z.string(),
  output_schema: z.unknown().nullish(),
  strategy: ReviewStrategy,
  ci_fail_on: CiFailOn,
  repo_intel: z.boolean(),
  skills: z.array(z.string()),
});
export type AgentVersionConfig = z.infer<typeof AgentVersionConfig>;

export const AgentVersion = z.object({
  agent_id: z.string(),
  version: z.number().int(),
  config: AgentVersionConfig,
  created_at: z.string(),
});
export type AgentVersion = z.infer<typeof AgentVersion>;
