import { and, desc, eq } from 'drizzle-orm';
import { dndEditionForPackage, dndFighterProgressionVersion } from '@nri/contracts/dnd';
import { readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import {
  dndAdvancementViewSchema, dndFighterSecondLevel, type DndAdvancementCommand, type DndAdvancementRecord,
} from '@nri/contracts/dnd-progression';
import { characterLevelHistory, characters } from '../../db/schema.js';
import { rollServerDie } from '../../domain/serverDice.js';
import { publishedPackage, RulesFault, validateRulesState } from '../rulesets/packages.js';
import { fail, getCharacter, mutate, type CampaignContext } from './persistence.js';

async function fighter(ctx: CampaignContext, characterId: string) {
  const row = await getCharacter(ctx, characterId);
  const edition = dndEditionForPackage(row);
  if (!edition || row.version !== dndFighterProgressionVersion || row.kind !== 'PC' || row.archivedAt ||
      readDndLevelOneProfile(row.values)?.classId !== 'fighter') fail(404, 'NOT_FOUND');
  return { row, edition };
}

export async function readAdvancement(ctx: CampaignContext, characterId: string) {
  const { row, edition } = await fighter(ctx, characterId);
  const events = await ctx.tx.select().from(characterLevelHistory).where(eq(characterLevelHistory.characterId, row.id))
    .orderBy(desc(characterLevelHistory.revision)).limit(25);
  return dndAdvancementViewSchema.parse({
    edition, revision: row.revision, level: row.values.level, actionSurge: row.values['action-surge'],
    history: events.map(({ revision, record, createdAt }) => ({ revision, record, createdAt: createdAt.toISOString() })),
  });
}

export async function changeAdvancement(ctx: CampaignContext, key: string, characterId: string, command: DndAdvancementCommand) {
  if (!ctx.manager) fail(403, 'FORBIDDEN');
  const { row, edition } = await fighter(ctx, characterId);
  return mutate(ctx, key, 'dnd.fighter.advancement', { characterId, ...command }, 200, async () => {
    if (row.revision !== command.expectedRevision) fail(409, 'REVISION_CONFLICT');
    const advance = command.command === 'advance';
    if (row.revision === 2147483647 || row.values.level !== (advance ? 1 : 2)) fail(409, 'INVALID_TRANSITION');
    const stage = dndFighterSecondLevel[edition];
    if (advance && command.method.type === 'experience' && command.method.total < stage.experience) {
      throw new RulesFault(422, 'INSUFFICIENT_EXPERIENCE');
    }

    const definition = await publishedPackage(ctx.tx, row);
    const current = validateRulesState(definition, row, true).derived;
    const die = advance ? command.hitPointsMethod === 'roll' ? rollServerDie(stage.hitDie) : stage.fixedHitPoints : 0;
    const values = {
      ...row.values, level: advance ? 2 : 1,
      'fighter-level-two-hit-die': die, 'action-surge': Number(advance),
      'hit-dice': Math.max(0, Math.min(advance ? 2 : 1, Number(row.values['hit-dice']) + (advance ? 1 : -1))),
    };
    const next = validateRulesState(definition, { formId: row.formId, values }, true).derived;
    const health = Number(row.values['hit-points']);
    const hitPointsAdded = next['hit-points-max']! - current['hit-points-max']!;
    const revision = row.revision + 1;
    const [updated] = await ctx.tx.update(characters).set({
      values: { ...values, 'hit-points': health > 0 ? Math.max(1, Math.min(next['hit-points-max']!, health + hitPointsAdded)) : 0 },
      revision, updatedAt: new Date(),
    }).where(and(eq(characters.id, row.id), eq(characters.campaignId, ctx.campaignId),
      eq(characters.revision, command.expectedRevision))).returning({ id: characters.id });
    if (!updated) fail(409, 'REVISION_CONFLICT');
    const record: DndAdvancementRecord = advance
      ? { command: command.command, method: command.method, hitPointsMethod: command.hitPointsMethod, die, hitPointsAdded }
      : { command: command.command };
    await ctx.tx.insert(characterLevelHistory).values({ characterId: row.id, revision, record });
    return { id: row.id, data: await readAdvancement(ctx, row.id), detail: command.command };
  }, resultId => readAdvancement(ctx, resultId));
}
