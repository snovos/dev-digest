---
name: response-schema
description: Rules for judging changes to the shape of API responses — fields, types, nullability, required-ness, enums, formats, nesting, collections, and response headers. Use when a diff changes any schema, type, serializer, or handler code that determines what the server sends back.
---

# Response Schema

## Definition

The **response schema** is everything a client can observe in a response: the set of fields, their names, types, formats, nullability, presence, enum values, nesting, array/object structure, and the response headers and content types.

Clients deserialize responses into typed models, validate them, and branch on their values. Any change that makes a previously valid client-side assumption false is a breaking change.

## The core rule

**Responses may only promise more, never less.**

- A client must still find every field it found before, in the same place, with the same type, under the same conditions.
- A value that a client previously could not receive must not suddenly appear (unless the contract explicitly said "expect unknown values").

## Classification

### BREAKING
| Change | Why |
|---|---|
| Removing a field | Clients reading it get `undefined`/`null`/crash |
| Renaming a field | Same as removal |
| Changing a field's type (`string` → `number`, `object` → `array`, `int32` → `string`) | Typed deserializers fail; dynamic clients mis-compute |
| Changing format (`date` → `date-time`, ISO-8601 → epoch, cents → dollars) | Parsing or arithmetic silently goes wrong |
| Making a field nullable (`null` now possible) | Clients that dereference it crash |
| Making an always-present field optional/conditional | Same as nullable for most clients |
| Moving a field (flattening or nesting: `user.name` → `user.profile.name`) | Path lookups fail |
| Changing a single value to a collection or the reverse | Shape mismatch |
| Removing an enum value the server used to return *and* clients may branch on, when replacing it with another value | Clients' switch statements hit the default branch |
| Changing response `Content-Type` | Parsers break |
| Wrapping or unwrapping the payload (`[...]` → `{ "data": [...] }`) | Top-level shape change |
| Changing the ID type or encoding (`int` → UUID string) | Storage and comparisons break |

### RISKY
| Change | Why |
|---|---|
| Adding a new enum value to a response field | Exhaustive client switches and strict code generators fail. Safe **only** if the contract explicitly documents the enum as open/extensible |
| Changing numeric precision or range (larger numbers, more decimals) | Can overflow 32-bit ints or JS `Number` (> 2^53) |
| Changing ordering of array elements or object keys clients may rely on | Hyrum's Law |
| Adding a field to an object whose schema has `additionalProperties: false` and is used client-side for strict validation | Strict validators reject the response |
| Returning an empty array where `null` was returned before (or the reverse) | Many clients check one but not the other |
| Changing string casing or formatting of values (`"ACTIVE"` → `"active"`) | String comparisons fail |

### SAFE
- Adding a new optional field
- Making a nullable field non-nullable
- Making an optional field always present
- Removing an enum value the server **never** returns any more, when clients only read it (no input echo)
- Adding a new response header
- Narrowing a value's range (fewer possible values) when the type stays the same

## Nullability and presence — treat as distinct

These are four different contracts. Moving from a stricter row to a looser one is breaking:

| Contract | Meaning | Strictness |
|---|---|---|
| Required, non-null | Always present, never `null` | Strictest |
| Required, nullable | Always present, may be `null` | ↓ |
| Optional, non-null | May be absent; if present, not `null` | ↓ |
| Optional, nullable | May be absent or `null` | Loosest |

## Language-specific gotchas to check
- **JavaScript clients:** integers > 2^53 lose precision. Serialize 64-bit IDs as strings.
- **Protobuf:** changing a field number, or reusing a deleted field number, is breaking. Mark removed numbers as `reserved`.
- **GraphQL:** changing `String!` to `String` on an output field is breaking (loosens); the reverse is safe. Inputs are the opposite.
- **Generated SDKs:** a new enum value in a closed enum can throw at deserialization in Java, Kotlin, Swift, and C#.

## Examples

### Example 1 — Field made nullable

```diff
  User:
    required: [id, email]
    properties:
      email:
-       type: string
+       type: [string, "null"]
```

**Bad review**
> Allowing `null` is more flexible, so it's a looser schema and therefore compatible.

**Good review**
> **BREAKING** — `GET /users/{id}` → `200.email` is now nullable. Looser *output* is breaking: clients calling `user.email.toLowerCase()` will crash on `null`. "Looser is safer" is true for inputs only.
> **Fix:** keep `email` non-null; if some users truly lack an email, add a new optional field (e.g. `primaryEmail`) and deprecate `email` with a sentinel strategy documented for the next major.

### Example 2 — Type change for an ID

```diff
  Order:
    properties:
      id:
-       type: integer
-       format: int64
+       type: string
+       format: uuid
```

**Bad review**
> UUIDs are better practice, approved.

**Good review**
> **BREAKING** — `Order.id` changes from `int64` to `uuid` string in all responses. Typed clients fail to deserialize; clients storing IDs in integer columns break; any URL built from cached IDs 404s.
> **Fix:** add `uuid` as a new field alongside `id`, accept both forms in path params, deprecate `id`, and switch in the next major.

### Example 3 — New enum value in a response

```diff
  status:
    type: string
-   enum: [pending, paid, refunded]
+   enum: [pending, paid, refunded, partially_refunded]
```

**Bad review**
> **BREAKING** — enum changed. Requires major.

**Also bad**
> Adding values is additive. SAFE, minor bump, no notes.

**Good review**
> **RISKY** — `Payment.status` can now return `partially_refunded`. Compatible by the spec (additive), but generated SDKs with closed enums (Java, Swift, Kotlin) may throw on unknown values, and client `switch` statements fall to the default branch. Check whether the API docs declare this enum as extensible.
> **Fix:** if the enum is documented as open, ship as MINOR with a changelog note. If not, document it as open now, and consider gating the new value behind an opt-in header until the next major.

### Example 4 — Payload wrapped in an envelope

```diff
- responses: { 200: { schema: { type: array, items: $ref: Order } } }
+ responses: { 200: { schema: { type: object, properties: { data: { type: array, items: $ref: Order } }, next_cursor: { type: string } } } }
```

**Bad review**
> Adding pagination metadata is additive.

**Good review**
> **BREAKING** — `GET /orders` top-level response changes from array to object. Every client iterating the body directly breaks.
> **Fix:** keep the array response on the current version; expose pagination via `Link` / `X-Next-Cursor` headers (additive, SAFE), or introduce the enveloped shape at a new version.

### Example 5 — Safe change

```diff
  User:
    properties:
+     avatar_url:
+       type: string
+       format: uri
```

**Bad review**
> New field on a public model, needs major version to be safe.

**Good review**
> **SAFE** — new optional output field. MINOR bump. (Only flag if `User` is declared with `additionalProperties: false` and clients are known to validate strictly.)
