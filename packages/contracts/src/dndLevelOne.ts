import { z } from 'zod';
import {
  dndAbilitySchema, dndEditionSchema, dndScoreAllocationSchema, dndSkillSchema, type DndAbility,
} from '@nri/contracts/dnd';
import {
  dndLevelOneBackgrounds, dndLevelOneClasses, dndLevelOneOptions, dndLevelOneOrigins,
} from '#dnd-level-one-options';
import type { RuleValues } from '#rule-format';

export { dndLevelOneOptions } from '#dnd-level-one-options';
export { dndLevelOneVersion } from '@nri/contracts/dnd';
export const dndLevelOneForm = 'foundation-character';
const classId = z.enum(dndLevelOneClasses);
const originId = z.enum(dndLevelOneOrigins);
const backgroundId = z.enum(dndLevelOneBackgrounds);
const abilityAllocation = z.union([
  dndScoreAllocationSchema,
  z.strictObject({ method: z.literal('manual'), scores: z.record(dndAbilitySchema, z.int().min(1).max(20)) }),
  z.strictObject({ method: z.literal('rolled'), scores: z.record(dndAbilitySchema, z.int().min(3).max(18)) }),
]);
const identifier = z.string().regex(/^[a-z][a-z-]{0,40}$/);
const selections = z.array(identifier).max(10);
const scoreShape = {
  edition: dndEditionSchema, originId, backgroundId, abilityAllocation,
  abilityIncreases: z.partialRecord(dndAbilitySchema, z.int().min(0).max(2)).optional(),
};

const profileSchema = z.strictObject({
  classId, originId, backgroundId, abilityMethod: z.enum(['standard-array', 'point-buy', 'manual', 'rolled']),
  cantrips: selections, racialCantrip: identifier.optional(),
  spellbook: selections, preparedSpells: selections, languages: selections,
});
export type DndLevelOneProfile = z.infer<typeof profileSchema>;

function issue(field: string, message: string): never {
  throw new z.ZodError([{ code: 'custom', path: [field], message }]);
}

const scoreSelectionSchema = z.strictObject(scoreShape);
export function dndLevelOneScores(input: z.input<typeof scoreSelectionSchema>) {
  const { edition, originId, backgroundId, abilityAllocation, abilityIncreases = {} } = scoreSelectionSchema.parse(input);
  const catalog = dndLevelOneOptions(edition);
  const origin = catalog.origins.find(option => option.id === originId);
  const background = catalog.backgrounds.find(option => option.id === backgroundId);
  if (!origin) issue('originId', 'Select a supported origin in this edition.');
  if (!background) issue('backgroundId', 'Select a supported background in this edition.');
  const increases: Partial<Record<DndAbility, number>> = edition === '2014' ? origin.increases : abilityIncreases;
  const raised = Object.entries(abilityIncreases).filter(([, value]) => value > 0);
  if (edition === '2014' && raised.length) issue('abilityIncreases', 'The 2014 origin sets fixed increases.');
  if (edition === '2024' && (raised.reduce((total, [, value]) => total + value, 0) !== 3 ||
      raised.some(([ability]) => !background.abilities.includes(ability as DndAbility)))) {
    issue('abilityIncreases', 'Use +2 and +1 or three +1 increases on the listed background abilities.');
  }
  const scores = { ...abilityAllocation.scores };
  for (const ability of dndAbilitySchema.options) {
    scores[ability] += increases[ability] ?? 0;
    if (scores[ability] > 20) issue('abilityAllocation', 'The final ability score must not exceed 20.');
  }
  return scores;
}

const creationInputSchema = z.strictObject({
  ...scoreShape, classId,
  classSkills: z.array(dndSkillSchema).max(4),
  expertise: z.array(dndSkillSchema).max(2).optional(),
  speciesSkill: dndSkillSchema.optional(),
  speciesCantrip: identifier.optional(),
  cantrips: selections.optional(),
  spellbook: selections.optional(),
  preparedSpells: selections.optional(),
  languages: selections.optional(),
  biography: z.string().max(512).refine(value => !/[\u0000\uD800-\uDFFF]/u.test(value)).optional(),
});
export type DndLevelOneCreation = z.input<typeof creationInputSchema>;

function checkSelections<T extends string>(
  field: string, chosen: readonly T[], allowed: readonly T[], count: number,
) {
  if (chosen.length !== count || new Set(chosen).size !== count || chosen.some(id => !allowed.includes(id))) {
    issue(field, `Choose ${count} distinct supported options.`);
  }
}

export function resolveDndLevelOne(raw: unknown) {
  const input = creationInputSchema.parse(raw);
  const { edition, originId, backgroundId, classId, abilityAllocation, abilityIncreases } = input;
  const scores = dndLevelOneScores({ edition, originId, backgroundId, abilityAllocation, abilityIncreases });
  const catalog = dndLevelOneOptions(edition);
  const selectedClass = catalog.classes.find(option => option.id === classId)!;
  const origin = catalog.origins.find(option => option.id === originId)!;
  const background = catalog.backgrounds.find(option => option.id === backgroundId)!;
  const fixedSkills = [...background.skills, ...origin.grantedSkills];
  if (origin.skillChoices.length) {
    checkSelections('speciesSkill', input.speciesSkill ? [input.speciesSkill] : [],
      origin.skillChoices.filter(skill => !fixedSkills.includes(skill)), 1);
    fixedSkills.push(input.speciesSkill!);
  } else if (input.speciesSkill) issue('speciesSkill', 'This origin does not choose a skill.');
  checkSelections('classSkills', input.classSkills,
    selectedClass.skillChoices.filter(skill => !fixedSkills.includes(skill)), selectedClass.skillCount);
  const proficient = [...fixedSkills, ...input.classSkills];
  const expertise = input.expertise ?? [];
  checkSelections('expertise', expertise, proficient, classId === 'rogue' ? 2 : 0);

  const cantrips = input.cantrips ?? [];
  const spellbook = input.spellbook ?? [];
  const preparedSpells = input.preparedSpells ?? [];
  const intelligence = Math.floor((scores.intelligence - 10) / 2);
  const wizard = classId === 'wizard';
  const paladinMagic = classId === 'paladin' && edition === '2024';
  checkSelections('cantrips', cantrips, catalog.wizardCantrips.map(spell => spell.id), wizard ? 3 : 0);
  checkSelections('spellbook', spellbook, catalog.wizardSpells.map(spell => spell.id), wizard ? 6 : 0);
  checkSelections('preparedSpells', preparedSpells, paladinMagic ? catalog.paladinSpells.map(spell => spell.id) : spellbook,
    wizard ? edition === '2014' ? Math.min(6, Math.max(1, intelligence + 1)) : 4 : paladinMagic ? 2 : 0);
  checkSelections('speciesCantrip', input.speciesCantrip ? [input.speciesCantrip] : [],
    origin.cantripChoices.map(spell => spell.id), origin.cantripChoices.length ? 1 : 0);

  const languageCount = edition === '2014' ? 3 : classId === 'rogue' ? 3 : 2;
  const alwaysSpoken = edition === '2014' && originId === 'high-elf' ? ['common', 'elvish'] : ['common'];
  const languageChoices = catalog.languages.map(language => language.id).filter(language => !alwaysSpoken.includes(language));
  const selectedLanguages = input.languages ?? languageChoices.slice(0, languageCount);
  checkSelections('languages', selectedLanguages, languageChoices, languageCount);
  const profile: DndLevelOneProfile = {
    classId, originId, backgroundId, abilityMethod: abilityAllocation.method, cantrips, spellbook, preparedSpells,
    languages: [...alwaysSpoken, ...selectedLanguages, ...(classId === 'rogue' ? ['thieves-cant'] : [])],
    ...(input.speciesCantrip && { racialCantrip: input.speciesCantrip }),
    ...(edition === '2024' && originId === 'high-elf' && { racialCantrip: 'prestidigitation' }),
  };
  const hpBonus = edition === '2024' && originId === 'human' ? 2 : 0;
  const constitution = Math.floor((scores.constitution - 10) / 2);
  const secondWind = classId === 'fighter' ? edition === '2024' ? 2 : 1 : 0;
  const values: RuleValues = {
    ...scores, level: 1, 'creation-profile': JSON.stringify(profile), biography: input.biography ?? '',
    'hit-die': selectedClass.hitDie, 'health-bonus': hpBonus, 'hit-points': Math.max(1, selectedClass.hitDie + constitution + hpBonus),
    'temporary-hit-points': 0, 'hit-dice': 1, 'death-successes': 0, 'death-failures': 0,
    'armour-base': selectedClass.armour,
    'armour-bonus': selectedClass.shield ? 2 : 0,
    'initiative-rank': edition === '2024' && backgroundId === 'criminal' ? 1 : 0,
    speed: origin.speed, gold: selectedClass.gold + background.gold,
    'spell-slots': wizard || paladinMagic ? 2 : 0, 'spell-slots-max': wizard || paladinMagic ? 2 : 0,
    'spell-ability': selectedClass.spellcasting === 'intelligence' ? 1 : selectedClass.spellcasting === 'charisma' ? 2 : 0,
    'second-wind': secondWind, 'second-wind-max': secondWind, 'lay-on-hands': classId === 'paladin' ? 5 : 0,
    'lay-on-hands-max': classId === 'paladin' ? 5 : 0,
  };
  for (const ability of dndAbilitySchema.options) values[ability + '-save-rank'] = selectedClass.savingThrows.includes(ability) ? 1 : 0;
  for (const skill of dndSkillSchema.options) values[skill + '-rank'] = expertise.includes(skill) ? 2 : proficient.includes(skill) ? 1 : 0;
  return { formId: dndLevelOneForm, values };
}

export const dndLevelOneCreationSchema = creationInputSchema.superRefine((input, ctx) => {
  try {
    resolveDndLevelOne(input);
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error;
    for (const issue of error.issues) ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
  }
});

export function readDndLevelOneProfile(values: RuleValues): DndLevelOneProfile | null {
  const stored = values['creation-profile'];
  if (typeof stored !== 'string' || !stored || stored.length > 512) return null;
  try {
    const parsed = profileSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
