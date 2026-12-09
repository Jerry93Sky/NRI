import type { Server } from 'socket.io';
import { initiativeProjection, readInitiative } from '../modules/initiative/service.js';
import { readGeometrySettings } from '../modules/geometry/service.js';
import { playerSceneIds } from '../domain/sceneLevels.js';
import { withCampaignAudience } from './campaignAudience.js';

export async function publishInitiative(io: Server, campaignId: string, expectedVersion?: number) {
  await withCampaignAudience(io, campaignId, async (tx, scope) => {
    const snapshot = await readInitiative(tx, campaignId, expectedVersion);
    if (!snapshot?.tracker) return;
    const { sceneId } = snapshot.tracker;
    const visibilityEnabled = sceneId ? (await readGeometrySettings(tx, sceneId)).tacticalVisibilityEnabled : false;
    const players = { ...initiativeProjection(snapshot, false), campaignId };
    const managers = { ...initiativeProjection(snapshot, true), campaignId };
    const views = sceneId && !visibilityEnabled
      ? await playerSceneIds(tx, campaignId, scope.recipients.filter(item => item.role === 'PLAYER').map(item => item.userId))
      : null;
    for (const recipient of scope.recipients) {
      if (!scope.canSend(recipient)) continue;
      if (recipient.role === 'PLAYER' && (visibilityEnabled || (views && views.get(recipient.userId) !== sceneId))) {
        recipient.socket.emit('initiative:invalidated', { campaignId });
      } else {
        recipient.socket.emit('initiative:updated', players);
      }
      if (recipient.role !== 'PLAYER') recipient.socket.emit('initiative:gm_updated', managers);
    }
  });
}
