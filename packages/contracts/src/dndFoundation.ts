import { z } from 'zod';
import { ruleId, type RuleExpr, type RulesetDefinition } from '#rule-format';

export const dndEditionSchema = z.enum(['2014', '2024']);
export type DndEdition = z.infer<typeof dndEditionSchema>;

export const dndFoundations = {
  '2014': {
    packageId: 'everdoor.dnd-2014',
    version: '0.1.0',
    revision: '5.1',
    source: 'https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf',
    label: 'D&D 2014 · Foundation',
  },
  '2024': {
    packageId: 'everdoor.dnd-2024',
    version: '0.1.0',
    revision: '5.2.1',
    source: 'https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf',
    label: 'D&D 2024 · Foundation',
  },
} as const;
export const dndLevelOneVersion = '0.2.0';
export const dndExpandedLevelOneVersion = '0.3.0';
export const dndFighterProgressionVersion = '0.4.0';
export const dndFighterSubclassVersion = '0.5.0';
export const dndExecutionVersion = '0.6.0';
export const dndLevelOnePackageVersions = [dndLevelOneVersion, dndExpandedLevelOneVersion, dndFighterProgressionVersion, dndFighterSubclassVersion, dndExecutionVersion] as const;
export type DndLevelOnePackageVersion = typeof dndLevelOnePackageVersions[number];

export function isDndLevelOnePackageVersion(version: string): version is DndLevelOnePackageVersion {
  return version === dndLevelOneVersion || hasExpandedDndRules(version);
}

export function hasExpandedDndRules(version: string | undefined) {
  return version === dndExpandedLevelOneVersion || hasDndFighterProgression(version);
}

export function hasDndFighterProgression(version: string | undefined) {
  return version === dndFighterProgressionVersion || version === dndFighterSubclassVersion || version === dndExecutionVersion;
}

export const dndDamageTypeSchema = z.enum(['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic',
  'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder']);
export const dndDamageTraitsSchema = z.strictObject({
  resistances: z.array(dndDamageTypeSchema).max(13), immunities: z.array(dndDamageTypeSchema).max(13),
  vulnerabilities: z.array(dndDamageTypeSchema).max(13),
});
export const dndDamageComponentsSchema = z.array(z.strictObject({ type: dndDamageTypeSchema, amount: z.int().min(1).max(400) }))
  .min(1).max(8).refine(components => components.reduce((total, component) => total + component.amount, 0) <= 400);
export type DndDamageTraits = z.infer<typeof dndDamageTraitsSchema>;
export type DndDamageComponents = z.infer<typeof dndDamageComponentsSchema>;

export const dndAbilitySchema = z.enum([
  'strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma',
]);
export type DndAbility = z.infer<typeof dndAbilitySchema>;
export const dndAbilities = {
  strength: 'Strength',
  dexterity: 'Dexterity',
  constitution: 'Constitution',
  intelligence: 'Intelligence',
  wisdom: 'Wisdom',
  charisma: 'Charisma',
} as const satisfies Record<DndAbility, string>;
export const dndSkills = {
  acrobatics: { label: 'Acrobatics', ability: 'dexterity' },
  'animal-handling': { label: 'Animal Handling', ability: 'wisdom' },
  arcana: { label: 'Arcana', ability: 'intelligence' },
  athletics: { label: 'Athletics', ability: 'strength' },
  deception: { label: 'Deception', ability: 'charisma' },
  history: { label: 'History', ability: 'intelligence' },
  insight: { label: 'Insight', ability: 'wisdom' },
  intimidation: { label: 'Intimidation', ability: 'charisma' },
  investigation: { label: 'Investigation', ability: 'intelligence' },
  medicine: { label: 'Medicine', ability: 'wisdom' },
  nature: { label: 'Nature', ability: 'intelligence' },
  perception: { label: 'Perception', ability: 'wisdom' },
  performance: { label: 'Performance', ability: 'charisma' },
  persuasion: { label: 'Persuasion', ability: 'charisma' },
  religion: { label: 'Religion', ability: 'intelligence' },
  'sleight-of-hand': { label: 'Sleight of Hand', ability: 'dexterity' },
  stealth: { label: 'Stealth', ability: 'dexterity' },
  survival: { label: 'Survival', ability: 'wisdom' },
} as const satisfies Record<string, { label: string; ability: DndAbility }>;
type DndSkill = keyof typeof dndSkills;
export const dndSkillSchema = z.enum(Object.keys(dndSkills) as DndSkill[]);
const dndLevel = z.int().min(1).max(20);
export const dndScoresSchema = z.record(dndAbilitySchema, z.int().min(1).max(30));
export const dndProficiencyRanks = ['untrained', 'proficient', 'expertise'] as const;
const dndProficiency = z.enum(dndProficiencyRanks);
const dndSavingThrowProficiency = dndProficiency.exclude(['expertise']);
const boundedCount = z.int().min(0).max(10_000);
const feet = z.int().min(0).max(10_000);
const reference = z.strictObject({
  id: ruleId,
  source: z.enum(['srd', 'homebrew', 'manual']),
});
const classLevel = z.strictObject({
  class: reference,
  subclass: reference.optional(),
  level: dndLevel,
});
const diceUse = z.strictObject({
  sides: z.literal([6, 8, 10, 12]),
  available: z.int().min(0).max(20),
  maximum: dndLevel,
}).refine((pool) => pool.available <= pool.maximum, { path: ['available'] });
const quantity = z.strictObject({ definition: reference, quantity: z.int().min(1).max(10_000) });
const health = z.strictObject({
  current: boundedCount,
  maximum: boundedCount,
  temporary: boundedCount,
}).refine((pool) => pool.current <= pool.maximum, { path: ['current'] });

// R3/R4 adapter input. These values refer to one ruleset and one character snapshot.
// Derived modifiers, passive scores and totals are intentionally absent.
const profileBase = {
  classes: z.array(classLevel).min(1).max(20),
  abilityScores: dndScoresSchema,
  skillProficiencies: z.partialRecord(dndSkillSchema, dndProficiency),
  savingThrowProficiencies: z.partialRecord(dndAbilitySchema, dndSavingThrowProficiency),
  armourClass: boundedCount,
  health,
  hitDice: z.array(diceUse).max(4),
  speed: z.partialRecord(z.enum(['walk', 'climb', 'swim', 'fly', 'burrow']), feet),
  size: z.enum(['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan']),
  conditions: z.array(reference).max(32),
  resources: z.array(z.strictObject({ definition: reference, remaining: boundedCount, maximum: boundedCount })
    .refine((pool) => pool.remaining <= pool.maximum, { path: ['remaining'] })).max(32),
  items: z.array(quantity).max(200),
  actions: z.array(reference).max(100),
  spells: z.array(z.strictObject({ definition: reference, prepared: z.boolean() })).max(200),
};
export const dndCharacterSnapshotSchema = z.discriminatedUnion('edition', [
  z.strictObject({
    edition: z.literal('2014'), ...profileBase,
    origin: z.strictObject({ race: reference, subrace: reference.optional(), background: reference }),
  }),
  z.strictObject({
    edition: z.literal('2024'), ...profileBase,
    origin: z.strictObject({ species: reference, background: reference, originFeat: reference.optional() }),
  }),
]).superRefine(({ classes }, ctx) => {
  if (classes.reduce((total, entry) => total + entry.level, 0) > 20) {
    ctx.addIssue({ code: 'custom', path: ['classes'], message: 'Total character level exceeds 20.' });
  }
  if (new Set(classes.map(({ class: entry }) => `${entry.source}:${entry.id}`)).size !== classes.length) {
    ctx.addIssue({ code: 'custom', path: ['classes'], message: 'Duplicate class.' });
  }
});

export const dndD20ContextSchema = z.strictObject({
  advantage: z.boolean(),
  disadvantage: z.boolean(),
});
export type DndD20Context = z.infer<typeof dndD20ContextSchema>;
function dndD20Mode({ advantage, disadvantage }: DndD20Context) {
  if (advantage === disadvantage) return 'normal' as const;
  return advantage ? 'highest' as const : 'lowest' as const;
}
export function dndD20Expression(circumstances: DndD20Context): RuleExpr {
  const mode = dndD20Mode(circumstances);
  return mode === 'normal' ? { op: 'dice', count: 1, sides: 20 } :
    { op: 'dice', count: 2, sides: 20, keep: mode, keepCount: 1 };
}
export function dndEditionForPackage({ packageId, version }: Pick<RulesetDefinition, 'packageId' | 'version'>) {
  return dndEditionSchema.options.find((edition) => {
    const foundation = dndFoundations[edition];
    return foundation.packageId === packageId && (foundation.version === version || isDndLevelOnePackageVersion(version));
  });
}

export const dndStandardArray = [15, 14, 13, 12, 10, 8] as const;
const pointCosts = [0, 1, 2, 3, 4, 5, 7, 9] as const;
export const dndScoreAllocationSchema = z.discriminatedUnion('method', [
  z.strictObject({
    method: z.literal('standard-array'),
    scores: dndScoresSchema.refine((scores) => {
      const ranked = Object.values(scores).sort((a, b) => b - a);
      return dndStandardArray.every((expected, index) => ranked[index] === expected);
    }, 'Use each standard-array score exactly once.'),
  }),
  z.strictObject({
    method: z.literal('point-buy'),
    scores: z.record(dndAbilitySchema, z.int().min(8).max(15)).refine((scores) =>
      Object.values(scores).reduce((total, score) => total + pointCosts[score - 8]!, 0) <= 27,
    'Ability-score cost exceeds 27 points.'),
  }),
]);

export const dndVisionCapabilitySchema = z.discriminatedUnion('sense', [
  z.strictObject({ sense: z.literal('normal') }),
  z.strictObject({ sense: z.enum(['darkvision', 'blindsight', 'truesight', 'tremorsense']), rangeFt: feet.min(1) }),
  z.strictObject({ sense: z.literal('defined'), rangeFt: feet.min(1), definition: reference }),
]);
export const dndVisionProfileSchema = z.strictObject({
  edition: dndEditionSchema,
  capabilities: z.array(dndVisionCapabilitySchema).max(12),
  blinded: z.boolean(),
});
export const dndVisionEnvironmentSchema = z.strictObject({
  light: z.enum(['bright', 'dim', 'darkness', 'magical-darkness']),
  obscurement: z.enum(['none', 'light', 'heavy']),
});

// This result belongs to one authorized viewer. The scene server controls each
// projection independently before delivery. A detected entity need not be visible.
export const dndPerceptionResultSchema = z.strictObject({
  mapPixels: z.enum(['current', 'explored', 'hidden']),
  creature: z.enum(['visible', 'detected', 'undetected']),
  object: z.enum(['visible', 'hidden']),
  targeting: z.enum(['allowed', 'disallowed', 'requires-ruling']),
});
