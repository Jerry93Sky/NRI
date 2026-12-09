import { isDeepStrictEqual } from 'node:util';
import { idSchema } from '@nri/contracts';
import { normalizeScenePoint, updateSceneLightingSchema } from '@nri/contracts/geometry';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Server } from 'socket.io';
import { z } from 'zod';
import { cookieName } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { auditEvents, sceneGeometry, tokens } from '../../db/schema.js';
import { withSceneAudience } from '../../realtime/campaignAudience.js';
import { digest, parseBody } from '../../security/access.js';
import { lockCampaignSceneActor } from '../../security/commandAccess.js';
import { lockOperationReceipt, operationRequestId, saveOperationReceipt } from '../../security/operationReceipts.js';
import { recordGeometryHistory } from './history.js';
import { lightingFitsScene, readSceneLighting } from './lightingState.js';
import { readGeometrySettings } from './service.js';

const route = '/api/scenes/:sceneId/lighting';
const sceneParams = z.object({ sceneId: idSchema });
const failed = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, LIGHT_OUT_OF_BOUNDS: 400, LIGHT_TOKEN_UNAVAILABLE: 400 };

const tokenReferences = (lighting: Awaited<ReturnType<typeof readSceneLighting>>) => new Set([
  ...lighting.lights.flatMap(({ tokenId }) => tokenId ? [tokenId] : []),
  ...(lighting.vision?.profiles?.map(({ tokenId }) => tokenId) ?? []),
]);

export function registerLightingRoutes(app: FastifyInstance, io: Server) {
  app.get(route, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const { sceneId } = parseBody(sceneParams, request.params);
    const result = await db.transaction(async (tx) => {
      const actor = await lockCampaignSceneActor(tx, digest(cookie), sceneId);
      if ('error' in actor) return actor;
      if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' } as const;
      return { lighting: await readSceneLighting(tx, sceneId), revision: (await readGeometrySettings(tx, sceneId)).revision };
    });
    if ('error' in result) return reply.code(failed[result.error]).send({ error: result.error });
    return result;
  });

  app.put(route, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const { sceneId } = parseBody(sceneParams, request.params);
    const { lighting, expectedRevision } = parseBody(updateSceneLightingSchema, request.body);
    const requestId = operationRequestId(request.headers['idempotency-key']);
    if (requestId === 'invalid') return reply.code(400).send({ error: 'INVALID_REQUEST_ID' });
    const result = await db.transaction(async (tx) => {
      const actor = await lockCampaignSceneActor(tx, digest(cookie), sceneId, { sceneStrength: 'update' });
      if ('error' in actor) return actor;
      if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' } as const;
      const campaignId = actor.scene.campaignId;
      const action = 'geometry.lighting_changed';
      const receipt = requestId ? await lockOperationReceipt(tx, { actorId: actor.userId, campaignId,
        operationType: action, requestId }, { sceneId, lighting, expectedRevision }) : null;
      if (receipt?.kind === 'conflict') return { error: 'CONFLICT' } as const;
      const revision = (await readGeometrySettings(tx, sceneId)).revision;
      const before = await readSceneLighting(tx, sceneId);
      if (receipt?.kind === 'replay') return { campaignId, view: { lighting: before, revision }, changed: false };
      if (revision !== expectedRevision || revision === 2147483647) return { error: 'CONFLICT' } as const;
      if (!lightingFitsScene(lighting, actor.scene.width, actor.scene.height)) {
        return { error: 'LIGHT_OUT_OF_BOUNDS' } as const;
      }
      const previousReferences = tokenReferences(before);
      const newReferences = [...tokenReferences(lighting)].filter((id) => !previousReferences.has(id));
      if (newReferences.length) {
        const found = await tx.select({ id: tokens.id }).from(tokens)
          .where(and(eq(tokens.sceneId, sceneId), isNull(tokens.deletedAt), inArray(tokens.id, newReferences)));
        if (found.length !== newReferences.length) return { error: 'LIGHT_TOKEN_UNAVAILABLE' } as const;
      }
      const normalized = { ...lighting, lights: lighting.lights.map((light) => ({ ...light, position: normalizeScenePoint(light.position) })) };
      if (isDeepStrictEqual(normalized, before)) {
        if (receipt?.kind === 'new') await saveOperationReceipt(tx, receipt, [sceneId]);
        return { campaignId, view: { lighting: before, revision }, changed: false };
      }
      await recordGeometryHistory(tx, { sceneId, campaignId, userId: actor.userId }, revision, { lighting: { before, after: normalized } });
      await tx.insert(sceneGeometry).values({ sceneId, revision: 1, lighting: normalized }).onConflictDoUpdate({
        target: sceneGeometry.sceneId, set: { lighting: normalized, revision: sql`${sceneGeometry.revision} + 1` },
      });
      await tx.insert(auditEvents).values({ campaignId, actorId: actor.userId, action, targetId: sceneId });
      if (receipt?.kind === 'new') await saveOperationReceipt(tx, receipt, [sceneId]);
      const clearFog = !isDeepStrictEqual(before.vision?.fogAreas ?? [], normalized.vision?.fogAreas ?? []);
      return { campaignId, view: { lighting: normalized, revision: revision + 1 }, clearFog, changed: true } as const;
    });
    if ('error' in result) return reply.code(failed[result.error]).send({ error: result.error });
    const { campaignId, view, changed } = result;
    if (!changed) return view;
    void withSceneAudience(io, campaignId, sceneId, async (_tx, audience) => {
      for (const recipient of audience.recipients) {
        if (!audience.canSend(recipient)) continue;
        if (recipient.role !== 'PLAYER') recipient.socket.emit('geometry:changed', { campaignId, sceneId });
        else if (audience.isActive && audience.tacticalVisibilityEnabled) recipient.socket.emit('scene:visibility:invalidated', {
          sceneId, ...(result.clearFog && { clearFog: true }),
        });
      }
    }).catch(() => request.log.error('Lighting could not be published'));
    return view;
  });
}
