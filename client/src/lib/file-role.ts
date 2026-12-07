/**
 * File roles for the Smart Diff (Files changed tab). A role is decided from the
 * path only, first match wins, case-insensitive:
 * boilerplate → docs → tests → wiring → core. See `client/specs/smart-diff.md`.
 */
export type FileRole = "core" | "tests" | "wiring" | "docs" | "boilerplate";

/** Display order of the role groups (reviewer-friendly: substance first). */
export const ROLE_ORDER: readonly FileRole[] = ["core", "tests", "wiring", "docs", "boilerplate"];

const LOCK_FILES = new Set(["pnpm-lock.yaml", "package-lock.json", "yarn.lock"]);
const CODE_EXT = "(?:ts|tsx|js|jsx|mjs|cjs|mts|cts)";
const BARREL_RE = /^index\.(?:ts|tsx|js|jsx|mjs|cjs)$/;
const ENTRY_RE = new RegExp(`^(?:server|app|main)\\.${CODE_EXT}$`);

/** True when `dir` is a whole directory segment of `path` (lower-cased). */
function hasDir(path: string, dir: string): boolean {
  return path.startsWith(`${dir}/`) || path.includes(`/${dir}/`);
}

function isBoilerplate(path: string, name: string): boolean {
  return (
    LOCK_FILES.has(name) ||
    name.endsWith(".lock") ||
    name.endsWith(".snap") ||
    hasDir(path, "__snapshots__") ||
    name.includes(".generated.") ||
    name.includes(".pb.") ||
    name.includes(".min.") ||
    hasDir(path, "dist") ||
    hasDir(path, "build") ||
    hasDir(path, "migrations")
  );
}

function isDocs(path: string, name: string): boolean {
  return (
    /\.(?:md|mdx|rst|txt)$/.test(name) ||
    hasDir(path, "docs") ||
    name.startsWith("license") ||
    name.startsWith("changelog")
  );
}

function isTests(path: string, name: string): boolean {
  return (
    name.includes(".test.") ||
    name.includes(".spec.") ||
    hasDir(path, "__tests__") ||
    hasDir(path, "test") ||
    hasDir(path, "tests") ||
    hasDir(path, "e2e")
  );
}

function isWiring(path: string, name: string): boolean {
  return (
    BARREL_RE.test(name) ||
    ENTRY_RE.test(name) ||
    name.startsWith("config.") ||
    name.includes(".config.") ||
    name === ".env.example" ||
    name === "package.json" ||
    /^tsconfig.*\.json$/.test(name) ||
    name === "dockerfile" ||
    /^docker-compose.*\.ya?ml$/.test(name) ||
    hasDir(path, ".github")
  );
}

/** Classify one changed file by its path. */
export function classifyFileRole(path: string): FileRole {
  const p = path.toLowerCase();
  const name = p.slice(p.lastIndexOf("/") + 1);
  if (isBoilerplate(p, name)) return "boilerplate";
  if (isDocs(p, name)) return "docs";
  if (isTests(p, name)) return "tests";
  if (isWiring(p, name)) return "wiring";
  return "core";
}

export interface RoleGroup<T> {
  role: FileRole;
  files: T[];
}

/** Group files by role in `ROLE_ORDER`, keeping the original relative order. Empty groups are dropped. */
export function groupFilesByRole<T extends { path: string }>(files: T[]): RoleGroup<T>[] {
  const byRole = new Map<FileRole, T[]>();
  for (const f of files) {
    const role = classifyFileRole(f.path);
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

/** Initial expansion on the Files changed tab: by role, but a file with findings always starts open. */
export function startsExpanded(path: string, findingCount: number): boolean {
  return findingCount > 0 || isExpandedByRole(classifyFileRole(path));
}
