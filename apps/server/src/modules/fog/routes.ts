import type { FastifyInstance } from 'fastify';
import type { Server } from 'socket.io';
import { z } from 'zod';
import { idSchema } from '@nri/contracts';
import { updateMovementPolicySchema } from '@nri/contracts/geometry';
import { cookieName } from '../../config/runtime.js';
import { createUploadAdmission } from '../../domain/uploadAdmission.js';
import { withSceneAudience } from '../../realtime/campaignAudience.js';
import { digest, parseBody } from '../../security/access.js';
import { operationRequestId } from '../../security/operationReceipts.js';
import { readFogRaster, resetSceneFog } from './service.js';

const fogPath = '/api/scenes/:sceneId/fog';
const sceneParams = z.object({ sceneId: idSchema.transform((id) => id.toLowerCase()) });
const resetFogSchema = updateMovementPolicySchema.pick({ expectedRevision: true });
const statuses = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, FOG_CHANGED: 409 };

export function registerFogRoutes(app: FastifyInstance, io: Server) {
  const admission = createUploadAdmission(1, 4, 5000);
  app.get(fogPath, { exposeHeadRoute: false }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const { sceneId } = parseBody(sceneParams, request.params);
    const cancelled = new AbortController();
    const cancel = () => cancelled.abort();
    reply.raw.once('close', cancel);
    const release = await admission.acquire(cancelled.signal);
    try {
      if (!release) return reply.header('Retry-After', '1').code(503).send({ error: 'FOG_BUSY' });
      const result = await readFogRaster(digest(cookie), sceneId);
      if ('error' in result) return reply.code(statuses[result.error]).send({ error: result.error });
      return reply.type('image/webp').header('X-Content-Type-Options', 'nosniff').header('Accept-Ranges', 'none').send(result.image);
    } finally {
      reply.raw.removeListener('close', cancel);
      release?.();
    }
  });

  app.post(`${fogPath}/reset`, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const { sceneId } = parseBody(sceneParams, request.params);
    const { expectedRevision } = parseBody(resetFogSchema, request.body);
    const requestId = operationRequestId(request.headers['idempotency-key']);
    if (requestId === 'invalid') return reply.code(400).send({ error: 'INVALID_REQUEST_ID' });
    const result = await resetSceneFog(digest(cookie), sceneId, expectedRevision, requestId);
    if ('error' in result) return reply.code(statuses[result.error]).send({ error: result.error });
    if (result.changed) void withSceneAudience(io, result.campaignId, sceneId,
      async (_tx, { recipients, canSend, tacticalVisibilityEnabled, isActive }) => {
        for (const recipient of recipients) {
          if (!canSend(recipient)) continue;
          if (recipient.role !== 'PLAYER') recipient.socket.emit('geometry:changed', { campaignId: result.campaignId, sceneId });
          else if (isActive && tacticalVisibilityEnabled) recipient.socket.emit('scene:visibility:invalidated', { sceneId, refreshSceneMetadata: true });
        }
      }).catch(() => request.log.error('Fog reset could not be published'));
    return { revision: result.revision };
  });
}
