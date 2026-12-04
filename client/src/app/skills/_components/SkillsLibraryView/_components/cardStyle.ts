import type { IconName } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";

/** Colour pair for a skill type: text colour and tinted background. */
export interface Tone {
  fg: string;
  bg: string;
}

const TONES: Record<SkillType, Tone> = {
  rubric: { fg: "var(--accent-text)", bg: "var(--accent-bg)" },
  convention: { fg: "var(--ok)", bg: "var(--ok-bg)" },
  security: { fg: "var(--crit)", bg: "var(--crit-bg)" },
  // Purple: distinct from the amber "draft" badge and the other three types.
  custom: { fg: "#a78bfa", bg: "rgba(139, 92, 246, 0.14)" },
};

export function toneFor(type: SkillType): Tone {
  return TONES[type];
}

/** Icon shown next to the source label. Unknown sources fall back to a plain file. */
export function sourceIcon(source: string): IconName {
  switch (source) {
    case "manual":
      return "Edit";
    case "imported_file":
    case "imported_url":
      return "Upload";
    case "extracted":
      return "Wrench";
    case "community":
      return "Globe";
    default:
      return "File";
  }
}
