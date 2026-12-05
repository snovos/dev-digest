/* IntentCard — what the PR is trying to do, and what it is not.
   Spec: client/specs/pr-intent.md (Intent card). Data via usePrIntent /
   useDetectIntent; chip order via lib/intent. */
"use client";

import React from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { PrIntentView } from "@devdigest/shared";
import { usePrIntent, useDetectIntent } from "@/lib/hooks/intent";
import { orderedSourceChips } from "@/lib/intent";
import { s } from "./styles";

export function IntentCard({ prId }: { prId: string | null }) {
  const t = useTranslations("prReview.intent");
  const { data, isLoading, isError, refetch } = usePrIntent(prId);
  const detect = useDetectIntent(prId);

  if (isLoading) {
    return (
      <div role="status" aria-label={t("loading")}>
        <Skeleton height={190} style={{ borderRadius: 10 }} />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <section style={s.wrap}>
        <ErrorState title={t("loadError")} onRetry={() => refetch()} />
      </section>
    );
  }

  const intent = data.intent;
  const detectButton = (
    <Button
      kind={!intent || data.stale ? "primary" : "secondary"}
      size="sm"
      icon={intent ? "RefreshCw" : "Sparkles"}
      loading={detect.isPending}
      disabled={detect.isPending}
      onClick={() => detect.mutate()}
    >
      {intent ? t("redetect") : t("detect")}
    </Button>
  );

  return (
    <section style={s.wrap} aria-label={t("title")}>
      <div style={s.header}>
        <Icon.Target size={14} style={{ color: "var(--text-muted)" }} />
        <span style={s.title}>{t("title")}</span>
        {intent && data.stale && (
          <>
            <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
              {t("stale")}
            </Badge>
            <span style={s.hint}>{t("staleHint")}</span>
          </>
        )}
        <div style={s.action}>{detectButton}</div>
      </div>

      {intent ? (
        <IntentBody intent={intent} />
      ) : (
        <div style={s.empty}>
          <span style={s.emptyTitle}>{t("emptyTitle")}</span>
          <span style={s.hint}>{t("emptyHint")}</span>
        </div>
      )}

      {detect.isError && (
        <div role="alert" style={s.error}>
          {t("detectFailed", { message: (detect.error as Error).message })}
        </div>
      )}
    </section>
  );
}

function ScopeColumn({
  title,
  items,
  icon,
  color,
  itemColor,
}: {
  title: string;
  items: string[];
  icon: "Check" | "XCircle";
  color: string;
  itemColor: string;
}) {
  const t = useTranslations("prReview.intent");
  const I = Icon[icon];
  return (
    <div>
      <div style={s.colTitle(color)}>
        <I size={14} />
        {title}
      </div>
      {items.length === 0 ? (
        <span style={s.nothing}>{t("nothingListed")}</span>
      ) : (
        <ul style={s.list} aria-label={title}>
          {items.map((item) => (
            <li key={item} style={s.item(itemColor)}>
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function IntentBody({ intent }: { intent: PrIntentView }) {
  const t = useTranslations("prReview.intent");
  const format = useFormatter();
  const chips = orderedSourceChips(intent.sources, intent.fallback);
  return (
    <>
      <p style={s.summary}>{t("quotedSummary", { summary: intent.intent })}</p>
      <div style={s.columns}>
        <ScopeColumn
          title={t("inScope")}
          items={intent.in_scope}
          icon="Check"
          color="var(--ok)"
          itemColor="var(--text-primary)"
        />
        <ScopeColumn
          title={t("outOfScope")}
          items={intent.out_of_scope}
          icon="XCircle"
          color="var(--text-muted)"
          itemColor="var(--text-secondary)"
        />
      </div>
      <div style={s.footer}>
        <span style={s.hint}>{t("derivedFrom")}</span>
        {chips.map((chip) => (
          <Badge key={chip}>{t(`source.${chip}`)}</Badge>
        ))}
        <span style={s.meta}>
          {t("detectedMeta", {
            when: format.relativeTime(new Date(intent.detected_at)),
            model: intent.model ?? t("unknownModel"),
          })}
        </span>
      </div>
    </>
  );
}
