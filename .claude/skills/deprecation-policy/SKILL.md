---
name: deprecation-policy
description: Defines the required lifecycle for retiring any part of a public API — announce, mark, keep working, monitor, then remove only in a major version. Use when a diff removes or replaces a contract element, adds a deprecated marker, or removes something previously deprecated.
---

# Deprecation Policy

## Definition

**Deprecation** is a public, machine-readable and human-readable notice that a contract element will be removed in a future major version, while it keeps working exactly as before in the meantime.

Deprecation is a promise in two parts:
1. *It still works.* A deprecated element behaves identically until removal.
2. *It will go away, and here's what to use instead.* The notice names a replacement and a removal timeline.

Quiet deletion — removing or changing an element without this notice — is never acceptable for a public contract, no matter how little the element is used.

## Lifecycle

Every retirement passes through these stages, in order. Skipping a stage is a finding.

| Stage | What must exist | Version |
|---|---|---|
| **1. Replacement available** | The new field / param / endpoint ships first, or the notice explains there is no replacement and why | MINOR |
| **2. Marked deprecated** | Machine-readable marker + human-readable notice (see below) | MINOR (same or later release as stage 1) |
| **3. Grace period** | Element keeps working unchanged. Usage is monitored. Consumers are notified directly when known | — |
| **4. Removal** | Only after the grace period ends **and** in a MAJOR release | MAJOR |

**Minimum grace period:** use the project's documented policy. If none exists, assume **6 months** for public APIs and **at least one full major-version cycle** for published SDKs, and recommend the project write the policy down.

## Required markers

A deprecation is complete only when **all** applicable markers are present:

**In the contract**
- OpenAPI: `deprecated: true` on the operation, parameter, or schema property
- JSON Schema: `"deprecated": true`
- GraphQL: `@deprecated(reason: "Use `newField`. Removal in v4 (2027-06-01).")`
- Protobuf: `[deprecated = true]` on the field; on removal, add the field number and name to `reserved`
- SDK code: `@Deprecated` / `[Obsolete]` / `@deprecated` JSDoc / `warnings.warn(..., DeprecationWarning)`

**In the description** — every notice states:
1. What replaces it (or "no replacement" with a reason)
2. When it will be removed (date or version)
3. Link to migration guide, if migration is non-trivial

**At runtime (for HTTP endpoints and parameters)**
- `Deprecation` header (RFC 9745), e.g. `Deprecation: @1767225600`
- `Sunset` header (RFC 8594) with the removal date
- `Link: <https://docs.example.com/migrate>; rel="deprecation"` where available

**Out of band**
- Changelog entry under "Deprecated"
- Direct notice to known consumers when usage telemetry identifies them

## Rules

1. **No removal without prior deprecation.** If the diff removes an element that was never marked deprecated in a released version, that's a finding of its own — on top of the `BREAKING` finding.
2. **No removal outside a major release.** Even after the grace period (see `semver-discipline`).
3. **Deprecated means unchanged.** Changing the behavior, type, or validation of a deprecated element is a breaking change, not part of the deprecation.
4. **Replacement first.** Don't deprecate something whose replacement doesn't exist yet. Clients can't migrate to nothing.
5. **Check usage before removal.** Ask for telemetry showing usage of the deprecated element. Non-zero usage at the sunset date means notify and consider extending — don't silently remove.
6. **Renames are deprecations.** Renaming a field = add new name + deprecate old name + remove old name in next major.
7. **Dates and versions must be concrete.** "Will be removed soon" or "in a future version" is not a valid notice.

## Examples

### Example 1 — Quiet deletion

```diff
  User:
    properties:
      id: { type: string }
-     username: { type: string }
      handle: { type: string }
```

**Bad review**
> `handle` replaced `username` a while ago, so cleaning up the old field makes sense.

**Good review**
> **BREAKING** — `User.username` removed from all responses.
> **Deprecation checklist:**
> ❌ `username` was never marked `deprecated` in a released version
> ❌ No `Sunset`/`Deprecation` headers were ever served
> ❌ No changelog entry under "Deprecated"
> ✅ Replacement (`handle`) already exists
> **Fix:** restore `username`, mark it `deprecated: true` with description "Use `handle`. Removed in v5.0 (no earlier than 2027-06-01).", add a changelog entry, and remove it in v5.

### Example 2 — Incomplete deprecation marker

```diff
  /reports/legacy:
    get:
+     deprecated: true
```

**Bad review**
> Marked as deprecated. ✅

**Good review**
> Partial deprecation of `GET /reports/legacy`.
> ✅ `deprecated: true` set
> ❌ No description naming the replacement or removal date
> ❌ No `Deprecation` / `Sunset` response headers
> ❌ No changelog entry
> **Fix:** add `description: "Deprecated. Use GET /reports?format=legacy. Sunset 2027-06-01."`, emit `Deprecation` and `Sunset` headers from the handler, add a changelog entry. Bump: MINOR.

### Example 3 — Behavior change disguised as deprecation

```diff
  limit:
    deprecated: true
    description: Use `page_size` instead.
    type: integer
-   maximum: 1000
+   maximum: 100
```

**Bad review**
> It's deprecated anyway, tightening it nudges people to migrate.

**Good review**
> **BREAKING** — input `limit` maximum narrowed from 1000 to 100. Deprecated elements must keep working unchanged until removal. Clients sending `limit=500` now get `400`.
> **Fix:** restore `maximum: 1000`. If the server must cap load, apply the cap to `page_size` only, and document the deprecation's removal version.

### Example 4 — GraphQL, good deprecation

```diff
  type Product {
-   price: Float
+   price: Float @deprecated(reason: "Use `priceMoney`. Removal in schema v4 (2027-06-01).")
+   priceMoney: Money!
  }
```

**Bad review**
> **BREAKING** — `price` changed.

**Good review**
> **SAFE** — `priceMoney` added; `price` deprecated with replacement and concrete removal date, and still resolves as before.
> ✅ Replacement shipped in the same release
> ✅ `@deprecated` reason names replacement and date
> ❓ Confirm a changelog entry and usage monitoring for `price`
> Bump: MINOR.

### Example 5 — Protobuf removal done right

```diff
  message Invoice {
-   string legacy_code = 4 [deprecated = true];
+   reserved 4;
+   reserved "legacy_code";
    string code = 7;
  }
```
(Released as `billing.v2` major; `legacy_code` was deprecated in `v1.6`, 9 months ago.)

**Bad review**
> Field removed — BREAKING, request changes.

**Good review**
> **BREAKING, expected** — `legacy_code` removed in a MAJOR release after a 9-month deprecation. Field number 4 and name are `reserved`, preventing reuse.
> ✅ Deprecated in a prior release
> ✅ Grace period exceeded
> ✅ Removed in MAJOR
> ✅ Field number reserved
> Approve, provided the changelog lists the removal under "Removed".
