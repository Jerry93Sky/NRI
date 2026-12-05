import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { idSchema } from '@nri/contracts';
import { campaignDoorPatchSchema } from '@nri/contracts/campaign-doors';
import { cookieName } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { campaigns, campaignDoorImages, auditEvents } from '../../db/schema.js';
import { digest } from '../../security/access.js';
import { commandSessionIsActive, lockCampaignActor, lockCampaignRoles, lockCommandSession } from '../../security/commandAccess.js';
import { lockOperationReceipt, operationRequestId, saveOperationReceipt } from '../../security/operationReceipts.js';

export async function encodeDoorImage(uri: string) {
  try {
    const bytes = Buffer.from(uri.slice('data:image/webp;base64,'.length), 'base64');
    const source = sharp(bytes, { limitInputPixels: 512 * 512, failOn: 'warning' });
    const meta = await source.metadata();
    if (meta.format !== 'webp' || (meta.pages ?? 1) !== 1) return null;
    const image = await source.rotate().resize({ width: 448, height: 448, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 79 }).toBuffer();
    return image.byteLength <= 120000 ? image : null;
  } catch {
    return null;
  }
}

export function registerCampaignDoorRoutes(app: FastifyInstance) {
  const route = '/api/campaigns/:campaignId/door';
  app.patch(route, { bodyLimit: 160 * 1024 }, async (request, reply) => {
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const id = idSchema.safeParse((request.params as { campaignId: string }).campaignId);
    const payload = campaignDoorPatchSchema.safeParse(request.body);
    const requestId = operationRequestId(request.headers['idempotency-key']);
    if (!id.success || !payload.success || requestId === 'invalid') return reply.code(400).send({ error: 'INVALID' });
    const body = payload.data;
    const result = await db.transaction(async tx => {
      const tokenHash = digest(cookie);
      const actor = await lockCampaignActor(tx, tokenHash, id.data, { strength: 'no key update' });
      if ('error' in actor) return actor;
      if (actor.role === 'PLAYER') return { error: 'FORBIDDEN' as const };
      const receipt = requestId ? await lockOperationReceipt(tx, {
        actorId: actor.userId, campaignId: id.data, operationType: 'campaign.door', requestId,
      }, body) : null;
      const [current] = await tx.select().from(campaigns).where(eq(campaigns.id, id.data));
      if (receipt?.kind === 'replay') return { campaign: current };
      if (receipt?.kind === 'conflict' || current?.doorVersion !== body.expectedVersion) return { error: 'CONFLICT' as const };
      if (receipt?.kind === 'invalid') return { error: 'INVALID' as const };

      const appearance = body.door.appearance;
      if (appearance.mode === 'image' && body.door.image) {
        const image = await encodeDoorImage(body.door.image);
        if (!image) return { error: 'INVALID_IMAGE' as const };
        await tx.insert(campaignDoorImages).values({ campaignId: id.data, image })
          .onConflictDoUpdate({ target: campaignDoorImages.campaignId, set: { image } });
      } else if (appearance.mode === 'image') {
        const [saved] = await tx.select({ id: campaignDoorImages.campaignId }).from(campaignDoorImages)
          .where(eq(campaignDoorImages.campaignId, id.data));
        if (!saved) return { error: 'INVALID_IMAGE' as const };
      } else {
        await tx.delete(campaignDoorImages).where(eq(campaignDoorImages.campaignId, id.data));
      }
      const [campaign] = await tx.update(campaigns).set({ doorSettings: appearance, doorVersion: current.doorVersion + 1 })
        .where(eq(campaigns.id, id.data)).returning();
      await tx.insert(auditEvents).values({ campaignId: id.data, actorId: actor.userId, action: 'campaign.door_updated', targetId: id.data });
      if (receipt?.kind === 'new') await saveOperationReceipt(tx, receipt, [id.data]);
      return { campaign };
    });
    if ('error' in result) {
      return reply.code(result.error === 'UNAUTHENTICATED' ? 401 : result.error === 'FORBIDDEN' ? 403 : result.error === 'CONFLICT' ? 409 : 400)
        .send({ error: result.error });
    }
    return reply.header('Cache-Control', 'private, no-store').send(result);
  });

  app.get(route + '/image', async (request, reply) => {
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const id = idSchema.safeParse((request.params as { campaignId: string }).campaignId);
    if (!id.success) return reply.code(404).send({ error: 'NOT_FOUND' });
    const tokenHash = digest(cookie);
    const row = await db.transaction(async tx => {
      const session = await lockCommandSession(tx, tokenHash);
      if (!session) return;
      const [campaign] = await tx.select({ appearance: campaigns.doorSettings }).from(campaigns)
        .where(eq(campaigns.id, id.data)).for('share');
      if (campaign?.appearance.mode !== 'image') return;
      const roles = await lockCampaignRoles(tx, id.data, [session.userId]);
      if (!roles.has(session.userId) || !await commandSessionIsActive(tx, tokenHash)) return;
      const [image] = await tx.select({ bytes: campaignDoorImages.image }).from(campaignDoorImages)
        .where(eq(campaignDoorImages.campaignId, id.data));
      return image;
    });
    if (!row) return reply.code(404).send({ error: 'NOT_FOUND' });
    return reply.header('Cache-Control', 'private, no-store').type('image/webp').send(row.bytes);
  });
}
