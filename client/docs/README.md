# client — module documentation

**Package:** `@devdigest/web` · Next.js 15 (App Router), React 19, TanStack Query, next-intl

For the rules Claude must follow when editing, see [`../AGENTS.md`](../AGENTS.md). For setup
and the route map, see [`../README.md`](../README.md).

## Overview

- **Pages stay thin:** `src/app/**/page.tsx` composes feature folders. Feature logic lives in
  colocated `_components/<Name>/` folders, each with its own `*.test.tsx`.
- **Data:** all server data goes through hooks in `src/lib/hooks/*`, which call `src/lib/api.ts`.
  Components do not call `fetch` directly.
- **Shared UI:** primitives are vendored in `src/vendor/ui` (`@devdigest/ui`); contracts in
  `src/vendor/shared`. They are copies of the server's contracts and must be kept in sync.
- **Strings:** UI text lives in `messages/en/*.json` (next-intl).
- **App shell:** navigation, breadcrumbs and shortcuts live in `src/components/app-shell`.

## Commands

- Dev server: `pnpm dev` (`:3000`); tests: `pnpm test`; typecheck: `pnpm typecheck`

## Index

- `react-front-practices.md` — where components, constants, helpers, business logic and state belong; Next.js App Router boundaries; sources
_Add a line per document as it is written, for example:_
- `architecture.md` — page → hook → API data flow
- `adding-a-feature.md` — step-by-step for a new `_components/<Name>/` feature
