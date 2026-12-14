import { studioStartSchema } from '@nri/contracts/spatial';
import { spatialDemoCampaignId } from '../../config/runtime.js';
import { readStudio } from '../geometry/spatial.js';
import { playerSheetControl } from '../tokens/control.js';
import { isPlayerScene } from '../../domain/sceneLevels.js';
import { readPlayerSceneProjection } from '../visibility/projection.js';
import { advanceFire } from '../geometry/environment.js';
import { beginTurn } from './economy.js';
import { idSchema } from '@nri/contracts';
import { and, asc, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { auditEvents, initiativeEntries, initiatives, scenes, tokens } from '../../db/schema.js';
import { commandSessionIsActive, lockCampaignActor, type Transaction } from '../../security/commandAccess.js';

const initiativeEntrySchema = z.object({
  tokenId: idSchema.nullable(), label: z.string().trim().min(1).max(64), score: z.number().int().min(-9999).max(9999),
  hidden: z.boolean().default(false),
});
export const startInitiativeSchema = z.object({ studio: studioStartSchema.optional(), sceneId: idSchema, entries: z.array(initiativeEntrySchema).min(1).max(100) });
export const initiativeVersionSchema = z.object({ expectedVersion: z.number().int().positive() });
export const endTurnSchema = initiativeVersionSchema.extend({ entryId: idSchema }).strict();
export const editInitiativeSchema = z.discriminatedUnion('operation', [
  initiativeVersionSchema.extend({ operation: z.literal('add'), entry: initiativeEntrySchema }),
  initiativeVersionSchema.extend({ operation: z.literal('score'), id: idSchema, score: initiativeEntrySchema.shape.score }),
  initiativeVersionSchema.extend({ operation: z.literal('remove'), id: idSchema }),
]);

type Tracker = typeof initiatives.$inferSelect;
type Entry = typeof initiativeEntries.$inferSelect;
type Snapshot = { tracker: Tracker | undefined; entries: Entry[]; available: boolean };
type Command = { action: 'start'; input: z.infer<typeof startInitiativeSchema> }
  | { action: 'end-turn'; input: z.infer<typeof endTurnSchema> }
  | { action: 'entries'; input: z.infer<typeof editInitiativeSchema> }
  | { action: 'advance' | 'stop'; input: z.infer<typeof initiativeVersionSchema> };

async function lockInitiativeScene(tx: Transaction, campaignId: string, sceneId: string) {
  const [scene] = await tx.select({ id: scenes.id, isActive: scenes.isActive }).from(scenes)
    .where(and(eq(scenes.id, sceneId), eq(scenes.campaignId, campaignId), isNull(scenes.archivedAt))).for('share').limit(1);
  return scene;
}

async function scopedTokens(tx: Transaction, sceneId: string, entries: { tokenId: string | null }[]) {
  const ids = [...new Set(entries.flatMap(({ tokenId }) => tokenId ? [tokenId.toLowerCase()] : []))];
  if (ids.length === 0) return new Map<string, boolean>();
  const rows = await tx.select({ id: tokens.id, hidden: tokens.hidden, deletedAt: tokens.deletedAt }).from(tokens)
    .where(and(eq(tokens.sceneId, sceneId), inArray(tokens.id, ids))).orderBy(asc(tokens.id)).for('share');
  return new Map(rows.filter(({ deletedAt }) => !deletedAt).map(({ id, hidden }) => [id, hidden]));
}

async function entriesFor(tx: Transaction, trackerId: string) {
  return tx.select().from(initiativeEntries).where(eq(initiativeEntries.trackerId, trackerId))
    .orderBy(desc(initiativeEntries.score), asc(initiativeEntries.tieOrder), asc(initiativeEntries.id));
}

// All initiative writes and scene activation/archive hold the campaign write gate. This reader
// runs under that gate or the shared audience/actor gate, so tracker and entry queries agree.
export async function readInitiative(tx: Transaction, campaignId: string, expectedVersion?: number): Promise<Snapshot | undefined> {
  const [tracker] = await tx.select().from(initiatives).where(eq(initiatives.campaignId, campaignId)).limit(1);
  if (expectedVersion !== undefined && tracker?.version !== expectedVersion) return;
  const scene = tracker?.sceneId ? await lockInitiativeScene(tx, campaignId, tracker.sceneId) : undefined;
  if (!tracker || !scene?.isActive) return { tracker, entries: [], available: false };
  const entries = await entriesFor(tx, tracker.id);
  const current = await scopedTokens(tx, scene.id, entries);
  return { tracker, available: true, entries: entries.map((entry) => ({
    ...entry, hidden: entry.hidden || (entry.tokenId !== null && current.get(entry.tokenId) !== false),
  })) };
}

export function initiativeProjection({ tracker, entries, available }: Snapshot, manager: boolean, visibleTokenIds?: Set<string>) {
  if (!tracker) return { tracker: null, entries: [] };
  const current = entries[tracker.activeIndex];
  const isVisible = (entry: Entry) => !entry.hidden && (visibleTokenIds === undefined || entry.tokenId === null || visibleTokenIds.has(entry.tokenId));
  return {
    tracker: { id: tracker.id, active: available && tracker.active, round: available ? tracker.round : 1, version: tracker.version,
      ...(manager && available ? { activeIndex: tracker.activeIndex } : {}),
      currentEntryId: current && (manager || isVisible(current)) ? current.id : null },
    entries: entries.filter((entry) => manager || isVisible(entry)).map(({ hidden: _hidden, economy: _private, economyRevision: _revision, ...entry }) => entry),
  };
}

export async function changeInitiative(tokenHash: string, campaignId: string, command: Command) {
  return db.transaction(async (tx) => {
    const actor = await lockCampaignActor(tx, tokenHash, campaignId, { strength: 'no key update' });
    if ('error' in actor) return { error: actor.error } as const;
    if (actor.role === 'PLAYER' && command.action !== 'end-turn') return { error: 'FORBIDDEN' } as const;
    const [previous] = await tx.select().from(initiatives).where(eq(initiatives.campaignId, campaignId)).limit(1);
    const sceneId = command.action === 'start' ? command.input.sceneId : previous?.sceneId;
    if (!sceneId) return { error: 'CONFLICT' } as const;
    const scene = await lockInitiativeScene(tx, campaignId, sceneId);
    if (!scene) return { error: command.action === 'start' ? 'NOT_FOUND' : 'CONFLICT' } as const;
    if (!scene.isActive) return { error: 'SCENE_NOT_ACTIVE' } as const;

    let revealed: {id:string;version:number}[] = [];
    let next: Tracker | undefined;
    let entries: Entry[];
    if (command.action === 'start') {
      if (previous?.active) return { error: 'CONFLICT' } as const;
      const current = await scopedTokens(tx, scene.id, command.input.entries);
      const supplied = command.input.entries.map((entry) => ({ ...entry, tokenId: entry.tokenId?.toLowerCase() ?? null }));
      const ids=supplied.flatMap(e=>e.tokenId?[e.tokenId]:[]);
      if(new Set(ids).size!==ids.length)return {error:'INVALID_TOKEN'} as const;
      if (supplied.some(({ tokenId }) => tokenId && !current.has(tokenId))) return { error: 'INVALID_TOKEN' } as const;
      if (!await commandSessionIsActive(tx, tokenHash)) return { error: 'UNAUTHENTICATED' } as const;
      // Validate the entire reveal set under the scene and token locks before any mutation.
      const studio = command.input.studio;
      if (studio) {
        if (campaignId !== spatialDemoCampaignId) return { error: 'FORBIDDEN' } as const;
        const layout = await readStudio(tx, scene.id);
        const versions = new Map(studio.reveal.map(t => [t.id, t.expectedVersion]));
        const hidden = ids.filter(id => current.get(id));
        if (layout.revision !== studio.revision || versions.size !== studio.reveal.length ||
            hidden.length !== versions.size || hidden.some(id => !versions.has(id) || !layout.private?.enemies.includes(id)))
          return { error: 'CONFLICT' } as const;
        if (hidden.length) {
          const rows = await tx.select({id: tokens.id, version: tokens.version}).from(tokens)
            .where(and(eq(tokens.sceneId, scene.id), inArray(tokens.id, hidden)));
          if (rows.length !== hidden.length || rows.some(t => versions.get(t.id) !== t.version))
            return { error: 'CONFLICT' } as const;
          revealed = await tx.update(tokens).set({hidden:false,version:sql`${tokens.version}+1`})
            .where(and(eq(tokens.sceneId, scene.id), inArray(tokens.id, hidden)))
            .returning({id: tokens.id, version: tokens.version});
          if (revealed.length !== hidden.length) throw Error('Encounter changed inside transaction');
        }
      }
      const state = { sceneId: scene.id, active: true, round: 1, activeIndex: 0 };
      if (previous) {
        [next] = await tx.update(initiatives).set({ ...state, version: previous.version + 1 })
          .where(and(eq(initiatives.id, previous.id), eq(initiatives.version, previous.version))).returning();
        if (next) await tx.delete(initiativeEntries).where(eq(initiativeEntries.trackerId, next.id));
      } else {
        [next] = await tx.insert(initiatives).values({ campaignId, ...state }).returning();
      }
      if (!next) throw new Error('Initiative changed while holding the campaign gate');
      const trackerId = next.id;
      entries = await tx.insert(initiativeEntries).values(supplied.map((entry, tieOrder) => ({ ...entry, trackerId, tieOrder }))).returning();
      entries.sort((left, right) => right.score - left.score || left.tieOrder - right.tieOrder);
    } else {
      if (!previous?.active || previous.version !== command.input.expectedVersion) return { error: 'CONFLICT' } as const;
      entries = await entriesFor(tx, previous.id);
      if (command.action === 'end-turn') {
        const current = entries[previous.activeIndex];
        if (!current?.tokenId || current.hidden || current.id !== command.input.entryId ||
            !await isPlayerScene(tx, { id: sceneId, campaignId }, actor.userId)) return { error: 'FORBIDDEN' } as const;
        const [own] = await tx.select({ characterId: tokens.characterId }).from(tokens).where(and(
          eq(tokens.sceneId, sceneId), eq(tokens.id, current.tokenId), eq(tokens.ownerUserId, actor.userId),
          eq(tokens.hidden, false), isNull(tokens.deletedAt),
        )).for('share');
        if (!own || !await playerSheetControl(tx, campaignId, own.characterId, actor.userId)) return { error: 'FORBIDDEN' } as const;
      }
      if (command.action === 'advance' && entries.length === 0) return { error: 'CONFLICT' } as const;
      if (!await commandSessionIsActive(tx, tokenHash)) return { error: 'UNAUTHENTICATED' } as const;
      const priorEntry = entries[previous.activeIndex]?.id;
      let patch: Partial<Pick<Tracker, 'active' | 'activeIndex' | 'round'>>;
      if (command.action === 'entries') {
        const input = command.input;
        const currentId = entries[previous.activeIndex]?.id;
        const successor = entries[previous.activeIndex + 1]?.id ?? entries[0]?.id;
        const wrapsAfterCurrent = previous.activeIndex + 1 >= entries.length;
        if (input.operation === 'add') {
          if (entries.length >= 100) return { error: 'CONFLICT' } as const;
          const entry = { ...input.entry, tokenId: input.entry.tokenId?.toLowerCase() ?? null };
          if (entry.tokenId && (entries.some(item => item.tokenId === entry.tokenId)
            || !(await scopedTokens(tx, scene.id, [entry])).has(entry.tokenId))) {
            return { error: 'INVALID_TOKEN' } as const;
          }
          const tieOrder = entries.reduce((maximum, item) => Math.max(maximum, item.tieOrder), -1) + 1;
          await tx.insert(initiativeEntries).values({ ...entry, trackerId: previous.id, tieOrder });
        } else {
          const id = input.id.toLowerCase();
          if (!entries.some(entry => entry.id === id)) return { error: 'NOT_FOUND' } as const;
          const criteria = and(eq(initiativeEntries.trackerId, previous.id), eq(initiativeEntries.id, id));
          if (input.operation === 'remove') await tx.delete(initiativeEntries).where(criteria);
          else await tx.update(initiativeEntries).set({ score: input.score }).where(criteria);
        }
        entries = await entriesFor(tx, previous.id);
        const removedCurrent = input.operation === 'remove' && input.id.toLowerCase() === currentId;
        const updatedIndex = entries.findIndex(entry => entry.id === (removedCurrent ? successor : currentId));
        patch = {
          active: entries.length > 0, activeIndex: Math.max(0, updatedIndex),
          round: previous.round + Number(removedCurrent && entries.length > 0 && wrapsAfterCurrent),
        };
      } else {
        const wrap = previous.activeIndex + 1 >= entries.length;
        patch = command.action === 'stop' ? { active: false } :
          { activeIndex: wrap ? 0 : previous.activeIndex + 1, round: previous.round + Number(wrap) };
      }
      [next] = await tx.update(initiatives).set({ ...patch, version: previous.version + 1 })
        .where(and(eq(initiatives.id, previous.id), eq(initiatives.version, previous.version))).returning();
      if (!next) throw new Error('Initiative changed while holding the campaign gate');
      const incoming=entries[next.activeIndex];
      if(next.active && incoming && (command.action==='advance'||command.action==='end-turn'||incoming.id!==priorEntry))await beginTurn(tx,incoming.id);
    }
    const action = { start: 'started', advance: 'advanced', 'end-turn':'ended_own_turn', stop: 'stopped', entries: 'entries_changed' }[command.action];
    await tx.insert(auditEvents).values({ campaignId, actorId: actor.userId, action: `initiative.${action}`, targetId: next.id });
    const fire=next.active&&previous&&command.action!=='start'&&next.round>previous.round?
      await advanceFire(tx,campaignId,sceneId):undefined;
    if (command.action === 'end-turn') {
      // Re-read hidden flags and tactical sight after any round-start effects.
      const snapshot = await readInitiative(tx, campaignId, next.version);
      const [map] = await tx.select().from(scenes).where(eq(scenes.id, sceneId));
      if (!snapshot || !map) throw Error('Initiative scene changed inside transaction');
      const sight = await readPlayerSceneProjection(tx, map, actor.userId);
      return { fire, version: next.version, view: initiativeProjection(snapshot, false, sight?.tokenIds) };
    }
    return { revealed, sceneId:scene.id, fire,version: next.version, view: initiativeProjection({ tracker: next, entries, available: true }, true) };
  }, { isolationLevel: 'read committed' });
}

export async function invalidateSceneInitiative(tx: Transaction, campaignId: string, sceneId: string, mode: 'archive' | 'activate') {
  const [tracker] = await tx.update(initiatives).set({ active: false, sceneId: null, version: sql`${initiatives.version} + 1` })
    .where(and(eq(initiatives.campaignId, campaignId), mode === 'archive' ? eq(initiatives.sceneId, sceneId) : ne(initiatives.sceneId, sceneId)))
    .returning({ version: initiatives.version });
  return tracker?.version;
}
