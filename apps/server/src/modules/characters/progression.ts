import { and, desc, eq } from 'drizzle-orm';
import { dndEditionForPackage, dndFighterSubclassVersion, hasDndFighterProgression } from '@nri/contracts/dnd';
import { readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import {
  dndAdvancementViewSchema, dndFighterSecondLevel, dndFighterThirdLevel, type DndAdvancementCommand, type DndAdvancementRecord,
} from '@nri/contracts/dnd-progression';
import { characterLevelHistory, characters } from '../../db/schema.js';
import { rollServerDie } from '../../domain/serverDice.js';
import { publishedPackage, RulesFault, validateRulesState } from '../rulesets/packages.js';
import { fail, getCharacter, mutate, type CampaignContext } from './persistence.js';

async function fighter(ctx: CampaignContext, characterId: string) {
  const row = await getCharacter(ctx, characterId);
  const edition = dndEditionForPackage(row);
  if (!edition || !hasDndFighterProgression(row.version) || row.kind !== 'PC' || row.archivedAt ||
      readDndLevelOneProfile(row.values)?.classId !== 'fighter') fail(404, 'NOT_FOUND');
  const subclassPackage = row.version === dndFighterSubclassVersion;
  const level = row.values.level;
  if (level !== 1 && level !== 2 && !(level === 3 && subclassPackage)) fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
  if (level === 3 && row.values['fighter-champion'] !== 1) fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
  return { row, edition, level, subclassPackage };
}

export async function readAdvancement(ctx: CampaignContext, characterId: string) {
  const { row, edition, level, subclassPackage } = await fighter(ctx, characterId);
  const events = await ctx.tx.select().from(characterLevelHistory).where(eq(characterLevelHistory.characterId, row.id))
    .orderBy(desc(characterLevelHistory.revision)).limit(25);
  return dndAdvancementViewSchema.parse({
    edition, revision: row.revision, level, actionSurge: row.values['action-surge'],
    ...(subclassPackage && { maximumLevel: 3 }), ...(level === 3 && { subclass: 'champion' }),
    history: events.map(({ revision, record, createdAt }) => ({ revision, record, createdAt: createdAt.toISOString() })),
  });
}

export async function changeAdvancement(ctx: CampaignContext, key: string, characterId: string, command: DndAdvancementCommand) {
  if (!ctx.manager) fail(403, 'FORBIDDEN');
  const { row, edition, level, subclassPackage } = await fighter(ctx, characterId);
  return mutate(ctx, key, 'dnd.fighter.advancement', { characterId, ...command }, 200, async () => {
    if (row.revision !== command.expectedRevision) fail(409, 'REVISION_CONFLICT');
    const advance = command.command === 'advance';
    const direction = advance ? 1 : -1;
    const destination = level + direction;
    if (row.revision === 2147483647 || destination < 1 || destination > (subclassPackage ? 3 : 2)) fail(409, 'INVALID_TRANSITION');
    const third = Math.max(level, destination) === 3;
    if (advance && (destination === 3) !== Boolean(command.subclass)) {
      throw new RulesFault(422, destination === 3 ? 'SUBCLASS_REQUIRED' : 'INVALID_ACTION_INPUT');
    }
    const stage = dndFighterSecondLevel[edition];
    const requiredExperience = third ? dndFighterThirdLevel[edition].experience : stage.experience;
    if (advance && command.method.type === 'experience' && command.method.total < requiredExperience) {
      throw new RulesFault(422, 'INSUFFICIENT_EXPERIENCE');
    }

    const definition = await publishedPackage(ctx.tx, row);
    const current = validateRulesState(definition, row, true).derived;
    const die = advance ? command.hitPointsMethod === 'roll' ? rollServerDie(stage.hitDie) : stage.fixedHitPoints : 0;
    const values = {
      ...row.values, level: destination,
      [third ? 'fighter-level-three-hit-die' : 'fighter-level-two-hit-die']: die,
      ...(subclassPackage && { 'fighter-champion': Number(destination === 3) }),
      ...(third ? {} : { 'action-surge': Number(advance) }),
      'hit-dice': Math.max(0, Math.min(destination, Number(row.values['hit-dice']) + direction)),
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
      ? { command: command.command, method: command.method, hitPointsMethod: command.hitPointsMethod, die, hitPointsAdded,
        ...(third && { level: 3, subclass: 'champion' }) }
      : { command: command.command, ...(third && { level: 2 }) };
    await ctx.tx.insert(characterLevelHistory).values({ characterId: row.id, revision, record });
    return { id: row.id, data: await readAdvancement(ctx, row.id), detail: command.command };
  }, resultId => readAdvancement(ctx, resultId));
}
