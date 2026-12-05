import { and, asc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { obstacleEndpoints, openingWallConnections, reshapeConnectedOpening, sameScenePoint, sceneGeometryScale, segmentFitsScene, splitWallOpening, type cutWallOpeningSchema, type ObstacleFields, type SceneObstacle } from '@nri/contracts/geometry';
import type { z } from 'zod';
import { db } from '../../db/index.js';
import { auditEvents, sceneGeometry, sceneObstacles } from '../../db/schema.js';
import { lockCampaignSceneActor, type Transaction } from '../../security/commandAccess.js';
import { lockOperationReceipt, saveOperationReceipt } from '../../security/operationReceipts.js';

type Command =
  | { kind: 'create'; fields: ObstacleFields }
  | { kind: 'cut_opening'; id: string; opening: z.infer<typeof cutWallOpeningSchema> }
  | { kind: 'update'; id: string; expectedVersion: number; expectedRevision?: number; fields: ObstacleFields }
  | { kind: 'delete'; id: string; expectedVersion: number };

export function obstacleSegment({ startX, startY, endX, endY }: Pick<typeof sceneObstacles.$inferSelect, 'startX' | 'startY' | 'endX' | 'endY'>) {
  return {
    start: { x: startX / sceneGeometryScale, y: startY / sceneGeometryScale },
    end: { x: endX / sceneGeometryScale, y: endY / sceneGeometryScale },
  };
}

function obstacleView({ startX, startY, endX, endY, ...fields }: typeof sceneObstacles.$inferSelect, campaignId: string): SceneObstacle {
  return { ...fields, campaignId, ...obstacleSegment({ startX, startY, endX, endY }) };
}

/** Call with the owning scene locked. All geometry writers acquire its update lock. */
export async function readGeometrySettings(tx: Transaction, sceneId: string) {
  const [settings] = await tx.select({ revision: sceneGeometry.revision, obstacleMovementEnabled: sceneGeometry.obstacleMovementEnabled,
    tacticalVisibilityEnabled: sceneGeometry.tacticalVisibilityEnabled, backgroundMapPublic: sceneGeometry.backgroundMapPublic })
    .from(sceneGeometry).where(eq(sceneGeometry.sceneId, sceneId));
  return settings ?? { revision: 0, obstacleMovementEnabled: false, tacticalVisibilityEnabled: false, backgroundMapPublic: false };
}

export async function readMovementObstacles(tx: Transaction, sceneId: string) {
  const rows = await tx.select({
    startX: sceneObstacles.startX, startY: sceneObstacles.startY, endX: sceneObstacles.endX, endY: sceneObstacles.endY,
    blocksMovement: sceneObstacles.blocksMovement, kind: sceneObstacles.kind, doorState: sceneObstacles.doorState,
  }).from(sceneObstacles).where(and(eq(sceneObstacles.sceneId, sceneId), eq(sceneObstacles.blocksMovement, true)));
  return rows.map(({ kind, doorState, blocksMovement, ...coords }) => ({ kind, doorState, blocksMovement, ...obstacleSegment(coords) }));
}

export function obstacleValues({ start, end, ...fields }: ObstacleFields) {
  return { ...fields,
    startX: Math.round(start.x * sceneGeometryScale), startY: Math.round(start.y * sceneGeometryScale),
    endX: Math.round(end.x * sceneGeometryScale), endY: Math.round(end.y * sceneGeometryScale),
  };
}

export async function readSceneGeometry(tokenHash: string, sceneId: string) {
  return db.transaction(async (tx) => {
    const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId);
    if ('error' in actor) return actor;
    if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' } as const;
    const campaignId = actor.scene.campaignId;
    const geometry = await readGeometrySettings(tx, sceneId);
    const obstacles = await tx.select().from(sceneObstacles).where(eq(sceneObstacles.sceneId, sceneId)).orderBy(asc(sceneObstacles.id));
    return { campaignId, sceneId, ...geometry,
      obstacles: obstacles.map((row) => obstacleView(row, campaignId)) };
  });
}

export async function setObstacleMovementPolicy(tokenHash: string, sceneId: string, input: { enabled: boolean; expectedRevision: number }, requestId: string | null) {
  return db.transaction(async (tx) => {
    const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId, { sceneStrength: 'update' });
    if ('error' in actor) return actor;
    if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' } as const;
    const campaignId = actor.scene.campaignId;
    const action = 'geometry.movement_policy';
    const receipt = requestId ? await lockOperationReceipt(tx,
      { actorId: actor.userId, campaignId, operationType: action, requestId }, { sceneId, input }) : null;
    if (receipt?.kind === 'conflict') return { error: 'CONFLICT' } as const;
    const current = await readGeometrySettings(tx, sceneId);
    if (receipt?.kind === 'replay') return { campaignId, settings: current, changed: false } as const;
    if (current.revision !== input.expectedRevision) return { error: 'CONFLICT' } as const;
    const changed = current.obstacleMovementEnabled !== input.enabled;
    const settings = changed ? { ...current, revision: current.revision + 1, obstacleMovementEnabled: input.enabled } : current;
    if (changed) {
      await tx.insert(sceneGeometry).values({ sceneId, ...settings }).onConflictDoUpdate({
        target: sceneGeometry.sceneId, set: settings,
      });
      await tx.insert(auditEvents).values({ campaignId, actorId: actor.userId, action, targetId: sceneId,
        detail: input.enabled ? 'enabled' : 'disabled' });
    }
    if (receipt?.kind === 'new') await saveOperationReceipt(tx, receipt, [sceneId]);
    return { campaignId, settings, changed } as const;
  });
}

export async function setTacticalVisibilityPolicy(tokenHash: string, sceneId: string,
  input: { enabled: boolean; backgroundMapPublic: boolean; expectedRevision: number }, requestId: string | null) {
  return db.transaction(async (tx) => {
    const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId, { sceneStrength: 'update' });
    if ('error' in actor) return actor;
    if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' } as const;
    const campaignId = actor.scene.campaignId;
    const action = 'geometry.visibility_policy';
    const receipt = requestId ? await lockOperationReceipt(tx,
      { actorId: actor.userId, campaignId, operationType: action, requestId }, { sceneId, input }) : null;
    if (receipt?.kind === 'conflict') return { error: 'CONFLICT' } as const;
    const current = await readGeometrySettings(tx, sceneId);
    if (receipt?.kind === 'replay') return { campaignId, settings: current, changed: false } as const;
    if (current.revision !== input.expectedRevision) return { error: 'CONFLICT' } as const;
    if (current.tacticalVisibilityEnabled && !input.enabled && actor.scene.backgroundAssetId && !input.backgroundMapPublic) {
      return { error: 'BACKGROUND_MAP_NOT_PUBLIC' } as const;
    }
    const changed = current.tacticalVisibilityEnabled !== input.enabled || current.backgroundMapPublic !== input.backgroundMapPublic;
    const settings = changed ? { ...current, revision: current.revision + 1,
      tacticalVisibilityEnabled: input.enabled, backgroundMapPublic: input.backgroundMapPublic } : current;
    if (changed) {
      await tx.insert(sceneGeometry).values({ sceneId, ...settings }).onConflictDoUpdate({
        target: sceneGeometry.sceneId, set: settings,
      });
      await tx.insert(auditEvents).values({ campaignId, actorId: actor.userId, action, targetId: sceneId,
        detail: `${input.enabled ? 'enabled' : 'disabled'}; backgroundMapPublic=${input.backgroundMapPublic}` });
    }
    if (receipt?.kind === 'new') await saveOperationReceipt(tx, receipt, [sceneId]);
    return { campaignId, settings, changed } as const;
  });
}

export async function applyObstacleCommand(tokenHash: string, sceneId: string, command: Command, requestId: string | null) {
  return db.transaction(async (tx) => {
    const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId, { sceneStrength: 'update' });
    if ('error' in actor) return actor;
    if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' } as const;
    const campaignId = actor.scene.campaignId;
    const action = `geometry.${command.kind}`;
    const receipt = requestId ? await lockOperationReceipt(tx,
      { actorId: actor.userId, campaignId, operationType: action, requestId }, { sceneId, command }) : null;
    if (receipt?.kind === 'conflict') return { error: 'CONFLICT' } as const;
    if (receipt?.kind === 'replay') {
      if (command.kind === 'delete') return { campaignId, obstacle: null, replayed: true } as const;
      const [row] = await tx.select().from(sceneObstacles)
        .where(and(eq(sceneObstacles.id, receipt.resultIds[0]!), eq(sceneObstacles.sceneId, sceneId)));
      return row ? { campaignId, obstacle: obstacleView(row, campaignId), replayed: true } as const
        : { error: 'RESULT_UNAVAILABLE' } as const;
    }
    if ('fields' in command && !segmentFitsScene(command.fields, actor.scene.width, actor.scene.height)) {
      return { error: 'GEOMETRY_OUT_OF_BOUNDS' } as const;
    }

    let row: typeof sceneObstacles.$inferSelect | undefined;
    if (command.kind === 'create') {
      [row] = await tx.insert(sceneObstacles).values({ sceneId, ...obstacleValues(command.fields) }).returning();
      if (!row) throw new Error('Obstacle insert returned no row');
    } else if (command.kind === 'cut_opening') {
      const { id, opening: { expectedVersion, kind, from, to } } = command;
      const scope = and(eq(sceneObstacles.id, id), eq(sceneObstacles.sceneId, sceneId));
      const [wall] = await tx.select().from(sceneObstacles).where(scope);
      if (!wall) return { error: 'NOT_FOUND' } as const;
      if (wall.version !== expectedVersion) return { error: 'CONFLICT' } as const;
      const split = wall.kind === 'WALL' && splitWallOpening(obstacleSegment(wall), from, to);
      if (!split) return { error: 'INVALID_WALL_OPENING' } as const;
      const opening = obstacleValues({ ...split.opening, kind, doorState: kind === 'DOOR' ? 'CLOSED' : null,
        visibility: wall.visibility, blocksMovement: true, blocksVision: kind === 'DOOR' });
      const [first, second] = split.remaining;
      if (first) {
        const wallFields = { kind: wall.kind, doorState: wall.doorState, visibility: wall.visibility,
          blocksMovement: wall.blocksMovement, blocksVision: wall.blocksVision };
        await tx.update(sceneObstacles).set({ ...obstacleValues({ ...wallFields, ...first }), version: wall.version + 1 }).where(scope);
        if (second) await tx.insert(sceneObstacles).values({ sceneId, ...obstacleValues({ ...wallFields, ...second }) });
        [row] = await tx.insert(sceneObstacles).values({ sceneId, ...opening }).returning();
      } else {
        [row] = await tx.update(sceneObstacles).set({ ...opening, version: wall.version + 1 }).where(scope).returning();
      }
      if (!row) throw new Error('Wall opening mutation returned no row');
    } else {
      const scope = and(eq(sceneObstacles.id, command.id), eq(sceneObstacles.sceneId, sceneId));
      const [current] = await tx.select().from(sceneObstacles).where(scope);
      if (!current) return { error: 'NOT_FOUND' } as const;
      if (current.version !== command.expectedVersion) return { error: 'CONFLICT' } as const;
      if (command.kind === 'delete') {
        [row] = await tx.delete(sceneObstacles).where(scope).returning();
      } else {
        const before = obstacleView(current, campaignId);
        let fields = command.fields;
        const moved = obstacleEndpoints.some(endpoint => !sameScenePoint(before[endpoint], fields[endpoint]));
        const filled = before.kind !== 'WALL' && fields.kind === 'WALL';
        if (moved || filled) {
          const siblings = (await tx.select().from(sceneObstacles).where(eq(sceneObstacles.sceneId, sceneId)))
            .map(obstacle => obstacleView(obstacle, campaignId));
          if (before.kind === 'WALL') {
            const disconnectsOpening = siblings.some(other => other.kind !== 'WALL' && obstacleEndpoints.some(endpoint =>
              !sameScenePoint(before[endpoint], fields[endpoint]) && obstacleEndpoints.some(joint => sameScenePoint(before[endpoint], other[joint]))));
            if (disconnectsOpening) return { error: 'CONNECTED_OPENING' } as const;
          } else {
            const settings = await readGeometrySettings(tx, sceneId);
            if (command.expectedRevision !== settings.revision) return { error: 'CONFLICT' } as const;
            if (filled) {
              const connections = openingWallConnections(before, siblings);
              if (!connections || moved) return { error: 'CONNECTED_OPENING' } as const;
              const first = connections.start?.wall, last = connections.end?.wall;
              if (first && last && (first.visibility !== last.visibility || first.blocksMovement !== last.blocksMovement || first.blocksVision !== last.blocksVision)) {
                return { error: 'CONNECTED_OPENING' } as const;
              }
              const wall = first ?? last;
              fields = { ...fields, visibility: wall?.visibility ?? before.visibility,
                blocksMovement: wall?.blocksMovement ?? true, blocksVision: wall?.blocksVision ?? true };
            } else {
              const plan = reshapeConnectedOpening(before, fields, siblings);
              if (!plan) return { error: 'CONNECTED_OPENING' } as const;
              fields = { ...fields, ...plan.segment };
              for (const { wall, segment } of plan.walls) {
                await tx.update(sceneObstacles).set({ ...obstacleValues({ ...wall, ...segment }), version: wall.version + 1 })
                  .where(and(eq(sceneObstacles.id, wall.id), eq(sceneObstacles.sceneId, sceneId)));
              }
            }
          }
        }
        [row] = await tx.update(sceneObstacles).set({ ...obstacleValues(fields), version: current.version + 1 }).where(scope).returning();
      }
      if (!row) throw new Error('Locked obstacle disappeared');
    }

    await tx.insert(sceneGeometry).values({ sceneId, revision: 1 }).onConflictDoUpdate({
      target: sceneGeometry.sceneId, set: { revision: sql`${sceneGeometry.revision} + 1` },
    });
    await tx.insert(auditEvents).values({ campaignId, actorId: actor.userId, action, targetId: row.id });
    if (receipt?.kind === 'new') await saveOperationReceipt(tx, receipt, [row.id]);
    return { campaignId, obstacle: command.kind === 'delete' ? null : obstacleView(row, campaignId), replayed: false } as const;
  });
}

/** Call under the owning scene lock, or the exclusive source campaign lock during campaign copy. */
export async function copySceneGeometry(tx: Transaction, destinations: Map<string, string>) {
  if (destinations.size === 0) return;
  const sources = [...destinations.keys()];
  const settings = await tx.select().from(sceneGeometry).where(inArray(sceneGeometry.sceneId, sources));
  if (settings.length) await tx.insert(sceneGeometry).values(settings.map(({ sceneId, ...values }) =>
    ({ ...values, sceneId: destinations.get(sceneId)!, revision: 0 })));
  const obstacles = await tx.select().from(sceneObstacles).where(inArray(sceneObstacles.sceneId, sources));
  for (let start = 0; start < obstacles.length; start += 500) {
    await tx.insert(sceneObstacles).values(obstacles.slice(start, start + 500).map(({ id: _id, sceneId, ...values }) =>
      ({ ...values, sceneId: destinations.get(sceneId)!, version: 1 })));
  }
}

export async function geometryFitsDimensions(tx: Transaction, sceneId: string, width: number, height: number) {
  const maxX = width * sceneGeometryScale;
  const maxY = height * sceneGeometryScale;
  const [outside] = await tx.select({ id: sceneObstacles.id }).from(sceneObstacles).where(and(
    eq(sceneObstacles.sceneId, sceneId),
    or(gt(sceneObstacles.startX, maxX), gt(sceneObstacles.endX, maxX), gt(sceneObstacles.startY, maxY), gt(sceneObstacles.endY, maxY)),
  )).limit(1);
  return !outside;
}
