import { eq } from 'drizzle-orm';
import { dndEditionForPackage, dndExpandedLevelOneVersion } from '@nri/contracts/dnd';
import { readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import { characters, dndInspiration } from '../../db/schema.js';
import { fail, getCharacter, mutate, type CampaignContext } from '../characters/persistence.js';
import { RulesFault } from './packages.js';

type Character = typeof characters.$inferSelect;

export function inspirationEdition(character: Character) {
  return character.kind === 'PC' && !character.archivedAt && character.version === dndExpandedLevelOneVersion
    ? dndEditionForPackage(character) : null;
}

export async function inspired(ctx: CampaignContext, characterId: string) {
  const [row] = await ctx.tx.select().from(dndInspiration).where(eq(dndInspiration.characterId, characterId));
  return Boolean(row);
}

async function award(ctx: CampaignContext, characterId: string) {
  const [row] = await ctx.tx.insert(dndInspiration).values({ characterId }).onConflictDoNothing().returning();
  return Boolean(row);
}

export async function spendInspiration(ctx: CampaignContext, characterId: string) {
  const [row] = await ctx.tx.delete(dndInspiration).where(eq(dndInspiration.characterId, characterId)).returning();
  if (!row) throw new RulesFault(409, 'INSPIRATION_UNAVAILABLE');
}

export async function awardHumanRestInspiration(ctx: CampaignContext, row: Character, actionId: string) {
  if (actionId === 'long-rest' && inspirationEdition(row) === '2024' && readDndLevelOneProfile(row.values)?.originId === 'human') {
    await award(ctx, row.id);
  }
}

export async function grantInspiration(ctx: CampaignContext, key: string, characterId: string) {
  if (!ctx.manager) fail(403, 'FORBIDDEN');
  const row = await getCharacter(ctx, characterId);
  if (!inspirationEdition(row)) fail(404, 'NOT_FOUND');
  return mutate(ctx, key, 'dnd.inspiration.grant', { characterId }, 200, async () => {
    if (!await award(ctx, characterId)) throw new RulesFault(409, 'INSPIRATION_ALREADY_HELD');
    return { id: characterId, data: { available: true } };
  }, async () => ({ available: await inspired(ctx, characterId) }));
}
