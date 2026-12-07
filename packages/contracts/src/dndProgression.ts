import { z } from 'zod';
import { dndEditionSchema, type DndEdition } from '@nri/contracts/dnd';

export const dndFighterSecondLevel = {
  '2014': { experience: 300, hitDie: 10, fixedHitPoints: 6, additionalMagicAction: true, tacticalMind: false },
  '2024': { experience: 300, hitDie: 10, fixedHitPoints: 6, additionalMagicAction: false, tacticalMind: true },
} as const satisfies Record<DndEdition, {
  experience: number; hitDie: number; fixedHitPoints: number; additionalMagicAction: boolean; tacticalMind: boolean;
}>;

const revision = z.int().positive().max(2147483647);
const experience = z.int().min(0).max(10000000);
const hitPointsMethod = z.enum(['fixed', 'roll']);
const method = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('milestone') }),
  z.strictObject({ type: z.literal('experience'), total: experience }),
]);
const advance = z.strictObject({
  command: z.literal('advance'),
  expectedRevision: revision,
  method,
  hitPointsMethod,
});
const revert = z.strictObject({ command: z.literal('revert'), expectedRevision: revision });
export const dndAdvancementCommandSchema = z.discriminatedUnion('command', [advance, revert]);
export type DndAdvancementCommand = z.infer<typeof dndAdvancementCommandSchema>;

const advanceRecord = z.strictObject({
  command: z.literal('advance'), method, hitPointsMethod,
  die: z.int().min(1).max(10), hitPointsAdded: z.int().min(0).max(200),
});
export const dndAdvancementRecordSchema = z.discriminatedUnion('command', [
  advanceRecord, z.strictObject({ command: z.literal('revert') }),
]);
export type DndAdvancementRecord = z.infer<typeof dndAdvancementRecordSchema>;

export const dndAdvancementViewSchema = z.strictObject({
  edition: dndEditionSchema, revision,
  level: z.union([z.literal(1), z.literal(2)]),
  actionSurge: z.union([z.literal(0), z.literal(1)]),
  history: z.array(z.strictObject({ revision, createdAt: z.iso.datetime(), record: dndAdvancementRecordSchema })).max(25),
});
export type DndAdvancementView = z.infer<typeof dndAdvancementViewSchema>;
