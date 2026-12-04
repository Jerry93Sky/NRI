import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Server } from 'socket.io';
import { lobbyChangeSchema, lobbyParamsSchema, type LobbyState } from '@nri/contracts/lobby';
import { cookieName } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { campaigns, memberships } from '../../db/schema.js';
import { withCampaignAudience } from '../../realtime/campaignAudience.js';
import { digest, parseBody } from '../../security/access.js';
import { lockCampaignActor, type Transaction } from '../../security/commandAccess.js';

const path = '/api/campaigns/:campaignId/lobby';
const statuses = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, REVISION_CONFLICT: 409 } as const;
const layout = { version: campaigns.lobbyVersion, sceneFirst: campaigns.lobbySceneFirst, playing: campaigns.lobbyPlaying };

async function readLobby(tx: Transaction, campaignId: string): Promise<LobbyState> {
  const [state] = await tx.select(layout).from(campaigns).where(eq(campaigns.id, campaignId));
  if (!state) throw new Error('Locked campaign missing');
  const rows = await tx.select({ id: memberships.userId }).from(memberships)
    .where(and(eq(memberships.campaignId, campaignId), eq(memberships.lobbyReady, true)));
  return { ...state, ready: rows.map(({ id }) => id) };
}

export function registerLobbyRoutes(app: FastifyInstance, io: Server) {
  app.get(path, async (request, reply) => {
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const { campaignId } = parseBody(lobbyParamsSchema, request.params);
    const result = await db.transaction(async (tx) => {
      const actor = await lockCampaignActor(tx, digest(cookie), campaignId);
      if ('error' in actor) return actor;
      return readLobby(tx, campaignId);
    });
    if ('error' in result) return reply.code(statuses[result.error]).send(result);
    return reply.header('Cache-Control', 'private, no-store').send(result);
  });

  app.patch(path, async (request, reply) => {
    const cookie = request.cookies[cookieName];
    if (!cookie) return reply.code(401).send({ error: 'UNAUTHENTICATED' });
    const { campaignId } = parseBody(lobbyParamsSchema, request.params);
    const input = parseBody(lobbyChangeSchema, request.body);
    const result = await db.transaction(async (tx) => {
      const actor = await lockCampaignActor(tx, digest(cookie), campaignId, { strength: 'update' });
      if ('error' in actor) return actor;
      if (input.action !== 'ready' && actor.role === 'PLAYER') return { error: 'FORBIDDEN' } as const;
      const [current] = await tx.select(layout).from(campaigns).where(eq(campaigns.id, campaignId));
      if (!current || current.version !== input.expectedVersion) return { error: 'REVISION_CONFLICT' } as const;
      if (input.action === 'ready') {
        if (current.playing) return { error: 'REVISION_CONFLICT' } as const;
        await tx.update(memberships).set({ lobbyReady: input.ready })
          .where(and(eq(memberships.campaignId, campaignId), eq(memberships.userId, actor.userId)));
      } else {
        const change = input.action === 'session' ? { lobbyPlaying: input.playing } : { lobbySceneFirst: input.sceneFirst };
        await tx.update(campaigns).set({ ...change, lobbyVersion: sql`${campaigns.lobbyVersion} + 1` })
          .where(eq(campaigns.id, campaignId));
        if (input.action === 'session' && !input.playing) {
          await tx.update(memberships).set({ lobbyReady: false }).where(eq(memberships.campaignId, campaignId));
        }
      }
      return readLobby(tx, campaignId);
    });
    if ('error' in result) return reply.code(statuses[result.error]).send(result);
    void withCampaignAudience(io, campaignId, async (_tx, audience) => {
      for (const recipient of audience.recipients) {
        if (audience.canSend(recipient)) recipient.socket.emit('lobby:changed', { campaignId });
      }
    }).catch(() => request.log.warn('Lobby invalidation failed'));
    return reply.header('Cache-Control', 'private, no-store').send(result);
  });
}
