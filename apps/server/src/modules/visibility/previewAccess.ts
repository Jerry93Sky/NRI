import { isPlayerScene } from '../../domain/sceneLevels.js';
import { lockCampaignSceneActor, type Transaction } from '../../security/commandAccess.js';

export async function lockPreviewActor(tx: Transaction, tokenHash: string, sceneId: string, playerId: string) {
  const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId, { otherUsers: [playerId] });
  if ('error' in actor) return { error: actor.error } as const;
  if (actor.role === 'PLAYER' || actor.roles.get(playerId) !== 'PLAYER' || !await isPlayerScene(tx, actor.scene, playerId)) {
    return { error: 'NOT_FOUND' } as const;
  }
  return { ...actor, scene: { ...actor.scene, isActive: true }, viewerId: playerId };
}
