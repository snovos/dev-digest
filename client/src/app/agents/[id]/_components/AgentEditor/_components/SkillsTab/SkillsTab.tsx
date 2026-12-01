"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Checkbox, EmptyState, Skeleton, TextInput } from "@devdigest/ui";
import type { Agent, AgentSkillLink, Skill } from "@devdigest/shared";
import { useAgentSkillLinks, useSetAgentSkills, useSkills, useUnlinkAgentSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { orderRows, reorderIds, toggledIds } from "./helpers";

/**
 * Skills tab of the agent editor. Checking a skill links it, unchecking unlinks
 * it, and dragging linked rows reorders them. Each change saves on its own; the
 * list always reflects the server, so a failed change reverts after the refetch.
 */
export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const toast = useToast();
  const skills = useSkills();
  const links = useAgentSkillLinks(agent.id);
  const setSkills = useSetAgentSkills();
  const unlink = useUnlinkAgentSkill();
  const [query, setQuery] = React.useState("");
  const [dragFrom, setDragFrom] = React.useState<number | null>(null);

  if (skills.isLoading || links.isLoading) return <Skeleton height={200} />;
  const all: Skill[] = skills.data ?? [];
  const linkRows: AgentSkillLink[] = links.data ?? [];
  const linkedIds = orderRows(linkRows).map((l) => l.skill_id);
  const linkedSet = new Set(linkedIds);
  const byId = new Map(all.map((s) => [s.id, s]));

  if (all.length === 0) {
    return <EmptyState title={t("skills.empty.title")} body={t("skills.empty.body")} />;
  }

  const onError = () => toast.error(t("skills.linkError"));
  const onCheck = (skillId: string, on: boolean) => {
    if (on) {
      setSkills.mutate({ agentId: agent.id, skillIds: toggledIds(linkedIds, skillId, true) }, { onError });
    } else {
      unlink.mutate({ agentId: agent.id, skillId }, { onError });
    }
  };
  const onDrop = (to: number) => {
    if (dragFrom === null || dragFrom === to) return;
    setSkills.mutate({ agentId: agent.id, skillIds: reorderIds(linkedIds, dragFrom, to) }, { onError });
    setDragFrom(null);
  };

  const q = query.trim().toLowerCase();
  const matches = (s: Skill) => !q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q);
  const linked = linkedIds.map((id) => byId.get(id)).filter((s): s is Skill => !!s && matches(s));
  const unlinked = all
    .filter((s) => !linkedSet.has(s.id) && matches(s))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 860 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ fontWeight: 600 }}>{t("skills.title")}</div>
        <Badge mono>{t("skills.enabledCount", { linked: linkedIds.length, total: all.length })}</Badge>
        <div style={{ marginLeft: "auto", width: 260 }}>
          <TextInput value={query} onChange={setQuery} placeholder={t("skills.filterPlaceholder")} />
        </div>
      </div>
      <div style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{t("skills.orderHint")}</div>

      {linked.length === 0 && unlinked.length === 0 && <EmptyState title={t("skills.noMatch")} />}

      {linked.map((s, i) => (
        <SkillRow
          key={s.id}
          skill={s}
          checked
          draggable
          dragLabel={t("skills.dragHandle")}
          onDragStart={() => setDragFrom(i)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => onDrop(i)}
          onCheck={(on) => onCheck(s.id, on)}
          labels={{ disabledGlobally: t("skills.disabledGlobally"), unpublished: t("skills.unpublished") }}
        />
      ))}
      {unlinked.map((s) => (
        <SkillRow
          key={s.id}
          skill={s}
          checked={false}
          onCheck={(on) => onCheck(s.id, on)}
          labels={{ disabledGlobally: t("skills.disabledGlobally"), unpublished: t("skills.unpublished") }}
        />
      ))}
    </div>
  );
}

function SkillRow({
  skill,
  checked,
  draggable = false,
  dragLabel,
  onDragStart,
  onDragOver,
  onDrop,
  onCheck,
  labels,
}: {
  skill: Skill;
  checked: boolean;
  draggable?: boolean;
  dragLabel?: string;
  onDragStart?: () => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDrop?: () => void;
  onCheck: (on: boolean) => void;
  labels: { disabledGlobally: string; unpublished: string };
}) {
  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      data-testid={`skill-row-${skill.name}`}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        border: "1px solid var(--border)",
        borderRadius: 10,
        padding: "10px 14px",
        background: "var(--bg-surface)",
        opacity: skill.enabled ? 1 : 0.6,
      }}
    >
      {draggable ? (
        <span aria-label={dragLabel} title={dragLabel} style={{ cursor: "grab", color: "var(--text-muted)", userSelect: "none" }}>
          ⋮⋮
        </span>
      ) : (
        <span style={{ width: 14 }} />
      )}
      <Checkbox checked={checked} onChange={onCheck} label={<span style={{ fontFamily: "var(--font-mono)" }}>{skill.name}</span>} />
      <Badge mono>{skill.type}</Badge>
      {!skill.enabled && <Badge color="var(--text-muted)">{labels.disabledGlobally}</Badge>}
      {skill.has_draft && <Badge color="var(--warn)">{labels.unpublished}</Badge>}
      <span style={{ marginLeft: "auto", color: "var(--text-muted)", fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 320 }}>
        {skill.description}
      </span>
    </div>
  );
}
