import { lockCampaignSceneActor, type Transaction } from '../../security/commandAccess.js';

export async function lockPreviewActor(tx: Transaction, tokenHash: string, sceneId: string, playerId: string) {
  const actor = await lockCampaignSceneActor(tx, tokenHash, sceneId, { otherUsers: [playerId] });
  if ('error' in actor) return { error: actor.error } as const;
  if (actor.role === 'PLAYER' || actor.roles.get(playerId) !== 'PLAYER' || !actor.scene.isActive) {
    return { error: 'NOT_FOUND' } as const;
  }
  return { ...actor, viewerId: playerId };
}
