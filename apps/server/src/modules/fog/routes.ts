import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Server } from 'socket.io';
import { z } from 'zod';
import { fogLabMediaType, fogLabRevision, fogLabStrategy, idSchema } from '@nri/contracts';
import { updateMovementPolicySchema } from '@nri/contracts/geometry';
import { cookieName, port } from '../../config/runtime.js';
import { createUploadAdmission } from '../../domain/uploadAdmission.js';
import { withSceneAudience } from '../../realtime/campaignAudience.js';
import { digest, parseBody } from '../../security/access.js';
import { operationRequestId } from '../../security/operationReceipts.js';
import { readFogRaster, resetSceneFog } from './service.js';
import { createFogProfile } from './profiling.js';
import { createFogLabCache, encodeFogLab } from './protectedLab.js';
import { renderFogPixels } from './raster.js';

const fogPath = '/api/scenes/:sceneId/fog';
const sceneParams = z.object({ sceneId: idSchema.transform((id) => id.toLowerCase()) });
const previewParams = sceneParams.extend({ playerId: idSchema.transform((id) => id.toLowerCase()) });
const resetFogSchema = updateMovementPolicySchema.pick({ expectedRevision: true });
const statuses = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, FOG_CHANGED: 409, FOG_CANCELLED: 499 };

export function registerFogRoutes(app: FastifyInstance, io: Server) {
  const admission = createUploadAdmission(2, 4, 5000);
  const labDatabase = URL.parse(process.env.DATABASE_URL ?? '');
  const labEnabled = process.env.NRI_FOG_LAB === '1' && process.env.NODE_ENV === 'test' &&
    port === 35526 && (!process.env.HOST || process.env.HOST === '127.0.0.1') &&
    labDatabase?.hostname === '127.0.0.1' && labDatabase.pathname === '/nri_protected_fog_lab';
  const lab = labEnabled ? createFogLabCache() : undefined;
  const labRatePool = labEnabled && process.env.NRI_FOG_LAB_RATE_POOL === '1';
  async function sendRaster(request: FastifyRequest, reply: FastifyReply, preview: boolean) {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const params = preview ? parseBody(previewParams, request.params) : { ...parseBody(sceneParams, request.params), playerId: undefined };
    const rawStrategy = !preview && lab ? request.headers['x-everdoor-fog-lab'] : undefined;
    const strategy = fogLabStrategy.safeParse(rawStrategy);
    const requestedBase = fogLabRevision.safeParse(request.headers['x-everdoor-fog-lab-base']);
    if (rawStrategy !== undefined && !strategy.success) return reply.code(400).send({ error: 'INVALID_FOG_LAB_STRATEGY' });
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
      const staged: { candidate?: Awaited<ReturnType<typeof encodeFogLab>>; recipient?: string } = {};
      const result = await readFogRaster(tokenHash, params.sceneId, strategy.success && lab ? async (layout, visible, explored, source, shade, timing, scope) => {
        const frame = await renderFogPixels(layout, visible, explored, source, shade, timing);
        const recipient = JSON.stringify([tokenHash, params.sceneId, strategy.data, scope.layoutKey, scope.geometryRevision]);
        const base = lab.get(recipient, requestedBase.data);
        staged.recipient = recipient;
        staged.candidate = await encodeFogLab(frame, base, strategy.data, stage => profile?.mark(stage));
        return staged.candidate.packet;
      } : undefined, {
        ...(params.playerId && { previewPlayerId: params.playerId }), profile, signal: cancelled.signal,
      });
      if ('error' in result) {
        status = statuses[result.error];
        return reply.code(status).send({ error: result.error });
      }
      status = 200;
      bytes = result.image.byteLength;
      // Only a successfully revalidated raster can become a future base. No content is ever served by revision alone.
      if (staged.candidate && staged.recipient && !cancelled.signal.aborted) lab?.remember(staged.recipient, staged.candidate.frame);
      return reply.type(staged.candidate ? fogLabMediaType : 'image/webp')
        .header('X-Content-Type-Options', 'nosniff').header('Accept-Ranges', 'none').send(result.image);
    } finally {
      reply.raw.removeListener('close', cancel);
      release?.();
      profile?.finish(cancelled.signal.aborted ? 499 : status, bytes, accepted && { accepted, released: admission.stats() });
    }
  }
  app.get(fogPath, {
    exposeHeadRoute: false,
    ...(labRatePool && { config: { rateLimit: { max: 120, timeWindow: '1 minute', groupId: 'private-fog-lab' } } }),
  }, (request, reply) => sendRaster(request, reply, false));
  app.get('/api/scenes/:sceneId/player-view/:playerId/fog', { exposeHeadRoute: false }, (request, reply) => sendRaster(request, reply, true));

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
