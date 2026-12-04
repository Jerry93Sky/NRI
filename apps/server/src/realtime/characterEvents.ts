import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Server } from 'socket.io';
import { characters, ruleRuns, tokens } from '../db/schema.js';
import { withCampaignAudience, withSceneAudience } from './campaignAudience.js';

type Audience = Parameters<Parameters<typeof withCampaignAudience>[2]>[1];

function invalidate(campaignId: string, scope: Audience, playerIds: Set<string>) {
  for (const recipient of scope.recipients) {
    if (scope.canSend(recipient) && (recipient.role !== 'PLAYER' || playerIds.has(recipient.userId))) {
      recipient.socket.emit('character:changed', { campaignId });
    }
  }
}

export async function publishCharacterChanged(io: Server, campaignId: string, characterId: string, previousOwnerId?: string | null, journalRunId?: string) {
  await withCampaignAudience(io, campaignId, async (tx, scope) => {
    const [row] = await tx.select({ ownerUserId: characters.ownerUserId, archivedAt: characters.archivedAt })
      .from(characters).where(and(eq(characters.campaignId, campaignId), eq(characters.id, characterId))).limit(1);
    if (!row) return;
    const players = new Set<string>();
    if (row.ownerUserId && !row.archivedAt) {
      // A calculated or pending check changes only the journal. Keep its existence in its original audience.
      const ownerCanRead = !journalRunId || (await tx.select({ id: ruleRuns.id }).from(ruleRuns)
        .where(and(eq(ruleRuns.id, journalRunId), eq(ruleRuns.characterId, characterId), eq(ruleRuns.campaignId, campaignId),
          sql`(${ruleRuns.record}->>'audience' = 'public' OR
            (${ruleRuns.record}->>'audience' = 'owner' AND ${ruleRuns.record}->>'ownerAtExecution' = ${row.ownerUserId}))`))
        .limit(1)).length > 0;
      if (ownerCanRead) players.add(row.ownerUserId);
    }
    // A previous owner must invalidate a displayed sheet after an archive or reassignment.
    if (previousOwnerId) players.add(previousOwnerId);
    invalidate(campaignId, scope, players);
  });
}

export async function publishPlacementChanged(io: Server, campaignId: string, sceneId: string, tokenId: string, previousCharacterId: string | null) {
  await withSceneAudience(io, campaignId, sceneId, async (tx, scope) => {
    const [token] = await tx.select({ characterId: tokens.characterId, ownerUserId: tokens.ownerUserId, hidden: tokens.hidden })
      .from(tokens).where(and(eq(tokens.sceneId, sceneId), eq(tokens.id, tokenId), isNull(tokens.deletedAt))).for('share').limit(1);
    if (!token) return;
    const players = new Set<string>();
    const candidateIds = [token.characterId, previousCharacterId].filter((id): id is string => Boolean(id));
    if (scope.isActive && !token.hidden && token.ownerUserId && candidateIds.length) {
      const [owned] = await tx.select({ id: characters.id }).from(characters).where(and(eq(characters.campaignId, campaignId),
        inArray(characters.id, candidateIds), eq(characters.ownerUserId, token.ownerUserId), isNull(characters.archivedAt))).limit(1);
      if (owned) players.add(token.ownerUserId);
    }
    invalidate(campaignId, scope, players);
  });
}
