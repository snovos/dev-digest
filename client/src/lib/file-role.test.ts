import { describe, it, expect } from "vitest";
import { classifyFileRole, groupFilesByRole, isExpandedByRole, startsExpanded } from "./file-role";

describe("classifyFileRole", () => {
  it("classifies the spec's example paths (AC4)", () => {
    const cases: [string, string][] = [
      ["pnpm-lock.yaml", "boilerplate"],
      ["src/__snapshots__/a.test.ts.snap", "boilerplate"],
      ["README.md", "docs"],
      ["src/a.test.ts", "tests"],
      ["src/api/public/index.ts", "wiring"],
      ["src/server.ts", "wiring"],
      ["src/config.ts", "wiring"],
      ["vite.config.ts", "wiring"],
      ["src/billing.ts", "core"],
    ];
    for (const [path, role] of cases) expect([path, classifyFileRole(path)]).toEqual([path, role]);
  });

  it("matches case-insensitively and by whole directory segment", () => {
    expect(classifyFileRole("docs/Guide.MD")).toBe("docs");
    expect(classifyFileRole("server/src/db/migrations/0001.sql")).toBe("boilerplate");
    expect(classifyFileRole("LICENSE")).toBe("docs");
    expect(classifyFileRole(".github/workflows/ci.yml")).toBe("wiring");
    expect(classifyFileRole("src/latest/thing.ts")).toBe("core");
    expect(classifyFileRole("src/builder.ts")).toBe("core");
  });
});

describe("groupFilesByRole", () => {
  it("orders groups core → tests → wiring → docs → boilerplate, keeps relative order, drops empty groups", () => {
    const files = [
      { path: "README.md" },
      { path: "src/b.ts" },
      { path: "src/a.test.ts" },
      { path: "src/a.ts" },
      { path: "pnpm-lock.yaml" },
    ];
    expect(groupFilesByRole(files).map((g) => [g.role, g.files.map((f) => f.path)])).toEqual([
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
    expect(startsExpanded("src/server.ts", 0)).toBe(false);
    expect(startsExpanded("src/config.ts", 1)).toBe(true);
  });
});
