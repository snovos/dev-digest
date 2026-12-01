"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, FormField, SelectInput, Textarea, TextInput, Toggle } from "@devdigest/ui";
import type { Skill, SkillType } from "@devdigest/shared";
import { usePublishSkill, useUpdateSkill } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";
import { SKILL_NAME_PATTERN, SKILL_TYPES } from "@/app/skills/_components/CreateSkillModal/constants";

export const AUTOSAVE_MS = 700;

type Fields = { name: string; description: string; type: SkillType; body: string };
type SaveStatus = "idle" | "saving" | "saved" | "error";

const fromSkill = (s: Skill): Fields => ({
  name: s.name,
  description: s.description,
  type: s.type,
  body: s.body,
});

/** Config tab: edits autosave as a DRAFT; Publish releases a new version. */
export function SkillEditor({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const update = useUpdateSkill();
  const publish = usePublishSkill();
  const [draft, setDraft] = React.useState<Fields>(() => fromSkill(skill));
  const [status, setStatus] = React.useState<SaveStatus>("idle");
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const saved = fromSkill(skill);
  const dirty = (Object.keys(draft) as (keyof Fields)[]).some((k) => draft[k] !== saved[k]);

  // Switching skills resets the draft.
  React.useEffect(() => {
    setDraft(fromSkill(skill));
    setNote("");
    setNameError(null);
    setError(null);
    setStatus("idle");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skill.id]);

  // Server data changed (e.g. a restore) and there is no unsaved local edit: follow it.
  React.useEffect(() => {
    if (!dirty) setDraft(fromSkill(skill));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skill.name, skill.description, skill.type, skill.body]);

  /** Save the changed fields as the draft. Returns true when the server accepted it. */
  const saveDraft = React.useCallback(async (): Promise<boolean> => {
    const patch: Partial<Fields> = {};
    (Object.keys(draft) as (keyof Fields)[]).forEach((k) => {
      if (draft[k] !== saved[k]) (patch as Record<string, unknown>)[k] = draft[k];
    });
    if (Object.keys(patch).length === 0) return true;
    if (patch.name !== undefined && !SKILL_NAME_PATTERN.test(patch.name)) {
      setNameError(t("create.nameInvalid"));
      return false;
    }
    setStatus("saving");
    try {
      await update.mutateAsync({ id: skill.id, patch });
      setNameError(null);
      setError(null);
      setStatus("saved");
      return true;
    } catch (err) {
      setStatus("error");
      if (err instanceof ApiError && err.code === "conflict") setNameError(t("errors.conflict"));
      else setError(t("editor.saveError"));
      return false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, skill.id, update]);

  // Autosave the draft shortly after the last edit.
  React.useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => {
      void saveDraft();
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  const publishable = skill.has_draft || dirty;

  const onPublish = async () => {
    // Flush pending edits first so the published text is what the user sees.
    if (dirty) {
      const ok = await saveDraft();
      if (!ok) return;
    }
    try {
      const version = await publish.mutateAsync({ id: skill.id, note });
      setNote("");
      toast.success(t("editor.published", { version: version.version }));
    } catch (err) {
      toast.error(err instanceof ApiError && err.code === "conflict" ? t("editor.nothingToPublish") : t("errors.generic"));
    }
  };

  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => setDraft((prev) => ({ ...prev, [k]: v }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 860 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ fontWeight: 600 }}>{t("editor.heading")}</span>
        <Badge mono>{t("detail.versionBadge", { version: skill.version })}</Badge>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t("editor.enabledLabel")}</span>
          <Toggle on={skill.enabled} onChange={(on) => update.mutate({ id: skill.id, patch: { enabled: on } })} />
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12.5, color: "var(--text-muted)" }}>
        {status === "saving" && <span>{t("editor.saving")}</span>}
        {status === "saved" && !dirty && <span>{t("editor.saved")}</span>}
        {status === "error" && <span style={{ color: "var(--crit)" }}>{error}</span>}
        <div style={{ marginLeft: "auto", display: "flex", gap: 10, alignItems: "center" }}>
          <Button kind="primary" icon="Sparkles" onClick={onPublish} disabled={!publishable || publish.isPending}>
            {publish.isPending ? t("editor.publishing") : t("editor.publish")}
          </Button>
        </div>
      </div>

      <FormField label={t("editor.nameLabel")} hint={nameError ?? t("editor.nameHint")} required>
        <TextInput value={draft.name} onChange={(v) => set("name", v)} mono />
      </FormField>
      <FormField label={t("editor.descriptionLabel")} hint={t("editor.descriptionHint")} required>
        <TextInput value={draft.description} onChange={(v) => set("description", v)} />
      </FormField>
      <FormField label={t("editor.typeLabel")}>
        <SelectInput
          value={draft.type}
          onChange={(v) => set("type", v as SkillType)}
          options={SKILL_TYPES.map((k) => ({ value: k, label: t(`type.${k}`) }))}
        />
      </FormField>
      <FormField
        label={
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {t("editor.bodyLabel")}
            <span style={{ fontFamily: "var(--font-mono)", fontWeight: 400, color: "var(--text-muted)" }}>{`${skill.name}.md`}</span>
            {dirty && <Badge color="var(--warn)">{t("editor.unsaved")}</Badge>}
          </span>
        }
        hint={t("editor.bodyHint")}
        right={<span style={{ color: "var(--text-muted)", fontSize: 12 }}>{t("editor.tokens", { count: Math.ceil(draft.body.length / 4) })}</span>}
      >
        <Textarea value={draft.body} onChange={(v) => set("body", v)} rows={18} mono />
      </FormField>

      {!skill.enabled && <div style={{ color: "var(--text-muted)", fontSize: 12 }}>{t("editor.enabledOffNote")}</div>}

      <FormField label={t("editor.publishNoteLabel")}>
        <TextInput value={note} onChange={setNote} placeholder={t("editor.publishNotePlaceholder")} />
      </FormField>
    </div>
  );
}
