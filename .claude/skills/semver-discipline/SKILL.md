---
name: semver-discipline
description: Decides which semantic version bump (MAJOR, MINOR, PATCH, or NONE) a public API change requires, and flags mismatches between the required bump and the one declared in the diff. Use on every diff that changes a public contract, after classifying findings with the other skills.
---

# Semver Discipline

## Definition

A version number `MAJOR.MINOR.PATCH` is a promise to clients about what changed:

- **MAJOR** — at least one change can break a correctly written existing client.
- **MINOR** — new capabilities were added; every existing client keeps working unchanged.
- **PATCH** — no contract change; only bug fixes that do not alter documented or relied-upon behavior.
- **NONE** — the change does not reach the wire or the published SDK at all.

The version is decided by the contract change, not by the size of the diff, the effort spent, the marketing calendar, or how many people are affected.

## Decision rule

Take the most severe finding from the review and map it:

| Most severe finding | Required bump |
|---|---|
| Any `BREAKING` | **MAJOR** |
| Any `RISKY` that the author confirms will break known clients | **MAJOR** |
| Any other `RISKY` | **MINOR** (with changelog note) |
| Any additive change (new endpoint, optional field, new optional param, new enum value in an open enum) | **MINOR** |
| A new `deprecated` marker (nothing removed yet) | **MINOR** |
| Behavior fix that does not change the documented contract and no client could reasonably depend on the old behavior | **PATCH** |
| Docs-only, internal refactor, or no wire change | **NONE** (or PATCH if the project versions docs) |

One `BREAKING` change in a diff of fifty safe ones still makes the release a **MAJOR**.

## Rules

1. **The highest bump wins.** Bumps don't average out.
2. **Reset lower parts.** MAJOR resets MINOR and PATCH to 0; MINOR resets PATCH to 0. `2.4.3` + MAJOR = `3.0.0`.
3. **Removal of a deprecated element is still MAJOR.** Deprecation gives clients time; it does not make the eventual removal compatible.
4. **Pre-1.0 (`0.y.z`) is not a free pass.** If clients exist in production, apply the same rules with MINOR acting as MAJOR, and say so. Recommend moving to `1.0.0` once there are external consumers.
5. **Every versioned artifact must agree.** `info.version` in OpenAPI, URL prefix (`/v2`), SDK package version, and changelog entries must reflect the same decision. A URL prefix change (`/v1` → `/v2`) is required only for MAJOR.
6. **A wrong bump is itself a finding.** Under-bumping (MAJOR change shipped as MINOR) is **BREAKING**. Over-bumping (MINOR change shipped as MAJOR) is a note: it forces needless client migration and erodes trust in version numbers.
7. **Don't hide breaks behind flags without a version.** A feature flag or header that changes the default behavior for existing clients is the same as shipping the break.

## Where to look for the declared version
- OpenAPI: `info.version`
- GraphQL: schema changelog or package version of the published schema
- Protobuf: package name (`acme.billing.v1`) and the published module version
- SDKs: `package.json`, `pyproject.toml`, `Cargo.toml`, `build.gradle`, `*.csproj`
- URL prefix in route definitions
- `CHANGELOG.md` entries

If no version is declared in the diff, report `diff declares: none` and state the required bump.

## Examples

### Example 1 — Breaking change labeled as minor

```diff
  info:
-   version: 2.3.1
+   version: 2.4.0
  ...
  Order:
    properties:
-     total_cents: { type: integer }
+     total: { type: number }
```

**Bad review**
> Version bumped, looks good.

**Good review**
> **Required bump: MAJOR** (diff declares: MINOR `2.4.0`) — **MISMATCH**. Renaming `total_cents` → `total` and changing `integer` → `number` is BREAKING (see `response-schema`). Shipping this as `2.4.0` will break clients that pin `^2`.
> **Fix:** either keep `total_cents` and add `total` alongside it (stays MINOR), or bump to `3.0.0` with a migration note.

### Example 2 — Removal of an already-deprecated field

```diff
- legacy_status:
-   deprecated: true
-   type: string
  info:
-   version: 3.6.0
+   version: 3.7.0
```

**Bad review**
> It was deprecated for six months, so removing it is expected and MINOR is fine.

**Good review**
> **Required bump: MAJOR** (diff declares: MINOR `3.7.0`) — **MISMATCH**. Deprecation gives notice; it does not make removal compatible. Clients still reading `legacy_status` will break. Release as `4.0.0`, or keep the field until the next planned major.

### Example 3 — Purely additive change

```diff
+ /invoices/{id}/pdf:
+   get: ...
  info:
-   version: 1.8.2
+   version: 2.0.0
```

**Bad review**
> New endpoint means big change, MAJOR is the safe choice.

**Good review**
> **Required bump: MINOR** (diff declares: MAJOR `2.0.0`) — **MISMATCH (over-bump)**. A new endpoint breaks no one. A major bump forces every client to evaluate a migration that doesn't exist. Use `1.9.0`.

### Example 4 — Internal refactor

```diff
- def get_user(id): return db.query(User).get(id)
+ def get_user(id): return user_repo.find(id)
```
(Serializer and response unchanged.)

**Bad review**
> Code changed in the handler for a public endpoint, bump PATCH to be safe.

**Good review**
> **Required bump: NONE** (diff declares: none) — match. No change to wire format or observable behavior.

### Example 5 — Pre-1.0 API with real users

```diff
  info:
-   version: 0.9.4
+   version: 0.9.5
  # removes `GET /reports/legacy`
```

**Bad review**
> Pre-1.0, anything goes.

**Good review**
> **Required bump: MINOR at minimum → `0.10.0`** (diff declares: PATCH) — **MISMATCH**. Under semver, 0.x has no compatibility guarantee, but by convention MINOR signals breaking changes in 0.x, and the endpoint is in production use. Recommend releasing `1.0.0` soon so clients get real compatibility guarantees.
