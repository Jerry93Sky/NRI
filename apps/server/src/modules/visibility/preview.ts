import type { FastifyInstance } from 'fastify';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { idSchema } from '@nri/contracts';
import { cookieName } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { sceneLayers, sceneObjects, tokens } from '../../db/schema.js';
import { playerSceneVisibility, publicScene, publicToken, sceneObjectProjection } from '../../domain/projections.js';
import { isPublicLayer } from '../../realtime/sceneContentEvents.js';
import { digest, parseBody } from '../../security/access.js';
import { commandSessionIsActive } from '../../security/commandAccess.js';
import { readGeometrySettings } from '../geometry/service.js';
import { lockPreviewActor } from './previewAccess.js';
import { readPlayerSceneProjection } from './projection.js';

const params = z.object({ sceneId: idSchema, playerId: idSchema });

export function registerPlayerView(app: FastifyInstance) {
  app.get('/api/scenes/:sceneId/player-view/:playerId', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const hash = digest(cookie);
    const { sceneId, playerId } = parseBody(params, request.params);
    const result = await db.transaction(async (tx) => {
      const actor = await lockPreviewActor(tx, hash, sceneId, playerId);
      if (actor.error) return { error: actor.error } as const;
      const scene = actor.scene;
      const settings = await readGeometrySettings(tx, scene.id);
      const visibility = await readPlayerSceneProjection(tx, scene, actor.viewerId);
      const layers = (await tx.select().from(sceneLayers).where(eq(sceneLayers.sceneId, scene.id))
        .orderBy(asc(sceneLayers.sortOrder), asc(sceneLayers.id))).filter(layer => isPublicLayer(scene.isActive, layer));
      const layerIds = new Set(layers.map(layer => layer.id));
      const visibleObjects = visibility?.objects ?? (await tx.select().from(sceneObjects)
        .where(and(eq(sceneObjects.sceneId, scene.id), eq(sceneObjects.visible, true), isNull(sceneObjects.deletedAt)))
        .orderBy(asc(sceneObjects.zIndex), asc(sceneObjects.id))).filter(object => layerIds.has(object.layerId));
      const visibleTokens = visibility?.tokens ?? await tx.select().from(tokens)
        .where(and(eq(tokens.sceneId, scene.id), eq(tokens.hidden, false), isNull(tokens.deletedAt)));
      if (!await commandSessionIsActive(tx, hash)) return { error: 'UNAUTHENTICATED' } as const;
      return { snapshot: {
        scene: playerSceneVisibility(publicScene(scene), settings),
        layers, objects: visibleObjects.map(object => sceneObjectProjection(object, 'PLAYER', actor.viewerId)),
        tokens: visibleTokens.map(token => publicToken(token, false, actor.viewerId)),
      } };
    });
    if ('error' in result) return reply.code(result.error === 'UNAUTHENTICATED' ? 401 : 404)
      .send({ error: result.error === 'UNAUTHENTICATED' ? result.error : 'NOT_FOUND' });
    return result.snapshot;
  });
}
