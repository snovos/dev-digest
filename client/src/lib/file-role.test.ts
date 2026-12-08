import { describe, it, expect } from "vitest";
import { SmartDiffRole } from "@devdigest/shared";
import type { SmartDiff } from "@devdigest/shared";
import {
  ROLE_ORDER,
  groupFilesByRole,
  isExpandedByRole,
  roleMap,
  sensitivePaths,
  startsExpanded,
  type FileRole,
} from "./file-role";

describe("ROLE_ORDER", () => {
  it("matches the vendored SmartDiffRole enum", () => {
    expect([...ROLE_ORDER]).toEqual(SmartDiffRole.options);
  });
});

describe("roleMap", () => {
  it("maps each path in the response to its group's role", () => {
    const file = (path: string) => ({ path, additions: 1, deletions: 0, pseudocode_summary: null, finding_lines: [] });
    const sd: SmartDiff = {
      groups: [
        { role: "core", files: [file("src/a.ts")] },
        { role: "docs", files: [file("src/odd.ts")] },
      ],
      split_suggestion: { too_big: false, total_lines: 2, proposed_splits: [] },
    };
    const map = roleMap(sd);
    expect(map.get("src/a.ts")).toBe("core");
    expect(map.get("src/odd.ts")).toBe("docs");
    expect(map.has("src/missing.ts")).toBe(false);
  });
});

describe("sensitivePaths", () => {
  it("collects only the paths the server marked sensitive", () => {
    const sd: SmartDiff = {
      groups: [
        {
          role: "wiring",
          files: [
            { path: ".github/workflows/ci.yml", additions: 1, deletions: 0, finding_lines: [], sensitive: true },
            { path: "src/server.ts", additions: 1, deletions: 0, finding_lines: [], sensitive: false },
            { path: "package.json", additions: 1, deletions: 0, finding_lines: [] },
          ],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 3, proposed_splits: [] },
    };
    expect([...sensitivePaths(sd)]).toEqual([".github/workflows/ci.yml"]);
  });
});

describe("groupFilesByRole", () => {
  it("orders groups core → tests → wiring → docs → boilerplate, keeps relative order, drops empty groups", () => {
    const roles: Record<string, FileRole> = {
      "README.md": "docs",
      "src/a.test.ts": "tests",
      "pnpm-lock.yaml": "boilerplate",
    };
    const files = [
      { path: "README.md" },
      { path: "src/b.ts" },
      { path: "src/a.test.ts" },
      { path: "src/a.ts" },
      { path: "pnpm-lock.yaml" },
    ];
    expect(groupFilesByRole(files, (p) => roles[p] ?? "core").map((g) => [g.role, g.files.map((f) => f.path)])).toEqual([
      ["core", ["src/b.ts", "src/a.ts"]],
      ["tests", ["src/a.test.ts"]],
      ["docs", ["README.md"]],
      ["boilerplate", ["pnpm-lock.yaml"]],
    ]);
  });
});

describe("initial expansion", () => {
  it("opens core and tests by role, and any file with findings", () => {
    expect(isExpandedByRole("core")).toBe(true);
    expect(isExpandedByRole("tests")).toBe(true);
    expect(isExpandedByRole("wiring")).toBe(false);
    expect(startsExpanded("wiring", 0)).toBe(false);
    expect(startsExpanded("wiring", 1)).toBe(true);
  });

  it("opens a sensitive file whatever its role (AC26)", () => {
    expect(startsExpanded("wiring", 0, true)).toBe(true);
    expect(startsExpanded("boilerplate", 0, true)).toBe(true);
    expect(startsExpanded("wiring", 0, false)).toBe(false);
  });

  it("opens only files with findings when roles are unavailable", () => {
    expect(startsExpanded(null, 0)).toBe(false);
    expect(startsExpanded(null, 2)).toBe(true);
  });
});
