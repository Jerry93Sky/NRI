import { z } from 'zod';
import { dndAbilitySchema, dndEditionSchema, type DndEdition } from '@nri/contracts/dnd';

export const dndFighterSecondLevel = {
  '2014': { experience: 300, hitDie: 10, fixedHitPoints: 6, additionalMagicAction: true, tacticalMind: false },
  '2024': { experience: 300, hitDie: 10, fixedHitPoints: 6, additionalMagicAction: false, tacticalMind: true },
} as const satisfies Record<DndEdition, {
  experience: number; hitDie: number; fixedHitPoints: number; additionalMagicAction: boolean; tacticalMind: boolean;
}>;

export const dndFighterThirdLevel = {
  '2014': { experience: 900, remarkableAthlete: false },
  '2024': { experience: 900, remarkableAthlete: true },
} as const satisfies Record<DndEdition, { experience: number; remarkableAthlete: boolean }>;

const subclass = z.literal('champion');
const revision = z.int().positive().max(2147483647);
const experience = z.int().min(0).max(10000000);
const hitPointsMethod = z.enum(['fixed', 'roll']);
const method = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('milestone') }),
  z.strictObject({ type: z.literal('experience'), total: experience }),
]);
export const dndAbilityIncreaseSchema = z.array(z.strictObject({ ability: dndAbilitySchema, points: z.int().min(1).max(2) }))
  .min(1).max(2).refine(items => new Set(items.map(item => item.ability)).size === items.length &&
    items.reduce((total, item) => total + item.points, 0) === 2);
export const dndAdvancementChoicesSchema = z.strictObject({ method, hitPointsMethod,
  subclass: subclass.optional(), abilityIncrease: dndAbilityIncreaseSchema.optional() });
const advance = dndAdvancementChoicesSchema.extend({
  command: z.literal('advance'),
  expectedRevision: revision,
  expectedDraftRevision: revision.optional(),
});
const revert = z.strictObject({ command: z.literal('revert'), expectedRevision: revision });
export const dndAdvancementCommandSchema = z.discriminatedUnion('command', [advance, revert]);
export type DndAdvancementCommand = z.infer<typeof dndAdvancementCommandSchema>;

const advanceRecord = z.strictObject({
  command: z.literal('advance'), method, hitPointsMethod,
  die: z.int().min(1).max(10), hitPointsAdded: z.int().min(0).max(200),
  level: z.int().min(2).max(5).optional(),
  subclass: subclass.optional(),
  abilityIncrease: z.array(z.strictObject({ ability: dndAbilitySchema, before: z.int().min(1).max(20), after: z.int().min(1).max(20) })).max(2).optional(),
}).refine(record => (record.level === 3) === (record.subclass === 'champion'));
export const dndAdvancementRecordSchema = z.discriminatedUnion('command', [
  advanceRecord, z.strictObject({ command: z.literal('revert'), level: z.int().min(1).max(4).optional() }),
]);
export type DndAdvancementRecord = z.infer<typeof dndAdvancementRecordSchema>;

export const dndAdvancementViewSchema = z.strictObject({
  edition: dndEditionSchema, revision,
  level: z.int().min(1).max(5),
  maximumLevel: z.union([z.literal(3), z.literal(5)]).optional(),
  subclass: subclass.optional(),
  actionSurge: z.union([z.literal(0), z.literal(1)]),
  history: z.array(z.strictObject({ revision, createdAt: z.iso.datetime(), record: dndAdvancementRecordSchema })).max(25),
});
export type DndAdvancementView = z.infer<typeof dndAdvancementViewSchema>;

export const dndAdvancementDraftUpdateSchema = z.strictObject({
  expectedRevision: revision, expectedDraftRevision: revision.nullable(), choices: dndAdvancementChoicesSchema,
});
export const dndAdvancementDraftViewSchema = z.strictObject({
  draft: z.strictObject({
    revision, characterRevision: revision, choices: dndAdvancementChoicesSchema,
    preview: z.strictObject({
      from: z.int().min(1).max(4), to: z.int().min(2).max(5),
      hitPointsBefore: z.int().positive(), hitPointsAfter: z.tuple([z.int().positive(), z.int().positive()]).nullable(),
      proficiencyBefore: z.int().positive(), proficiencyAfter: z.int().positive(),
      secondWindBefore: z.int().nonnegative(), secondWindAfter: z.int().nonnegative(),
      issue: z.enum(['SUBCLASS_REQUIRED', 'ABILITY_INCREASE_REQUIRED', 'ABILITY_LIMIT', 'INSUFFICIENT_EXPERIENCE',
        'INVALID_ACTION_INPUT', 'REVISION_CONFLICT']).nullable(),
    }),
  }).nullable(),
});
export type DndAdvancementChoices = z.infer<typeof dndAdvancementChoicesSchema>;
export type DndAdvancementDraftUpdate = z.infer<typeof dndAdvancementDraftUpdateSchema>;
export type DndAdvancementDraftView = z.infer<typeof dndAdvancementDraftViewSchema>;
