import { describe, expect, it } from 'vitest';
import { dndClassProgression, planDndAdvancement, type DndClassId } from '@nri/contracts/dnd-class-progression';

// Read separately from the SRD advancement and class tables. Expectations do not call production planners.
const xp = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000,
  165000, 195000, 225000, 265000, 305000, 355000];
const proficiency = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6];
const standardSlots = [
  [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2],
  [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
const halfSlots = [
  [], [2], [3], [3], [4, 2], [4, 2], [4, 3], [4, 3], [4, 3, 2], [4, 3, 2],
  [4, 3, 3], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 2],
  [4, 3, 3, 3, 1], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2],
];
const pactCount = [1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4];
const pactLevel = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5];
const classes = [
  ['barbarian', 12, 3, 'none'], ['bard', 8, 3, 'full'], ['cleric', 8, 1, 'full'], ['druid', 8, 2, 'full'],
  ['fighter', 10, 3, 'none'], ['monk', 8, 3, 'none'], ['paladin', 10, 3, 'half'], ['ranger', 10, 3, 'half'],
  ['rogue', 8, 3, 'none'], ['sorcerer', 6, 1, 'full'], ['warlock', 8, 1, 'pact'], ['wizard', 6, 2, 'full'],
] as const satisfies readonly (readonly [DndClassId, number, number, string])[];

describe.each(['2014', '2024'] as const)('D&D %s structural progression', edition => {
  for (const [id, hitDie, subclassLevel, spellcasting] of classes) {
    it.each(proficiency.map((_, index) => index + 1))(`${id} level %i`, level => {
      const row = dndClassProgression(edition, id, level)!;
      const i = level - 1;
      const expectedSlots = spellcasting === 'full' ? standardSlots[i]!
        : spellcasting === 'half' ? edition === '2024' && level === 1 ? [2] : halfSlots[i]! : [];
      const improvement = [4, 8, 12, 16].includes(level) ||
        (edition === '2014' && level === 19) || (id === 'fighter' && [6, 14].includes(level)) ||
        (id === 'rogue' && level === 10);
      expect(row).toMatchObject({
        edition, classId: id, classLevel: level, hitDie, spellcasting, experience: xp[i],
        proficiency: proficiency[i], decisions: { improvement, epicBoon: edition === '2024' && level === 19 },
      });
      expect(row.slots.filter(Boolean)).toEqual(expectedSlots);
      expect(row.decisions.subclass).toHaveLength(Number(level === (edition === '2014' ? subclassLevel : 3)));
      expect(row.pact).toEqual(id === 'warlock' ? { count: pactCount[i], level: pactLevel[i] } : { count: 0, level: 0 });
    });
  }
});

describe('multiclass plan', () => {
  const abilities = { strength: 16, dexterity: 14, constitution: 12, intelligence: 14, wisdom: 14, charisma: 14 };
  it('uses the total level for experience and proficiency and retains the class order', () => {
    const plan = planDndAdvancement({
      edition: '2024', levelsTaken: ['ranger', 'ranger', 'ranger', 'sorcerer', 'sorcerer', 'sorcerer'],
      proposedClass: 'ranger', abilities,
    });
    expect(plan).toMatchObject({ totalLevel: 7, proficiency: 3, experience: 23000, fixedHitPoints: 7,
      orderedLevels: ['ranger', 'ranger', 'ranger', 'sorcerer', 'sorcerer', 'sorcerer', 'ranger'],
      diceByClass: [{ classId: 'ranger', count: 4, die: 10 }, { classId: 'sorcerer', count: 3, die: 6 }],
      combinedSlots: [4, 3, 2, 0, 0, 0, 0, 0, 0] });
  });
  it('distinguishes both halves of spellcasting and keeps Pact Magic separate', () => {
    const input = { levelsTaken: ['paladin', 'paladin', 'wizard', 'warlock', 'warlock'],
      proposedClass: 'paladin', abilities };
    expect(planDndAdvancement({ ...input, edition: '2014' })).toMatchObject({
      combinedSlots: [3, 0, 0, 0, 0, 0, 0, 0, 0], pact: { count: 2, level: 1 },
    });
    expect(planDndAdvancement({ ...input, edition: '2024' })).toMatchObject({
      combinedSlots: [4, 2, 0, 0, 0, 0, 0, 0, 0], pact: { count: 2, level: 1 },
    });
  });
  it('reports the current and new class when both fail entry checks', () => {
    expect(planDndAdvancement({ edition: '2024', levelsTaken: ['paladin'], proposedClass: 'wizard',
      abilities: { ...abilities, charisma: 12, intelligence: 12 } })).toMatchObject({ missingPrerequisites: ['paladin', 'wizard'] });
    expect(dndClassProgression('2014', 'fighter', 0)).toBeNull();
    expect(dndClassProgression('2024', 'fighter', 21)).toBeNull();
    expect(() => planDndAdvancement({ edition: '2024', levelsTaken: Array(20).fill('fighter'),
      proposedClass: 'fighter', abilities })).toThrow();
  });
  it('tracks independently checked class-resource milestones', () => {
    expect(dndClassProgression('2014', 'barbarian', 20)?.counters).toMatchObject({ rages: null, rageDamage: 4 });
    expect(dndClassProgression('2024', 'barbarian', 20)?.counters).toMatchObject({ rages: 6, rageDamage: 4 });
    expect(dndClassProgression('2024', 'fighter', 17)?.counters).toMatchObject({ actionSurge: 2, secondWind: 4 });
    expect(dndClassProgression('2014', 'monk', 11)?.counters).toMatchObject({ ki: 11, martialArtsDie: 8 });
    expect(dndClassProgression('2024', 'monk', 11)?.counters).toMatchObject({ focus: 11, martialArtsDie: 10 });
  });
});
