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
  pin: characterPackagePinSchema,
});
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
      spells: z.array(z.strictObject({ id: ruleId, label: z.string() })).optional(),
      targetFieldId: ruleId.optional(),
      costs: z.array(z.strictObject({ fieldId: ruleId, label: z.string(), amount: integer })),
    }),
  ),
  conditions: z.array(z.string()),
  history: z.array(ruleRunSchema),
  policy,
});
export const ruleRunResponseSchema = z.strictObject({ run: ruleRunSchema });
export const ruleCommandSchema = z
  .strictObject({
    actionId: ruleId,
    expectedRevision: revision,
    mode,
    difficulty: integer.min(-ruleLimits.numeric).max(ruleLimits.numeric).optional(),
    targetCharacterId: z.uuid().optional(),
    expectedTargetRevision: revision.optional(),
    boardTarget: z.strictObject({ sceneId: z.uuid(), sourceTokenId: z.uuid(), targetTokenId: z.uuid() }).optional(),
    d20: dndD20ContextSchema.optional(),
    spellId: ruleId.optional(),
    damageComponents: dndDamageComponentsSchema.optional(),
  })
  .refine((v) => Boolean(v.targetCharacterId) === Boolean(v.expectedTargetRevision) &&
    (!v.boardTarget || (!v.targetCharacterId && v.difficulty === undefined && v.mode === 'calculate')) &&
    (!v.damageComponents || (v.actionId === 'adjust-health' && v.mode === 'confirm' && v.difficulty === undefined && !v.boardTarget && !v.targetCharacterId)));
export const rulePolicyCommandSchema = z.strictObject({
  expectedRevision: integer.min(0),
  automatic: z.boolean(),
  difficulty: integer.min(-ruleLimits.numeric).max(ruleLimits.numeric),
});
export const confirmRuleSchema = z.strictObject({ expectedRevision: revision });
export type RuleRun = z.infer<typeof ruleRunSchema>;
export type RuleCommand = z.infer<typeof ruleCommandSchema>;
export type RuleActionsResponse = z.infer<typeof ruleActionsResponseSchema>;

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
