import type { Skill, SkillVersion } from "@devdigest/shared";

/** Case-insensitive match on name or description. Empty query matches everything. */
export function matchesSkill(skill: Pick<Skill, "name" | "description">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return skill.name.toLowerCase().includes(q) || skill.description.toLowerCase().includes(q);
}

/**
 * The body agents receive: the version whose number equals the skill's latest
 * published version. Undefined while versions are still loading.
 */
export function publishedBodyOf(skill: Pick<Skill, "version">, versions: SkillVersion[] | undefined): string | undefined {
  return versions?.find((v) => v.version === skill.version)?.body;
}
