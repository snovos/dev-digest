"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, CircularScore, Donut, EmptyState, ErrorState, Icon, MetricCard, Skeleton } from "@devdigest/ui";
import type { DonutSegment } from "@devdigest/ui";
import type { SkillStats as Stats } from "@devdigest/shared";
import { useSkillStats } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { categoryColor, formatPercent } from "./helpers";

/** Stats tab: usage, accept rate and findings for one skill. All figures come from saved runs. */
export function SkillStats({ skillId }: { skillId: string }) {
  const t = useTranslations("skills");
  const router = useRouter();
  const { data, isLoading, isError, error, refetch } = useSkillStats(skillId);

  if (isLoading) return <Skeleton height={320} />;
  if (isError || !data) {
    return (
      <ErrorState
        title={t("stats.loadError")}
        body={error instanceof ApiError ? error.message : undefined}
        onRetry={() => refetch()}
      />
    );
  }
  return <StatsBody stats={data} onOpenAgent={(id) => router.push(`/agents/${id}`)} />;
}

export function StatsBody({ stats, onOpenAgent }: { stats: Stats; onOpenAgent: (agentId: string) => void }) {
  const t = useTranslations("skills");
  const segments: DonutSegment[] = stats.findings_by_category.map((c, i) => ({
    label: c.category,
    value: c.count,
    color: categoryColor(i),
  }));
  const totalFindings = stats.findings_by_category.reduce((n, c) => n + c.count, 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 980 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
        <MetricCard
          label={t("stats.usedBy")}
          value={stats.used_by_agents.length}
          suffix={t("stats.agentsSuffix", { count: stats.used_by_agents.length })}
        />
        <MetricCard
          label={t("stats.pullFrequency")}
          value={stats.pull_frequency === null ? "—" : formatPercent(stats.pull_frequency)}
        />
        <div
          style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 16, display: "flex", flexDirection: "column", gap: 8 }}
        >
          <div style={{ fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--text-muted)" }}>
            {t("stats.acceptRate")}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {stats.accept_rate === null ? (
              <span style={{ fontSize: 26, fontWeight: 700, color: "var(--text-muted)" }}>—</span>
            ) : (
              <>
                <CircularScore score={Math.round(stats.accept_rate * 100)} size={52} stroke={5} />
                <span style={{ fontSize: 26, fontWeight: 700 }}>{formatPercent(stats.accept_rate)}</span>
              </>
            )}
          </div>
        </div>
        <MetricCard label={t("stats.findings30d")} value={stats.findings_30d} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 14 }}>
        <section style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 16 }}>
          <div style={{ fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 10 }}>
            {t("stats.agentsUsing")}
          </div>
          {stats.used_by_agents.length === 0 ? (
            <EmptyState title={t("stats.noAgents.title")} body={t("stats.noAgents.body")} />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {stats.used_by_agents.map((a) => (
                <div
                  key={a.id}
                  style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid var(--border)", borderRadius: 8, padding: "8px 12px" }}
                >
                  <Icon.Cpu size={16} style={{ color: "var(--accent)" }} />
                  <span style={{ flex: 1 }}>{a.name}</span>
                  <Button size="sm" kind="ghost" onClick={() => onOpenAgent(a.id)}>
                    {t("stats.open")}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 16 }}>
          <div style={{ fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--text-muted)", marginBottom: 10 }}>
            {t("stats.findingsByCategory")}
          </div>
          {totalFindings === 0 ? (
            <EmptyState title={t("stats.noFindings.title")} body={t("stats.noFindings.body")} />
          ) : (
            <Donut segments={segments} valuePrefix="" />
          )}
        </section>
      </div>
    </div>
  );
}
