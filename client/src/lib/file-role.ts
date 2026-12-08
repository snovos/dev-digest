/**
 * File roles for the Smart Diff (Files changed tab). Roles are decided on the
 * server (reviewer-core `classifyFileRole`, served by `GET /pulls/:id/smart-diff`);
 * this module only orders, groups and expands by the role it is given.
 * See `client/specs/smart-diff.md`.
 */
import type { SmartDiff, SmartDiffRole } from "@devdigest/shared";

export type FileRole = SmartDiffRole;

/**
 * Display order of the role groups (reviewer-friendly: substance first). Mirrors
 * `SmartDiffRole.options`; kept local because client code imports only types from
 * `@devdigest/shared`: a runtime import pulls the vendored barrel into the webpack
 * bundle and `next build` cannot resolve its `./contracts/*.js` re-exports
 * (client/insights.md). The drift test in `file-role.test.ts` keeps the two equal.
 */
export const ROLE_ORDER: readonly FileRole[] = ["core", "tests", "wiring", "docs", "boilerplate"];

export interface RoleGroup<T> {
  role: FileRole;
  files: T[];
}

/** Role of each path in a smart diff response. Paths missing from it have no entry. */
export function roleMap(sd: SmartDiff): Map<string, FileRole> {
  const out = new Map<string, FileRole>();
  for (const g of sd.groups) for (const f of g.files) out.set(f.path, g.role);
  return out;
}

/**
 * Paths the server marked `sensitive` (CI / agent config under `.github/`, `.claude/`).
 * These start expanded whatever their role (spec "Initial expansion", Exception 2).
 */
export function sensitivePaths(sd: SmartDiff): Set<string> {
  const out = new Set<string>();
  for (const g of sd.groups) for (const f of g.files) if (f.sensitive) out.add(f.path);
  return out;
}

/** Group files by role in `ROLE_ORDER`, keeping the original relative order. Empty groups are dropped. */
export function groupFilesByRole<T extends { path: string }>(
  files: T[],
  roleOf: (path: string) => FileRole,
): RoleGroup<T>[] {
  const byRole = new Map<FileRole, T[]>();
  for (const f of files) {
    const role = roleOf(f.path);
    const list = byRole.get(role) ?? [];
    list.push(f);
    byRole.set(role, list);
  }
  return ROLE_ORDER.filter((role) => byRole.has(role)).map((role) => ({ role, files: byRole.get(role)! }));
}

/** Core logic and Tests files start expanded; the other roles start collapsed. */
export function isExpandedByRole(role: FileRole): boolean {
  return role === "core" || role === "tests";
}

/**
 * Initial expansion on the Files changed tab: by role, but a file with findings
 * or a `sensitive` file always starts open. `role` is null when roles are
 * unavailable (smart diff request failed): then there is no sensitive info either,
 * so only files with findings start open. File size never counts.
 */
export function startsExpanded(role: FileRole | null, findingCount: number, sensitive = false): boolean {
  return findingCount > 0 || sensitive || (role != null && isExpandedByRole(role));
}
