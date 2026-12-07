import { z } from 'zod';
import {
  dndAbilitySchema, dndEditionSchema, dndExecutionVersion, dndFighterSubclassVersion, dndLevelOnePackageVersions, dndLevelOneVersion, hasExpandedDndRules, hasDndFighterProgression,
  dndScoreAllocationSchema, dndSkillSchema, type DndAbility, type DndEdition,
} from '@nri/contracts/dnd';
import {
  dndLevelOneBackgrounds, dndLevelOneClasses, dndLevelOneEquipmentOptions, dndLevelOneFeatureOptions, dndLevelOneMagic,
  dndLevelOneOptions, dndLevelOneOrigins,
} from '#dnd-level-one-options';
import type { RuleValues } from '#rule-format';

export { dndCantripAttacks, dndLevelOneEquipmentOptions, dndLevelOneFeatureOptions, dndLevelOneMagic, dndLevelOneOptions } from '#dnd-level-one-options';
export { dndExpandedLevelOneVersion, dndLevelOneVersion } from '@nri/contracts/dnd';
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
  edition: dndEditionSchema, packageVersion: z.enum(dndLevelOnePackageVersions).optional(), originId, backgroundId, abilityAllocation,
  abilityIncreases: z.partialRecord(dndAbilitySchema, z.int().min(0).max(2)).optional(),
};

const profileSchema = z.strictObject({
  classId, originId, backgroundId, abilityMethod: z.enum(['standard-array', 'point-buy', 'manual', 'rolled']),
  cantrips: selections, racialCantrip: identifier.optional(),
  spellbook: selections, preparedSpells: selections, languages: selections,
  equipment: identifier.optional(), classFeature: identifier.optional(),
});
export type DndLevelOneProfile = z.infer<typeof profileSchema>;

function issue(field: string, message: string): never {
  throw new z.ZodError([{ code: 'custom', path: [field], message }]);
}

const scoreSelectionSchema = z.strictObject(scoreShape);
export function dndLevelOneScores(input: z.input<typeof scoreSelectionSchema>) {
  const { edition, packageVersion, originId, backgroundId, abilityAllocation, abilityIncreases = {} } = scoreSelectionSchema.parse(input);
  const catalog = dndLevelOneOptions(edition, packageVersion);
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
  equipment: identifier.optional(),
  classFeature: identifier.optional(),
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

const originTongues: Partial<Record<typeof dndLevelOneOrigins[number], string>> = {
  'high-elf': 'elvish', dwarf: 'dwarvish', halfling: 'halfling', tiefling: 'infernal', dragonborn: 'draconic',
};
export function dndLevelOneLanguages(edition: DndEdition, classId: typeof dndLevelOneClasses[number] | undefined,
  originId: typeof dndLevelOneOrigins[number] | undefined, packageVersion: string) {
  const expanded = hasExpandedDndRules(packageVersion);
  const native = edition === '2014' && originId ? originTongues[originId] : undefined;
  const permanent = ['common', ...(native ? [native] : []), ...(expanded && edition === '2014' && classId === 'sorcerer' && native !== 'draconic' ? ['draconic'] : [])];
  const count = edition === '2014' ? expanded && originId !== 'human' ? 2 : 3 : classId === 'rogue' ? 3 : 2;
  const choices = dndLevelOneOptions(edition, packageVersion).languages.filter(language => !permanent.includes(language.id));
  const secret = [...(classId === 'rogue' ? ['thieves-cant'] : []), ...(expanded && classId === 'druid' ? ['druidic'] : [])];
  return { permanent, choices, count, secret };
}

export function resolveDndLevelOne(raw: unknown) {
  const input = creationInputSchema.parse(raw);
  const { edition, packageVersion = dndLevelOneVersion, originId, backgroundId, classId, abilityAllocation, abilityIncreases } = input;
  const expanded = hasExpandedDndRules(packageVersion);
  const scores = dndLevelOneScores({ edition, packageVersion, originId, backgroundId, abilityAllocation, abilityIncreases });
  const catalog = dndLevelOneOptions(edition, packageVersion);
  const selectedClass = catalog.classes.find(option => option.id === classId);
  if (!selectedClass) issue('classId', 'Select a class available in this package.');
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

  const features = dndLevelOneFeatureOptions(edition, classId, packageVersion);
  checkSelections('classFeature', input.classFeature ? [input.classFeature] : [], features.map(option => option.id), features.length ? 1 : 0);
  const startingEquipment = dndLevelOneEquipmentOptions(edition, classId, packageVersion)
    .find(option => option.id === (input.equipment ?? 'kit'));
  if (!startingEquipment || (!expanded && input.equipment)) issue('equipment', 'Select a starting equipment option in this package.');

  const cantrips = input.cantrips ?? [];
  const spellbook = input.spellbook ?? [];
  const preparedSpells = input.preparedSpells ?? [];
  const magic = dndLevelOneMagic(edition, classId, packageVersion, scores, input.classFeature);
  checkSelections('cantrips', cantrips, magic.cantrips.map(spell => spell.id), magic.cantripCount);
  checkSelections('spellbook', spellbook, magic.spells.map(spell => spell.id), magic.bookCount);
  const preparationList = magic.bookCount ? spellbook : magic.spells.map(spell => spell.id).filter(id => !magic.alwaysPrepared.includes(id));
  checkSelections('preparedSpells', preparedSpells, preparationList, magic.preparedCount);
  checkSelections('speciesCantrip', input.speciesCantrip ? [input.speciesCantrip] : [],
    origin.cantripChoices.map(spell => spell.id), origin.cantripChoices.length ? 1 : 0);

  const language = dndLevelOneLanguages(edition, classId, originId, packageVersion);
  const languageIds = language.choices.map(choice => choice.id);
  const selectedLanguages = input.languages ?? languageIds.slice(0, language.count);
  checkSelections('languages', selectedLanguages, languageIds, language.count);
  const profile: DndLevelOneProfile = {
    classId, originId, backgroundId, abilityMethod: abilityAllocation.method, cantrips, spellbook, preparedSpells: [...preparedSpells, ...magic.alwaysPrepared],
    languages: [...language.permanent, ...selectedLanguages, ...language.secret],
    ...(input.speciesCantrip && { racialCantrip: input.speciesCantrip }),
    ...(edition === '2024' && originId === 'high-elf' && { racialCantrip: 'prestidigitation' }),
    ...(origin.grantedCantrip && { racialCantrip: origin.grantedCantrip }),
    ...(expanded && { equipment: startingEquipment.id }),
    ...(input.classFeature && { classFeature: input.classFeature }),
  };
  const draconic = expanded && classId === 'sorcerer' && edition === '2014';
  const hpBonus = (edition === '2024' && originId === 'human' ? 2 : origin.healthBonus ?? 0) + (draconic ? 1 : 0);
  const constitution = Math.floor((scores.constitution - 10) / 2);
  const secondWind = classId === 'fighter' ? edition === '2024' ? 2 : 1 : 0;
  const values: RuleValues = {
    ...scores, level: 1, 'creation-profile': JSON.stringify(profile), biography: input.biography ?? '',
    'hit-die': selectedClass.hitDie, 'health-bonus': hpBonus, 'hit-points': Math.max(1, selectedClass.hitDie + constitution + hpBonus),
    'temporary-hit-points': 0, 'hit-dice': 1, 'death-successes': 0, 'death-failures': 0,
    'armour-base': startingEquipment.armour,
    'armour-bonus': startingEquipment.shield ? 2 : 0,
    'initiative-rank': edition === '2024' && backgroundId === 'criminal' ? 1 : 0,
    speed: origin.speed, gold: startingEquipment.gold + background.gold,
    'spell-slots': magic.slots, 'spell-slots-max': magic.slots,
    'spell-ability': selectedClass.spellcasting === 'intelligence' ? 1 : selectedClass.spellcasting === 'charisma' ? 2 : selectedClass.spellcasting === 'wisdom' ? 3 : 0,
    'second-wind': secondWind, 'second-wind-max': secondWind, 'lay-on-hands': classId === 'paladin' ? 5 : 0,
    'lay-on-hands-max': classId === 'paladin' ? 5 : 0,
  };
  if (expanded) {
    const rage = classId === 'barbarian' ? 2 : 0;
    const inspiration = classId === 'bard' ? Math.max(1, Math.floor((scores.charisma - 10) / 2)) : 0;
    const arcane = classId === 'wizard' ? 1 : 0;
    const mark = classId === 'ranger' && edition === '2024' ? 2 : 0;
    const innate = classId === 'sorcerer' && edition === '2024' ? 2 : 0;
    Object.assign(values, {
      'armour-grade': startingEquipment.armour === 16 ? 3 : startingEquipment.armour >= 13 ? 2 : startingEquipment.armour > 10 ? 1 : 0,
      'shield-equipped': startingEquipment.shield ? 1 : 0,
      'unarmoured-defence': classId === 'barbarian' ? 1 : classId === 'monk' ? 2 : draconic ? 3 : 0,
      'martial-arts-die': classId === 'monk' ? edition === '2014' ? 4 : 6 : 0,
      'pact-slots': magic.pactSlots, 'pact-slots-max': magic.pactSlots,
      rage, 'rage-max': rage, 'bardic-inspiration': inspiration, 'bardic-inspiration-max': inspiration,
      'arcane-recovery': arcane, 'arcane-recovery-max': arcane, 'hunters-mark': mark, 'hunters-mark-max': mark,
      'innate-sorcery': innate, 'innate-sorcery-max': innate, 'innate-sorcery-active': 0,
      'fiend-patron': classId === 'warlock' && edition === '2014' ? 1 : 0,
      'armour-of-shadows': input.classFeature === 'armor-of-shadows' ? 1 : 0,
      'mage-armour': 0, 'thaumaturge': input.classFeature === 'thaumaturge' ? 1 : 0,
      'magician': input.classFeature === 'magician' ? 1 : 0,
      'damage-traits': JSON.stringify({ resistances: originId === 'dwarf' ? ['poison'] :
        originId === 'tiefling' || originId === 'dragonborn' ? ['fire'] : [], immunities: [], vulnerabilities: [] }),
    });
  }
  if (hasDndFighterProgression(packageVersion)) {
    values['fighter-level-two-hit-die'] = 0;
    values['action-surge'] = 0;
    values['health-bonus-per-level'] = originId === 'dwarf' ? 1 : edition === '2024' && originId === 'human' ? 2 : 0;
  }
  if (packageVersion === dndFighterSubclassVersion || packageVersion === dndExecutionVersion) {
    values['fighter-level-three-hit-die'] = 0;
    values['fighter-champion'] = 0;
  }
  if (packageVersion === dndExecutionVersion) {
    values['level-four-hit-die'] = 0;
    values['level-five-hit-die'] = 0;
  }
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
