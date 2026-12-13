import { asc, eq } from 'drizzle-orm';
import { isFordScene, spatialSceneSchema } from '@nri/contracts/spatial';
import { spatialDemoCampaignId } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { sceneObstacles, type scenes } from '../../db/schema.js';
import {
  lockCampaignSceneActor,
  commandSessionIsActive,
  type Transaction,
} from '../../security/commandAccess.js';
import { readGeometrySettings, obstacleSegment } from './service.js';

// Only non-production operators can opt a disposable public campaign into
// this experiment. A title alone never authorizes reading geometry.
export function demoScene(scene: typeof scenes.$inferSelect) {
  return (
    scene.campaignId === spatialDemoCampaignId && scene.isActive && !scene.archivedAt && isFordScene(scene)
  );
}
export async function publicSegments(tx: Transaction, scene: typeof scenes.$inferSelect) {
  if (!demoScene(scene)) return null;
  const rows = await tx
    .select()
    .from(sceneObstacles)
    .where(eq(sceneObstacles.sceneId, scene.id))
    .orderBy(asc(sceneObstacles.id))
    .limit(2049);
  if (rows.length > 2048 || rows.some((item) => item.visibility !== 'STANDARD')) return null;
  return rows.map((item) => ({
    id: item.id,
    kind: item.kind,
    open: item.doorState === 'OPEN',
    ...obstacleSegment(item),
  }));
}
export function readSpatial(tokenHash: string, sceneId: string) {
  return db.transaction(async (tx) => {
    const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId);
    if ('error' in actor || !demoScene(actor.scene)) return null;
    const geometry = await readGeometrySettings(tx, sceneId);
    if (geometry.tacticalVisibilityEnabled) return null;
    const segments = await publicSegments(tx, actor.scene);
    if (!segments || !(await commandSessionIsActive(tx, tokenHash))) return null;
    return spatialSceneSchema.parse({ sceneId, revision: geometry.revision, segments });
  });
}
