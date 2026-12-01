import type { SkillType } from "@devdigest/shared";

/** Kebab-case, mirrors the server's SkillName contract. */
export const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;

export const SKILL_TYPES: readonly SkillType[] = ["rubric", "convention", "security", "custom"];
