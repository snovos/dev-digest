/**
 * Default "Create skill from conventions" values — built in code, no model call.
 */

export interface AcceptedConvention {
  name: string;
  rule: string;
  evidencePath: string;
  evidenceSnippet: string;
  evidenceStartLine: number;
  evidenceEndLine: number;
}

const LANG_BY_EXT: Record<string, string> = {
  ts: 'ts',
  tsx: 'tsx',
  js: 'js',
  jsx: 'jsx',
  mjs: 'js',
  cjs: 'js',
  py: 'python',
  go: 'go',
  rs: 'rust',
  java: 'java',
  rb: 'ruby',
  sql: 'sql',
  json: 'json',
  md: 'md',
};

export function fenceLanguage(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return LANG_BY_EXT[ext] ?? '';
}

export function conventionSkillName(repoName: string): string {
  const slug = repoName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'repo'}-conventions`.slice(0, 80);
}

export function buildConventionSkill(
  repoName: string,
  accepted: AcceptedConvention[],
): { name: string; description: string; body: string } {
  const name = conventionSkillName(repoName);
  const sections = accepted.map((c) => {
    const range =
      c.evidenceStartLine === c.evidenceEndLine
        ? `${c.evidenceStartLine}`
        : `${c.evidenceStartLine}-${c.evidenceEndLine}`;
    return [
      `## ${c.name}`,
      c.rule,
      '',
      `Detected in \`${c.evidencePath}:${range}\`:`,
      '```' + fenceLanguage(c.evidencePath),
      c.evidenceSnippet,
      '```',
    ].join('\n');
  });
  const body = [
    `# ${name}`,
    '',
    `House conventions for \`${repoName}\`. Flag changes that violate any rule below and cite the offending \`file:line\`.`,
    '',
    sections.join('\n\n'),
    '',
  ].join('\n');
  const n = accepted.length;
  return {
    name,
    description: `${n} house ${n === 1 ? 'convention' : 'conventions'} extracted from ${repoName}`,
    body,
  };
}
