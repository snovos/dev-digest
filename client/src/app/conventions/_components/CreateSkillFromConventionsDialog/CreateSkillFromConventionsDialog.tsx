"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, FormField, Icon, Modal, SelectInput, Skeleton, Textarea, TextInput, Toggle } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import { useConventionSkillDraft, useSaveConventionSkill } from "@/lib/hooks/conventions";
import { ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";
import { SKILL_NAME_PATTERN, SKILL_TYPES } from "@/app/skills/_components/CreateSkillModal/constants";

type Form = { name: string; description: string; type: SkillType; enabled: boolean; body: string };

/** "Create skill from conventions": prefilled from accepted conventions, every field editable. */
export function CreateSkillFromConventionsDialog({
  repoId,
  repoName,
  onClose,
}: {
  repoId: string;
  repoName: string;
  onClose: () => void;
}) {
  const t = useTranslations("conventions");
  const ts = useTranslations("skills");
  const toast = useToast();
  const router = useRouter();
  const draft = useConventionSkillDraft(repoId, true);
  const save = useSaveConventionSkill(repoId);
  const [form, setForm] = React.useState<Form | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (draft.data && !form) {
      const d = draft.data;
      setForm({ name: d.name, description: d.description, type: d.type, enabled: d.enabled, body: d.body });
    }
  }, [draft.data, form]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const updating = draft.data?.existing_skill_id != null;

  const submit = async () => {
    if (!form) return;
    if (!SKILL_NAME_PATTERN.test(form.name.trim())) {
      setError(ts("create.nameInvalid"));
      return;
    }
    if (!form.description.trim() || !form.body.trim()) {
      setError(ts("create.required"));
      return;
    }
    setError(null);
    try {
      const skill = await save.mutateAsync({ ...form, name: form.name.trim(), description: form.description.trim() });
      toast.success(t("dialog.saved", { name: skill.name, version: skill.version }));
      onClose();
      router.push(`/skills?skill=${skill.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("dialog.saveError"));
    }
  };

  return (
    <Modal
      width={860}
      title={t("dialog.title")}
      subtitle={form?.name ?? draft.data?.name}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {draft.data && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-muted)", fontSize: 12.5 }}>
              <Icon.GitCommit size={14} />
              {t("dialog.savedAs", { version: draft.data.next_version })}
            </span>
          )}
          <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <Button kind="ghost" onClick={onClose}>
              {t("dialog.cancel")}
            </Button>
            <Button kind="primary" icon="Sparkles" onClick={submit} disabled={!form || save.isPending}>
              {save.isPending ? t("dialog.saving") : updating ? t("dialog.update") : t("dialog.create")}
            </Button>
          </div>
        </div>
      }
    >
      <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
        {draft.isLoading && <Skeleton height={240} />}
        {draft.isError && (
          <ErrorState
            title={t("dialog.loadError")}
            body={draft.error instanceof ApiError ? draft.error.message : undefined}
            onRetry={() => draft.refetch()}
          />
        )}
        {draft.data && form && (
          <>
            <div
              style={{
                display: "flex",
                gap: 10,
                alignItems: "center",
                padding: "12px 16px",
                borderRadius: 8,
                background: "var(--accent-bg)",
                color: "var(--text-secondary)",
                fontSize: 13.5,
              }}
            >
              <Icon.Wrench size={15} style={{ color: "var(--accent-text, var(--accent))" }} />
              <span>{t("dialog.banner", { count: draft.data.accepted_count, repo: repoName })}</span>
            </div>
            {updating && (
              <div style={{ color: "var(--text-secondary)", fontSize: 12.5 }}>
                {t("dialog.existing", { version: draft.data.next_version })}
              </div>
            )}
            <FormField label={t("dialog.nameLabel")} required>
              <TextInput value={form.name} onChange={(v) => set("name", v)} mono />
            </FormField>
            <FormField label={t("dialog.descriptionLabel")}>
              <TextInput value={form.description} onChange={(v) => set("description", v)} />
            </FormField>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <FormField label={t("dialog.typeLabel")}>
                <SelectInput
                  value={form.type}
                  onChange={(v) => set("type", v as SkillType)}
                  options={SKILL_TYPES.map((k) => ({ value: k, label: ts(`type.${k}`) }))}
                />
              </FormField>
              <FormField label={t("dialog.enabledLabel")} hint={t("dialog.enabledHint")}>
                <Toggle on={form.enabled} onChange={(v) => set("enabled", v)} />
              </FormField>
            </div>
            <FormField
              label={
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  {t("dialog.bodyLabel")}
                  <span style={{ fontFamily: "var(--font-mono)", fontWeight: 400, color: "var(--text-muted)" }}>{`${form.name}.md`}</span>
                  {form.body !== draft.data.body && <Badge color="var(--warn)">{t("dialog.unsaved")}</Badge>}
                </span>
              }
              right={<span style={{ color: "var(--text-muted)", fontSize: 12 }}>{t("dialog.tokens", { count: Math.ceil(form.body.length / 4) })}</span>}
              required
            >
              <Textarea value={form.body} onChange={(v) => set("body", v)} rows={16} mono />
            </FormField>
            {error && <div style={{ color: "var(--crit)", fontSize: 12.5 }}>{error}</div>}
          </>
        )}
      </div>
    </Modal>
  );
}
