import { z } from 'zod';
import { characterPackagePinSchema } from '@nri/contracts/characters';
import { dndD20ContextSchema, dndDamageComponentsSchema, dndDamageTypeSchema } from '@nri/contracts/dnd';
import { ruleId, ruleLimits, rulesetDefinitionSchema } from '#rule-format';

const integer = z.number().int(),
  revision = integer.min(1).max(2147483647);
const value = z.union([z.number(), z.string(), z.boolean()]);
const roll = z.strictObject({ sides: integer.min(2).max(1000), value: integer.min(1).max(1000) });
const effect = z.strictObject({
  type: z.enum(['cost', 'resource', 'set', 'addState', 'removeState', 'message']),
  id: z.string(),
  before: value.optional(),
  after: value.optional(),
});
const policy = z.strictObject({ automatic: z.boolean(), difficulty: integer.nullable(), revision: integer.min(0) });
const mode = z.enum(['calculate', 'confirm', 'apply']);
const hitDamage = z.strictObject({
  status: z.enum(['ready', 'proposed', 'applied', 'dismissed']),
  rolls: z.array(roll).max(8),
  components: z.union([dndDamageComponentsSchema, z.tuple([])]),
});
export const rulePolicyResponseSchema = z.strictObject({ policy });
export const ruleRunSchema = z.strictObject({
  id: z.uuid(),
  actionId: ruleId,
  label: z.string(),
  status: z.enum(['calculated', 'pending', 'applied']),
  summary: z.string(),
  expectedRevision: revision,
  createdAt: z.iso.datetime(),
  score: z.number(),
  outcomeId: ruleId,
  messages: z.array(z.string()),
  rolls: z.array(roll),
  effects: z.array(effect),
  d20: dndD20ContextSchema.optional(),
  hitDamage: hitDamage.optional(),
  inspiration: z.discriminatedUnion('edition', [
    z.strictObject({ edition: z.literal('2014') }),
    z.strictObject({ edition: z.literal('2024'), dieIndex: integer.min(0).max(31), original: roll }),
  ]).optional(),
  heroicReroll: z.literal(true).optional(),
  pin: characterPackagePinSchema,
});
const attackReach = z.tuple([integer.positive(), integer.positive()]);
export const ruleActionsQuerySchema = z.strictObject({ sceneId: z.uuid().optional() });
export const ruleActionsResponseSchema = z.strictObject({
  actions: z.array(
    z.strictObject({
      id: ruleId,
      label: z.string(),
      description: z.string(),
      audience: z.enum(['owner', 'public', 'manager']),
      automation: z.enum(['auto', 'confirm', 'calculate']),
      difficulty: integer.nullable(),
      d20: z.literal(true).optional(),
      manualDifficulty: z.enum(['armour-class', 'health']).optional(),
      typedDamage: z.literal(true).optional(),
      aimProfile: z.strictObject({bonus:integer,critical:integer,advantage:z.boolean()}).optional(),
      attackCard: z.strictObject({
        name: z.string(),
        ability: z.enum(['strength', 'dexterity']),
        damageDice: z.strictObject({ count: integer.positive(), sides: integer.min(2) }),
        reach: attackReach,
      }).optional(),
      spells: z.array(z.strictObject({ id: ruleId, label: z.string(), reach: attackReach.optional() })).optional(),
      targetFieldId: ruleId.optional(),
      costs: z.array(z.strictObject({ fieldId: ruleId, label: z.string(), amount: integer })),
    }),
  ),
  conditions: z.array(z.string()),
  history: z.array(ruleRunSchema),
  boardSources: z.strictObject({ sceneId: z.uuid(), tokenIds: z.array(z.uuid()) }).optional(),
  policy,
  inspiration: z.strictObject({ edition: z.enum(['2014', '2024']), available: z.boolean() }).optional(),
});
export const ruleRunResponseSchema = z.strictObject({ run: ruleRunSchema });
export const ruleBoardTargetSchema = z.strictObject({ sceneId: z.uuid(), sourceTokenId: z.uuid(), targetTokenId: z.uuid() });
export const ruleCommandSchema = z
  .strictObject({
    actionId: ruleId,
    expectedRevision: revision,
    mode,
    difficulty: integer.min(-ruleLimits.numeric).max(ruleLimits.numeric).optional(),
    targetCharacterId: z.uuid().optional(),
    expectedTargetRevision: revision.optional(),
    boardTarget: ruleBoardTargetSchema.optional(),
    opportunity: z.literal(true).optional(),
    ambush: z.literal(true).optional(),
    turnStamp:z.strictObject({entryId:z.uuid(),turn:z.int().positive(),version:z.int().nonnegative()}).optional(),
    d20: dndD20ContextSchema.optional(),
    spendInspiration: z.literal(true).optional(),
    spellId: ruleId.optional(),
    concentrationTarget: z.literal('self').optional(),
    damageComponents: dndDamageComponentsSchema.optional(),
  })
  .refine(v=>!v.ambush || Boolean(!v.opportunity && v.boardTarget && /^(weapon-attack|unarmed-attack)/.test(v.actionId)))
  .refine(v=>!v.opportunity || Boolean(v.boardTarget && /^(weapon-attack|unarmed-attack)/.test(v.actionId)))
  .refine((v) => Boolean(v.targetCharacterId) === Boolean(v.expectedTargetRevision) &&
    (!v.boardTarget || (!v.targetCharacterId && v.difficulty === undefined &&
      (v.actionId === 'guiding-bolt-attack' && v.spellId === 'guiding-bolt' ? v.mode !== 'calculate' : v.mode === 'calculate'))) &&
    (!v.damageComponents || (v.actionId === 'adjust-health' && v.mode === 'confirm' && v.difficulty === undefined && !v.boardTarget && !v.targetCharacterId)) &&
    (!v.concentrationTarget || (v.actionId === 'cast-level-one-slot' && v.spellId === 'shield-of-faith' && v.mode !== 'calculate')));
export const rulePolicyCommandSchema = z.strictObject({
  expectedRevision: integer.min(0),
  automatic: z.boolean(),
  difficulty: integer.min(-ruleLimits.numeric).max(ruleLimits.numeric),
});
export const confirmRuleSchema = z.strictObject({ expectedRevision: revision });
export const heroicRerollSchema = z.strictObject({ dieIndex: integer.min(0).max(31), expectedRevision: revision });
export const dndInspirationGrantResponseSchema = z.strictObject({ available: z.boolean() });
export const decideHitDamageSchema = z.discriminatedUnion('decision', [
  z.strictObject({ decision: z.literal('apply'), expectedRevision: revision, components: dndDamageComponentsSchema }),
  z.strictObject({ decision: z.literal('dismiss') }),
]);
export const pendingHitDamageSchema = z.strictObject({ items: z.array(z.strictObject({
  runId: z.uuid(), sourceId: z.uuid(), source: z.string(), target: z.string(), action: z.string(),
  spellId: ruleId.optional(), weaponId: ruleId.optional(),
  expectedRevision: revision, damage: hitDamage,
})).max(25) });
export type RuleRun = z.infer<typeof ruleRunSchema>;
export type RuleCommand = z.infer<typeof ruleCommandSchema>;
export type RuleActionsResponse = z.infer<typeof ruleActionsResponseSchema>;
export type HitDamageDecision = z.infer<typeof decideHitDamageSchema>;
export type PendingHitDamage = z.infer<typeof pendingHitDamageSchema>;
export const dndConcentrationResponseSchema = z.strictObject({
  active: z.strictObject({ spellId: ruleId, activationId: z.uuid(), armourBonus: z.literal(2).optional() }).nullable(),
  checks: z.array(z.strictObject({
    damageRunId: z.uuid(), difficulty: integer.min(10), damage: integer.positive(),
    status: z.enum(['pending', 'passed', 'failed', 'cancelled']), roll: integer.min(1).max(20).nullable(), total: integer.nullable(),
  })).max(25),
});
export const dndConcentrationCommandSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('end'), activationId: z.uuid() }),
  z.strictObject({ action: z.literal('save'), activationId: z.uuid(), damageRunId: z.uuid() }),
  z.strictObject({ action: z.literal('adjudicate'), activationId: z.uuid(), damageRunId: z.uuid(), maintain: z.boolean() }),
]);
export type DndConcentrationCommand = z.infer<typeof dndConcentrationCommandSchema>;
export type DndConcentrationView = z.infer<typeof dndConcentrationResponseSchema>;

const rulesetVersion = z.strictObject({ pin: characterPackagePinSchema, publishedAt: z.iso.datetime() });
const projectCard = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  packageId: z.string(),
  revision,
  archived: z.boolean(),
  updatedAt: z.iso.datetime(),
  validated: z.boolean(),
  importedFrom: characterPackagePinSchema.nullable(),
  author: z.string(),
  language: z.string(),
  license: z.string(),
  formCount: integer,
  actionCount: integer,
  versions: z.array(rulesetVersion),
});
export const rulesetListSchema = z.strictObject({ items: z.array(projectCard), nextCursor: z.uuid().nullable() });
const projectDetail = projectCard.extend({ definition: rulesetDefinitionSchema });
export const rulesetDetailSchema = z.strictObject({ ruleset: projectDetail });
export const rulesetExportSchema = z.strictObject({
  pin: characterPackagePinSchema,
  definition: rulesetDefinitionSchema,
});
export const rulesetPublishedSchema = rulesetDetailSchema.extend({ pin: characterPackagePinSchema });
export const rulesetBuiltinsSchema = z.strictObject({ items: z.array(rulesetExportSchema) });
const dice = z.strictObject({
  sides: integer,
  initial: z.array(integer),
  final: z.array(integer),
  kept: z.array(integer),
  result: z.number(),
});
const trace = z.strictObject({ op: z.string(), fieldId: z.string().optional(), value });
const sandboxResult = z.strictObject({
  values: z.record(z.string(), value),
  states: z.array(z.string()),
  rolls: z.array(roll),
  dice: z.array(dice),
  score: z.number(),
  outcomeId: ruleId,
  messages: z.array(z.string()),
  effects: z.array(effect),
  trace: z.array(trace),
});
export const rulesetSandboxResponseSchema = z.strictObject({
  seed: integer,
  result: sandboxResult,
  simulation: z
    .strictObject({
      iterations: integer,
      min: z.number(),
      max: z.number(),
      mean: z.number(),
      outcomes: z.record(z.string(), integer),
      scores: z.record(z.string(), integer),
    })
    .optional(),
});

export const ruleReplayResponseSchema = z.strictObject({
  run: ruleRunSchema,
  verified: z.literal(true),
  input: z.strictObject({
    formId: ruleId,
    actionId: ruleId,
    values: z.record(z.string(), value),
    states: z.array(ruleId),
    difficulty: integer,
    target: z.number().optional(),
    d20: dndD20ContextSchema.optional(),
  }),
  result: sandboxResult,
  damage: z.strictObject({ total: integer.min(0).max(800), breakdown: z.array(z.strictObject({ type: dndDamageTypeSchema,
    original: integer.min(1).max(400), applied: integer.min(0).max(800) })).min(1).max(8) }).optional(),
});

// A diagonal costs one cell. The server sums these legs before rounding.
export function movementFeet(from:{x:number;y:number},to:{x:number;y:number},feetPerCell:number) {
  return feetPerCell*Math.max(Math.abs(from.x-to.x),Math.abs(from.y-to.y));
}

export const combatBudgetSchema = z.strictObject({
  action: z.boolean(), bonus: z.boolean(), reaction: z.boolean(), surge: z.boolean(),
  slotCast:z.boolean().default(false), bonusCast:z.boolean().default(false),
  objectUsed:z.boolean().optional(), monkFollowUp:z.boolean().optional(), extraAttack:z.boolean().optional(), otherSpell:z.boolean().optional(),
  moved: z.number().nonnegative().finite(), dash: z.number().nonnegative().finite(),
});
export type CombatBudget = z.infer<typeof combatBudgetSchema>;
export const economySchema = combatBudgetSchema.extend({
  entryId:z.uuid(), version:z.int().nonnegative(), turn:z.int().positive(), active:z.boolean(),
  extraAttackFeature:z.boolean().optional(), bonusDash:z.boolean().optional(), cunning:z.boolean().optional(),
  speed:z.number().nonnegative(), edition:z.enum(['2014','2024']),
});
export type Economy = z.infer<typeof economySchema>;
export const combatEditSchema = z.strictObject({
  entryId:z.uuid(), version:z.int().nonnegative(), turn:z.int().positive(),
  operation:z.enum(['action','bonus','reaction','object','dash','bonus-dash','restore-action','restore-bonus','restore-reaction','restore-move','reset']),
});
export type CombatEdit = z.infer<typeof combatEditSchema>;

// The D&D packages opt into turn costs. Saving throws, follow-up damage and adjudication are independent.
export function dndTurnCost(edition:'2014'|'2024', id:string, spell?:string) {
  if (/^(short-rest|long-rest|arcane-recovery|spend-hit-die)/.test(id)) return 'rest';
  if (spell && ['find-familiar','mending'].includes(spell)) return 'long';
  if (id==='action-surge') return 'surge';
  if (['start-rage','second-wind','grant-bardic-inspiration','hunters-mark-free','start-innate-sorcery'].includes(id)
    || (edition==='2024' && ['lay-on-hands','martial-arts-attack'].includes(id)) || (edition==='2014' && id==='end-rage')) return 'bonus';
  if (id.startsWith('cast-') || id==='spell-attack' || id==='guiding-bolt-attack' || id==='armour-of-shadows') {
    if (spell && ['shield','feather-fall','hellish-rebuke'].includes(spell)) return 'reaction';
    if (edition==='2024' && spell==='armor-of-agathys') return 'bonus';
    if (edition==='2024' && spell==='produce-flame') return id==='spell-attack'?'flame':'bonus';
    if (spell && ['sanctuary','hunters-mark','shield-of-faith','healing-word','hunter-s-mark','hex','expeditious-retreat','divine-favor','shillelagh'].includes(spell)) return 'bonus';
    return 'magic';
  }
  if (id.includes('attack') || id==='lay-on-hands') return 'action';
  return 'free';
}

export function spellLimit(s:Economy,id:string,spell?:string) {
  const castsSlot=['cast-level-one-slot','cast-pact-spell','guiding-bolt-attack'].includes(id);
  const cost=dndTurnCost(s.edition,id,spell);
  const bonusSpell=Boolean(spell && cost==='bonus')||id==='hunters-mark-free';
  const otherSpell=!bonusSpell&&(castsSlot||id==='armour-of-shadows');
  // 2014 restricts spells, even when no slot is used. 2024 restricts slot expenditure.
  // Reactions outside the caster's turn belong to a different turn.
  const blocked=s.active && (s.edition==='2024' ? castsSlot&&s.slotCast :
    (otherSpell&&s.bonusCast)||(bonusSpell&&(s.otherSpell||s.slotCast)));
  return {blocked,castsSlot,bonusSpell,otherSpell};
}

export function turnPrice(s:Economy,id:string,spell?:string){
  if(id==='martial-arts-attack'&&s.edition==='2014'&&s.monkFollowUp&&s.bonus)return 'bonus';
  if(s.extraAttack&&/^(weapon-attack-|unarmed-attack$)/.test(id))return 'extra';
  return dndTurnCost(s.edition,id,spell);
}

export const stealthCommandSchema = z.strictObject({
  version:z.int().nonnegative(), tokenVersion:z.int().nonnegative(),
  operation:z.enum(['hide','reveal','ready','cancel','watch','neutral','left','right']),
  target:z.uuid().optional(),
});
export type StealthCommand=z.infer<typeof stealthCommandSchema>;
export const stealthViewSchema=z.strictObject({
  version:z.int().nonnegative(), tokenId:z.uuid(),tokenVersion:z.int().nonnegative(),
  roll:z.int().nullable(), total:z.int().nullable(), ready:z.uuid().nullable(),
  watcher:z.boolean(), bearing:z.number(), exposed:z.boolean(),
  observers:z.array(z.strictObject({
    id:z.uuid(), zone:z.enum(['clear','cover','edge','center']), detected:z.boolean(),
    outer:z.array(z.number()).max(180), inner:z.array(z.number()).max(180),
  })),
});
export type StealthView=z.infer<typeof stealthViewSchema>;
