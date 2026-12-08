import { and, eq, inArray, isNull } from 'drizzle-orm';
import { sceneBuildingLevels, sceneLevelViewers, scenes, tokens } from '../db/schema.js';
import type { Transaction } from '../security/commandAccess.js';

export async function activeCampaignScene(tx: Transaction, campaignId: string) {
  const [active] = await tx.select({ id: scenes.id }).from(scenes)
    .where(and(eq(scenes.campaignId, campaignId), eq(scenes.isActive, true), isNull(scenes.archivedAt))).limit(1);
  return active?.id;
}

export async function playerSceneIds(tx: Transaction, campaignId: string, userIds: string[]) {
  const root = await activeCampaignScene(tx, campaignId);
  const views = new Map<string, string>(root ? userIds.map(id => [id, root]) : []);
  if (!root || !userIds.length) return views;
  const rows = await tx.select({ userId: sceneLevelViewers.userId, sceneId: sceneLevelViewers.sceneId }).from(sceneLevelViewers)
    .innerJoin(sceneBuildingLevels, eq(sceneBuildingLevels.sceneId, sceneLevelViewers.sceneId))
    .innerJoin(scenes, eq(scenes.id, sceneLevelViewers.sceneId))
    .innerJoin(tokens, and(eq(tokens.id, sceneLevelViewers.tokenId), eq(tokens.sceneId, sceneLevelViewers.sceneId), eq(tokens.ownerUserId, sceneLevelViewers.userId)))
    .where(and(eq(sceneLevelViewers.campaignId, campaignId), eq(sceneBuildingLevels.rootSceneId, root), eq(scenes.campaignId, campaignId),
      inArray(sceneLevelViewers.userId, userIds), eq(tokens.hidden, false), isNull(tokens.deletedAt), isNull(scenes.archivedAt)));
  for (const row of rows) views.set(row.userId, row.sceneId);
  return views;
}

export async function isPlayerScene(tx: Transaction, scene: { id: string; campaignId: string }, userId: string) {
  return (await playerSceneIds(tx, scene.campaignId, [userId])).get(userId) === scene.id;
}
