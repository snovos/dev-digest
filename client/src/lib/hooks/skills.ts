/* hooks/skills.ts — React Query hooks for the Skills library and agent linking.
   Components never call fetch; everything goes through api.ts here. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  AgentSkillLink,
  CreateSkillInput,
  Skill,
  SkillImportCommitResult,
  SkillImportParseResult,
  SkillStats,
  SkillUsage,
  SkillVersion,
  UpdateSkillInput,
} from "@devdigest/shared";

export function useSkills() {
  return useQuery({
    queryKey: ["skills"],
    queryFn: () => api.get<Skill[]>("/skills"),
  });
}

export function useSkill(id: string | null | undefined) {
  return useQuery({
    queryKey: ["skill", id],
    queryFn: () => api.get<Skill>(`/skills/${id}`),
    enabled: !!id,
  });
}

export function useSkillUsage() {
  return useQuery({
    queryKey: ["skill-usage"],
    queryFn: () => api.get<SkillUsage[]>("/skills/usage"),
  });
}

export function useSkillStats(id: string | null | undefined) {
  return useQuery({
    queryKey: ["skill-stats", id],
    queryFn: () => api.get<SkillStats>(`/skills/${id}/stats`),
    enabled: !!id,
  });
}

export function useSkillVersions(id: string | null | undefined) {
  return useQuery({
    queryKey: ["skill-versions", id],
    queryFn: () => api.get<SkillVersion[]>(`/skills/${id}/versions`),
    enabled: !!id,
  });
}

/** Invalidate the library list and every view of one skill. */
function useSkillInvalidation() {
  const qc = useQueryClient();
  return (id?: string) => {
    qc.invalidateQueries({ queryKey: ["skills"] });
    qc.invalidateQueries({ queryKey: ["skill-usage"] });
    if (id) {
      qc.invalidateQueries({ queryKey: ["skill", id] });
      qc.invalidateQueries({ queryKey: ["skill-versions", id] });
      qc.invalidateQueries({ queryKey: ["skill-stats", id] });
    }
    qc.invalidateQueries({ queryKey: ["agent-skills"] });
  };
}

export function useCreateSkill() {
  const invalidate = useSkillInvalidation();
  return useMutation({
    mutationFn: (input: CreateSkillInput) => api.post<Skill>("/skills", input),
    onSuccess: (skill) => invalidate(skill.id),
  });
}

export interface UpdateSkillVars {
  id: string;
  patch: UpdateSkillInput;
}

/** Draft save (autosave). Does not publish. */
export function useUpdateSkill() {
  const invalidate = useSkillInvalidation();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateSkillVars) => api.put<Skill>(`/skills/${id}`, patch),
    onSuccess: (_skill, vars) => invalidate(vars.id),
  });
}

export function usePublishSkill() {
  const invalidate = useSkillInvalidation();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) =>
      api.post<SkillVersion>(`/skills/${id}/publish`, note?.trim() ? { note: note.trim() } : {}),
    onSuccess: (_v, vars) => invalidate(vars.id),
  });
}

export function useRestoreSkillVersion() {
  const invalidate = useSkillInvalidation();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      api.post<Skill>(`/skills/${id}/versions/${version}/restore`),
    onSuccess: (_s, vars) => invalidate(vars.id),
  });
}

export function useDeleteSkill() {
  const invalidate = useSkillInvalidation();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: true }>(`/skills/${id}`),
    onSuccess: (_r, id) => invalidate(id),
  });
}

export function useParseSkillImport() {
  return useMutation({
    mutationFn: (input: { filename: string; content_base64: string }) =>
      api.post<SkillImportParseResult>("/skills/import/parse", input),
  });
}

export function useCommitSkillImport() {
  const invalidate = useSkillInvalidation();
  return useMutation({
    mutationFn: (drafts: CreateSkillInput[]) =>
      api.post<SkillImportCommitResult>("/skills/import/commit", { drafts }),
    onSuccess: () => invalidate(),
  });
}

// ---- Agent ↔ skill linking (saves on the fly) ------------------------------

export function useAgentSkillLinks(agentId: string | null | undefined) {
  return useQuery({
    queryKey: ["agent-skills", agentId],
    queryFn: () => api.get<AgentSkillLink[]>(`/agents/${agentId}/skills`),
    enabled: !!agentId,
  });
}

/** Set the agent's full ordered set of linked skills (used for check/uncheck and reorder). */
export function useSetAgentSkills() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, skillIds }: { agentId: string; skillIds: string[] }) =>
      api.post<AgentSkillLink[]>(`/agents/${agentId}/skills`, { skill_ids: skillIds }),
    onSuccess: (_l, vars) => {
      qc.invalidateQueries({ queryKey: ["agent-skills", vars.agentId] });
      qc.invalidateQueries({ queryKey: ["skills"] });
      qc.invalidateQueries({ queryKey: ["agents-usage"] });
    },
  });
}

export function useUnlinkAgentSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, skillId }: { agentId: string; skillId: string }) =>
      api.del<AgentSkillLink[]>(`/agents/${agentId}/skills/${skillId}`),
    onSuccess: (_l, vars) => {
      qc.invalidateQueries({ queryKey: ["agent-skills", vars.agentId] });
      qc.invalidateQueries({ queryKey: ["skills"] });
      qc.invalidateQueries({ queryKey: ["agents-usage"] });
    },
  });
}
