import { z } from 'zod';

export const characterLimits = Object.freeze({
  forms: 8,
  fields: 64,
  slots: 16,
  operands: 8,
  evaluationBudget: 256,
  integer: 1_000_000,
  text: 512,
});

const id = z.string().max(48).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
export const characterFieldIdSchema = id;
const label = z.string().min(1).max(80);
const integer = z.number().int().min(-characterLimits.integer).max(characterLimits.integer)
  .transform((value) => value === 0 ? 0 : value);

export const characterPackageIdentitySchema = z.strictObject({
  packageId: z.string().max(97).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
  version: z.string().max(32).regex(/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/),
  formatVersion: z.literal(1),
  semanticsVersion: z.literal(1),
});

const pinDigest = {
  digest: z.string().regex(/^[0-9a-f]{64}$/),
};
export const characterPackagePinSchema = z.discriminatedUnion('formatVersion', [
  characterPackageIdentitySchema.extend(pinDigest),
  characterPackageIdentitySchema.extend({ formatVersion: z.literal(2), semanticsVersion: z.literal(2), ...pinDigest }),
]);

const policy = z.enum(['manager', 'owner', 'readonly']);
const range = { min: integer, max: integer };
const fieldBase = { id, label, edit: policy };
const operand = z.union([z.strictObject({ fieldId: id }), z.strictObject({ literal: integer })]);
const formula = z.strictObject({
  op: z.enum(['sum', 'min', 'max', 'subtract']),
  args: z.array(operand).min(2).max(characterLimits.operands),
}).refine(({ op, args }) => op !== 'subtract' || args.length === 2, { path: ['args'] });

const attribute = z.strictObject({ ...fieldBase, kind: z.literal('attribute'), ...range });
const skill = z.strictObject({ ...fieldBase, kind: z.literal('skill'), ...range });
const resource = z.strictObject({ ...fieldBase, kind: z.literal('resource'), ...range });
const customInteger = z.strictObject({ ...fieldBase, kind: z.literal('custom'), valueType: z.literal('integer'), ...range });
const customBoolean = z.strictObject({ ...fieldBase, kind: z.literal('custom'), valueType: z.literal('boolean') });
const customText = z.strictObject({
  ...fieldBase, kind: z.literal('custom'), valueType: z.literal('text'),
  maxLength: z.number().int().min(1).max(characterLimits.text),
});
const customChoice = z.strictObject({
  ...fieldBase, kind: z.literal('custom'), valueType: z.literal('choice'),
  options: z.array(z.strictObject({ id, label })).min(1).max(16),
});
const derived = z.strictObject({ id, label, kind: z.literal('derived'), edit: z.literal('readonly'), ...range, formula });
const customFields = [customInteger, customBoolean, customText, customChoice] as const;

export const characterFieldSchema = z.discriminatedUnion('kind', [
  attribute, skill, resource, z.discriminatedUnion('valueType', customFields), derived,
]);

const sheetMetadata = {
  groupId: id.optional(), description: z.string().max(512).optional(),
  display: z.enum(['both', 'compact', 'expanded']).optional(),
};
const editable = { editable: z.boolean(), ...sheetMetadata };
const characterSheetFieldSchema = z.discriminatedUnion('kind', [
  attribute.extend(editable), skill.extend(editable), resource.extend(editable),
  z.discriminatedUnion('valueType', [
    customInteger.extend(editable), customBoolean.extend(editable), customText.extend({ ...editable, multiline: z.boolean().optional() }), customChoice.extend(editable),
  ]),
  derived.omit({ formula: true }).extend({ editable: z.literal(false), ...sheetMetadata }),
]);

export const characterFormSchema = z.strictObject({
  id,
  label,
  fields: z.array(characterFieldSchema).min(1).max(characterLimits.fields),
  equipmentSlots: z.array(z.strictObject({ id, label })).max(characterLimits.slots),
});
export const characterSheetFormSchema = characterFormSchema.extend({
  fields: z.array(characterSheetFieldSchema).max(characterLimits.fields),
  groups: z.array(z.strictObject({ id, label, description: z.string().max(512).optional() })).max(16).optional(),
});

export const characterPackageSchema = characterPackageIdentitySchema.extend({
  forms: z.array(characterFormSchema).min(1).max(characterLimits.forms),
});

export const characterStateSchema = z.strictObject({
  formId: id,
  values: z.record(id, z.union([integer, z.boolean(), z.string().max(characterLimits.text)])),
}).refine(({ values }) => Object.keys(values).length <= characterLimits.fields, { path: ['values'] });

export const characterDiagnosticSchema = z.strictObject({
  code: z.enum(['INVALID_SHAPE', 'DUPLICATE_ID', 'INVALID_RANGE', 'UNKNOWN_REFERENCE', 'INVALID_REFERENCE_TYPE',
    'CYCLE', 'BUDGET_EXCEEDED', 'DIGEST_MISMATCH', 'VERSION_COLLISION', 'MISSING_VALUE', 'UNKNOWN_FIELD',
    'INVALID_VALUE', 'DERIVED_OUT_OF_RANGE']),
  path: z.array(z.union([z.string(), z.number().int().nonnegative()])),
  cycle: z.array(id).optional(),
});

export type CharacterField = z.infer<typeof characterFieldSchema>;
export type CharacterSheetField = z.infer<typeof characterSheetFieldSchema>;
export type CharacterForm = z.infer<typeof characterFormSchema>;
export type CharacterPackage = z.infer<typeof characterPackageSchema>;
export type CharacterPackagePin = z.infer<typeof characterPackagePinSchema>;
export type CharacterState = z.infer<typeof characterStateSchema>;
export type CharacterDiagnostic = z.infer<typeof characterDiagnosticSchema>;
