import type { PublicToken, TokenResource } from '@nri/contracts';
import { sceneObjects, scenes, tokens } from '../db/schema.js';
import { type CampaignSceneRole } from '../domain/sceneAccess.js';

function publicResource({ label, current, maximum, visible }: TokenResource) {
  return visible ? { label, current, maximum } : null;
}

export function publicToken(token: typeof tokens.$inferSelect, includeHidden = false, viewerUserId?: string): PublicToken {
  const { marker,auraRadius,hidden: _hidden, resources: _resources, gmNote: _gmNote, ownerNote: _ownerNote, visionRadius, id, sceneId, name, x, y, color, imageAssetId, width, height, rotation, opacity, borderColor, zIndex, locked, showName, version, ownerUserId } = token;
  const result = { marker,auraRadius,id, sceneId, name, x, y, color, imageAssetId, width, height, rotation, opacity, borderColor, zIndex, locked, showName, version, ownerUserId };
  const resources: PublicToken['resources'] = token.characterId && !token.manualCharacter ? [null, null]
    : includeHidden ? token.resources : [publicResource(token.resources[0]), publicResource(token.resources[1])];
  if (includeHidden) return { ...result, resources, visionRadius, hidden: token.hidden, gmNote: token.gmNote, ownerNote: token.ownerNote };
  return { ...result, resources, ...(viewerUserId && viewerUserId === token.ownerUserId ? { ownerNote: token.ownerNote } : {}) };
}

export function sceneObjectProjection(object: typeof sceneObjects.$inferSelect, role: CampaignSceneRole, viewerUserId?: string) {
  const { deletedAt: _deletedAt, mapAppearance, ...fields } = object;
  const { sourceElementId: _source, ...art } = mapAppearance ?? {};
  const projection = { ...fields, ...(mapAppearance ? { mapAppearance: art as NonNullable<typeof mapAppearance> } : {}) };
  if (role === 'PLAYER') {
    const { createdBy: _createdBy, ...visibleObject } = projection;
    return { ...visibleObject, ownedByMe: Boolean(viewerUserId && object.createdBy === viewerUserId) };
  }
  return projection;
}

export const publicScene = (scene: typeof scenes.$inferSelect) => ({ id: scene.id, campaignId: scene.campaignId, title: scene.title, projection: scene.projection, gridSize: scene.gridSize, width: scene.width, height: scene.height, gridColor: scene.gridColor, gridOpacity: scene.gridOpacity, gridOffsetX: scene.gridOffsetX, gridOffsetY: scene.gridOffsetY, gridEnabled: scene.gridEnabled, snapToGrid: scene.snapToGrid, unitsPerCell: scene.unitsPerCell, unitLabel: scene.unitLabel, backgroundAssetId: scene.backgroundAssetId, cameraX: scene.cameraX, cameraY: scene.cameraY, cameraZoom: scene.cameraZoom, version: scene.version });

export function playerSceneVisibility<T extends { backgroundAssetId: string | null }>(scene: T,
  settings: { tacticalVisibilityEnabled: boolean; backgroundMapPublic: boolean }) {
  const fogEnabled = settings.tacticalVisibilityEnabled;
  return { ...scene, fogEnabled, backgroundAssetId: fogEnabled && !settings.backgroundMapPublic ? null : scene.backgroundAssetId };
}
