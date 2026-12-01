import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { SaveConventionSkillInput, UpdateConventionInput } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { NotFoundError } from '../../platform/errors.js';
import { ConventionsService } from './service.js';

/**
 * Conventions module.
 *   GET   /repos/:id/conventions               → conventions + scan summary
 *   POST  /repos/:id/conventions/scan          → full reset + scan (one model call)
 *   POST  /repos/:id/conventions/deselect-all  → accepted → pending
 *   GET   /repos/:id/conventions/skill-draft   → prefilled "Create skill" values
 *   POST  /repos/:id/conventions/skill         → create or update the conventions skill
 *   PATCH /conventions/:id                     → edit rule and/or set status
 */
export default async function conventionsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new ConventionsService(app.container);

  app.get('/repos/:id/conventions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const list = await service.list(workspaceId, req.params.id);
    if (!list) throw new NotFoundError('Repo not found');
    return list;
  });

  app.post(
    '/repos/:id/conventions/scan',
    { schema: { params: IdParams }, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      const result = await service.scan(workspaceId, req.params.id);
      if (!result) throw new NotFoundError('Repo not found');
      return result;
    },
  );

  app.post('/repos/:id/conventions/deselect-all', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const list = await service.deselectAll(workspaceId, req.params.id);
    if (!list) throw new NotFoundError('Repo not found');
    return list;
  });

  app.get('/repos/:id/conventions/skill-draft', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const draft = await service.skillDraft(workspaceId, req.params.id);
    if (!draft) throw new NotFoundError('Repo not found');
    return draft;
  });

  app.post(
    '/repos/:id/conventions/skill',
    { schema: { params: IdParams, body: SaveConventionSkillInput } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.saveSkill(workspaceId, req.params.id, req.body);
    },
  );

  app.patch('/conventions/:id', { schema: { params: IdParams, body: UpdateConventionInput } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const row = await service.update(workspaceId, req.params.id, req.body);
    if (!row) throw new NotFoundError('Convention not found');
    return row;
  });
}
