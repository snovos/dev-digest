import type { AgentSkillLink } from "@devdigest/shared";

/** Link rows in prompt order (ascending `order`, stable on ties). */
export function orderRows(rows: AgentSkillLink[]): AgentSkillLink[] {
  return [...rows].sort((a, b) => a.order - b.order);
}

/** The full ordered id list after checking (append) or unchecking (remove) one skill. */
export function toggledIds(linkedIds: string[], skillId: string, on: boolean): string[] {
  if (on) return linkedIds.includes(skillId) ? linkedIds : [...linkedIds, skillId];
  return linkedIds.filter((id) => id !== skillId);
}

/** Move the item at `from` to position `to` (drop index), returning a new array. */
export function reorderIds(ids: string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return ids;
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}
