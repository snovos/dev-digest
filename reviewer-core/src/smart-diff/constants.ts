import { SmartDiffRole } from '@devdigest/shared';

/**
 * Every pattern and threshold of the Smart Diff file classifier, in one place
 * (spec client/specs/smart-diff.md, "Classification (reviewer-core)").
 * Paths are matched lower-cased; directory names match whole segments only.
 */

/** Display order of the role groups (substance first) — the contract enum's order. */
export const ROLE_ORDER: readonly SmartDiffRole[] = SmartDiffRole.options;

/** Order the rules are checked in; first match wins, anything unmatched is core. */
export const RULE_ORDER = ['boilerplate', 'tests', 'wiring', 'docs'] as const satisfies readonly SmartDiffRole[];

/** A PR whose total changed lines exceed this is flagged `too_big`. */
export const SPLIT_TOO_BIG_LINES = 400;

export const LOCK_FILES: ReadonlySet<string> = new Set(['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock']);
export const LOCK_EXT = '.lock';
export const SNAPSHOT_EXT = '.snap';
/** File-name infixes that mark generated code. */
export const GENERATED_INFIXES: readonly string[] = ['.generated.', '.pb.', '.min.'];
export const BOILERPLATE_DIRS: readonly string[] = ['__snapshots__', 'dist', 'build', 'migrations'];

/** File-name infixes that mark a test file. */
export const TEST_INFIXES: readonly string[] = ['.test.', '.spec.'];
export const TEST_DIRS: readonly string[] = ['__tests__', 'test', 'tests', 'e2e'];

export const CODE_EXT = '(?:ts|tsx|js|jsx|mjs|cjs|mts|cts)';
export const BARREL_RE = /^index\.(?:ts|tsx|js|jsx|mjs|cjs)$/;
export const ENTRY_RE = new RegExp(`^(?:server|app|main)\\.${CODE_EXT}$`);
/** `config.*` and `*.config.*`, but only with a code, JSON, YAML or TOML extension. */
export const CONFIG_RE = new RegExp(`(?:^|\\.)config\\.(?:${CODE_EXT}|json|ya?ml|toml)$`);
export const WIRING_FILES: ReadonlySet<string> = new Set(['.env.example', 'package.json', 'dockerfile']);
export const TSCONFIG_RE = /^tsconfig.*\.json$/;
export const DOCKER_COMPOSE_RE = /^docker-compose.*\.ya?ml$/;
export const WIRING_DIRS: readonly string[] = ['.github', '.claude'];
/**
 * Path prefixes of CI and agent config. A file under one of these is `sensitive` and the
 * client starts it expanded whatever its role (spec "Initial expansion", Exception 2).
 * Matched at the start of the lower-cased path or after a `/`, like `WIRING_DIRS`.
 */
export const SENSITIVE_DIRS: readonly string[] = ['.github/', '.claude/'];

export const DOCS_EXT_RE = /\.(?:md|mdx|rst|txt)$/;
export const DOCS_DIRS: readonly string[] = ['docs'];
/** File-name prefixes that mark a docs file. */
export const DOCS_PREFIXES: readonly string[] = ['license', 'changelog'];
