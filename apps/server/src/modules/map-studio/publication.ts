import { scenePropAppearance } from '@nri/contracts/map-scene-changes';
import { createHash, randomBytes } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { levelDecoration, playableMapLevels } from './publishedFloors.js';
import { hydrateMapDocument } from './media.js';
import { renderMapBackground } from './background.js';
import { floorRootId, type MapDocument, type MapSceneAppearance, type publishMapSchema } from '@nri/contracts/map-studio';
import type { z } from 'zod';
import { uploadDirectory } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { assets, auditEvents, mapProjects, mapPublications, mapRevisions, sceneGeometry, sceneLayers, sceneObjects, sceneObstacles, sceneBuildingLevels, sceneStairConnections, scenes } from '../../db/schema.js';
import { defaultLayerRows } from '../../domain/defaultLayers.js';
import { obstacleValues } from '../geometry/service.js';
import { lockCampaignActor, type Transaction } from '../../security/commandAccess.js';
import { lockOperationReceipt, saveOperationReceipt } from '../../security/operationReceipts.js';

type PublishInput = z.infer<typeof publishMapSchema>;
let activeRenders = 0;

export async function publishMapToScene(tokenHash: string, projectId: string, input: PublishInput, onCleanupFailure: () => void) {
  const source = await db.transaction(async tx => {
    const actor = await lockCampaignActor(tx, tokenHash, input.campaignId);
    if ('error' in actor) return actor;
    if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' } as const;
    const [row] = await tx.select({ document: mapRevisions.document }).from(mapRevisions)
      .innerJoin(mapProjects, eq(mapProjects.id, mapRevisions.projectId))
      .where(and(eq(mapProjects.id, projectId), eq(mapProjects.ownerId, actor.userId),
        isNull(mapProjects.archivedAt), eq(mapRevisions.revision, input.revision))).limit(1);
    if (!row) return { error: 'NOT_FOUND' } as const;
    if (row.document.projectionLock && row.document.projectionLock !== input.projection) return { error: 'CONFLICT' } as const;
    return { document: await hydrateMapDocument(tx, actor.userId, row.document), ownerId: actor.userId };
  });
  if (source.error) return { error: source.error };
  const levels = playableMapLevels(source.document);
  if (!levels) return { error: 'INVALID_BUILDING_LEVELS' } as const;
  if (levels.some(level => mapSceneImageBytes(level.document, input.projection) > 384 * 1024)) return { error: 'SCENE_ART_LIMIT' } as const;
  if (activeRenders >= 2) return { error: 'RENDER_BUSY' } as const;
  activeRenders++;
  try {
    return await createScene(source.document, levels, source.ownerId, tokenHash, projectId, input, onCleanupFailure);
  } finally { activeRenders--; }
}

async function createScene(document: MapDocument, levels: NonNullable<ReturnType<typeof playableMapLevels>>, ownerId: string,
  tokenHash: string, projectId: string, input: PublishInput, onCleanupFailure: () => void) {
  // Keep the protected maps in logical X/Y space for the fog compositor.
  const images: Array<(typeof levels)[number] & { bytes: Buffer; storageKey: string; filename: string }> = [];
  for (const level of levels) {
    const bytes = await renderMapBackground(level.document);
    const storageKey = randomBytes(24).toString('hex') + '.webp';
    images.push({ ...level, bytes, storageKey, filename: resolve(uploadDirectory, storageKey) });
  }
  const createdFiles: typeof images = [];
  try {
    return await db.transaction(async tx => {
      const actor = await lockCampaignActor(tx, tokenHash, input.campaignId, { strength: 'no key update' });
      if ('error' in actor) return actor;
      if (actor.role === 'PLAYER' || actor.userId !== ownerId) return { error: 'FORBIDDEN' } as const;
      const [project] = await tx.select({ id: mapProjects.id }).from(mapProjects)
        .where(and(eq(mapProjects.id, projectId), eq(mapProjects.ownerId, actor.userId), isNull(mapProjects.archivedAt))).for('share').limit(1);
      if (!project) return { error: 'NOT_FOUND' } as const;
      const receipt = await lockOperationReceipt(tx, { actorId: actor.userId, campaignId: input.campaignId, operationType: 'map.publish', requestId: input.requestId },
        { projectId, revision: input.revision, projection: input.projection });
      if (receipt.kind === 'replay') {
        const [scene] = await tx.select({ id: scenes.id }).from(scenes).where(and(eq(scenes.id, receipt.resultIds[0]!), isNull(scenes.archivedAt))).limit(1);
        return scene ? { sceneId: scene.id, replayed: true } as const : { error: 'CONFLICT' } as const;
      }
      if (receipt.kind !== 'new') return { error: 'CONFLICT' } as const;
      const sceneIds = new Map<string | undefined, string>();
      const buildings = document.buildings ?? [];
      for (const level of images) {
        const scene = await insertMapScene(tx, { campaignId: input.campaignId, ownerId, title: level.title, projection: input.projection },
          level.document, level.bytes, level.storageKey, undefined, levelDecoration(buildings, level.floorId), !!buildings.length);
        sceneIds.set(level.floorId, scene.id);
        await tx.insert(mapPublications).values({ sceneId: scene.id, projectId, revision: input.revision });
        if (level.floorId) await tx.insert(sceneBuildingLevels).values({ sceneId: scene.id,
          rootSceneId: sceneIds.get(undefined)!, buildingLevelId: level.floorId });
        try {
          await writeFile(level.filename, level.bytes, { flag: 'wx' });
          createdFiles.push(level);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') createdFiles.push(level);
          throw error;
        }
      }
      const rootSceneId = sceneIds.get(undefined)!;
      const links = buildings.flatMap(building => building.stairs.map(link => ({
        rootSceneId, fromSceneId: sceneIds.get(floorRootId(building, link.fromLevelId))!,
        toSceneId: sceneIds.get(link.toLevelId)!, fromX: link.from.x, fromY: link.from.y, toX: link.to.x, toY: link.to.y,
        radius: link.radius, direction: link.direction, open: link.open,
      })));
      if (links.length) await tx.insert(sceneStairConnections).values(links);
      await tx.insert(auditEvents).values({ campaignId: input.campaignId, actorId: actor.userId, action: 'scene.map_published', targetId: rootSceneId });
      await saveOperationReceipt(tx, receipt, [...sceneIds.values()]);
      return { sceneId: rootSceneId, replayed: false } as const;
    });
  } catch (error) {
    for (const { storageKey, filename } of createdFiles) {
      try {
        // A lost COMMIT response can still mean the database committed successfully.
        const [asset] = await db.select({ id: assets.id }).from(assets).where(eq(assets.storageKey, storageKey)).limit(1);
        if (!asset) await unlink(filename).catch(failure => {
          if ((failure as NodeJS.ErrnoException).code !== 'ENOENT') throw failure;
        });
      } catch { onCleanupFailure(); }
    }
    throw error;
  }
}

export function mapSceneImageBytes(document: MapDocument, projection: MapDocument['projection']) {
  const resources = new Map(document.resources?.map(resource => [resource.id, resource]));
  let imageBytes = 0;
  for (const item of document.elements) {
    if (item.kind !== 'PROP' || !item.resourceId) continue;
    const resource = resources.get(item.resourceId);
    imageBytes += (projection === 'DIMETRIC' ? resource?.dimetric ?? resource?.top : resource?.top)?.length ?? 0;
  }
  return imageBytes;
}

export async function insertMapScene(tx: Transaction,
  {campaignId, ownerId, title, projection}: {campaignId:string;ownerId:string;title:string;projection: MapDocument['projection']},
  document: MapDocument, bytes: Buffer, storageKey:string, existingAssetId?:string,
  decoration: ReturnType<typeof levelDecoration> = [], dynamicVision = false) {
  const [last] = await tx.select({ sortOrder: scenes.sortOrder }).from(scenes)
    .where(eq(scenes.campaignId, campaignId)).orderBy(desc(scenes.sortOrder)).limit(1);
  const [asset] = existingAssetId ? [{id:existingAssetId}] : await tx.insert(assets).values({ campaignId: campaignId, name: title + '.webp',
    category: 'MAP', storageKey, mediaType: 'image/webp', size: bytes.length,
    checksum: createHash('sha256').update(bytes).digest('hex'), uploaderId: ownerId }).returning({ id: assets.id });
  if (!asset) throw new Error('Map asset insert returned no row');
  const [scene] = await tx.insert(scenes).values({ campaignId: campaignId, title, backgroundAssetId: asset.id,
    width: document.width, height: document.height, gridSize: document.grid.size, snapToGrid: document.grid.snap,
    unitLabel: document.grid.label, unitsPerCell: document.grid.units, projection: projection, sortOrder: (last?.sortOrder ?? -1) + 1 }).returning({ id: scenes.id });
  if (!scene) throw new Error('Map scene insert returned no row');
  const layers = await tx.insert(sceneLayers).values(defaultLayerRows.map(layer => ({ ...layer, sceneId: scene.id }))).returning();
  const props = document.elements.flatMap((item): (typeof sceneObjects.$inferInsert)[] => {
    if (item.kind !== 'PROP' && item.kind !== 'BARRIER') return [];
    const layer = document.layers.find(layer => layer.id === item.layer);
    const layerId = layers.find(value => value.kind === (layer?.private || item.gmOnly ? 'GM' : 'OBJECTS'))?.id;
    if (!layer?.visible || !layerId || item.hidden) return [];
    const common = { sceneId: scene.id, layerId, createdBy: ownerId, kind: 'RECTANGLE', locked: true, opacity: layer.opacity };
    if (item.kind === 'BARRIER') {
      if (projection !== 'DIMETRIC' || item.obstacle.kind !== 'WALL' || item.obstacle.visibility === 'SECRET') return [];
      const { start, end } = item.obstacle;
      const dx = end.x - start.x, dy = end.y - start.y;
      const width = Math.hypot(dx, dy), height = item.thickness;
      return [{ ...common, x: (start.x + end.x - width) / 2, y: (start.y + end.y - height) / 2, width, height,
        rotation: Math.atan2(dy, dx) * 180 / Math.PI, mapAppearance: { asset: 'wall', elevation: item.elevation, finish: item.finish } }];
    }
    const mapAppearance: MapSceneAppearance = { ...scenePropAppearance(document, item, projection), sourceElementId:item.id };
    return [{ ...common, opacity: layer.opacity * (item.opacity ?? 1),
      x: item.at.x - item.width / 2, y: item.at.y - item.depth / 2, width: item.width, height: item.depth,
      rotation: item.rotation, zIndex: item.order, mapAppearance }];
  });
  const decorationLayer = layers.find(layer => layer.kind === 'OBJECTS')!;
  const figures = [...props, ...decoration.map(item => ({ ...item, sceneId: scene.id, layerId: decorationLayer.id,
    createdBy: ownerId, kind: 'RECTANGLE' as const, locked: true }))];
  if (figures.length) await tx.insert(sceneObjects).values(figures);
  const publicLights = document.layers.some(layer => layer.id === 'LIGHTING' && !layer.private && layer.visible);
  await tx.insert(sceneGeometry).values({ sceneId: scene.id, revision: 1, obstacleMovementEnabled: document.collision,
    tacticalVisibilityEnabled: document.fog, backgroundMapPublic: false,
    lighting: {ambient:document.lighting.ambient, ...(dynamicVision && { vision: { enabled: true } }), lights:publicLights ? document.lighting.lights.filter(l=>l.enabled !== false).map(({enabled: _enabled,...light}) => light) : []} });
  const barriers = document.elements.flatMap(item => {
    if (item.kind !== 'BARRIER') return [];
    const layer = document.layers.find(layer => layer.id === item.layer);
    const obstacle = layer?.private || item.gmOnly ? { ...item.obstacle, visibility: 'SECRET' as const } : item.obstacle;
    return [{ ...obstacleValues(obstacle), sceneId: scene.id }];
  });
  if (barriers.length) await tx.insert(sceneObstacles).values(barriers);
  return {id:scene.id, backgroundAssetId:asset.id};
}
