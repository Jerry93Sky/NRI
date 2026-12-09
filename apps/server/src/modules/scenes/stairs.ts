import { canMoveToken, idSchema } from '@nri/contracts';
import { sceneLightingSchema } from '@nri/contracts/geometry';
import { useSceneStairSchema, type SceneStairChoice } from '@nri/contracts/map-studio';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import type { Server } from 'socket.io';
import { cookieName } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { auditEvents, sceneGeometry, sceneLevelViewers, sceneStairConnections, scenes, tokens } from '../../db/schema.js';
import { activeCampaignScene } from '../../domain/sceneLevels.js';
import { publishSceneActivation } from '../../realtime/sceneEvents.js';
import { withSceneAudience } from '../../realtime/campaignAudience.js';
import { lockCampaignSceneActor, type Transaction } from '../../security/commandAccess.js';
import { readSceneLighting } from '../geometry/lightingState.js';
import { digest, parseBody } from '../../security/access.js';

type Link = typeof sceneStairConnections.$inferSelect;
type Token = typeof tokens.$inferSelect;
type Input = z.infer<typeof useSceneStairSchema>;
const accessError = { error: 'NOT_FOUND' } as const;

function departure(link: Link, sceneId: string, token: Token, grid: number) {
  const up = link.fromSceneId === sceneId;
  if (!link.open || (!up && link.toSceneId !== sceneId) || link.direction === (up ? 'DOWN' : 'UP')) return;
  const x = up ? link.fromX : link.toX, y = up ? link.fromY : link.toY;
  if (Math.hypot(token.x * grid - x, token.y * grid - y) > link.radius) return;
  return { direction: up ? 'UP' as const : 'DOWN' as const,
    destination: up ? link.toSceneId : link.fromSceneId, x: up ? link.toX : link.fromX, y: up ? link.toY : link.fromY };
}

async function carryLightAndSight(tx: Transaction, tokenId: string, from: string, to: string) {
  const origin = await readSceneLighting(tx, from);
  const target = await readSceneLighting(tx, to);
  const lights = origin.lights.filter(light => light.tokenId === tokenId);
  const profiles = origin.vision?.profiles?.filter(profile => profile.tokenId === tokenId) ?? [];
  if (!lights.length && !profiles.length) return true;
  const destination = sceneLightingSchema.safeParse({ ...target, lights: [...target.lights, ...lights],
    ...(profiles.length && { vision: { ...target.vision, enabled: true, profiles: [...target.vision?.profiles ?? [], ...profiles] } }) });
  if (!destination.success) return false;
  const previous = { ...origin, lights: origin.lights.filter(light => light.tokenId !== tokenId),
    ...(origin.vision && { vision: { ...origin.vision,
      profiles: origin.vision.profiles?.filter(profile => profile.tokenId !== tokenId) } }) };
  await tx.update(sceneGeometry).set({ lighting: previous, revision: sql`${sceneGeometry.revision} + 1` }).where(eq(sceneGeometry.sceneId, from));
  await tx.update(sceneGeometry).set({ lighting: destination.data, revision: sql`${sceneGeometry.revision} + 1` }).where(eq(sceneGeometry.sceneId, to));
  return true;
}

async function traverse(tokenHash: string, sceneId: string, input: Input) {
  return db.transaction(async tx => {
    const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId, { campaignStrength: 'no key update', sceneStrength: 'update' });
    if ('error' in actor) return actor.error === 'UNAUTHENTICATED' ? actor : accessError;
    const { role, userId, scene } = actor;
    if (role === 'PLAYER' && !scene.isActive) return accessError;
    const [token] = await tx.select().from(tokens).where(and(eq(tokens.id, input.tokenId), eq(tokens.sceneId, sceneId), isNull(tokens.deletedAt))).for('update');
    if (!token || token.locked || !canMoveToken(role, userId, token.ownerUserId, token.hidden)) return accessError;
    if (token.version !== input.expectedVersion) return { error: 'CONFLICT' } as const;
    const [link] = await tx.select().from(sceneStairConnections).where(and(eq(sceneStairConnections.id, input.stairId),
      or(eq(sceneStairConnections.fromSceneId, sceneId), eq(sceneStairConnections.toSceneId, sceneId)))).for('share');
    if (!link || (role === 'PLAYER' && await activeCampaignScene(tx, scene.campaignId) !== link.rootSceneId)) return accessError;
    const arrival = departure(link, scene.id, token, scene.gridSize);
    if (!arrival) return { error: 'STAIR_UNAVAILABLE' } as const;
    const [target] = await tx.select().from(scenes).where(and(eq(scenes.id, arrival.destination),
      eq(scenes.campaignId, scene.campaignId), isNull(scenes.archivedAt))).for('update');
    if (!target || arrival.x < 0 || arrival.y < 0 || arrival.x > target.width || arrival.y > target.height) {
      return { error: 'STAIR_UNAVAILABLE' } as const;
    }
    const txX = arrival.x / target.gridSize, txY = arrival.y / target.gridSize;
    const occupied = await tx.select({ id: tokens.id }).from(tokens).where(and(eq(tokens.sceneId, target.id), isNull(tokens.deletedAt),
      sql`abs(${tokens.x} - ${txX}) < .45 AND abs(${tokens.y} - ${txY}) < .45`)).limit(1);
    if (occupied.length || !await carryLightAndSight(tx, token.id, scene.id, target.id)) return { error: 'STAIR_UNAVAILABLE' } as const;
    await tx.update(tokens).set({ sceneId: target.id, x: txX, y: txY, version: token.version + 1 }).where(eq(tokens.id, token.id));
    if (token.ownerUserId) {
      if (target.id === link.rootSceneId) {
        await tx.delete(sceneLevelViewers).where(and(eq(sceneLevelViewers.campaignId, scene.campaignId),
          eq(sceneLevelViewers.userId, token.ownerUserId), eq(sceneLevelViewers.tokenId, token.id)));
      } else {
        const view = { campaignId: scene.campaignId, userId: token.ownerUserId, sceneId: target.id, tokenId: token.id };
        await tx.insert(sceneLevelViewers).values(view).onConflictDoUpdate({ target: [sceneLevelViewers.campaignId, sceneLevelViewers.userId],
          set: { sceneId: target.id, tokenId: token.id } });
      }
    }
    await tx.insert(auditEvents).values({ campaignId: scene.campaignId, actorId: userId, action: 'token.stair_traversed', targetId: token.id });
    return { campaignId: scene.campaignId, sceneId: target.id, tokenId: token.id } as const;
  });
}

export function registerStairRoutes(app: FastifyInstance, io: Server) {
  app.get('/api/scenes/:sceneId/stairs', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const sceneId = parseBody(idSchema, (request.params as { sceneId: string }).sceneId);
    const result = await db.transaction(async tx => {
      const actor = await lockCampaignSceneActor(tx, digest(cookie), sceneId);
      if ('error' in actor || actor.role === 'PLAYER' && !actor.scene.isActive) return null;
      const links = await tx.select().from(sceneStairConnections)
        .where(and(eq(sceneStairConnections.open, true), or(eq(sceneStairConnections.fromSceneId, sceneId), eq(sceneStairConnections.toSceneId, sceneId))));
      if (!links.length) return [];
      const available = await tx.select().from(tokens).where(and(eq(tokens.sceneId, sceneId), isNull(tokens.deletedAt), eq(tokens.locked, false),
        ...(actor.role === 'PLAYER' ? [eq(tokens.ownerUserId, actor.userId), eq(tokens.hidden, false)] : [])));
      return available.flatMap(token => links.flatMap((link): SceneStairChoice[] => {
        const movement = departure(link, sceneId, token, actor.scene.gridSize);
        return movement ? [{ stairId: link.id, tokenId: token.id, direction: movement.direction }] : [];
      }));
    });
    if (!result) return reply.code(404).send(accessError);
    return result;
  });
  app.post('/api/scenes/:sceneId/stairs/traverse', async (request, reply) => {
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const sceneId = parseBody(idSchema, (request.params as { sceneId: string }).sceneId);
    const input = parseBody(useSceneStairSchema, request.body);
    const result = await traverse(digest(cookie), sceneId, input);
    if ('error' in result) return reply.code(result.error === 'UNAUTHENTICATED' ? 401 : result.error === 'NOT_FOUND' || result.error === 'FORBIDDEN' ? 404 : 409).send({ error: result.error });
    await Promise.all([publishSceneActivation(io, result.campaignId), ...[sceneId, result.sceneId].map(id =>
      withSceneAudience(io, result.campaignId, id, async (_tx, audience) => {
        for (const recipient of audience.recipients) {
          if (!audience.canSend(recipient)) continue;
          if (recipient.role === 'PLAYER') recipient.socket.emit('scene:visibility:invalidated', { sceneId: id });
          else {
            if (id === sceneId) recipient.socket.emit('token:hidden', { sceneId: id, id: result.tokenId });
            recipient.socket.emit('geometry:changed', { campaignId: result.campaignId, sceneId: id });
          }
        }
      }))]).catch(() => request.log.error('A committed floor transition could not be notified'));
    return { sceneId: result.sceneId, tokenId: result.tokenId };
  });
}
