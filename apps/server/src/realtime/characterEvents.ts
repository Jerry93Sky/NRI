import {spatialDemoCampaignId} from '../config/runtime.js';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Server } from 'socket.io';
import { characters, sceneStudios, ruleRuns, sceneGeometry, scenes, tokens } from '../db/schema.js';
import { lockCampaignRoles } from '../security/commandAccess.js';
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
  let refreshScene:string|undefined;
  await withCampaignAudience(io, campaignId, async (tx, scope) => {
    const [row] = await tx.select({ ownerUserId: characters.ownerUserId, archivedAt: characters.archivedAt, packageId: characters.packageId })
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
    if(!journalRunId&&campaignId===spatialDemoCampaignId){
      const [shared]=await tx.select({sceneId:scenes.id}).from(scenes)
        .innerJoin(sceneStudios,eq(sceneStudios.sceneId,scenes.id)).innerJoin(tokens,eq(tokens.sceneId,scenes.id))
        .innerJoin(characters,eq(characters.id,tokens.characterId))
        .where(and(eq(scenes.campaignId,campaignId),eq(scenes.isActive,true),isNull(scenes.archivedAt),eq(characters.kind,'NPC'),
          eq(tokens.characterId,characterId),eq(tokens.hidden,false),isNull(tokens.ownerUserId),isNull(tokens.deletedAt),
          sql`${sceneStudios.document}->'private'->>'shareNpcDefence'='true'`));
      refreshScene=shared?.sceneId;
    }
    if (journalRunId || (row.packageId !== 'everdoor.dnd-2014' && row.packageId !== 'everdoor.dnd-2024')) return;
    const placements = await tx.select({ tokenId: tokens.id, sceneId: scenes.id, userId: tokens.ownerUserId, lighting: sceneGeometry.lighting })
      .from(tokens).innerJoin(scenes, eq(scenes.id, tokens.sceneId)).innerJoin(sceneGeometry, eq(sceneGeometry.sceneId, scenes.id))
      .where(and(eq(scenes.campaignId, campaignId), eq(scenes.isActive, true), isNull(scenes.archivedAt), eq(tokens.characterId, characterId),
        eq(tokens.hidden, false), isNull(tokens.deletedAt), eq(sceneGeometry.tacticalVisibilityEnabled, true))).for('share', { of: scenes });
    const affected = new Map<string, { viewers: Set<string>; shareParty: boolean }>();
    for (const { tokenId, sceneId, userId, lighting } of placements) {
      if (!lighting.vision?.enabled || !userId || (userId !== row.ownerUserId && userId !== previousOwnerId)) continue;
      const state = affected.get(sceneId) ?? { viewers: new Set<string>(), shareParty: !!lighting.vision.shareParty };
      if (!lighting.vision.profiles?.some(profile => profile.tokenId === tokenId)) state.viewers.add(userId);
      affected.set(sceneId, state);
    }
    for (const [sceneId, { viewers, shareParty }] of affected) {
      const sourceRoles = shareParty && viewers.size ? await lockCampaignRoles(tx, campaignId, [...viewers]) : undefined;
      const hasSharedSource = sourceRoles && [...sourceRoles.values()].includes('PLAYER');
      for (const recipient of scope.recipients) {
        if (!scope.canSend(recipient)) continue;
        if (recipient.role !== 'PLAYER') recipient.socket.emit('geometry:changed', { campaignId, sceneId });
        else if (hasSharedSource || viewers.has(recipient.userId)) {
          recipient.socket.emit('scene:visibility:invalidated', { sceneId, clearFog: true });
        }
      }
    }
  });
  const sceneId=refreshScene;
  if(sceneId)await withSceneAudience(io,campaignId,sceneId,async(_tx,scope)=>{
    if(!scope.isActive||scope.tacticalVisibilityEnabled)return;
    for(const who of scope.recipients)if(who.role==='PLAYER'&&scope.canSend(who))
      who.socket.emit('spatial:invalidated',{sceneId});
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
    if (!scope.isActive || !scope.tacticalVisibilityEnabled || token.hidden) return;
    const [settings] = await tx.select({ lighting: sceneGeometry.lighting }).from(sceneGeometry).where(eq(sceneGeometry.sceneId, sceneId));
    if (!settings?.lighting.vision?.enabled) return;
    const manual = settings.lighting.vision.profiles?.some(profile => profile.tokenId === tokenId);
    const shared = !manual && settings.lighting.vision.shareParty && token.ownerUserId && players.size > 0 &&
      (await lockCampaignRoles(tx, campaignId, [token.ownerUserId])).get(token.ownerUserId) === 'PLAYER';
    for (const recipient of scope.recipients) {
      if (!scope.canSend(recipient)) continue;
      if (recipient.role !== 'PLAYER') recipient.socket.emit('geometry:changed', { campaignId, sceneId });
      else if (!manual && (recipient.userId === token.ownerUserId || shared)) {
        recipient.socket.emit('scene:visibility:invalidated', { sceneId, clearFog: true });
      }
    }
  });
}
