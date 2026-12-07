import { z } from 'zod';
import { itemPolicySchema } from '@nri/contracts/item-studio';
import { characterFieldIdSchema, characterLimits, characterPackageIdentitySchema } from '@nri/contracts/characters';

export const ruleLimits = Object.freeze({
  bytes: 131072,
  inputNodes: 16000,
  expressionDepth: 12,
  nodes: 1088,
  steps: 2048,
  rolls: 128,
  effects: 18,
  actions: 72,
  states: 32,
  trials: 200,
  numeric: characterLimits.integer,
});
export const ruleId = characterFieldIdSchema.refine(
  (v) => !['constructor', 'prototype'].includes(v),
  'Reserved identifier',
);
const clean = (max: number, min = 0) =>
  z
    .string()
    .min(min)
    .max(max)
    .refine((v) => !/[\u0000\uD800-\uDFFF]/u.test(v), 'Invalid text');
const label = clean(80, 1);
const description = clean(512);
const int = z.number().int().min(-ruleLimits.numeric).max(ruleLimits.numeric);
const audience = z.enum(['public', 'owner', 'manager']);
export type RuleAudience = z.infer<typeof audience>;
export type RuleValue = number | string | boolean;
export type RuleValues = Record<string, RuleValue>;

export const operationNames = [
  'add',
  'sub',
  'mul',
  'div',
  'min',
  'max',
  'clamp',
  'round',
  'abs',
  'eq',
  'ne',
  'gt',
  'lt',
  'gte',
  'lte',
  'and',
  'or',
  'not',
  'if',
] as const;
export type RuleOp = (typeof operationNames)[number];
export type RuleExpr =
  | { op: 'literal'; value: number | boolean }
  | { op: 'field'; fieldId: string }
  | { op: 'state'; stateId: string }
  | { op: 'difficulty' | 'target' | 'score' }
  | {
      op: 'dice';
      count: number;
      sides: number;
      keep?: 'highest' | 'lowest' | undefined;
      keepCount?: number | undefined;
      rerollBelow?: number | undefined;
      successAt?: number | undefined;
    }
  | { op: RuleOp; args: RuleExpr[] };

export const ruleExprSchema: z.ZodType<RuleExpr> = z.lazy(() =>
  z.discriminatedUnion('op', [
    z.strictObject({ op: z.literal('literal'), value: z.union([int, z.boolean()]) }),
    z.strictObject({ op: z.literal('field'), fieldId: ruleId }),
    z.strictObject({ op: z.literal('state'), stateId: ruleId }),
    z.strictObject({ op: z.enum(['difficulty', 'target', 'score']) }),
    z.strictObject({
      op: z.literal('dice'),
      count: z.number().int().min(1).max(32),
      sides: z.number().int().min(2).max(1000),
      keep: z.enum(['highest', 'lowest']).optional(),
      keepCount: z.number().int().min(1).max(32).optional(),
      rerollBelow: z.number().int().min(1).max(1000).optional(),
      successAt: z.number().int().min(1).max(1000).optional(),
    }),
    z.strictObject({ op: z.enum(operationNames), args: z.array(ruleExprSchema).min(1).max(8) }),
  ]),
);

const fieldBase = {
  id: ruleId,
  label,
  description: description.optional(),
  groupId: ruleId.optional(),
  read: audience,
  edit: z.enum(['manager', 'owner', 'readonly']),
  useInFormula: z.boolean(),
  display: z.enum(['both', 'expanded', 'compact']).optional(),
};
const range = { min: int, max: int, default: int };
const field = z.discriminatedUnion('kind', [
  z.strictObject({ ...fieldBase, kind: z.enum(['attribute', 'skill', 'resource']), ...range }),
  z.discriminatedUnion('valueType', [
    z.strictObject({ ...fieldBase, kind: z.literal('custom'), valueType: z.literal('integer'), ...range }),
    z.strictObject({ ...fieldBase, kind: z.literal('custom'), valueType: z.literal('boolean'), default: z.boolean() }),
    z.strictObject({
      ...fieldBase,
      kind: z.literal('custom'),
      valueType: z.enum(['text', 'multiline']),
      maxLength: z.number().int().min(1).max(512),
      default: description,
    }),
    z.strictObject({
      ...fieldBase,
      kind: z.literal('custom'),
      valueType: z.literal('choice'),
      options: z
        .array(z.strictObject({ id: ruleId, label }))
        .min(1)
        .max(16),
      default: ruleId,
    }),
  ]),
  z.strictObject({
    ...fieldBase,
    kind: z.literal('derived'),
    edit: z.literal('readonly'),
    min: int,
    max: int,
    formula: ruleExprSchema,
  }),
]);
const form = z.strictObject({
  id: ruleId,
  label,
  groups: z.array(z.strictObject({ id: ruleId, label, description: description.optional() })).max(16),
  fields: z.array(field).min(1).max(characterLimits.fields),
});
const effect = z.discriminatedUnion('type', [
  z.strictObject({ type: z.enum(['resource', 'set']), fieldId: ruleId, value: ruleExprSchema }),
  z.strictObject({ type: z.enum(['addState', 'removeState']), stateId: ruleId }),
  z.strictObject({ type: z.literal('message'), text: clean(256, 1) }),
]);
const action = z.strictObject({
  id: ruleId,
  formId: ruleId,
  label,
  description,
  audience,
  automation: z.enum(['calculate', 'confirm', 'auto']),
  difficulty: int,
  targetFieldId: ruleId.optional(),
  available: ruleExprSchema.optional(),
  costs: z.array(z.strictObject({ fieldId: ruleId, amount: z.number().int().min(1).max(ruleLimits.numeric) })).max(8),
  check: ruleExprSchema,
  outcomes: z
    .array(
      z.strictObject({
        id: ruleId,
        label,
        when: ruleExprSchema.optional(),
        effects: z.array(effect).max(ruleLimits.effects),
      }),
    )
    .min(1)
    .max(8),
});
export const rulesetDefinitionSchema = z.strictObject({
  packageId: characterPackageIdentitySchema.shape.packageId,
  version: characterPackageIdentitySchema.shape.version,
  formatVersion: z.literal(2),
  semanticsVersion: z.literal(2),
  name: label,
  description,
  author: label,
  language: clean(16, 2),
  origin: clean(256, 1),
  license: clean(256, 1),
  forms: z.array(form).min(1).max(characterLimits.forms),
  actions: z.array(action).max(ruleLimits.actions),
  itemPolicy: itemPolicySchema.optional(),
  states: z
    .array(
      z.strictObject({
        id: ruleId,
        label,
        description,
        icon: z.enum(['star', 'shield', 'drop', 'flame', 'leaf']),
        read: audience,
      }),
    )
    .max(ruleLimits.states),
});
export type RulesetDefinition = z.infer<typeof rulesetDefinitionSchema>;
export type RuleForm = z.infer<typeof form>;
export type RuleField = z.infer<typeof field>;
export type RuleAction = z.infer<typeof action>;
export type RuleEffect = z.infer<typeof effect>;
export type RuleDiagnostic = { code: string; path: (string | number)[]; message: string };
export type RuleResult<T> = { ok: true; value: T } | { ok: false; diagnostics: RuleDiagnostic[] };
