import { attackStealth } from '../initiative/stealth.js';
import { payRule, settleRule } from '../initiative/economy.js';
import { randomUUID } from 'node:crypto';
import { rollServerDie } from '../../domain/serverDice.js';
import {activeRuleEffects,applyModifiers,baseAfterAction,effectiveRuleValues} from '../inventory/effective.js';
import { lockCampaignRoles } from '../../security/commandAccess.js';
import { and, desc, eq, or, sql } from 'drizzle-orm';
import {
  replayRuleAction,
  checkRuleActionAvailability,
  canonicalRulesJson,
  executeRuleAction,
  evaluateRuleFields,
  type RuleAction,
  type RuleResult,
  type RulesetDefinition,
  type RuleValues,
} from '@nri/contracts/rules';
import type { HitDamageDecision, PendingHitDamage, RuleCommand, RuleRun } from '@nri/contracts/rule-http';
import type { CharacterPackagePin } from '@nri/contracts/characters';
import { dndEditionForPackage, hasExpandedDndRules, isDndLevelOnePackageVersion, type DndD20Context } from '@nri/contracts/dnd';
import { characters, messages, ruleCharacterStates, rulePolicies, ruleRuns } from '../../db/schema.js';
import { fail, getCharacter, mutate, type CampaignContext } from '../characters/persistence.js';
import { exactPin, publishedPackage, RulesFault, ruleForm } from './packages.js';
import { resolveTypedDndDamage } from './dndDamage.js';
import {
  dndActionCircumstances, dndEquippedWeapon, dndLevelOneActionInput, dndWeaponUsesAbility,
  isDndD20Action, isDndLevelOneWeaponAction, withDndD20, withDndWeapon,
  type DndWeaponId,
} from './dnd.js';
import { boardAttackReach, boardSourceTokenIds, resolveBoardParticipants, resolveDndBoardTarget } from './dndBoardTarget.js';
import { rollHitDamage, supportsHitDamage } from './dndHitDamage.js';
import { syncConcentrationAfterRule } from './dndConcentration.js';
import { awardHumanRestInspiration, inspirationEdition, inspired, spendInspiration } from './dndInspiration.js';

type Computed = Extract<ReturnType<typeof executeRuleAction>, { ok: true }>['value'];
type Character = typeof characters.$inferSelect;
type Run = typeof ruleRuns.$inferSelect;
export type ActionRecord = {
  turnPayment?: {entryId:string;turn:number};
  damage?: ReturnType<typeof resolveTypedDndDamage>;
  boardTarget?: NonNullable<RuleCommand['boardTarget']>;
  hitDamage?: NonNullable<RuleRun['hitDamage']>;
  damageRunId?: string;
  sourceAttackId?: string;
  hitDamageEligible?: true;
  heroicReroll?: true;
  inspiration?: NonNullable<RuleRun['inspiration']>;
  weaponLabel?: string;
  spellLabel?: string;
  pin: CharacterPackagePin;
  ownerAtExecution: string | null;
  audience: RuleAction['audience'];
  label: string;
  summary: string;
  formId?: string;
  difficulty: number;
  policyRevision: number;
  target: number | null;
  d20?: DndD20Context;
  spellId?: string;
  concentrationTarget?: 'self';
  weaponId?: DndWeaponId;
  inputs: RuleValues;
  baseResult?: RuleValues;
  initialStates: string[];
  baseStates?: string[];
  result: Computed;
};
function runtimeValue<T>(ctx: CampaignContext, result: RuleResult<T>, code: string): T {
  if (!result.ok) {
    // The full evaluator also validates manager-only fields. Diagnostic paths belong in the manager's view.
    throw new RulesFault(422, code, ctx.manager ? result.diagnostics : undefined);
  }
  return result.value;
}
const defaultPolicy = { automatic: true, difficulty: 0, revision: 0 };
function automationFor(definition: RulesetDefinition, action: RuleAction) {
  return hasExpandedDndRules(definition.version) && dndEditionForPackage(definition) && action.id === 'cast-cantrip'
    ? 'auto' : action.automation;
}
export async function readPolicy(ctx: CampaignContext) {
  const [row] = await ctx.tx
    .select({ automatic: rulePolicies.automatic, difficulty: rulePolicies.difficulty, revision: rulePolicies.revision })
    .from(rulePolicies)
    .where(eq(rulePolicies.campaignId, ctx.campaignId));
  const current = row ?? defaultPolicy;
  return { policy: { ...current, difficulty: ctx.manager ? current.difficulty : null } };
}
export function updatePolicy(
  ctx: CampaignContext,
  key: string,
  input: { automatic: boolean; difficulty: number; expectedRevision: number },
) {
  if (!ctx.manager) fail(403, 'FORBIDDEN');
  return mutate(
    ctx,
    key,
    'rule.policy',
    input,
    200,
    async () => {
      const { policy } = await readPolicy(ctx);
      if (policy.revision !== input.expectedRevision) fail(409, 'REVISION_CONFLICT');
      const next = { automatic: input.automatic, difficulty: input.difficulty, revision: policy.revision + 1 };
      await ctx.tx
        .insert(rulePolicies)
        .values({ campaignId: ctx.campaignId, ...next })
        .onConflictDoUpdate({ target: rulePolicies.campaignId, set: next });
      return { id: ctx.campaignId, data: { policy: next } };
    },
    () => readPolicy(ctx),
  );
}
async function currentStates(ctx: CampaignContext, id: string) {
  const [row] = await ctx.tx.select().from(ruleCharacterStates).where(eq(ruleCharacterStates.characterId, id));
  return row?.states ?? [];
}
function view(run: Run): RuleRun {
  const {
    pin,
    label,
    summary,
    result: { score, rolls, outcomeId, messages, effects },
  } = run.record;
  const concealedUntilConfirmed = run.status === 'pending' && run.actionId === 'guiding-bolt-attack' && Boolean(run.record.boardTarget);
  return {
    id: run.id,
    actionId: run.actionId,
    label,
    summary: concealedUntilConfirmed ? label : summary,
    pin,
    createdAt: run.createdAt.toISOString(),
    expectedRevision: run.expectedRevision,
    status: run.status,
    score: concealedUntilConfirmed ? 0 : score,
    outcomeId: concealedUntilConfirmed ? 'pending' : outcomeId,
    messages: concealedUntilConfirmed ? [] : messages,
    rolls: concealedUntilConfirmed ? [] : rolls,
    effects: concealedUntilConfirmed ? [] : effects,
    ...(run.record.d20 && { d20: run.record.d20 }),
    ...(!concealedUntilConfirmed && run.record.hitDamage && { hitDamage: run.record.hitDamage }),
    ...(run.record.inspiration && { inspiration: run.record.inspiration }),
    ...(run.record.heroicReroll && !run.record.inspiration && { heroicReroll: true }),
  };
}
function allowedRun(row: Run, ctx: CampaignContext) {
  return (
    ctx.manager ||
    (row.record.audience !== 'manager' &&
      (row.record.audience === 'public' || row.record.ownerAtExecution === ctx.userId))
  );
}
async function getRun(ctx: CampaignContext, characterId: string, id: string) {
  const [row] = await ctx.tx
    .select()
    .from(ruleRuns)
    .where(and(eq(ruleRuns.id, id), eq(ruleRuns.campaignId, ctx.campaignId), eq(ruleRuns.characterId, characterId)));
  if (!row || !allowedRun(row, ctx)) fail(404, 'NOT_FOUND');
  return row;
}
export async function availableActions(ctx: CampaignContext, id: string, sceneId?: string) {
  const row = await getCharacter(ctx, id);
  const { policy } = await readPolicy(ctx);
  if (row.formatVersion !== 2) return { actions: [], conditions: [], history: [], policy };
  const d = await publishedPackage(ctx.tx, row);
  const form = ruleForm(d, row.formId);
  const gear=await activeRuleEffects(ctx.tx,row);
  const values=applyModifiers(row.values,form,gear.modifiers);
  const states = [...new Set([...(await currentStates(ctx,id)),...gear.states])];
  const edition = dndEditionForPackage(d);
  const levelOne = isDndLevelOnePackageVersion(d.version) && Boolean(edition);
  const weapon = levelOne ? dndEquippedWeapon(d, values, gear.mainHandTags) : null;
  const actions = row.archivedAt
    ? []
    : d.actions
        .filter((a) => a.formId === row.formId && (ctx.manager || a.audience !== 'manager'))
        .filter((action) => {
          const presentation = dndLevelOneActionInput(d, action.id, values);
          if (presentation.spells?.length === 0 || (!ctx.manager && presentation.manualDifficulty === 'health')) return false;
          if (levelOne && isDndLevelOneWeaponAction(action.id) &&
              (!weapon || !dndWeaponUsesAbility(action.id, weapon))) return false;
          const difficulty =
            action.audience === 'manager' && policy.revision
              ? (policy.difficulty ?? action.difficulty)
              : action.difficulty;
          const availability = checkRuleActionAvailability(d, {
            formId: row.formId,
            actionId: action.id,
            values,
            states,
            difficulty,
          });
          return availability.ok && availability.value;
        })
        .map((a) => {
          const presentation = dndLevelOneActionInput(d, a.id, values);
          // Probe only standard d20 attacks with a fixed roll. Never consume a real die during preview.
          const probe=levelOne&&presentation.manualDifficulty==='armour-class'&&isDndD20Action(d,a)?
            executeRuleAction(d,{formId:row.formId,actionId:a.id,values,states,difficulty:10},()=>10):undefined;
          const aimProfile=probe?.ok?{bonus:probe.value.score-10,
            critical:hasExpandedDndRules(d.version)&&Number(values['fighter-champion'])===1&&/^(weapon-|unarmed-)/.test(a.id)?19:20,
            advantage:Boolean(dndActionCircumstances(d,a.id,values,states)?.advantage)}:undefined;
          const weaponReach = weapon && edition && a.id.startsWith('weapon-attack-') ? boardAttackReach(edition, weapon) : null;
          const spells = presentation.spells?.map(spell => {
            const reach = edition && presentation.manualDifficulty === 'armour-class' ? boardAttackReach(edition, null, spell.id) : null;
            return { ...spell, ...(reach && { reach }) };
          });
          return {
            id: a.id,
            label: weapon && isDndLevelOneWeaponAction(a.id) ? weapon.label + ' · ' + a.label : a.label,
            description: a.description,
            automation: automationFor(d, a),
            difficulty: ctx.manager
              ? a.audience === 'manager' && policy.revision
                ? policy.difficulty
                : a.difficulty
              : null,
            audience: a.audience,
            ...(isDndD20Action(d, a) && { d20: true as const }),
            ...presentation,
            ...(aimProfile&&{aimProfile}),
            ...(spells && { spells }),
            ...(weapon && weaponReach && { attackCard: {
              name: weapon.label,
              ability: a.id.endsWith('-dexterity') ? 'dexterity' as const : 'strength' as const,
              damageDice: { count: weapon.count, sides: weapon.sides },
              reach: weaponReach,
            } }),
            ...(a.targetFieldId && { targetFieldId: a.targetFieldId }),
            costs: a.costs.map((c) => ({ ...c, label: form.fields.find((f) => f.id === c.fieldId)!.label })),
          };
        });
  const active = new Set(states);
  const conditions = d.states.filter(s => active.has(s.id) && (ctx.manager || s.read !== 'manager')).map(s => s.label);
  if (levelOne && values['hit-points'] === 0) {
    conditions.push(values['death-failures'] === 3 ? 'Dead' : values['death-successes'] === 3 ? 'Stable · unconscious' : 'Unconscious');
  }
  const history = await ctx.tx
    .select()
    .from(ruleRuns)
    .where(
      and(
        eq(ruleRuns.campaignId, ctx.campaignId),
        eq(ruleRuns.characterId, id),
        ctx.manager
          ? undefined
          : or(
              sql`${ruleRuns.record}->>'audience' = 'public'`,
              and(
                sql`${ruleRuns.record}->>'audience' = 'owner'`,
                sql`${ruleRuns.record}->>'ownerAtExecution' = ${ctx.userId}`,
              ),
            ),
      ),
    )
    .orderBy(desc(ruleRuns.createdAt), desc(ruleRuns.id))
    .limit(30);
  const inspiration = inspirationEdition(row);
  return {
    actions,
    conditions,
    history: history.filter((r) => allowedRun(r, ctx)).map(view),
    ...(sceneId && levelOne && !row.archivedAt && { boardSources: { sceneId, tokenIds: await boardSourceTokenIds(ctx, id, sceneId) } }),
    policy,
    ...(inspiration && { inspiration: { edition: inspiration, available: await inspired(ctx, id) } }),
  };
}
async function targetValue(
  ctx: CampaignContext,
  d: RulesetDefinition,
  action: RuleAction,
  row: Character,
  id?: string | null,
  revision?: number | null,
) {
  if (!action.targetFieldId) {
    if (id) throw new RulesFault(422, 'INVALID_TARGET');
    return undefined;
  }
  if (!id) throw new RulesFault(422, 'TARGET_REQUIRED');
  const target = await getCharacter(ctx, id);
  if (target.archivedAt || target.digest !== row.digest || target.formId !== row.formId)
    throw new RulesFault(404, 'NOT_FOUND');
  if (target.revision !== revision) fail(409, 'REVISION_CONFLICT');
  const targetValues=await effectiveRuleValues(ctx.tx,target,ruleForm(d,target.formId));
  const derived = runtimeValue(ctx, evaluateRuleFields(d, target.formId, targetValues), 'INVALID_CHARACTER_STATE');
  const value = derived[action.targetFieldId] ?? targetValues[action.targetFieldId];
  if (typeof value !== 'number') throw new RulesFault(422, 'INVALID_TARGET');
  return value;
}
async function recordPublicResult(ctx: CampaignContext, run: Run) {
  // A package must explicitly mark the complete check as public. Never put private actor/target identifiers in chat.
  if (run.record.audience === 'public')
    await ctx.tx
      .insert(messages)
      .values({ id: run.id, campaignId: ctx.campaignId, senderId: run.actorId, body: run.record.summary });
}
async function applyResult(ctx: CampaignContext, row: Character, run: Run) {
  if (row.revision !== run.expectedRevision || row.archivedAt) fail(409, 'REVISION_CONFLICT');
  if (row.revision === 2147483647) fail(409, 'INVALID_TRANSITION');
  if(dndEditionForPackage(row))await settleRule(ctx,row.id,run.actionId,run.record.spellId,run.record.turnPayment);
  const result = run.record.result;
  const [updated] = await ctx.tx
    .update(characters)
    .set({ values: run.record.baseResult??result.values, revision: row.revision + 1, updatedAt: new Date() })
    .where(and(eq(characters.id, row.id), eq(characters.revision, row.revision)))
    .returning({ id: characters.id });
  if (!updated) fail(409, 'REVISION_CONFLICT');
  const states=run.record.baseStates??result.states;
  await ctx.tx
    .insert(ruleCharacterStates)
    .values({ characterId: row.id, states })
    .onConflictDoUpdate({ target: ruleCharacterStates.characterId, set: { states } });
  await ctx.tx.update(ruleRuns).set({ status: 'applied' }).where(eq(ruleRuns.id, run.id));
  await syncConcentrationAfterRule(ctx, row, run, run.record.baseResult ?? result.values);
  await awardHumanRestInspiration(ctx, row, run.actionId);
  await recordPublicResult(ctx, run);
  return { run: view({ ...run, status: 'applied' }) };
}

function actionSummary(action: RuleAction, result: Computed, labels: { weapon?: string | undefined; spell?: string | undefined; armour?: number | undefined }) {
  const outcome = action.outcomes.find(item => item.id === result.outcomeId)!;
  const dice = result.rolls.slice(0, 12).map(roll => `D${roll.sides}=${roll.value}`).join(', ');
  return [action.label, labels.weapon, labels.spell, labels.armour === undefined ? null : `AC ${labels.armour}`,
    dice, String(result.score), outcome.label, ...result.messages].filter(Boolean).join(' · ').slice(0, 1950);
}

export async function execute(ctx: CampaignContext, key: string, id: string, input: RuleCommand) {
  const row = await getCharacter(ctx, id);
  if (row.archivedAt || row.formatVersion !== 2) fail(409, 'INVALID_TRANSITION');
  const def = await publishedPackage(ctx.tx, row);
  const action = def.actions.find((a) => a.id === input.actionId && a.formId === row.formId);
  if (!action || (!ctx.manager && action.audience === 'manager')) fail(404, 'NOT_FOUND');
  return mutate(
    ctx,
    key,
    'rule.action',
    { id, ...input },
    201,
    async () => {
      if (row.revision !== input.expectedRevision) fail(409, 'REVISION_CONFLICT');
      const { policy } = await readPolicy(ctx);
      const { manualDifficulty, spells, typedDamage } = dndLevelOneActionInput(def, action.id, row.values);
      if (manualDifficulty === 'health' && !ctx.manager) fail(403, 'FORBIDDEN');
      if (input.damageComponents && !typedDamage) throw new RulesFault(422, 'INVALID_ACTION_INPUT');
      if (input.boardTarget && (manualDifficulty !== 'armour-class' || action.targetFieldId))
        throw new RulesFault(422, 'INVALID_ACTION_INPUT');
      if (manualDifficulty && !input.boardTarget && !input.damageComponents) {
        const n = input.difficulty;
        if (n === undefined || (manualDifficulty === 'armour-class' ? n < 0 || n > 50 : n === 0 || Math.abs(n) > 400))
          throw new RulesFault(422, 'INVALID_ACTION_INPUT');
      } else if (input.difficulty !== undefined && (!ctx.manager || action.audience !== 'manager')) fail(403, 'FORBIDDEN');
      const spell = spells?.find(candidate => candidate.id === input.spellId);
      if ((spells && !spell) || (!spells && input.spellId)) throw new RulesFault(422, 'INVALID_ACTION_INPUT');
      if (input.concentrationTarget && (!hasExpandedDndRules(row.version) || !dndEditionForPackage(row)))
        throw new RulesFault(422, 'INVALID_ACTION_INPUT');
      const automation = automationFor(def, action);
      if ((input.mode === 'apply' && (automation !== 'auto' || !policy.automatic)) ||
          (input.mode === 'confirm' && automation === 'calculate'))
        throw new RulesFault(409, 'AUTOMATION_RESTRICTED');
      const target = await targetValue(ctx, def, action, row, input.targetCharacterId, input.expectedTargetRevision);
      const activeStates = await currentStates(ctx,id);
      const form=ruleForm(def,row.formId);
      const {modifiers,states:gearStates,mainHandTags}=await activeRuleEffects(ctx.tx,row);
      const states=[...new Set([...activeStates,...gearStates])];
      const values=applyModifiers(row.values,form,modifiers);
      const weaponAction = isDndLevelOnePackageVersion(def.version) && Boolean(dndEditionForPackage(def)) && isDndLevelOneWeaponAction(action.id);
      const weapon = weaponAction ? dndEquippedWeapon(def, values, mainHandTags) : null;
      if (weaponAction && (!weapon || !dndWeaponUsesAbility(action.id, weapon)))
        throw new RulesFault(422, 'INVALID_ACTION_INPUT');
      const edition = dndEditionForPackage(def);
      const reach = input.boardTarget && edition ? (action.id === 'unarmed-attack' ? [5, 5] as const
        : boardAttackReach(edition, weapon, spell?.id)) : null;
      if (input.boardTarget && !reach) throw new RulesFault(422, 'INVALID_ACTION_INPUT');
      const board = input.boardTarget && reach ? await resolveDndBoardTarget(ctx, row.id, input.boardTarget, reach) : null;
      const damage = input.damageComponents ? resolveTypedDndDamage(input.damageComponents, values, states) : undefined;
      const difficulty = damage ? (damage.total ? -damage.total : 0) : board?.armourClass ?? input.difficulty ??
        (action.audience === 'manager' && policy.revision ? (policy.difficulty ?? action.difficulty) : action.difficulty);
      if (input.spendInspiration) {
        if (inspirationEdition(row) !== '2014' || !isDndD20Action(def, action) ||
            !/(?:-check|-save|-attack(?:-strength|-dexterity)?|^death-save)$/.test(action.id))
          throw new RulesFault(422, 'INVALID_ACTION_INPUT');
        await spendInspiration(ctx, id);
      }
      const unseen=edition&&await attackStealth(ctx,row.id,input);
      const circumstances = unseen || board?.longRange || input.spendInspiration ? {
        advantage: Boolean(unseen || input.spendInspiration || input.d20?.advantage), disadvantage: Boolean(board?.longRange || input.d20?.disadvantage),
      } : input.d20;
      const d20 = dndActionCircumstances(def, action.id, values, states, circumstances);
      const result = runtimeValue(
        ctx,
        executeRuleAction(
          withDndWeapon(withDndD20(def, action.id, d20), action.id, weapon?.id),
          {
            formId: row.formId,
            actionId: action.id,
            values,
            states,
            difficulty,
            ...(target !== undefined && { target }),
          },
          rollServerDie,
        ),
        'RULE_ACTION_FAILED',
      );
      const summary = actionSummary(action, result, { weapon: weapon?.label, spell: spell?.label,
        armour: manualDifficulty === 'armour-class' && !board ? difficulty : undefined });
      const baseResult=modifiers.length ? baseAfterAction(row.values,values,result.values,modifiers,form) : undefined;
      if(baseResult===null || baseResult&&!evaluateRuleFields(def,row.formId,baseResult).ok) throw new RulesFault(422,'EQUIPMENT_EFFECT_OUT_OF_RANGE');
      const baseStates=new Set(activeStates);
      for(const effect of result.effects) {
        if(effect.type==='addState') baseStates.add(effect.id);
        else if(effect.type==='removeState') baseStates.delete(effect.id);
      }
      const turnPayment=edition ? await payRule(ctx,row.id,input,edition,Boolean(board&&reach&&reach[1]<=5&&!weapon?.ranged),weapon?.monk) : undefined;
      const record: ActionRecord = {
        ...(turnPayment && {turnPayment}),
        pin: exactPin(row),
        audience: action.audience,
        ownerAtExecution: row.ownerUserId,
        label: action.label,
        summary,
        formId: row.formId,
        inputs: values,
        ...(baseResult && {baseResult}),
        initialStates: states,
        ...(gearStates.length&&{baseStates:[...baseStates].sort()}),
        difficulty,
        policyRevision: policy.revision,
        target: target ?? null,
        ...(d20 && { d20 }),
        ...(spell && { spellId: spell.id, spellLabel: spell.label }),
        ...(input.concentrationTarget && { concentrationTarget: input.concentrationTarget }),
        ...(weapon && { weaponId: weapon.id, weaponLabel: weapon.label }),
        ...(damage && { damage }),
        ...(board && input.boardTarget && { boardTarget: input.boardTarget }),
        ...(board && hasExpandedDndRules(def.version) && board.targetPackageId === def.packageId &&
          board.targetPackageVersion === def.version && supportsHitDamage(action.id, weapon?.id, spell?.id) && { hitDamageEligible: true }),
        ...(input.spendInspiration && { inspiration: { edition: '2014' } }),
        ...(input.mode === 'calculate' && result.rolls.length > 0 && result.rolls.length <= 32 && action.audience === 'owner' &&
          inspirationEdition(row) === '2024' && { heroicReroll: true }),
        result,
      };
      if (record.hitDamageEligible && ['hit', 'critical'].includes(result.outcomeId)) record.hitDamage = { status: 'ready', rolls: [], components: [] };
      const [run] = await ctx.tx
        .insert(ruleRuns)
        .values({
          campaignId: ctx.campaignId,
          characterId: id,
          actorId: ctx.userId,
          targetId: board?.characterId ?? input.targetCharacterId ?? null,
          targetRevision: board?.characterRevision ?? input.expectedTargetRevision ?? null,
          expectedRevision: row.revision,
          actionId: action.id,
          status: input.mode === 'calculate' ? 'calculated' : 'pending',
          record,
        })
        .returning();
      if (!run) throw new Error('Rule execution could not be recorded');
      if (run.status === 'calculated') await recordPublicResult(ctx, run);
      return { id: run.id, data: input.mode === 'apply' ? await applyResult(ctx, row, run) : { run: view(run) } };
    },
    async (runId) => ({ run: view(await getRun(ctx, id, runId)) }),
  );
}

export async function rerollWithHeroicInspiration(ctx: CampaignContext, key: string, id: string, runId: string,
  input: { dieIndex: number; expectedRevision: number }) {
  const row = await getCharacter(ctx, id);
  const run = await getRun(ctx, id, runId);
  if (inspirationEdition(row) !== '2024' || run.actorId !== ctx.userId) fail(403, 'FORBIDDEN');
  return mutate(ctx, key, 'dnd.inspiration.reroll', { id, runId, ...input }, 200, async () => {
    const record = run.record;
    const [latest] = await ctx.tx.select({ id: ruleRuns.id }).from(ruleRuns).where(and(eq(ruleRuns.campaignId, ctx.campaignId),
      eq(ruleRuns.characterId, id))).orderBy(desc(ruleRuns.createdAt), desc(ruleRuns.id)).limit(1);
    const original = record.result.rolls[input.dieIndex];
    if (!record.heroicReroll || record.inspiration || run.status !== 'calculated' || !original || latest?.id !== runId ||
      run.expectedRevision !== row.revision || input.expectedRevision !== row.revision || record.pin.digest !== row.digest ||
      record.hitDamage && record.hitDamage.status !== 'ready') throw new RulesFault(409, 'INSPIRATION_UNAVAILABLE');
    if (record.hitDamageEligible) await recheckHitParticipants(ctx, run);
    await spendInspiration(ctx, id);
    const definition = await publishedPackage(ctx.tx, record.pin);
    const action = definition.actions.find(item => item.id === run.actionId && item.formId === row.formId);
    if (!action) fail(404, 'NOT_FOUND');
    const rolls = record.result.rolls.map((die, index) => index === input.dieIndex ? { sides: die.sides, value: rollServerDie(die.sides) } : die);
    const result = runtimeValue(ctx, replayRuleAction(withDndWeapon(withDndD20(definition, action.id, record.d20), action.id, record.weaponId), {
      formId: row.formId, actionId: action.id, values: record.inputs, states: record.initialStates, difficulty: record.difficulty,
      ...(record.target !== null && { target: record.target }),
    }, rolls), 'RULE_ACTION_FAILED');
    const next: ActionRecord = { ...record, result, inspiration: { edition: '2024', dieIndex: input.dieIndex, original },
      summary: actionSummary(action, result, { weapon: record.weaponLabel, spell: record.spellLabel,
        armour: !record.boardTarget && dndLevelOneActionInput(definition, action.id, record.inputs).manualDifficulty === 'armour-class'
          ? record.difficulty : undefined }) };
    delete next.hitDamage;
    if (next.hitDamageEligible && ['hit', 'critical'].includes(result.outcomeId)) next.hitDamage = { status: 'ready', rolls: [], components: [] };
    await ctx.tx.update(ruleRuns).set({ record: next }).where(eq(ruleRuns.id, run.id));
    return { id: runId, data: { run: view({ ...run, record: next }) } };
  }, async () => ({ run: view(await getRun(ctx, id, runId)) }));
}
export async function confirm(ctx: CampaignContext, key: string, id: string, runId: string, expectedRevision: number) {
  const row = await getCharacter(ctx, id);
  if (row.archivedAt) fail(409, 'INVALID_TRANSITION');
  const run = await getRun(ctx, id, runId);
  if (!ctx.manager && run.actorId !== ctx.userId) fail(403, 'FORBIDDEN');
  return mutate(
    ctx,
    key,
    'rule.confirm',
    { id, runId, expectedRevision },
    200,
    async () => {
      if (
        run.status !== 'pending' ||
        expectedRevision !== row.revision ||
        expectedRevision !== run.expectedRevision ||
        row.digest !== run.record.pin.digest
      )
        fail(409, 'REVISION_CONFLICT');
      const { policy } = await readPolicy(ctx);
      if (policy.revision !== run.record.policyRevision) fail(409, 'REVISION_CONFLICT');
      const def = await publishedPackage(ctx.tx, row);
      const action = def.actions.find((a) => a.id === run.actionId && a.formId === row.formId);
      if (!action || (!ctx.manager && action.audience === 'manager')) fail(404, 'NOT_FOUND');
      const originalRole = (await lockCampaignRoles(ctx.tx, ctx.campaignId, [run.actorId])).get(run.actorId);
      if (!originalRole) fail(403, 'FORBIDDEN');
      const originalManager = originalRole === 'OWNER' || originalRole === 'GM';
      const managerHealth = dndLevelOneActionInput(def, action.id, row.values).manualDifficulty === 'health';
      if (!originalManager && (row.ownerUserId !== run.actorId || action.audience === 'manager' || managerHealth))
        fail(403, 'FORBIDDEN');
      const origin = { ...ctx, manager: originalManager, userId: run.actorId };
      if (run.record.boardTarget) {
        const edition = dndEditionForPackage(def);
        const reach = edition && run.actionId === 'guiding-bolt-attack' && run.record.spellId === 'guiding-bolt'
          ? boardAttackReach(edition, null, run.record.spellId) : null;
        if (!reach) throw new RulesFault(422, 'INVALID_ACTION_INPUT');
        const board = await resolveDndBoardTarget(origin, row.id, run.record.boardTarget, reach);
        if (board.characterId !== run.targetId || board.characterRevision !== run.targetRevision || board.armourClass !== run.record.difficulty)
          fail(409, 'REVISION_CONFLICT');
      } else {
        await targetValue(origin, def, action, row, run.targetId, run.targetRevision);
        if (run.actorId !== ctx.userId) await targetValue(ctx, def, action, row, run.targetId, run.targetRevision);
      }
      return { id: runId, data: await applyResult(ctx, row, run) };
    },
    async (resultId) => ({ run: view(await getRun(ctx, id, resultId)) }),
  );
}

async function updateHitRecord(ctx: CampaignContext, run: Run, damage: NonNullable<RuleRun['hitDamage']>, damageRunId?: string) {
  const record: ActionRecord = { ...run.record, hitDamage: damage, ...(damageRunId && { damageRunId }) };
  await ctx.tx.update(ruleRuns).set({ record }).where(eq(ruleRuns.id, run.id));
  return { run: view({ ...run, record }) };
}

async function recheckHitParticipants(ctx: CampaignContext, run: Run) {
  const source = await getCharacter(ctx, run.characterId);
  if (!run.record.boardTarget || !run.targetId || source.archivedAt || source.digest !== run.record.pin.digest) fail(404, 'NOT_FOUND');
  const role = (await lockCampaignRoles(ctx.tx, ctx.campaignId, [run.actorId])).get(run.actorId);
  if (!role || role === 'PLAYER' && source.ownerUserId !== run.actorId) fail(403, 'FORBIDDEN');
  const origin = { ...ctx, userId: run.actorId, manager: role !== 'PLAYER' };
  const { target } = await resolveBoardParticipants(origin, source.id, run.record.boardTarget);
  if (target.characterId !== run.targetId) fail(404, 'NOT_FOUND');
  return run.targetId;
}

export async function proposeHitDamage(ctx: CampaignContext, key: string, id: string, runId: string) {
  const run = await getRun(ctx, id, runId);
  if (!ctx.manager && run.actorId !== ctx.userId) fail(403, 'FORBIDDEN');
  await recheckHitParticipants(ctx, run);
  return mutate(ctx, key, 'rule.hit-damage.propose', { id, runId }, 201, async () => {
    if (run.status === 'pending' || run.record.hitDamage?.status !== 'ready') throw new RulesFault(409, 'HIT_DAMAGE_UNAVAILABLE');
    const definition = await publishedPackage(ctx.tx, run.record.pin);
    const damage = rollHitDamage(definition, run.actionId, run.record);
    return { id: run.id, data: await updateHitRecord(ctx, run, { ...damage, status: 'proposed' }) };
  }, async () => ({ run: view(await getRun(ctx, id, runId)) }));
}

export async function decideHitDamage(ctx: CampaignContext, key: string, id: string, runId: string, decision: HitDamageDecision) {
  if (!ctx.manager) fail(403, 'FORBIDDEN');
  const run = await getRun(ctx, id, runId);
  return mutate<{ run: RuleRun; targetForRefresh?: string }>(ctx, key, 'rule.hit-damage.decide', { id, runId, ...decision }, 200, async () => {
    const damage = run.record.hitDamage;
    if (damage?.status !== 'proposed') throw new RulesFault(409, 'HIT_DAMAGE_UNAVAILABLE');
    if (decision.decision === 'dismiss') return { id: runId, data: await updateHitRecord(ctx, run, { ...damage, status: 'dismissed' }) };
    const targetId = await recheckHitParticipants(ctx, run);
    const target = await getCharacter(ctx, targetId);
    if (target.archivedAt || target.revision !== decision.expectedRevision || target.packageId !== run.record.pin.packageId ||
        target.version !== run.record.pin.version) fail(409, 'REVISION_CONFLICT');
    const { data: { run: pending } } = await execute(ctx, randomUUID(), targetId, {
      actionId: 'adjust-health', expectedRevision: target.revision, mode: 'confirm', damageComponents: decision.components,
    });
    await ctx.tx.update(ruleRuns).set({ record: sql`jsonb_set(${ruleRuns.record}, '{sourceAttackId}', to_jsonb(${runId}::text))` })
      .where(eq(ruleRuns.id, pending.id));
    await confirm(ctx, randomUUID(), targetId, pending.id, target.revision);
    const updated = await updateHitRecord(ctx, run, { ...damage, status: 'applied', components: decision.components }, pending.id);
    return { id: runId, data: { ...updated, targetForRefresh: targetId } };
  }, async () => ({ run: view(await getRun(ctx, id, runId)) }));
}

export async function pendingHitDamage(ctx: CampaignContext): Promise<PendingHitDamage> {
  if (!ctx.manager) fail(403, 'FORBIDDEN');
  const target = ctx.tx.$with('damage_target').as(ctx.tx.select({ id: characters.id, name: characters.name, revision: characters.revision })
    .from(characters).where(eq(characters.campaignId, ctx.campaignId)));
  const rows = await ctx.tx.with(target).select({ run: ruleRuns, source: characters.name, target: target.name, revision: target.revision })
    .from(ruleRuns).innerJoin(characters, eq(ruleRuns.characterId, characters.id)).innerJoin(target, eq(ruleRuns.targetId, target.id))
    .where(and(eq(ruleRuns.campaignId, ctx.campaignId), sql`${ruleRuns.record}->'hitDamage'->>'status' = 'proposed'`))
    .orderBy(desc(ruleRuns.createdAt), desc(ruleRuns.id)).limit(25);
  return { items: rows.map(({ run, source, target, revision }) => ({
    runId: run.id, sourceId: run.characterId, source, target, action: run.record.label, expectedRevision: revision, damage: run.record.hitDamage!,
    ...(run.record.spellId && { spellId: run.record.spellId }), ...(run.record.weaponId && { weaponId: run.record.weaponId }),
  })) };
}

export async function replay(ctx: CampaignContext, id: string, runId: string) {
  if (!ctx.manager) fail(403, 'FORBIDDEN');
  const character = await getCharacter(ctx, id);
  const run = await getRun(ctx, id, runId);
  const { pin, formId, inputs, initialStates, difficulty, target, d20, weaponId, result, damage } = run.record;
  const definition = await publishedPackage(ctx.tx, pin);
  const input = {
    formId: formId ?? character.formId,
    actionId: run.actionId,
    values: inputs,
    states: initialStates,
    difficulty,
    ...(target !== null && { target }),
    ...(d20 && { d20 }),
  };
  const replayed = replayRuleAction(withDndWeapon(withDndD20(definition, run.actionId, d20), run.actionId, weaponId), input, result.rolls);
  if (!replayed.ok || canonicalRulesJson(replayed.value) !== canonicalRulesJson(result)) {
    throw new RulesFault(409, 'REPLAY_MISMATCH');
  }
  if (damage) {
    const restored = resolveTypedDndDamage(damage.breakdown.map(({ type, original }) => ({ type, amount: original })), inputs, initialStates);
    if (canonicalRulesJson(restored) !== canonicalRulesJson(damage) || restored.total + difficulty !== 0)
      throw new RulesFault(409, 'REPLAY_MISMATCH');
  }
  return { run: view(run), verified: true as const, input, result: replayed.value, ...(damage && { damage }) };
}
