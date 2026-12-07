import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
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
import { layeredFogMedia } from '@nri/contracts/private-fog';
import { prepareLayeredFog } from './layers.js';
import { createFogProfile } from './profiling.js';

const fogPath = '/api/scenes/:sceneId/fog';
const sceneParams = z.object({ sceneId: idSchema.transform((id) => id.toLowerCase()) });
const previewParams = sceneParams.extend({ playerId: idSchema.transform((id) => id.toLowerCase()) });
const resetFogSchema = updateMovementPolicySchema.pick({ expectedRevision: true });
const statuses = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, FOG_CHANGED: 409, FOG_CANCELLED: 499 };

export function registerFogRoutes(app: FastifyInstance, io: Server) {
  const admission = createUploadAdmission(2, 4, 5000);
  async function sendRaster(request: FastifyRequest, reply: FastifyReply, preview: boolean) {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const params = preview ? parseBody(previewParams, request.params) : { ...parseBody(sceneParams, request.params), playerId: undefined };
    const probe = request.headers['x-everdoor-fog-probe'];
    const profile = createFogProfile(typeof probe === 'string' ? probe : undefined);
    const cancelled = new AbortController();
    const cancel = () => cancelled.abort();
    reply.raw.once('close', cancel);
    const release = await admission.acquire(cancelled.signal);
    profile?.mark('queue');
    const accepted = profile && admission.stats();
    let bytes = 0;
    let status = 500;
    try {
      if (!release) {
        status = 503;
        return reply.header('Retry-After', '1').code(status).send({ error: 'FOG_BUSY' });
      }
      const tokenHash = digest(cookie);
      const base = z.uuid().safeParse(request.headers['x-everdoor-fog-base']);
      const layers = !preview && process.env.NRI_EXPERIMENTAL_LAYERED_FOG === '1' &&
        request.headers.accept === layeredFogMedia
        ? prepareLayeredFog(JSON.stringify([tokenHash, params.sceneId]), base.success ? base.data : null) : undefined;
      const result = await readFogRaster(tokenHash, params.sceneId, layers?.render, {
        ...(params.playerId && { previewPlayerId: params.playerId }), profile, signal: cancelled.signal,
      });
      if ('error' in result) {
        status = statuses[result.error];
        return reply.code(status).send({ error: result.error });
      }
      status = 200;
      bytes = result.image.byteLength;
      layers?.commit();
      return reply.type(layers ? layeredFogMedia : 'image/webp').header('X-Content-Type-Options', 'nosniff').header('Accept-Ranges', 'none').send(result.image);
    } finally {
      reply.raw.removeListener('close', cancel);
      release?.();
      profile?.finish(cancelled.signal.aborted ? 499 : status, bytes, accepted && { accepted, released: admission.stats() });
    }
  }
  const rasterOptions = { exposeHeadRoute: false, config: { httpQuota: 'fog' as const } };
  app.get(fogPath, rasterOptions, (request, reply) => sendRaster(request, reply, false));
  app.get('/api/scenes/:sceneId/player-view/:playerId/fog', rasterOptions, (request, reply) => sendRaster(request, reply, true));

  app.post(`${fogPath}/reset`, { config: { httpQuota: 'administration' } }, async (request, reply) => {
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
