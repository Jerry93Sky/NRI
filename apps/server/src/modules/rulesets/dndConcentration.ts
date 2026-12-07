import { and, asc, eq, sql } from 'drizzle-orm';
import { dndEditionForPackage, dndExpandedLevelOneVersion, type DndEdition } from '@nri/contracts/dnd';
import type { DndConcentrationCommand, DndConcentrationView } from '@nri/contracts/rule-http';
import { executeRuleAction, type RuleValues } from '@nri/contracts/rules';
import { characters, dndConcentration, dndConcentrationChecks, ruleRuns } from '../../db/schema.js';
import { rollServerDie } from '../../domain/serverDice.js';
import { fail, getCharacter, mutate, type CampaignContext } from '../characters/persistence.js';
import { effectiveRuleValues } from '../inventory/effective.js';
import { publishedPackage, ruleForm, RulesFault } from './packages.js';

const alwaysConcentrate = new Set(['bane', 'bless', 'dancing-lights', 'detect-magic', 'entangle', 'expeditious-retreat', 'faerie-fire',
  'fog-cloud', 'friends', 'guidance', 'heroism', 'hex', 'hunters-mark', 'protection-from-evil-and-good', 'resistance', 'shield-of-faith']);
const incapacitated = new Set(['incapacitated', 'unconscious', 'dead', 'dying', 'paralyzed', 'petrified', 'stunned']);
const castingActions = new Set(['cast-level-one-slot', 'cast-pact-spell', 'cast-cantrip', 'hunters-mark-free']);
type Character = typeof characters.$inferSelect;
type Run = typeof ruleRuns.$inferSelect;

export function concentrationDifficulty(edition: DndEdition, damage: number) {
  const dc = Math.max(10, Math.floor(damage / 2));
  return edition === '2024' ? Math.min(dc, 30) : dc;
}

export function spellRequiresConcentration(edition: DndEdition, spellId: string) {
  return alwaysConcentrate.has(spellId) || (edition === '2014' ? spellId === 'divine-favor' : spellId === 'sleep');
}

async function activeFor(ctx: CampaignContext, characterId: string) {
  const [active] = await ctx.tx.select().from(dndConcentration).where(eq(dndConcentration.characterId, characterId));
  return active;
}

async function end(ctx: CampaignContext, characterId: string, activationId: string) {
  await ctx.tx.delete(dndConcentration).where(and(eq(dndConcentration.characterId, characterId), eq(dndConcentration.activationId, activationId)));
  await ctx.tx.update(dndConcentrationChecks).set({ status: 'cancelled' }).where(and(
    eq(dndConcentrationChecks.characterId, characterId), eq(dndConcentrationChecks.activationId, activationId),
    eq(dndConcentrationChecks.status, 'pending'),
  ));
}

export async function syncConcentrationAfterRule(ctx: CampaignContext, character: Character, run: Run, values: RuleValues) {
  const edition = dndEditionForPackage(run.record.pin);
  if (!edition || run.record.pin.version !== dndExpandedLevelOneVersion) return;
  const active = await activeFor(ctx, character.id);
  if (values['hit-points'] === 0 || run.record.result.states.some(state => incapacitated.has(state))) {
    if (active) await end(ctx, character.id, active.activationId);
    return;
  }
  const spellId = run.actionId === 'hunters-mark-free' ? 'hunters-mark' : run.record.spellId;
  if (spellId && castingActions.has(run.actionId) && spellRequiresConcentration(edition, spellId)) {
    if (active) await end(ctx, character.id, active.activationId);
    await ctx.tx.insert(dndConcentration).values({ characterId: character.id, activationId: run.id, spellId });
    return;
  }
  if (!active || run.actionId !== 'adjust-health') return;
  const damage = run.record.damage?.total ?? Math.max(0, -run.record.difficulty);
  if (damage > 0) await ctx.tx.insert(dndConcentrationChecks).values({
    characterId: character.id, activationId: active.activationId, damageRunId: run.id, damage,
    difficulty: concentrationDifficulty(edition, damage), status: 'pending',
  });
}

async function requestedCharacter(ctx: CampaignContext, characterId: string) {
  const row = await getCharacter(ctx, characterId);
  if (row.archivedAt || row.version !== dndExpandedLevelOneVersion || !dndEditionForPackage(row)) fail(404, 'NOT_FOUND');
  return row;
}

export async function readConcentration(ctx: CampaignContext, characterId: string): Promise<DndConcentrationView> {
  await requestedCharacter(ctx, characterId);
  const active = await activeFor(ctx, characterId);
  const checks = await ctx.tx.select({ damageRunId: dndConcentrationChecks.damageRunId, difficulty: dndConcentrationChecks.difficulty,
    damage: dndConcentrationChecks.damage, status: dndConcentrationChecks.status, roll: dndConcentrationChecks.roll, total: dndConcentrationChecks.total })
    .from(dndConcentrationChecks).innerJoin(ruleRuns, eq(ruleRuns.id, dndConcentrationChecks.damageRunId))
    .where(eq(dndConcentrationChecks.characterId, characterId))
    .orderBy(sql`case when ${dndConcentrationChecks.status} = 'pending' then 0 else 1 end`, sql`
      case when ${dndConcentrationChecks.status} = 'pending' then ${ruleRuns.createdAt} end asc`, sql`${ruleRuns.createdAt} desc`, asc(ruleRuns.id)).limit(25);
  return { active: active ? { spellId: active.spellId, activationId: active.activationId } : null, checks };
}

export async function changeConcentration(ctx: CampaignContext, key: string, characterId: string, command: DndConcentrationCommand) {
  if (command.action === 'adjudicate' && !ctx.manager) fail(403, 'FORBIDDEN');
  const row = await requestedCharacter(ctx, characterId);
  return mutate(ctx, key, 'dnd.concentration', { characterId, ...command }, 200, async () => {
    const active = await activeFor(ctx, characterId);
    if (!active || active.activationId !== command.activationId) fail(409, 'REVISION_CONFLICT');
    if (command.action === 'end') await end(ctx, characterId, active.activationId);
    else {
      const [check] = await ctx.tx.select({ check: dndConcentrationChecks }).from(dndConcentrationChecks)
        .innerJoin(ruleRuns, eq(ruleRuns.id, dndConcentrationChecks.damageRunId)).where(and(
          eq(dndConcentrationChecks.characterId, characterId), eq(dndConcentrationChecks.activationId, active.activationId),
          eq(dndConcentrationChecks.status, 'pending'),
        )).orderBy(asc(ruleRuns.createdAt), asc(ruleRuns.id)).limit(1);
      if (!check || check.check.damageRunId !== command.damageRunId) fail(409, 'REVISION_CONFLICT');
      let total: number | null = null;
      let roll: number | null = null;
      if (command.action === 'save') {
        const definition = await publishedPackage(ctx.tx, row);
        const values = await effectiveRuleValues(ctx.tx, row, ruleForm(definition, row.formId));
        const result = executeRuleAction(definition, { actionId: 'constitution-save', formId: row.formId, values,
          states: [], difficulty: check.check.difficulty }, rollServerDie);
        if (!result.ok || !result.value.rolls[0]) throw new RulesFault(422, 'RULE_ACTION_FAILED');
        total = result.value.score;
        roll = result.value.rolls[0].value;
      }
      const passed = command.action === 'adjudicate' ? command.maintain : total! >= check.check.difficulty;
      await ctx.tx.update(dndConcentrationChecks).set({ status: passed ? 'passed' : 'failed', roll, total })
        .where(eq(dndConcentrationChecks.damageRunId, command.damageRunId));
      if (!passed) await end(ctx, characterId, active.activationId);
    }
    return { id: characterId, data: await readConcentration(ctx, characterId) };
  }, () => readConcentration(ctx, characterId));
}
