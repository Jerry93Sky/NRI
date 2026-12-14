import { noticeMovement } from '../initiative/stealth.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, asc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { idSchema } from '@nri/contracts';
import { playerDoorCommandSchema, type PlayerDoor, type PlayerDoorCommand } from '@nri/contracts/player-doors';
import { cookieName } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { auditEvents, sceneGeometry, sceneObstacles, tokens } from '../../db/schema.js';
import { digest, parseBody } from '../../security/access.js';
import { commandSessionIsActive, lockCampaignSceneActor, type Transaction } from '../../security/commandAccess.js';
import { lockOperationReceipt, operationRequestId, saveOperationReceipt } from '../../security/operationReceipts.js';
import { publicSegments } from './spatial.js';
import { reachableDoor } from './doorReach.js';
import { obstacleSegment, readGeometrySettings } from './service.js';

const base = '/api/scenes/:sceneId/doors';
const normalizedId = idSchema.transform((id) => id.toLowerCase());
const sceneParams = z.object({ sceneId: normalizedId });
const doorParams = sceneParams.extend({ doorId: normalizedId });
const notFound = { error: 'NOT_FOUND' } as const;
const unauthenticated = { error: 'UNAUTHENTICATED' } as const;
type DoorAccessError = typeof notFound | typeof unauthenticated;
type DoorChangeResult = { campaignId: string; changed: boolean } | DoorAccessError | { error: 'CONFLICT' };

const standardDoor = and(eq(sceneObstacles.kind, 'DOOR'), eq(sceneObstacles.visibility, 'STANDARD'));
const status = { UNAUTHENTICATED: 401, NOT_FOUND: 404, CONFLICT: 409 };

const visionBlocker = (row: typeof sceneObstacles.$inferSelect) => ({
  ...obstacleSegment(row),
  id: row.id, kind: row.kind, visibility: row.visibility, blocksVision: row.blocksVision, doorState: row.doorState,
});

async function readSources(tx: Transaction, sceneId: string, userId: string, tokenId?: string) {
  return tx.select({ id: tokens.id, x: tokens.x, y: tokens.y, visionRadius: tokens.visionRadius }).from(tokens)
    .where(and(eq(tokens.sceneId, sceneId), eq(tokens.ownerUserId, userId), eq(tokens.hidden, false), isNull(tokens.deletedAt),
      gt(tokens.visionRadius, 0), tokenId === undefined ? undefined : eq(tokens.id, tokenId))).orderBy(asc(tokens.id)).for('share');
}

async function listNearbyDoors(tokenHash: string, sceneId: string): Promise<{ doors: PlayerDoor[] } | DoorAccessError> {
  return db.transaction(async (tx) => {
    const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId);
    if ('error' in actor) return actor.error === 'UNAUTHENTICATED' ? unauthenticated : notFound;
    const { userId, role, scene } = actor;
    if (role !== 'PLAYER' || !scene.isActive) return notFound;
    if (!(await readGeometrySettings(tx, sceneId)).tacticalVisibilityEnabled && !(await publicSegments(tx, scene))) return { doors: [] };
    const sources = await readSources(tx, sceneId, userId);
    if (!sources.length) return { doors: [] };

    const geometry = await tx.select().from(sceneObstacles).where(and(eq(sceneObstacles.sceneId, sceneId),
      or(eq(sceneObstacles.blocksVision, true), standardDoor)));
    const blockers = geometry.map(visionBlocker);
    const visibleDoors = geometry.flatMap((door) => {
      const reach = reachableDoor(scene, visionBlocker(door), sources, blockers);
      if (!reach || !door.doorState) return [];
      const view: PlayerDoor = { id: door.id, tokenId: reach.tokenId, state: door.doorState, version: door.version, direction: reach.direction };
      return [{ view, distance: reach.distance }];
    });
    if (!await commandSessionIsActive(tx, tokenHash)) return unauthenticated;
    return { doors: visibleDoors.sort((a, b) => a.distance - b.distance || a.view.id.localeCompare(b.view.id)).map(({ view }) => view) };
  });
}

async function changePlayerDoor(tokenHash: string, sceneId: string, doorId: string, input: PlayerDoorCommand,
  requestId: string | null): Promise<DoorChangeResult> {
  return db.transaction(async (tx) => {
    const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId, { sceneStrength: 'update' });
    if ('error' in actor) return actor.error === 'UNAUTHENTICATED' ? unauthenticated : notFound;
    const { userId, role, scene } = actor;
    if (role !== 'PLAYER' || !scene.isActive) return notFound;
    if (!(await readGeometrySettings(tx, sceneId)).tacticalVisibilityEnabled && !(await publicSegments(tx, scene))) return notFound;
    const sources = await readSources(tx, sceneId, userId, input.tokenId);
    if (!sources.length) return notFound;
    const scope = and(eq(sceneObstacles.id, doorId), eq(sceneObstacles.sceneId, sceneId));
    const [door] = await tx.select().from(sceneObstacles).where(and(scope, standardDoor)).for('update').limit(1);
    if (!door || door.doorState === 'LOCKED') return notFound;
    const blockers = (await tx.select().from(sceneObstacles)
      .where(and(eq(sceneObstacles.sceneId, sceneId), eq(sceneObstacles.blocksVision, true)))).map(visionBlocker);
    if (!reachableDoor(scene, visionBlocker(door), sources, blockers)) return notFound;

    const campaignId = scene.campaignId;
    const action = 'geometry.player_door';
    const receipt = requestId ? await lockOperationReceipt(tx, { actorId: userId, campaignId, operationType: action, requestId },
      { sceneId, doorId, input }) : null;
    if (!await commandSessionIsActive(tx, tokenHash)) return unauthenticated;
    if (receipt?.kind === 'replay') return { campaignId, changed: false } as const;
    if (receipt?.kind === 'conflict' || door.version !== input.expectedVersion) return { error: 'CONFLICT' } as const;

    const changed = door.doorState !== input.state;
    if (changed) {
      const [updated] = await tx.update(sceneObstacles).set({ doorState: input.state, version: door.version + 1 })
        .where(and(scope, eq(sceneObstacles.version, input.expectedVersion))).returning({ id: sceneObstacles.id });
      if (!updated) throw new Error('Locked door changed before interaction');
      await tx.update(sceneGeometry).set({ revision: sql`${sceneGeometry.revision} + 1` }).where(eq(sceneGeometry.sceneId, sceneId));
      await tx.insert(auditEvents).values({ campaignId, actorId: userId, action, targetId: door.id,
        detail: input.state });
    }
    if (receipt?.kind === 'new') await saveOperationReceipt(tx, receipt, [door.id]);
    if(changed)await noticeMovement(tx,sceneId);
    return { campaignId, changed } as const;
  });
}

export function registerPlayerDoorRoutes(app: FastifyInstance, publish: (campaignId: string, sceneId: string, request: FastifyRequest) => void) {
  app.get(base, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send(unauthenticated);
    const { sceneId } = parseBody(sceneParams, request.params);
    const result = await listNearbyDoors(digest(cookie), sceneId);
    if ('error' in result) return reply.code(status[result.error]).send(result);
    return result;
  });
  app.patch(`${base}/:doorId`, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send(unauthenticated);
    const { sceneId, doorId } = parseBody(doorParams, request.params);
    const input = parseBody(playerDoorCommandSchema, request.body);
    const requestId = operationRequestId(request.headers['idempotency-key']);
    if (requestId === 'invalid') return reply.code(400).send({ error: 'INVALID_REQUEST_ID' });
    const result = await changePlayerDoor(digest(cookie), sceneId, doorId, input, requestId);
    if ('error' in result) return reply.code(status[result.error]).send(result);
    if (result.changed) publish(result.campaignId, sceneId, request);
    return reply.code(204).send();
  });
}
