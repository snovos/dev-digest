import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  CreateSkillInput,
  PublishSkillInput,
  SkillImportCommitInput,
  UpdateSkillInput,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { NotFoundError } from '../../platform/errors.js';
import { SkillsService } from './service.js';

/** `/skills/:id/versions/:version` — version is a positive integer. */
const VersionParams = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive(),
});

/** Import parse: one file, base64 encoded (a `.md` or a `.zip`). */
const ImportParseBody = z.object({
  filename: z.string().min(1).max(255),
  content_base64: z.string().min(1),
});

/**
 * Skills module — the reusable rule library.
 *   GET    /skills                             → list (draft flag, agent count)
 *   POST   /skills                             → create (publishes v1)
 *   GET    /skills/usage                       → pull and accept figures for every card
 *   GET    /skills/:id                         → one skill
 *   PUT    /skills/:id                         → draft update / enable / rename
 *   GET    /skills/:id/stats                   → usage stats (Stats tab)
 *   DELETE /skills/:id                         → delete (links + versions cascade)
 *   POST   /skills/:id/publish                 → publish draft as next version
 *   GET    /skills/:id/versions                → published history, newest first
 *   GET    /skills/:id/versions/:version       → one published version
 *   POST   /skills/:id/versions/:version/restore → copy a version into the draft
 *   POST   /skills/import/parse                → parse a .md/.zip into drafts (nothing saved)
 *   POST   /skills/import/commit               → save the confirmed drafts as v1
 *
 * Agent linking lives in the agents module (`/agents/:id/skills`).
 */
export default async function skillsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new SkillsService(app.container);

  app.get('/skills', async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId);
  });

  app.post('/skills', { schema: { body: CreateSkillInput } }, async (req, reply) => {
    const { workspaceId } = await getContext(app.container, req);
    const skill = await service.create(workspaceId, req.body);
    reply.status(201);
    return skill;
  });

  app.get('/skills/usage', async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.usage(workspaceId);
  });

  app.get('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const skill = await service.get(workspaceId, req.params.id);
    if (!skill) throw new NotFoundError('Skill not found');
    return skill;
  });

  app.put('/skills/:id', { schema: { params: IdParams, body: UpdateSkillInput } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const skill = await service.update(workspaceId, req.params.id, req.body);
    if (!skill) throw new NotFoundError('Skill not found');
    return skill;
  });

  app.get('/skills/:id/stats', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const stats = await service.stats(workspaceId, req.params.id);
    if (!stats) throw new NotFoundError('Skill not found');
    return stats;
  });

  app.delete('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const ok = await service.delete(workspaceId, req.params.id);
    if (!ok) throw new NotFoundError('Skill not found');
    return { ok: true };
  });

  app.post(
    '/skills/:id/publish',
    { schema: { params: IdParams, body: PublishSkillInput } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const version = await service.publish(workspaceId, req.params.id, req.body.note);
      if (!version) throw new NotFoundError('Skill not found');
      reply.status(201);
      return version;
    },
  );

  app.get('/skills/:id/versions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const versions = await service.listVersions(workspaceId, req.params.id);
    if (!versions) throw new NotFoundError('Skill not found');
    return versions;
  });

  app.get('/skills/:id/versions/:version', { schema: { params: VersionParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const version = await service.getVersion(workspaceId, req.params.id, req.params.version);
    if (!version) throw new NotFoundError('Skill version not found');
    return version;
  });

  app.post(
    '/skills/:id/versions/:version/restore',
    { schema: { params: VersionParams } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      const skill = await service.restore(workspaceId, req.params.id, req.params.version);
      if (!skill) throw new NotFoundError('Skill version not found');
      return skill;
    },
  );

  // The base64 payload is ~4/3 of the 2 MB archive cap; allow headroom for JSON.
  app.post(
    '/skills/import/parse',
    { bodyLimit: 4 * 1024 * 1024, schema: { body: ImportParseBody } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.parseImport(workspaceId, req.body.filename, req.body.content_base64);
    },
  );

  app.post('/skills/import/commit', { schema: { body: SkillImportCommitInput } }, async (req, reply) => {
    const { workspaceId } = await getContext(app.container, req);
    const result = await service.commitImport(workspaceId, req.body.drafts);
    reply.status(result.created.length > 0 ? 201 : 200);
    return result;
  });
}
