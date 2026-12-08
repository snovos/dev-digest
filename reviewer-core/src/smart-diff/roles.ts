import type { SmartDiffRole } from '@devdigest/shared';
import {
  BARREL_RE,
  BOILERPLATE_DIRS,
  CONFIG_RE,
  DOCKER_COMPOSE_RE,
  DOCS_DIRS,
  DOCS_EXT_RE,
  DOCS_PREFIXES,
  ENTRY_RE,
  GENERATED_INFIXES,
  LOCK_EXT,
  LOCK_FILES,
  RULE_ORDER,
  SENSITIVE_DIRS,
  SNAPSHOT_EXT,
  TEST_DIRS,
  TEST_INFIXES,
  TSCONFIG_RE,
  WIRING_DIRS,
  WIRING_FILES,
} from './constants.js';

/**
 * classifyFileRole — decides a changed file's Smart Diff role from its path only
 * (no LLM, no file contents). Case-insensitive, whole directory segments, first
 * match wins in `RULE_ORDER`; anything unmatched is core logic.
 */

/** True when `dir` is a whole directory segment of the (lower-cased) `path`. */
function hasDir(path: string, dir: string): boolean {
  return path.startsWith(`${dir}/`) || path.includes(`/${dir}/`);
}

function hasAnyDir(path: string, dirs: readonly string[]): boolean {
  return dirs.some((d) => hasDir(path, d));
}

type Rule = (path: string, name: string) => boolean;

const RULES: Record<(typeof RULE_ORDER)[number], Rule> = {
  boilerplate: (path, name) =>
    LOCK_FILES.has(name) ||
    name.endsWith(LOCK_EXT) ||
    name.endsWith(SNAPSHOT_EXT) ||
    GENERATED_INFIXES.some((i) => name.includes(i)) ||
    hasAnyDir(path, BOILERPLATE_DIRS),
  tests: (path, name) => TEST_INFIXES.some((i) => name.includes(i)) || hasAnyDir(path, TEST_DIRS),
  wiring: (path, name) =>
    BARREL_RE.test(name) ||
    ENTRY_RE.test(name) ||
    CONFIG_RE.test(name) ||
    WIRING_FILES.has(name) ||
    TSCONFIG_RE.test(name) ||
    DOCKER_COMPOSE_RE.test(name) ||
    hasAnyDir(path, WIRING_DIRS),
  docs: (path, name) =>
    DOCS_EXT_RE.test(name) || hasAnyDir(path, DOCS_DIRS) || DOCS_PREFIXES.some((p) => name.startsWith(p)),
};

/** Classify one changed file by its path. */
export function classifyFileRole(path: string): SmartDiffRole {
  const p = path.toLowerCase();
  const name = p.slice(p.lastIndexOf('/') + 1);
  for (const role of RULE_ORDER) {
    if (RULES[role](p, name)) return role;
  }
  return 'core';
}

/** True when the file is CI or agent config (`SENSITIVE_DIRS`), matched case-insensitively. */
export function isSensitivePath(path: string): boolean {
  const p = path.toLowerCase();
  return SENSITIVE_DIRS.some((d) => p.startsWith(d) || p.includes(`/${d}`));
}
