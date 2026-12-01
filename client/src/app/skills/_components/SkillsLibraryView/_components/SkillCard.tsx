"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, IconBtn, Toggle } from "@devdigest/ui";
import type { Skill, SkillUsage } from "@devdigest/shared";
import { sourceIcon, toneFor } from "./cardStyle";

/** Library card: type-tinted icon, description, type and source badges, usage footer, toggle and delete. */
export function SkillCard({
  skill,
  usage,
  active,
  onSelect,
  onToggle,
  onDelete,
}: {
  skill: Skill;
  usage: SkillUsage | undefined;
  active: boolean;
  onSelect: () => void;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
}) {
  const t = useTranslations("skills");
  const tone = toneFor(skill.type);
  const SourceIcon = Icon[sourceIcon(skill.source)];
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={active}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      style={{
        border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
        borderRadius: 12,
        padding: 16,
        cursor: "pointer",
        background: "var(--bg-elevated)",
        opacity: skill.enabled ? 1 : 0.6,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span
          aria-hidden
          style={{
            width: 36,
            height: 36,
            borderRadius: 8,
            background: tone.bg,
            color: tone.fg,
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
          }}
        >
          <Icon.Sparkles size={18} />
        </span>
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontWeight: 600,
            flex: 1,
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {skill.name}
        </span>
        <div onClick={stop} onKeyDown={stop}>
          <Toggle on={skill.enabled} onChange={onToggle} />
        </div>
        <div onClick={stop} onKeyDown={stop}>
          <IconBtn icon="Trash" label={t("card.delete")} danger onClick={onDelete} />
        </div>
      </div>

      <div
        style={{
          color: "var(--text-secondary)",
          fontSize: 13,
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {skill.description}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span
          style={{
            background: tone.bg,
            color: tone.fg,
            borderRadius: 6,
            padding: "2px 9px",
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          {t(`type.${skill.type}`)}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-secondary)", fontSize: 12.5 }}>
          <SourceIcon size={13} />
          {t(`source.${skill.source}`)}
        </span>
        {skill.has_draft && <Badge color="var(--warn)">{t("card.unpublished")}</Badge>}
        {!skill.enabled && <Badge color="var(--text-muted)">{t("card.disabledGlobally")}</Badge>}
      </div>

      <div
        style={{
          borderTop: "1px solid var(--border)",
          paddingTop: 10,
          display: "flex",
          gap: 14,
          alignItems: "center",
          color: "var(--text-muted)",
          fontSize: 12.5,
        }}
      >
        <span>{t("card.agents", { count: skill.agent_count })}</span>
        <span>{usage?.pull_frequency == null ? "—" : t("card.pull", { value: pct(usage.pull_frequency) })}</span>
        <span style={{ color: usage?.accept_rate == null ? undefined : "var(--ok)" }}>
          {usage?.accept_rate == null ? "—" : t("card.accept", { value: pct(usage.accept_rate) })}
        </span>
      </div>
    </div>
  );
}

function pct(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}
