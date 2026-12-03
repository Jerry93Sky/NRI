import { resolve } from 'node:path';
import { and, eq, sql } from 'drizzle-orm';
import { uploadDirectory } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { assets, auditEvents, sceneExploration, sceneGeometry } from '../../db/schema.js';
import { commandSessionIsActive, lockCampaignSceneActor, type Transaction } from '../../security/commandAccess.js';
import { lockOperationReceipt, saveOperationReceipt } from '../../security/operationReceipts.js';
import { readGeometrySettings } from '../geometry/service.js';
import { createLightShading } from '../geometry/lightShading.js';
import { readSceneLighting } from '../geometry/lightingRoutes.js';
import { readSceneSightForPlayers } from '../visibility/projection.js';
import { fogLayout, fogPathIsVisible, mergeFogMasks, visibleFogCells } from './mask.js';
import { renderFogRaster } from './raster.js';

async function lockPlayerFogContext(tx: Transaction, tokenHash: string, sceneId: string) {
  const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId);
  if ('error' in actor) return { ok: false, error: actor.error === 'UNAUTHENTICATED' ? actor.error : 'NOT_FOUND' } as const;
  if (actor.role !== 'PLAYER' || !actor.scene.isActive) return { ok: false, error: 'NOT_FOUND' } as const;
  const settings = await readGeometrySettings(tx, sceneId);
  if (!settings.tacticalVisibilityEnabled) return { ok: false, error: 'NOT_FOUND' } as const;
  const { width, height, backgroundAssetId } = actor.scene;
  const layout = fogLayout(width, height);
  const layoutKey = [1, width, height, layout.cellSize, backgroundAssetId ?? 'no-map'].join(':');
  return { ok: true, actor, settings, layout, layoutKey } as const;
}

async function readExploration(tx: Transaction, sceneId: string, userId: string, layoutKey: string, bytes: number) {
  const [stored] = await tx.select({ explored: sceneExploration.explored }).from(sceneExploration).where(and(
    eq(sceneExploration.sceneId, sceneId), eq(sceneExploration.userId, userId), eq(sceneExploration.layoutKey, layoutKey),
  ));
  return stored?.explored.length === bytes ? stored.explored : Buffer.alloc(bytes);
}

export async function readFogRaster(tokenHash: string, sceneId: string, render = renderFogRaster) {
  const initial = await db.transaction(async (tx) => {
    const context = await lockPlayerFogContext(tx, tokenHash, sceneId);
    if (!context.ok) return context;
    const { actor, settings, layout, layoutKey } = context;
    const { backgroundAssetId, campaignId } = actor.scene;
    const sight = (await readSceneSightForPlayers(tx, actor.scene, [actor.userId])).get(actor.userId)!;
    const lighting = await readSceneLighting(tx, sceneId);
    const explored = await readExploration(tx, sceneId, actor.userId, layoutKey, layout.bytes);
    let storagePath: string | null = null;
    if (backgroundAssetId) {
      const [asset] = await tx.select({ storageKey: assets.storageKey }).from(assets)
        .where(and(eq(assets.id, backgroundAssetId), eq(assets.campaignId, campaignId)));
      if (!asset) return { ok: false, error: 'NOT_FOUND' } as const;
      storagePath = resolve(uploadDirectory, asset.storageKey);
    }
    return { ok: true, userId: actor.userId, revision: settings.revision, layout, layoutKey, sight, explored, storagePath, lighting } as const;
  });
  if (!initial.ok) return { error: initial.error } as const;

  const visible = visibleFogCells(initial.layout, initial.sight);
  const composed = mergeFogMasks(initial.explored, visible);
  const { layout, lighting } = initial;
  const shade = lighting.ambient === 'NIGHT' || lighting.lights.length
    ? createLightShading(layout, lighting, [], (point) => fogPathIsVisible(layout, visible, point, point),
      (origin, point) => fogPathIsVisible(layout, visible, origin, point)) : undefined;
  const image = await render(layout, visible, composed, initial.storagePath, shade);
  return db.transaction(async (tx) => {
    const current = await lockPlayerFogContext(tx, tokenHash, sceneId);
    if (!current.ok) return { error: current.error } as const;
    const { actor, settings, layout, layoutKey } = current;
    if (actor.userId !== initial.userId || settings.revision !== initial.revision || layoutKey !== initial.layoutKey) {
      return { error: 'FOG_CHANGED' } as const;
    }
    const sight = (await readSceneSightForPlayers(tx, actor.scene, [actor.userId], true)).get(actor.userId)!;
    if (!visibleFogCells(layout, sight).equals(visible)) return { error: 'FOG_CHANGED' } as const;
    // Both an absent mask and concurrent updates for one recipient serialize here. Reset locks the scene exclusively.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${sceneId}), hashtext(${actor.userId}))`);
    const prior = await readExploration(tx, sceneId, actor.userId, layoutKey, layout.bytes);
    const merged = mergeFogMasks(prior, visible);
    if (!merged.equals(composed)) return { error: 'FOG_CHANGED' } as const;
    if (!await commandSessionIsActive(tx, tokenHash)) return { error: 'UNAUTHENTICATED' } as const;
    if (!merged.equals(prior)) {
      await tx.insert(sceneExploration).values({ sceneId, userId: actor.userId, campaignId: actor.scene.campaignId, layoutKey, explored: merged })
        .onConflictDoUpdate({ target: [sceneExploration.sceneId, sceneExploration.userId], set: { layoutKey, explored: merged } });
    }
    return { image };
  });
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
