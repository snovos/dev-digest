"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Checkbox, FormField, Modal, TextInput } from "@devdigest/ui";
import type { SkillImportDraft, SkillImportParseResult } from "@devdigest/shared";
import { useCommitSkillImport, useParseSkillImport } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { readFileBase64 } from "@/lib/read-file-base64";
import { useToast } from "@/lib/toast";
import { MAX_IMPORT_BYTES, isAcceptedImportFile } from "./constants";

type EditableDraft = SkillImportDraft & { selected: boolean };

/**
 * Import skills from a .md file or a .zip of skills. Parsing saves nothing; the
 * Save button is the only write, and it saves only the checked drafts.
 */
export function ImportSkillsDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const parse = useParseSkillImport();
  const commit = useCommitSkillImport();
  const [drafts, setDrafts] = React.useState<EditableDraft[] | null>(null);
  const [errors, setErrors] = React.useState<SkillImportParseResult["errors"]>([]);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    setSaveError(null);
    if (!isAcceptedImportFile(file.name)) {
      setFileError(t("import.unsupported"));
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setFileError(t("import.tooLarge"));
      return;
    }
    try {
      const content_base64 = await readFileBase64(file);
      const result = await parse.mutateAsync({ filename: file.name, content_base64 });
      setErrors(result.errors);
      setDrafts(result.drafts.map((d) => ({ ...d, selected: !d.name_taken })));
    } catch (err) {
      setFileError(err instanceof ApiError ? err.message : t("import.failed"));
    }
  };

  const update = (index: number, patch: Partial<EditableDraft>) =>
    setDrafts((prev) => prev?.map((d, i) => (i === index ? { ...d, ...patch } : d)) ?? prev);

  const selected = (drafts ?? []).filter((d) => d.selected);
  const blocked = selected.some((d) => d.name_taken);

  const save = async () => {
    if (selected.length === 0) {
      setSaveError(t("import.noneSelected"));
      return;
    }
    setSaveError(null);
    try {
      const result = await commit.mutateAsync(
        selected.map((d) => ({ name: d.name, description: d.description, type: d.type, body: d.body })),
      );
      if (result.created.length > 0) {
        toast.success(t("import.saved", { count: result.created.length }));
      }
      if (result.rejected.length === 0) {
        onClose();
        return;
      }
      // Keep the dialog open: saved drafts leave the list; clashing ones stay, marked for renaming.
      const createdNames = new Set(result.created.map((c) => c.name));
      const rejectedNames = new Set(result.rejected.map((r) => r.name));
      setDrafts(
        (prev) =>
          prev
            ?.filter((d) => !createdNames.has(d.name))
            .map((d) => (rejectedNames.has(d.name) ? { ...d, name_taken: true, selected: false } : d)) ?? prev,
      );
      setSaveError(result.rejected.map((r) => t("import.rejected", { name: r.name, reason: r.reason })).join(" "));
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : t("import.failed"));
    }
  };

  return (
    <Modal
      width={720}
      title={t("import.title")}
      subtitle={t("import.subtitle")}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            {t("import.cancel")}
          </Button>
          {drafts && (
            <Button kind="primary" icon="Upload" onClick={save} disabled={commit.isPending || blocked}>
              {commit.isPending ? t("import.saving") : t("import.save", { count: selected.length })}
            </Button>
          )}
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: 24 }}>
        <div>
          <Button kind="secondary" icon="Upload" onClick={() => fileInput.current?.click()}>
            {t("import.pickFile")}
          </Button>
          <input
            ref={fileInput}
            aria-label={t("import.pickFile")}
            type="file"
            accept=".md,.zip"
            style={{ display: "none" }}
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          {parse.isPending && <span style={{ marginLeft: 12, color: "var(--text-muted)" }}>{t("import.parsing")}</span>}
          {fileError && <div style={{ color: "var(--crit)", fontSize: 12.5, marginTop: 8 }}>{fileError}</div>}
        </div>

        {errors.length > 0 && (
          <div style={{ fontSize: 12.5 }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{t("import.errorsTitle")}</div>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {errors.map((e) => (
                <li key={`${e.file}:${e.message}`}>
                  <span style={{ fontFamily: "var(--font-mono)" }}>{e.file}</span>: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {drafts && drafts.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <div style={{ fontWeight: 600 }}>{t("import.draftsTitle")}</div>
              <div style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{t("import.draftsHint")}</div>
            </div>
            {drafts.map((d, i) => (
              <div
                key={`${d.source_file}:${i}`}
                style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}
              >
                <Checkbox checked={d.selected} onChange={(v) => update(i, { selected: v })} label={d.source_file} />
                <FormField label={t("import.renameLabel")} hint={d.name_taken ? t("import.nameTaken") : undefined}>
                  <TextInput
                    value={d.name}
                    onChange={(v) => update(i, { name: v, name_taken: false })}
                    mono
                  />
                </FormField>
                <div style={{ color: "var(--text-secondary)", fontSize: 12.5 }}>{d.description}</div>
              </div>
            ))}
          </div>
        )}

        {saveError && <div style={{ color: "var(--crit)", fontSize: 12.5 }}>{saveError}</div>}
      </div>
    </Modal>
  );
}
