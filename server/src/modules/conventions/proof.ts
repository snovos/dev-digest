/**
 * Proof check for convention candidates — pure, no model call.
 *
 * A candidate has proof when its evidence path is one of the sampled files AND
 * its snippet occurs in that file's content. Lines are compared one by one with
 * leading/trailing whitespace ignored (models re-indent code). The stored snippet
 * and line range come from the FILE, never from the model's copy.
 */

export interface ProposedConvention {
  name?: string | undefined;
  rule: string;
  evidence_path: string;
  snippet: string;
  confidence?: number | undefined;
}

export interface ProvenConvention {
  name: string;
  rule: string;
  evidencePath: string;
  evidenceSnippet: string;
  evidenceStartLine: number;
  evidenceEndLine: number;
  confidence: number | null;
}

/** Locate `snippet` in `content`; 1-based inclusive line range plus the file's own text. */
export function locateSnippet(
  content: string,
  snippet: string,
): { startLine: number; endLine: number; text: string } | null {
  const want = trimBlankEdges(snippet.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()));
  if (want.length === 0) return null;
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const have = lines.map((l) => l.trim());
  outer: for (let i = 0; i + want.length <= have.length; i++) {
    for (let j = 0; j < want.length; j++) {
      if (have[i + j] !== want[j]) continue outer;
    }
    return {
      startLine: i + 1,
      endLine: i + want.length,
      text: lines.slice(i, i + want.length).join('\n'),
    };
  }
  return null;
}

function trimBlankEdges(lines: string[]): string[] {
  let a = 0;
  let b = lines.length;
  while (a < b && lines[a] === '') a++;
  while (b > a && lines[b - 1] === '') b--;
  return lines.slice(a, b);
}

/** kebab-case label, max 60 chars. */
export function toConventionName(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

/**
 * Keep only candidates with proof; drop duplicates (same rule text, case- and
 * space-insensitive). Names are made unique within the scan.
 */
export function proveConventions(
  candidates: ProposedConvention[],
  files: Map<string, string>,
): { kept: ProvenConvention[]; dropped: number } {
  const kept: ProvenConvention[] = [];
  const seenRules = new Set<string>();
  const seenNames = new Set<string>();
  let dropped = 0;
  for (const c of candidates) {
    const rule = c.rule.trim();
    const content = files.get(c.evidence_path);
    const found = rule && content !== undefined ? locateSnippet(content, c.snippet) : null;
    if (!found) {
      dropped++;
      continue;
    }
    const ruleKey = rule.toLowerCase().replace(/\s+/g, ' ');
    if (seenRules.has(ruleKey)) {
      dropped++;
      continue;
    }
    seenRules.add(ruleKey);
    const base = toConventionName(c.name?.trim() || rule) || 'convention';
    let name = base;
    for (let n = 2; seenNames.has(name); n++) name = `${base}-${n}`;
    seenNames.add(name);
    kept.push({
      name,
      rule,
      evidencePath: c.evidence_path,
      evidenceSnippet: found.text,
      evidenceStartLine: found.startLine,
      evidenceEndLine: found.endLine,
      confidence:
        typeof c.confidence === 'number' && c.confidence >= 0 && c.confidence <= 1 ? c.confidence : null,
    });
  }
  return { kept, dropped };
}
