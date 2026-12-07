import { resolve } from 'node:path';
import { and, eq, sql } from 'drizzle-orm';
import { uploadDirectory } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { assets, auditEvents, sceneExploration, sceneGeometry } from '../../db/schema.js';
import { commandSessionIsActive, lockCampaignSceneActor, type Transaction } from '../../security/commandAccess.js';
import { lockOperationReceipt, saveOperationReceipt } from '../../security/operationReceipts.js';
import { readGeometrySettings } from '../geometry/service.js';
import { createLightShading } from '../geometry/lightShading.js';
import { blockersForLight } from '../visibility/illumination.js';
import { readSceneSightForPlayers } from '../visibility/projection.js';
import { lockPreviewActor } from '../visibility/previewAccess.js';
import { applyFogAreas, fogLayout, fogPathIsVisible, mergeFogMasks, visibleFogCells } from './mask.js';
import { renderFogRaster, type LightShading } from './raster.js';
import type { FogProfile } from './profiling.js';
import { cachedPlayerFog, rememberPlayerFog } from './imageCache.js';

async function lockPlayerFogContext(tx: Transaction, tokenHash: string, sceneId: string, previewPlayerId?: string) {
  const actor = previewPlayerId
    ? await lockPreviewActor(tx, tokenHash, sceneId, previewPlayerId)
    : await lockCampaignSceneActor(tx, tokenHash, sceneId);
  if ('error' in actor) return { ok: false, error: actor.error === 'UNAUTHENTICATED' ? actor.error : 'NOT_FOUND' } as const;
  if ((!previewPlayerId && actor.role !== 'PLAYER') || !actor.scene.isActive) return { ok: false, error: 'NOT_FOUND' } as const;
  const settings = await readGeometrySettings(tx, sceneId);
  if (!settings.tacticalVisibilityEnabled) return { ok: false, error: 'NOT_FOUND' } as const;
  const { width, height, backgroundAssetId } = actor.scene;
  const layout = fogLayout(width, height);
  const layoutKey = [1, width, height, layout.cellSize, backgroundAssetId ?? 'no-map'].join(':');
  return { ok: true, actor, viewerId: previewPlayerId ?? actor.userId, settings, layout, layoutKey } as const;
}

async function readExploration(tx: Transaction, sceneId: string, userId: string, layoutKey: string, bytes: number) {
  const [stored] = await tx.select({ explored: sceneExploration.explored }).from(sceneExploration).where(and(
    eq(sceneExploration.sceneId, sceneId), eq(sceneExploration.userId, userId), eq(sceneExploration.layoutKey, layoutKey),
  ));
  return stored?.explored.length === bytes ? stored.explored : Buffer.alloc(bytes);
}

type FogRenderScope = { layoutKey: string; geometryRevision: number };
type FogRenderer = (...args: [...Parameters<typeof renderFogRaster>, FogRenderScope]) => Promise<Buffer>;

export async function readFogRaster(tokenHash: string, sceneId: string, render: FogRenderer = renderFogRaster,
  { previewPlayerId, signal, profile }: { previewPlayerId?: string; signal?: AbortSignal; profile?: FogProfile } = {}) {
  const initial = await db.transaction(async (tx) => {
    profile?.mark('waitInitialTransaction');
    const context = await lockPlayerFogContext(tx, tokenHash, sceneId, previewPlayerId);
    profile?.mark('authorizeInitial');
    if (!context.ok) return context;
    const { actor, viewerId, settings, layout, layoutKey } = context;
    const { backgroundAssetId, campaignId } = actor.scene;
    const { byViewer, lighting, blockers, depiction } = await readSceneSightForPlayers(tx, actor.scene, [viewerId]);
    profile?.mark('readSight');
    const sight = byViewer.get(viewerId)!;
    const explored = await readExploration(tx, sceneId, viewerId, layoutKey, layout.bytes);
    profile?.mark('readExploration');
    let storagePath: string | null = null;
    if (backgroundAssetId) {
      const [asset] = await tx.select({ storageKey: assets.storageKey }).from(assets)
        .where(and(eq(assets.id, backgroundAssetId), eq(assets.campaignId, campaignId)));
      if (!asset) return { ok: false, error: 'NOT_FOUND' } as const;
      storagePath = resolve(uploadDirectory, asset.storageKey);
    }
    profile?.mark('readAsset');
    return { ok: true, userId: actor.userId, viewerId, campaignId, revision: settings.revision, layout, layoutKey, sight, explored, storagePath,
      lighting, blockers, depiction: depiction(viewerId) } as const;
  });
  profile?.mark('commitInitialTransaction');
  if (!initial.ok) return { error: initial.error } as const;
  if (signal?.aborted) return { error: 'FOG_CANCELLED' } as const;

  const visible = visibleFogCells(initial.layout, initial.sight);
  const persisted = mergeFogMasks(initial.explored, visible);
  const { layout, lighting } = initial;
  const dynamic = lighting.vision?.enabled;
  const composed = applyFogAreas(layout, persisted, dynamic ? lighting.vision?.fogAreas ?? [] : []);
  const illumination = lighting.ambient !== 'DAY' || lighting.ambientLevel !== undefined || lighting.lights.length
    ? dynamic
      ? createLightShading(layout, lighting, blockersForLight(lighting, initial.blockers), () => true)
      : createLightShading(layout, lighting, [], (point) => fogPathIsVisible(layout, visible, point, point),
        (origin, point) => fogPathIsVisible(layout, visible, origin, point)) : undefined;
  const shade: LightShading | undefined = dynamic
    ? (point) => {
      const tone = initial.sight.appearance?.(point);
      const [r, g, b] = illumination?.(point) ?? [1, 1, 1];
      const minimum = tone?.minimumBrightness ?? 0;
      return { factors: [Math.max(r, minimum), Math.max(g, minimum), Math.max(b, minimum)], monochrome: tone?.monochrome ?? false };
    }
    : illumination;
  profile?.mark('visibilityMask');
  const cacheable = !previewPlayerId && render === renderFogRaster;
  const audience = JSON.stringify([initial.campaignId, sceneId, initial.viewerId]);
  // layoutKey includes immutable map identity. Geometry revision also advances on lighting edits and fog reset.
  // Token movements can reposition a light while the authorized grid bits remain identical.
  const positions = (lights: typeof lighting.lights) => lights.map(({ id, position }) => [id, position.x, position.y]);
  const spatialState = JSON.stringify([positions(lighting.lights), initial.depiction]);
  const state = JSON.stringify([initial.layoutKey, initial.revision, spatialState, visible.toString('base64'), composed.toString('base64')]);
  const cached = cacheable ? cachedPlayerFog(audience, state) : undefined;
  const image = cached ?? await render(layout, visible, composed, initial.storagePath, shade, profile,
    { layoutKey: initial.layoutKey, geometryRevision: initial.revision });
  if (cached) profile?.mark('cachedRaster');
  if (signal?.aborted) return { error: 'FOG_CANCELLED' } as const;
  const result = await db.transaction(async (tx) => {
    profile?.mark('waitFinalTransaction');
    const current = await lockPlayerFogContext(tx, tokenHash, sceneId, previewPlayerId);
    profile?.mark('authorizeFinal');
    if (!current.ok) return { error: current.error } as const;
    const { actor, viewerId, settings, layout, layoutKey } = current;
    if (actor.userId !== initial.userId || viewerId !== initial.viewerId || settings.revision !== initial.revision || layoutKey !== initial.layoutKey) {
      return { error: 'FOG_CHANGED' } as const;
    }
    const projected = await readSceneSightForPlayers(tx, actor.scene, [viewerId], true);
    const sight = projected.byViewer.get(viewerId)!;
    profile?.mark('lockAndReadSight');
    if (JSON.stringify([positions(projected.lighting.lights), projected.depiction(viewerId)]) !== spatialState ||
      !visibleFogCells(layout, sight).equals(visible)) return { error: 'FOG_CHANGED' } as const;
    profile?.mark('verifyMask');
    // Both an absent mask and concurrent updates for one recipient serialize here. Reset locks the scene exclusively.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${sceneId}), hashtext(${viewerId}))`);
    profile?.mark('explorationLock');
    const prior = await readExploration(tx, sceneId, viewerId, layoutKey, layout.bytes);
    const merged = mergeFogMasks(prior, visible);
    if (!merged.equals(persisted)) return { error: 'FOG_CHANGED' } as const;
    if (!await commandSessionIsActive(tx, tokenHash)) return { error: 'UNAUTHENTICATED' } as const;
    if (signal?.aborted) return { error: 'FOG_CANCELLED' } as const;
    if (!previewPlayerId && !merged.equals(prior)) {
      await tx.insert(sceneExploration).values({ sceneId, userId: viewerId, campaignId: actor.scene.campaignId, layoutKey, explored: merged })
        .onConflictDoUpdate({ target: [sceneExploration.sceneId, sceneExploration.userId], set: { layoutKey, explored: merged } });
    }
    return { image };
  });
  profile?.mark('verifyExplorationAndCommit');
  if (cacheable && !cached && 'image' in result && result.image) rememberPlayerFog(audience, state, result.image);
  return result;
}

export async function resetSceneFog(tokenHash: string, sceneId: string, expectedRevision: number, requestId: string | null) {
  return db.transaction(async (tx) => {
    const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId, { sceneStrength: 'update' });
    if ('error' in actor) return actor;
    if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' } as const;
    const campaignId = actor.scene.campaignId;
    const action = 'fog.exploration_reset';
    const receipt = requestId ? await lockOperationReceipt(tx, { actorId: actor.userId, campaignId, operationType: action, requestId },
      { sceneId, expectedRevision }) : null;
    if (receipt?.kind === 'conflict') return { error: 'CONFLICT' } as const;
    const current = await readGeometrySettings(tx, sceneId);
    if (receipt?.kind === 'replay') return { campaignId, revision: current.revision, changed: false } as const;
    if (!current.tacticalVisibilityEnabled) return { error: 'NOT_FOUND' } as const;
    if (current.revision !== expectedRevision || current.revision === 2147483647) return { error: 'CONFLICT' } as const;
    const revision = current.revision + 1;
    await tx.update(sceneGeometry).set({ revision }).where(eq(sceneGeometry.sceneId, sceneId));
    await tx.delete(sceneExploration).where(eq(sceneExploration.sceneId, sceneId));
    await tx.insert(auditEvents).values({ campaignId, actorId: actor.userId, action, targetId: sceneId });
    if (receipt?.kind === 'new') await saveOperationReceipt(tx, receipt, [sceneId]);
    return { campaignId, revision, changed: true } as const;
  });
}
