import type { SkillType } from '@devdigest/shared';

/**
 * Pure helpers for skill text. No I/O.
 */

export const MAX_SKILL_BODY_BYTES = 100 * 1024;

/** kebab-case slug: lowercase ascii letters/digits joined by single dashes. */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

export interface ParsedSkillMarkdown {
  name: string;
  description: string;
  type: SkillType;
  body: string;
}

/**
 * Derive a skill draft from one Markdown file.
 *  - name: slug of the first `# heading`, else of the file's basename.
 *  - description: first non-empty, non-heading line (max 200 chars), else the name.
 *  - type: always `custom` on import (the user changes it in the editor).
 * Returns an error string instead of a draft when the file cannot become a skill.
 */
export function parseSkillMarkdown(
  filename: string,
  text: string,
): { ok: true; value: ParsedSkillMarkdown } | { ok: false; message: string } {
  const body = text.replace(/\r\n/g, '\n').trim();
  if (body.length === 0) return { ok: false, message: 'File is empty.' };
  if (Buffer.byteLength(body, 'utf8') > MAX_SKILL_BODY_BYTES) {
    return { ok: false, message: 'Skill body exceeds 100 KB.' };
  }

  const basename = filename.split('/').pop() ?? filename;
  const heading = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const name = slugify(heading ?? basename.replace(/\.md$/i, ''));
  if (!name) return { ok: false, message: 'Could not derive a skill name.' };

  const firstLine = body
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('#'));
  const description = (firstLine ?? name).slice(0, 200);

  return { ok: true, value: { name, description, type: 'custom', body } };
}
