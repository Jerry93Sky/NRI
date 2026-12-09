import { and, eq, isNull } from 'drizzle-orm';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { scenes } from '../db/schema.js';
import { withCampaignAudience } from './campaignAudience.js';

const uuid = z.uuid().transform(id => id.toLowerCase());
const reportSchema = z.object({
  campaignId: uuid,
  sceneId: uuid,
  version: z.number().int().positive(),
  state: z.enum(['loading', 'rendered', 'no-sight', 'error', 'no-map']),
});
type Delivery = z.output<typeof reportSchema>;

export function registerSceneDelivery(io: Server, socket: Socket) {
  let lastSnapshotAt = 0;
  socket.on('scene:delivery:report', (raw: unknown) => {
    const report = reportSchema.safeParse(raw);
    if (report.success && socket.rooms.has(`campaign:${report.data.campaignId}`)) {
      socket.data.sceneDelivery = report.data;
    }
  });
  socket.on('scene:delivery:snapshot', async (raw: unknown, ack: unknown) => {
    const parsed = uuid.safeParse(raw);
    if (!parsed.success || typeof ack !== 'function') return;
    const campaignId = parsed.data;
    // The room excludes players before this read, and current session and role are checked again in the transaction.
    if (!socket.rooms.has(`campaign:${campaignId}:gm`) || Date.now() - lastSnapshotAt < 2000) return;
    lastSnapshotAt = Date.now();
    try {
      await withCampaignAudience(io, campaignId, async (tx, audience) => {
        const manager = audience.recipients.find(recipient => recipient.socket === socket && recipient.role !== 'PLAYER');
        if (!manager || !audience.canSend(manager)) return;
        const [scene] = await tx.select({ id: scenes.id, version: scenes.version }).from(scenes)
          .where(and(eq(scenes.campaignId, campaignId), eq(scenes.isActive, true), isNull(scenes.archivedAt))).limit(1);
        const displays = audience.recipients.filter(recipient => recipient.role === 'PLAYER' && audience.canSend(recipient))
          .map(({ userId, socket: playerSocket }) => {
            const report = playerSocket.data.sceneDelivery as Delivery | undefined;
            const current = scene && report?.campaignId === campaignId && scene.id === report.sceneId && scene.version === report.version;
            return { userId, state: current ? report.state : 'waiting' as const };
          });
        if (audience.canSend(manager)) ack({ scene, displays });
      });
    } catch { /* The next snapshot can retry after a transient failure. */ }
  });
}
