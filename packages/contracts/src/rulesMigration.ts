import { z } from 'zod';
import { characterPackagePinSchema } from '@nri/contracts/characters';
import { characterIdSchema } from '@nri/contracts/character-persistence';

const digest = z.string().regex(/^[0-9a-f]{64}$/);
export const rulesMigrationBlockerSchema = z.enum([
  'PENDING_ADMISSIONS', 'UNRESOLVED_ACTIONS', 'INCOMPATIBLE_SHEET', 'INCOMPATIBLE_ITEM',
]);
const changeSchema = z.enum(['CHAMPION', 'ATTACK_CARDS', 'UNARMED_STRIKE', 'ADVANCEMENT_DRAFT', 'ABILITY_INCREASE', 'LEVEL_FIVE']);
export const rulesMigrationPlanSchema = z.strictObject({
  current: characterPackagePinSchema,
  target: characterPackagePinSchema,
  lockRevision: z.int().positive(),
  fingerprint: digest,
  changes: z.array(changeSchema),
  stages: z.array(characterPackagePinSchema).optional(),
  characters: z.array(z.strictObject({
    id: characterIdSchema, name: z.string().max(80), revision: z.int().positive(), level: z.int().min(1).max(20).nullable(),
    archived: z.boolean(), activeEffects: z.int().nonnegative(),
  })),
  items: z.int().nonnegative(),
  blockers: z.array(z.strictObject({
    code: rulesMigrationBlockerSchema, count: z.int().positive(),
  })),
});
export const rulesMigrationPreviewSchema = z.strictObject({ plan: rulesMigrationPlanSchema.nullable(), targets: z.array(characterPackagePinSchema).optional() });
export const rulesMigrationQuerySchema = z.strictObject({ targetVersion: z.enum(['0.5.0', '0.6.0']).optional() });
export const applyRulesMigrationSchema = z.strictObject({
  target: characterPackagePinSchema, fingerprint: digest, confirmed: z.literal(true),
});
export const rulesMigrationReceiptSchema = z.strictObject({
  id: characterIdSchema,
  plan: rulesMigrationPlanSchema,
  revision: z.int().positive(),
  appliedAt: z.iso.datetime(),
});
export type RulesMigrationPlan = z.infer<typeof rulesMigrationPlanSchema>;
export type RulesMigrationReceipt = z.infer<typeof rulesMigrationReceiptSchema>;
