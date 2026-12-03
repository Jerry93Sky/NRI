import type { ScenePoint } from '@nri/contracts/geometry';
import { calculateVisionPolygon, pointVisibleFromAny, type VisionBlocker, type VisionPolygon } from '../geometry/lineOfSight.js';
import { and, eq, isNull } from 'drizzle-orm';
import { sceneGeometry, sceneLayers, sceneObjects, sceneObstacles, scenes, tokens } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';
import { sceneGeometryScale } from '@nri/contracts/geometry';

export type VisionToken = {
  id: string;
  ownerUserId: string | null;
  hidden: boolean;
  deletedAt: Date | null;
  x: number;
  y: number;
  width: number;
  height: number;
  visionRadius: number;
};

export type VisibleToken = Pick<VisionToken, 'id' | 'ownerUserId' | 'hidden' | 'deletedAt' | 'x' | 'y' | 'width' | 'height'>;
export type VisibleObject = { id: string; visible: boolean; deletedAt: Date | null; x: number; y: number; width: number; height: number };

export type PlayerSceneProjection = { tokenIds: Set<string>; objectIds: Set<string>; polygons: VisionPolygon[] };

export async function readPlayerSceneProjection(tx: Transaction, scene: Pick<typeof scenes.$inferSelect, 'id' | 'width' | 'height' | 'gridSize'>,
  viewerUserId: string): Promise<PlayerSceneProjection | null> {
  const [settings] = await tx.select({ enabled: sceneGeometry.tacticalVisibilityEnabled }).from(sceneGeometry)
    .where(eq(sceneGeometry.sceneId, scene.id)).limit(1);
  if (!settings?.enabled) return null;

  const [tokenRows, obstacleRows, objectRows] = await Promise.all([
    tx.select().from(tokens).where(and(eq(tokens.sceneId, scene.id), isNull(tokens.deletedAt))),
    tx.select().from(sceneObstacles).where(eq(sceneObstacles.sceneId, scene.id)),
    tx.select({ object: sceneObjects, layerVisible: sceneLayers.visibleToPlayers, layerKind: sceneLayers.kind })
      .from(sceneObjects).innerJoin(sceneLayers, and(eq(sceneObjects.layerId, sceneLayers.id), eq(sceneLayers.sceneId, scene.id)))
      .where(and(eq(sceneObjects.sceneId, scene.id), isNull(sceneObjects.deletedAt))),
  ]);
  const blockers: VisionBlocker[] = obstacleRows.map((obstacle) => ({
    id: obstacle.id,
    start: { x: obstacle.startX / sceneGeometryScale, y: obstacle.startY / sceneGeometryScale },
    end: { x: obstacle.endX / sceneGeometryScale, y: obstacle.endY / sceneGeometryScale },
    kind: obstacle.kind, doorState: obstacle.doorState, visibility: obstacle.visibility, blocksVision: obstacle.blocksVision,
  }));
  return projectPlayerScene({ enabled: true, viewerUserId, gridSize: scene.gridSize, sceneWidth: scene.width, sceneHeight: scene.height,
    sourceTokens: tokenRows.filter((token) => token.ownerUserId === viewerUserId), tokens: tokenRows,
    objects: objectRows.filter(({ object, layerVisible, layerKind }) => layerVisible && layerKind !== 'GM').map(({ object }) => object), blockers });
}

/**
 * Projects a public scene snapshot for one Player. Token positions and vision radii use grid units;
 * obstacles and objects use scene pixels, so token values are scaled by the scene grid size.
 */
export function projectPlayerScene(input: {
  enabled: boolean;
  viewerUserId: string;
  gridSize: number;
  sceneWidth: number;
  sceneHeight: number;
  sourceTokens: VisionToken[];
  tokens: VisibleToken[];
  objects: VisibleObject[];
  blockers: VisionBlocker[];
}): PlayerSceneProjection | null {
  if (!input.enabled) return null;
  const polygons = input.sourceTokens
    .filter((token) => !token.hidden && !token.deletedAt && token.ownerUserId === input.viewerUserId && token.visionRadius > 0)
    .map((token) => calculateVisionPolygon({
      origin: { x: (token.x + token.width / 2) * input.gridSize, y: (token.y + token.height / 2) * input.gridSize },
      radius: token.visionRadius * input.gridSize,
      sceneWidth: input.sceneWidth,
      sceneHeight: input.sceneHeight,
      blockers: input.blockers,
    })).filter((polygon) => polygon.length >= 3);

  const isVisible = (point: ScenePoint) => pointVisibleFromAny(point, polygons);
  const tokenIds = new Set(input.tokens.filter((token) => !token.deletedAt && !token.hidden && (
    token.ownerUserId === input.viewerUserId || [
      { x: token.x, y: token.y }, { x: token.x + token.width, y: token.y },
      { x: token.x, y: token.y + token.height }, { x: token.x + token.width, y: token.y + token.height },
    ].every(({ x, y }) => isVisible({ x: x * input.gridSize, y: y * input.gridSize }))
  )).map(({ id }) => id));
  const objectIds = new Set(input.objects.filter((object) => !object.deletedAt && object.visible && [
    { x: object.x, y: object.y }, { x: object.x + object.width, y: object.y },
    { x: object.x, y: object.y + object.height }, { x: object.x + object.width, y: object.y + object.height },
  ].every(isVisible)).map(({ id }) => id));
  return { tokenIds, objectIds, polygons };
}
