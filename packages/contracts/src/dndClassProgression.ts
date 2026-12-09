import { z } from 'zod';
import { dndEditionSchema, dndExpandedLevelOneVersion, dndScoresSchema, type DndAbility, type DndEdition } from '@nri/contracts/dnd';
import { dndLevelOneClasses, dndLevelOneOptions } from '#dnd-level-one-options';
import { dndClassSchedules } from '#dnd-class-schedules';

export const dndClassIdSchema = z.enum(dndLevelOneClasses);
export type DndClassId = z.infer<typeof dndClassIdSchema>;
export const dndClassProgressionVersion = 1;
export const dndExperience = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000,
  85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000] as const;

const slots = [
  '200000000', '300000000', '420000000', '430000000', '432000000',
  '433000000', '433100000', '433200000', '433310000', '433320000',
  '433321000', '433321000', '433321100', '433321100', '433321110',
  '433321110', '433321111', '433331111', '433332111', '433332211',
] as const;

const subclassLevel2014 = {
  barbarian: 3, bard: 3, cleric: 1, druid: 2, fighter: 3, monk: 3, paladin: 3, ranger: 3, rogue: 3,
  sorcerer: 1, warlock: 1, wizard: 2,
} satisfies Record<DndClassId, number>;

const subclass = {
  barbarian: 'Berserker', bard: 'Lore', cleric: 'Life', druid: 'Land', fighter: 'Champion', monk: 'Open Hand',
  paladin: 'Devotion', ranger: 'Hunter', rogue: 'Thief', sorcerer: 'Draconic', warlock: 'Fiend', wizard: 'Evocation',
} satisfies Record<DndClassId, string>;

const prerequisites: Record<DndClassId, readonly (readonly DndAbility[])[]> = {
  barbarian: [['strength']], bard: [['charisma']], cleric: [['wisdom']], druid: [['wisdom']],
  fighter: [['strength'], ['dexterity']], monk: [['dexterity', 'wisdom']], paladin: [['strength', 'charisma']],
  ranger: [['dexterity', 'wisdom']], rogue: [['dexterity']], sorcerer: [['charisma']], warlock: [['charisma']], wizard: [['intelligence']],
};

function ordinarySlots(casterLevel: number): number[] {
  return Array.from(slots[casterLevel - 1] ?? '000000000', Number);
}

function fixedHitDie(die: number) {
  return Math.floor(die / 2) + 1;
}

export function dndClassProgression(edition: DndEdition, classId: DndClassId, classLevel: number) {
  if (!Number.isInteger(classLevel) || classLevel < 1 || classLevel > 20) return null;
  const entry = dndLevelOneOptions(edition, dndExpandedLevelOneVersion).classes.find(item => item.id === classId)!;
  const schedule = dndClassSchedules[edition][classId];
  const features: readonly string[] = schedule.features[classLevel - 1]!;
  const counters: Record<string, number | null> = {};
  for (const [id, values] of Object.entries(schedule.counters)) counters[id] = values[classLevel - 1]!;
  if (classId === 'paladin') counters.layOnHands = 5 * classLevel;
  if (classId === 'fighter') counters.actionSurge = classLevel < 2 ? 0 : classLevel < 17 ? 1 : 2;
  const casterLevel = schedule.casting === 'full' ? classLevel
    : schedule.casting === 'half' && !(edition === '2014' && classLevel === 1) ? Math.ceil(classLevel / 2) : 0;
  const subclassId = edition === '2024' && classId === 'wizard' ? 'Evoker' : subclass[classId];
  return {
    classId, classLevel, classLabel: entry.label, edition,
    source: edition === '2014' ? '5.1' : '5.2.1',
    hitDie: entry.hitDie, fixedHitDie: fixedHitDie(entry.hitDie), savingThrows: entry.savingThrows,
    skillCount: entry.skillCount, skillChoices: entry.skillChoices, startingProficiencies: entry.proficiency,
    multiclassPrerequisites: prerequisites[classId],
    spellcasting: schedule.casting, castingAbility: schedule.casting === 'half'
      ? classId === 'ranger' ? 'wisdom' : 'charisma' : entry.spellcasting,
    experience: dndExperience[classLevel - 1]!, proficiency: 2 + Math.floor((classLevel - 1) / 4),
    features, counters, slots: ordinarySlots(casterLevel),
    pact: { count: counters.pactSlots ?? 0, level: counters.pactSlotLevel ?? 0 },
    decisions: {
      subclass: classLevel === (edition === '2014' ? subclassLevel2014[classId] : 3) ? [subclassId] : [],
      improvement: features.includes('Ability Score Improvement'), epicBoon: features.includes('Epic Boon'),
    },
  };
}

export const dndAdvancementPlanInputSchema = z.strictObject({
  edition: dndEditionSchema,
  levelsTaken: z.array(dndClassIdSchema).max(19),
  proposedClass: dndClassIdSchema,
  abilities: dndScoresSchema,
});

export function planDndAdvancement(input: unknown) {
  const { edition, levelsTaken, proposedClass, abilities } = dndAdvancementPlanInputSchema.parse(input);
  const classes = new Map<DndClassId, number>();
  for (const id of levelsTaken) classes.set(id, (classes.get(id) ?? 0) + 1);
  const joining = classes.size > 0 && !classes.has(proposedClass);
  const missingPrerequisites = joining ? [...classes.keys(), proposedClass].filter(id =>
    !prerequisites[id].some(requirements => requirements.every(ability => abilities[ability] >= 13))) : [];
  const classLevel = (classes.get(proposedClass) ?? 0) + 1;
  classes.set(proposedClass, classLevel);
  const totalLevel = levelsTaken.length + 1;
  const progression = dndClassProgression(edition, proposedClass, classLevel)!;
  const constitution = Math.floor((abilities.constitution - 10) / 2);
  const diceByClass = [...classes].map(([id, count]) => ({ classId: id, count, die: dndClassProgression(edition, id, count)!.hitDie }));
  const casting = [...classes].map(([id, count]) => dndClassProgression(edition, id, count)!);
  const spellcasters = casting.filter(stage => stage.slots.some(Boolean));
  const casterLevels = spellcasters.reduce((sum, stage) => sum + (stage.spellcasting === 'full'
    ? stage.classLevel : edition === '2014' ? Math.floor(stage.classLevel / 2) : Math.ceil(stage.classLevel / 2)), 0);
  const combinedSlots = spellcasters.length === 1 ? spellcasters[0]!.slots : ordinarySlots(casterLevels);
  return {
    progression, totalLevel, orderedLevels: [...levelsTaken, proposedClass], diceByClass, missingPrerequisites,
    experience: dndExperience[totalLevel - 1]!, proficiency: 2 + Math.floor((totalLevel - 1) / 4),
    fixedHitPoints: Math.max(1, (totalLevel === 1 ? progression.hitDie : progression.fixedHitDie) + constitution),
    combinedSlots, pact: casting.find(stage => stage.spellcasting === 'pact')?.pact ?? { count: 0, level: 0 },
  };
}
