import { z } from 'zod';
import type { ChatMessage, Intent, IntentSource, LLMProvider } from '@devdigest/shared';
import { INJECTION_GUARD, wrapUntrusted } from './prompt.js';

/**
 * PR intent classifier — pure.
 *
 * Builds ONE prompt from PR metadata (title, description, commits, linked
 * issue, ticket keys as text, URL text, linked doc contents, changed files and
 * their hunk headers — never diff bodies) and makes ONE structured call through
 * the injected LLMProvider. Every PR-derived block is wrapped as untrusted data.
 * The caller (server) does all I/O: reading the row, GitHub, and the clone.
 */

// ---- Caps (spec: client/specs/pr-intent.md, "Detection inputs" §2) ----
export const INTENT_CAPS = {
  descriptionChars: 4000,
  commits: 30,
  issueBodyChars: 3000,
  files: 150,
  hunkHeadersPerFile: 12,
  docs: 5,
  docChars: 4000,
  docsTotalChars: 12000,
  urls: 10,
  listItems: 8,
} as const;

/** Canonical source order (also the UI chip order). */
const SOURCE_ORDER: IntentSource[] = [
  'description',
  'linked_issue',
  'ticket_ref',
  'linked_doc',
  'commits',
  'title',
  'diff_structure',
];

// ---- Extractors ----

/** Hunk header lines (`@@ -a,b +c,d @@ <section>`) of a single file's patch text. */
export function hunkHeaderLines(patch: string): string[] {
  return patch.split('\n').filter((l) => l.startsWith('@@'));
}

/**
 * Per `diff --git` file of a raw unified diff, keep only its hunk header lines.
 * Body lines (` `, `+`, `-`) are discarded — they never reach the classifier.
 */
export function extractHunkHeaders(rawDiff: string): { path: string; headers: string[] }[] {
  const out: { path: string; headers: string[] }[] = [];
  let current: { path: string; headers: string[] } | null = null;
  for (const line of rawDiff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      const m = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
      current = { path: m?.[2] ?? line.slice('diff --git '.length), headers: [] };
      out.push(current);
    } else if (current && line.startsWith('@@')) {
      current.headers.push(line);
    }
  }
  return out;
}

const CLOSING_REF = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)\b/gi;
const PLAIN_REF = /(?:^|[^\w&/#])#(\d+)\b/g;

/** Issue numbers referenced in text: closing keywords first, then plain `#N`. De-duplicated. */
export function extractIssueRefs(text: string | null | undefined): number[] {
  if (!text) return [];
  const seen = new Set<number>();
  const out: number[] = [];
  const add = (n: number) => {
    if (n > 0 && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  };
  for (const m of text.matchAll(CLOSING_REF)) add(Number(m[1]));
  for (const m of text.matchAll(PLAIN_REF)) add(Number(m[1]));
  return out;
}

const TICKET_KEY = /\b[A-Z][A-Z0-9]+-\d+\b/g;

/** Tracker keys like `PAY-123`, as text only. De-duplicated, first-seen order. */
export function extractTicketKeys(...texts: (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const t of texts) {
    if (!t) continue;
    for (const m of t.matchAll(TICKET_KEY)) if (!out.includes(m[0])) out.push(m[0]);
  }
  return out;
}

const MD_LINK_TARGET = /\[[^\]]*\]\(\s*<?([^)\s>]+)>?[^)]*\)/g;
const MD_PATH = /(?:^|[\s(`'"<[])((?:[\w.~-]*\/)*[\w.-]+\.mdx?)(?=$|[^\w])/gm;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Markdown doc paths (`*.md`, `*.mdx`) mentioned in text, including Markdown
 * link targets. URLs are excluded. Unsafe paths are NOT filtered here — the
 * caller must apply `isSafeRepoPath` before reading.
 */
export function extractDocPaths(...texts: (string | null | undefined)[]): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    const p = raw.split('#')[0]!.replace(/^\.\//, '');
    if (!p || HAS_SCHEME.test(p) || p.startsWith('//')) return;
    if (!/\.mdx?$/i.test(p)) return;
    if (!out.includes(p)) out.push(p);
  };
  for (const t of texts) {
    if (!t) continue;
    for (const m of t.matchAll(MD_LINK_TARGET)) add(m[1]!);
    for (const m of t.matchAll(MD_PATH)) add(m[1]!);
  }
  return out;
}

const URL_RE = /\bhttps?:\/\/[^\s<>()"'`\]]+/g;

/** External links (`http://`, `https://`) in text — passed to the model as text only. */
export function extractUrls(text: string | null | undefined): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const m of text.matchAll(URL_RE)) {
    const u = m[0].replace(/[.,;:!?]+$/, '');
    if (!out.includes(u)) out.push(u);
  }
  return out;
}

const DOC_FOLDER = /(^|\/)(specs?|plans?|rfcs?|adr|docs)\//i;
const DOC_NAME = /\.(spec|plan)\.mdx?$/i;

/** A changed Markdown file that counts as a linked spec/doc (spec "Detection inputs" §1). */
export function isLinkedDocPath(path: string): boolean {
  if (!/\.mdx?$/i.test(path)) return false;
  return DOC_FOLDER.test(path) || DOC_NAME.test(path);
}

/** Reject absolute paths, `..` segments, backslashes and NUL before any read. */
export function isSafeRepoPath(path: string): boolean {
  if (!path || path.includes('\0') || path.includes('\\')) return false;
  if (path.startsWith('/') || path.startsWith('~') || /^[a-z]:/i.test(path)) return false;
  return !path.split('/').some((seg) => seg === '..');
}

// ---- Prompt ----

export interface IntentFileInput {
  path: string;
  additions: number;
  deletions: number;
  /** Hunk header lines only (`@@ … @@ <section>`). */
  hunkHeaders: string[];
}

export interface IntentInput {
  title: string;
  description?: string | null;
  branch?: string | null;
  commits?: string[];
  issue?: { number: number; title: string; body?: string | null } | null;
  files: IntentFileInput[];
  /** Linked doc contents, already read by the caller from a safe path. */
  docs?: { path: string; content: string }[];
}

export interface IntentPromptComponent {
  name: string;
  chars: number;
  /** Present when a token counter was injected. */
  tokens?: number;
}

export interface IntentPromptOptions {
  /** Injected token counter (e.g. the server's tokenizer). Kept pure: no I/O. */
  countTokens?: (text: string) => number;
  /**
   * Language the summary and scope items are written in: the reviewer's language,
   * supplied by trusted config, never taken from PR content. Defaults to English.
   */
  language?: string;
}

/** Default output language for the intent (the app ships a single `en` locale). */
export const DEFAULT_INTENT_LANGUAGE = 'English';

/** Plain language names only ("English", "Brazilian Portuguese"); anything else falls back. */
function outputLanguage(language: string | undefined): string {
  const l = (language ?? '').trim();
  return /^[\p{L} ()-]{2,40}$/u.test(l) ? l : DEFAULT_INTENT_LANGUAGE;
}

export interface IntentPrompt {
  messages: ChatMessage[];
  components: IntentPromptComponent[];
  sources: IntentSource[];
  fallback: boolean;
  /** Docs actually included (after caps), for logging — no contents. */
  docs: { path: string; chars: number }[];
  /** Sum of component tokens when a counter was injected, else null. */
  tokenEstimate: number | null;
}

const INTENT_SYSTEM =
  'You determine the intent of a pull request from its metadata. Return JSON with:\n' +
  '- summary: ONE sentence saying what the PR is trying to do.\n' +
  '- in_scope: up to 8 short items naming the code areas or behaviours the PR intends to change.\n' +
  '- out_of_scope: up to 8 short items naming adjacent areas or behaviours the PR does not ' +
  'intend to change (explicitly excluded, or clearly outside the task).\n' +
  'Use only the data provided. You see file paths and hunk headers, never diff bodies.';

const FALLBACK_NOTE =
  'There is no PR description, linked issue, ticket reference or linked doc. Infer the intent ' +
  'from the title, commits and the diff structure (file list and hunk headers) only.';

function cap(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) : s;
}

/** Build the classifier prompt. Pure; every PR-derived block is untrusted-wrapped. */
export function buildIntentPrompt(input: IntentInput, opts: IntentPromptOptions = {}): IntentPrompt {
  const title = input.title.trim();
  const description = (input.description ?? '').trim();
  const branch = (input.branch ?? '').trim();
  const commits = (input.commits ?? [])
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, INTENT_CAPS.commits);
  const tickets = extractTicketKeys(title, description, branch);
  const urls = extractUrls(description).slice(0, INTENT_CAPS.urls);

  const docs: { path: string; content: string }[] = [];
  let docBudget = INTENT_CAPS.docsTotalChars;
  for (const d of input.docs ?? []) {
    if (docs.length >= INTENT_CAPS.docs || docBudget <= 0) break;
    const content = cap(d.content, Math.min(INTENT_CAPS.docChars, docBudget));
    if (!content.trim()) continue;
    docs.push({ path: d.path, content });
    docBudget -= content.length;
  }

  const files = input.files.slice(0, INTENT_CAPS.files);
  const issue = input.issue ?? null;

  const has = {
    description: description.length > 0,
    linked_issue: issue != null,
    ticket_ref: tickets.length > 0,
    linked_doc: docs.length > 0,
    commits: commits.length > 0,
    title: title.length > 0,
    diff_structure: files.length > 0,
  } satisfies Record<IntentSource, boolean>;
  const fallback = !has.description && !has.linked_issue && !has.ticket_ref && !has.linked_doc;
  const sources = SOURCE_ORDER.filter((s) => has[s]);

  const language = outputLanguage(opts.language);
  const system =
    `${INTENT_SYSTEM}\n` +
    `Write the summary and every in_scope / out_of_scope item in ${language}, whatever ` +
    `language the PR title, description, commits or docs are written in. Keep code ` +
    `identifiers, file paths and ticket keys as they are.\n\n${INJECTION_GUARD}`;
  const blocks: { name: string; text: string }[] = [];
  if (title) blocks.push({ name: 'title', text: `## PR title\n${wrapUntrusted('pr-title', title)}` });
  if (branch) blocks.push({ name: 'branch', text: `## Branch\n${wrapUntrusted('pr-branch', branch)}` });
  if (description) {
    blocks.push({
      name: 'description',
      text: `## PR description\n${wrapUntrusted('pr-description', cap(description, INTENT_CAPS.descriptionChars))}`,
    });
  }
  if (commits.length > 0) {
    blocks.push({
      name: 'commits',
      text: `## Commit messages\n${wrapUntrusted('pr-commits', commits.map((c) => `- ${c}`).join('\n'))}`,
    });
  }
  if (issue) {
    const body = cap((issue.body ?? '').trim(), INTENT_CAPS.issueBodyChars);
    blocks.push({
      name: 'issue',
      text: `## Linked issue #${issue.number}\n${wrapUntrusted('linked-issue', `${issue.title}${body ? `\n\n${body}` : ''}`)}`,
    });
  }
  if (tickets.length > 0) {
    blocks.push({
      name: 'tickets',
      text: `## Ticket references (text only)\n${wrapUntrusted('ticket-refs', tickets.join(', '))}`,
    });
  }
  if (urls.length > 0) {
    blocks.push({
      name: 'urls',
      text: `## Linked URLs (text only, not fetched)\n${wrapUntrusted('pr-urls', urls.join('\n'))}`,
    });
  }
  // One untrusted block per doc. The path is PR-derived too, so it goes inside the block.
  docs.forEach((d, i) => {
    blocks.push({
      name: `doc:${d.path}`,
      text: `## Linked doc ${i + 1}\n${wrapUntrusted(`linked-doc-${i + 1}`, `path: ${d.path}\n\n${d.content}`)}`,
    });
  });
  if (files.length > 0) {
    const lines = files.map((f) => {
      const headers = f.hunkHeaders.slice(0, INTENT_CAPS.hunkHeadersPerFile);
      return [`${f.path} (+${f.additions} -${f.deletions})`, ...headers.map((h) => `  ${h}`)].join('\n');
    });
    blocks.push({
      name: 'files',
      text: `## Changed files and hunk headers\n${wrapUntrusted('diff-structure', lines.join('\n'))}`,
    });
  }
  if (fallback) blocks.push({ name: 'fallback_note', text: FALLBACK_NOTE });

  const user = blocks.map((b) => b.text).join('\n\n');
  const count = opts.countTokens;
  const components: IntentPromptComponent[] = [{ name: 'system', text: system }, ...blocks].map(
    (b) => ({ name: b.name, chars: b.text.length, ...(count ? { tokens: count(b.text) } : {}) }),
  );
  const tokenEstimate = count ? components.reduce((n, c) => n + (c.tokens ?? 0), 0) : null;

  return {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    components,
    sources,
    fallback,
    docs: docs.map((d) => ({ path: d.path, chars: d.content.length })),
    tokenEstimate,
  };
}

// ---- Output ----

/** The classifier's structured output. `summary` maps to `Intent.intent`. */
export const IntentClassification = z.object({
  summary: z.string(),
  in_scope: z.array(z.string()),
  out_of_scope: z.array(z.string()),
});
export type IntentClassification = z.infer<typeof IntentClassification>;

function normaliseList(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const item = raw.replace(/\s+/g, ' ').trim();
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= INTENT_CAPS.listItems) break;
  }
  return out;
}

/** Trim, de-duplicate and cap each list at 8 items. */
export function normaliseIntent(c: IntentClassification): Intent {
  return {
    intent: c.summary.replace(/\s+/g, ' ').trim(),
    in_scope: normaliseList(c.in_scope),
    out_of_scope: normaliseList(c.out_of_scope),
  };
}

export interface IntentClassificationResult {
  intent: Intent;
  sources: IntentSource[];
  fallback: boolean;
  components: IntentPromptComponent[];
  docs: { path: string; chars: number }[];
  tokenEstimate: number | null;
  model: string;
  tokensIn: number;
  tokensOut: number;
}

/** ONE structured call to the injected LLM. Errors propagate to the caller. */
export async function classifyIntent(
  llm: LLMProvider,
  model: string,
  input: IntentInput,
  opts: IntentPromptOptions = {},
): Promise<IntentClassificationResult> {
  const prompt = buildIntentPrompt(input, opts);
  const res = await llm.completeStructured<IntentClassification>({
    model,
    schema: IntentClassification,
    schemaName: 'IntentClassification',
    messages: prompt.messages,
  });
  return {
    intent: normaliseIntent(res.data),
    sources: prompt.sources,
    fallback: prompt.fallback,
    components: prompt.components,
    docs: prompt.docs,
    tokenEstimate: prompt.tokenEstimate,
    model: res.model || model,
    tokensIn: res.tokensIn,
    tokensOut: res.tokensOut,
  };
}
