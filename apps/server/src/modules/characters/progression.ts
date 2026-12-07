import { and, desc, eq, sql } from 'drizzle-orm';
import { dndEditionForPackage, dndExecutionVersion, dndFighterSubclassVersion, hasDndFighterProgression } from '@nri/contracts/dnd';
import { readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import {
  dndAdvancementChoicesSchema, dndAdvancementDraftViewSchema, dndAdvancementRecordSchema, dndAdvancementViewSchema,
  type DndAdvancementChoices, type DndAdvancementCommand, type DndAdvancementDraftUpdate, type DndAdvancementDraftView,
  type DndAdvancementRecord,
} from '@nri/contracts/dnd-progression';
import { dndClassProgression } from '@nri/contracts/dnd-class-progression';
import { canonicalRulesJson, type RuleValues } from '@nri/contracts/rules';
import { characterLevelHistory, characters } from '../../db/schema.js';
import { rollServerDie } from '../../domain/serverDice.js';
import { publishedPackage, RulesFault, validateRulesState } from '../rulesets/packages.js';
import { fail, getCharacter, mutate, type CampaignContext } from './persistence.js';

const maxRevision = 2147483647;
const hitDieFields = ['fighter-level-two-hit-die', 'fighter-level-three-hit-die', 'level-four-hit-die', 'level-five-hit-die'];

async function progressionContext(ctx: CampaignContext, characterId: string) {
  const row = await getCharacter(ctx, characterId);
  const edition = dndEditionForPackage(row);
  if (!edition || !hasDndFighterProgression(row.version) || row.kind !== 'PC' || row.archivedAt ||
      readDndLevelOneProfile(row.values)?.classId !== 'fighter') fail(404, 'NOT_FOUND');
  const execution = row.version === dndExecutionVersion;
  const maximumLevel = execution ? 5 : row.version === dndFighterSubclassVersion ? 3 : 2;
  const level = row.values.level;
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > maximumLevel ||
      (level >= 3 && row.values['fighter-champion'] !== 1)) fail(503, 'PINNED_PACKAGE_UNAVAILABLE');
  return { row, edition, level, maximumLevel, execution };
}

type Progression = Awaited<ReturnType<typeof progressionContext>>;
type Draft = NonNullable<DndAdvancementDraftView['draft']>;
type Issue = Draft['preview']['issue'];
type StoredDraft = { revision: number; characterRevision: number; choices: DndAdvancementChoices };

function validateChoices(context: Progression, choices: DndAdvancementChoices): Issue {
  const { row, edition, level, execution } = context;
  const target = level + 1;
  const stage = dndClassProgression(edition, 'fighter', target)!;
  if (target === 3 && !choices.subclass) return 'SUBCLASS_REQUIRED';
  if ((target !== 3 && choices.subclass) || (choices.abilityIncrease && (!execution || !stage.decisions.improvement)))
    return 'INVALID_ACTION_INPUT';
  if (choices.method.type === 'experience' && choices.method.total < stage.experience) return 'INSUFFICIENT_EXPERIENCE';
  if (execution && stage.decisions.improvement) {
    if (!choices.abilityIncrease) return 'ABILITY_INCREASE_REQUIRED';
    if (choices.abilityIncrease.some(({ ability, points }) => Number(row.values[ability]) + points > 20)) return 'ABILITY_LIMIT';
  }
  return null;
}

function nextValues(context: Progression, target: number, die: number, adjustments: RuleValues = {}) {
  const { row, edition, level, maximumLevel, execution } = context;
  const dieKey = hitDieFields[Math.max(target, level) - 2]!;
  const direction = target > level ? 1 : -1;
  const next: RuleValues = {
    ...row.values, ...adjustments, level: target, [dieKey]: die,
    ...(maximumLevel >= 3 && { 'fighter-champion': Number(target >= 3) }),
    ...(Math.max(target, level) === 2 && { 'action-surge': Number(direction === 1) }),
    'hit-dice': Math.max(0, Math.min(target, Number(row.values['hit-dice']) + direction)),
  };
  if (execution && edition === '2024') {
    const capacity = dndClassProgression(edition, 'fighter', target)!.counters.secondWind!;
    next['second-wind-max'] = capacity;
    next['second-wind'] = Math.min(capacity, Math.max(0, Number(row.values['second-wind']) +
      capacity - Number(row.values['second-wind-max'])));
  }
  return next;
}

function scoresAfter(context: Progression, choices: DndAdvancementChoices) {
  return choices.abilityIncrease?.map(({ ability, points }) => {
    const before = Number(context.row.values[ability]);
    return { ability, before, after: before + points };
  });
}

async function storedDraft(ctx: CampaignContext, id: string): Promise<StoredDraft | undefined> {
  const { rows } = await ctx.tx.execute<StoredDraft>(sql`
    SELECT revision, character_revision AS "characterRevision", choices
    FROM character_advancement_drafts WHERE character_id = ${id}`);
  return rows[0] && { ...rows[0], choices: dndAdvancementChoicesSchema.parse(rows[0].choices) };
}

async function draftView(ctx: CampaignContext, context: Progression, draft?: StoredDraft): Promise<DndAdvancementDraftView> {
  const { row, level, edition, maximumLevel } = context;
  if (!draft || level >= maximumLevel) return { draft: null };
  const definition = await publishedPackage(ctx.tx, row);
  const current = validateRulesState(definition, row, true).derived;
  const stage = dndClassProgression(edition, 'fighter', level + 1)!;
  const issue = draft.characterRevision !== row.revision ? 'REVISION_CONFLICT' : validateChoices(context, draft.choices);
  const dice = draft.choices.hitPointsMethod === 'roll' ? [1, stage.hitDie] as const : [stage.fixedHitDie, stage.fixedHitDie] as const;
  const changes = scoresAfter(context, draft.choices);
  const adjustments = Object.fromEntries((changes ?? []).map(({ ability, after }) => [ability, after]));
  function hp(die: number) {
    const values = nextValues(context, level + 1, die, adjustments);
    return validateRulesState(definition, { formId: row.formId, values }, true).derived['hit-points-max']!;
  }
  return dndAdvancementDraftViewSchema.parse({ draft: {
    ...draft, preview: {
      from: level, to: level + 1, issue, hitPointsBefore: current['hit-points-max'],
      hitPointsAfter: issue ? null : [hp(dice[0]), hp(dice[1])],
      proficiencyBefore: current['proficiency-bonus'], proficiencyAfter: stage.proficiency,
      secondWindBefore: row.values['second-wind-max'], secondWindAfter: stage.counters.secondWind ?? row.values['second-wind-max'],
    },
  } });
}

export async function readAdvancementDraft(ctx: CampaignContext, id: string) {
  const context = await progressionContext(ctx, id);
  if (!context.execution) fail(404, 'NOT_FOUND');
  return draftView(ctx, context, await storedDraft(ctx, id));
}

export function saveAdvancementDraft(ctx: CampaignContext, key: string, id: string, input: DndAdvancementDraftUpdate) {
  return mutate(ctx, key, 'dnd.advancement.draft', { id, ...input }, 200, async () => {
    const context = await progressionContext(ctx, id);
    if (!context.execution || context.level >= context.maximumLevel) fail(409, 'INVALID_TRANSITION');
    const previous = await storedDraft(ctx, id);
    if (context.row.revision !== input.expectedRevision || (previous?.revision ?? null) !== input.expectedDraftRevision ||
        previous?.revision === maxRevision) fail(409, 'REVISION_CONFLICT');
    const draft = { revision: (previous?.revision ?? 0) + 1, characterRevision: input.expectedRevision, choices: input.choices };
    await ctx.tx.execute(sql`INSERT INTO character_advancement_drafts (character_id, revision, character_revision, choices)
      VALUES (${id}, ${draft.revision}, ${draft.characterRevision}, ${JSON.stringify(draft.choices)}::jsonb)
      ON CONFLICT(character_id) DO UPDATE SET revision=EXCLUDED.revision, character_revision=EXCLUDED.character_revision, choices=EXCLUDED.choices`);
    return { id, data: await draftView(ctx, context, draft) };
  }, result => readAdvancementDraft(ctx, result));
}

export async function readAdvancement(ctx: CampaignContext, characterId: string) {
  const { row, edition, level, maximumLevel } = await progressionContext(ctx, characterId);
  const events = await ctx.tx.select().from(characterLevelHistory).where(eq(characterLevelHistory.characterId, row.id))
    .orderBy(desc(characterLevelHistory.revision)).limit(25);
  return dndAdvancementViewSchema.parse({
    edition, revision: row.revision, level, actionSurge: row.values['action-surge'],
    ...(maximumLevel !== 2 && { maximumLevel }), ...(level >= 3 && { subclass: 'champion' }),
    history: events.map(({ revision, record, createdAt }) => ({ revision, record, createdAt: createdAt.toISOString() })),
  });
}

async function corrections(ctx: CampaignContext, context: Progression) {
  if (!context.execution || context.level !== 4) return {};
  const history = await ctx.tx.select({ record: characterLevelHistory.record }).from(characterLevelHistory)
    .where(eq(characterLevelHistory.characterId, context.row.id)).orderBy(desc(characterLevelHistory.revision)).limit(25);
  const applied = history.map(entry => dndAdvancementRecordSchema.parse(entry.record))
    .find(record => record.command === 'advance' && record.level === 4);
  if (applied?.command !== 'advance' || !applied.abilityIncrease ||
      applied.abilityIncrease.some(({ ability, after }) => context.row.values[ability] !== after))
    throw new RulesFault(409, 'ADVANCEMENT_HAS_DEPENDENCIES');
  return Object.fromEntries(applied.abilityIncrease.map(({ ability, before }) => [ability, before]));
}

export async function changeAdvancement(ctx: CampaignContext, key: string, characterId: string, command: DndAdvancementCommand) {
  if (!ctx.manager) fail(403, 'FORBIDDEN');
  const context = await progressionContext(ctx, characterId);
  const { row, edition, level, maximumLevel, execution } = context;
  return mutate(ctx, key, 'dnd.fighter.advancement', { characterId, ...command }, 200, async () => {
    if (row.revision !== command.expectedRevision) fail(409, 'REVISION_CONFLICT');
    const advance = command.command === 'advance';
    const target = level + (advance ? 1 : -1);
    if (row.revision === maxRevision || target < 1 || target > maximumLevel) fail(409, 'INVALID_TRANSITION');
    if (advance) {
      const { command: _command, expectedRevision: _revision, expectedDraftRevision, ...choices } = command;
      if (execution) {
        const draft = await storedDraft(ctx, row.id);
        if (!draft || draft.characterRevision !== row.revision || draft.revision !== expectedDraftRevision ||
            canonicalRulesJson(choices) !== canonicalRulesJson(draft.choices)) throw new RulesFault(409, 'ADVANCEMENT_DRAFT_STALE');
      } else if (expectedDraftRevision) throw new RulesFault(422, 'INVALID_ACTION_INPUT');
      const issue = validateChoices(context, choices);
      if (issue) throw new RulesFault(422, issue);
    }

    const definition = await publishedPackage(ctx.tx, row);
    const current = validateRulesState(definition, row, true).derived;
    const stage = dndClassProgression(edition, 'fighter', target)!;
    const die = advance ? command.hitPointsMethod === 'roll' ? rollServerDie(stage.hitDie) : stage.fixedHitDie : 0;
    const increases = advance ? scoresAfter(context, command) : undefined;
    const adjustments = advance ? Object.fromEntries((increases ?? []).map(({ ability, after }) => [ability, after])) :
      await corrections(ctx, context);
    const values = nextValues(context, target, die, adjustments);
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
        ...((execution || target === 3) && { level: target }), ...(target === 3 && { subclass: 'champion' }),
        ...(increases && { abilityIncrease: increases }) }
      : { command: command.command, ...((execution || target === 2) && { level: target }) };
    await ctx.tx.insert(characterLevelHistory).values({ characterId: row.id, revision, record });
    if (execution) await ctx.tx.execute(sql`DELETE FROM character_advancement_drafts WHERE character_id = ${row.id}`);
    return { id: row.id, data: await readAdvancement(ctx, row.id), detail: command.command };
  }, resultId => readAdvancement(ctx, resultId));
}
