import { describe, expect, it } from 'vitest';
import { dndLevelOneCreationSchema, dndLevelOneVersion, readDndLevelOneProfile, resolveDndLevelOne } from '@nri/contracts/dnd-level-one';
import type { DndEdition } from '@nri/contracts/dnd';
import { compileRuleset, defaultRuleValues, evaluateRuleFields, executeRuleAction, replayRuleAction, type RuleValues } from '@nri/contracts/rules';
import { dndLevelOneActionInput, isDndD20Action, withDndD20, withDndWeapon, type DndWeaponId } from './dnd.js';
import { officialVersions } from './packages.js';

const scores = { strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10 };
const abilityAllocation = { method: 'standard-array', scores };
function fighter(edition: DndEdition) {
  return edition === '2014'
    ? { edition, classId: 'fighter', originId: 'human', backgroundId: 'acolyte', abilityAllocation, classSkills: ['athletics', 'history'] }
    : { edition, classId: 'fighter', originId: 'human', backgroundId: 'soldier', abilityAllocation,
      classSkills: ['history', 'perception'], speciesSkill: 'arcana', abilityIncreases: { strength: 2, constitution: 1 } };
}
function fixture(edition: DndEdition) {
  const { definition, pin } = officialVersions.find(({ pin }) => pin.packageId === 'everdoor.dnd-' + edition &&
    pin.version === dndLevelOneVersion)!;
  const { formId, values } = resolveDndLevelOne(fighter(edition));
  const defaults = defaultRuleValues(definition.forms[0]!);
  return { definition, pin, formId, values: { ...defaults, ...values } };
}
function run(edition: DndEdition, actionId: string, values: RuleValues, draws: number[] = [], difficulty?: number, weaponId?: DndWeaponId) {
  const { definition, formId } = fixture(edition);
  const contextual = withDndWeapon(definition, actionId, weaponId);
  const input = { actionId, formId, states: [], values, ...(difficulty !== undefined && { difficulty }) };
  const queue = [...draws];
  const result = executeRuleAction(contextual, input, () => queue.shift()!);
  if (!result.ok) throw Error(JSON.stringify(result.diagnostics));
  expect(queue).toHaveLength(0);
  expect(replayRuleAction(contextual, input, result.value.rolls)).toEqual(result);
  return result.value;
}

describe.each(['2014', '2024'] as const)('D&D %s level one', edition => {
  const { definition, formId, values, pin } = fixture(edition);
  it('creates an independent published version and keeps the original package', () => {
    expect(compileRuleset(definition)).toMatchObject({ ok: true });
    const history = officialVersions.find(entry => entry.pin.packageId === pin.packageId && entry.pin.version === '0.1.0');
    expect(history?.pin.digest).toBeDefined();
    expect(history?.pin.digest).not.toEqual(pin.digest);
  });

  it('resolves an armoured fighter and evaluates derived sheet values', () => {
    // Both have Constitution modifier +2. The 2024 human has Tough (+2 HP).
    expect(values).toMatchObject({
      strength: edition === '2014' ? 16 : 17, 'hit-points': edition === '2014' ? 12 : 14,
      'constitution-save-rank': 1, 'athletics-rank': 1, 'second-wind': edition === '2014' ? 1 : 2,
    });
    expect(evaluateRuleFields(definition, formId, values)).toMatchObject({ ok: true, value: {
      'hit-points-max': edition === '2014' ? 12 : 14, 'armour-class': 17,
      initiative: edition === '2014' ? 2 : 1, 'proficiency-bonus': 2,
    } });
    expect(evaluateRuleFields(definition, formId, { ...values, 'armour-bonus': 2 })).toMatchObject({
      ok: true, value: { 'armour-class': 19 },
    });
  });

  it('distinguishes attack criticals from ordinary checks, keeping damage Dice independent', () => {
    expect(run(edition, 'weapon-attack-strength', values, [6], 12)).toMatchObject({ outcomeId: 'miss', score: 11 });
    expect(run(edition, 'weapon-attack-strength', values, [7], 12)).toMatchObject({ outcomeId: 'hit', score: 12 });
    expect(run(edition, 'weapon-attack-strength', values, [20], 50)).toMatchObject({ outcomeId: 'critical', score: 25 });
    expect(run(edition, 'weapon-attack-strength', values, [1], 0)).toMatchObject({ outcomeId: 'miss', score: 6 });
    expect(run(edition, 'strength-check', values, [20])).toMatchObject({ outcomeId: 'rolled', score: 23 });
    expect(run(edition, 'weapon-critical-strength', values, [1, 2, 4, 6], undefined, 'greatsword').score).toBe(16);
    expect(run(edition, 'weapon-damage-strength', values, [8], undefined, 'longsword').score).toBe(11);
    const actionId = 'weapon-attack-strength';
    const f = withDndD20(definition, actionId, { advantage: true, disadvantage: false });
    const draws = [5, 20];
    expect(executeRuleAction(f, { actionId, formId, states: [], values, difficulty: 20 }, () => draws.shift()!)).
      toMatchObject({ ok: true, value: { outcomeId: 'critical', score: 25 } });
    expect(isDndD20Action(definition, definition.actions.find(action => action.id === 'second-wind')!)).toBe(false);
  });

  it('recovers the right resources on the two rests', () => {
    const hurt = { ...values, 'hit-points': 1, 'second-wind': 0 };
    const short = run(edition, 'spend-hit-die-d10', hurt, [3]);
    expect(short.values).toMatchObject({ 'hit-points': 6, 'hit-dice': 0, 'second-wind': 1 });
    const long = run(edition, 'long-rest', { ...short.values, 'temporary-hit-points': 2 });
    expect(long.values).toMatchObject({
      'hit-points': edition === '2014' ? 12 : 14,
      'temporary-hit-points': 0, 'hit-dice': 1, 'second-wind': edition === '2014' ? 1 : 2,
    });
    const wind = run(edition, 'second-wind', { ...values, 'hit-points': 1 }, [4]);
    expect(wind.values).toMatchObject({ 'hit-points': 6, 'second-wind': edition === '2014' ? 0 : 1 });
  });

  it('absorbs damage using temporary HP, stabilizes and recovers on a natural 20', () => {
    const hurt = { ...values, 'hit-points': 4, 'temporary-hit-points': 3 };
    const damage = run(edition, 'adjust-health', hurt, [], -5);
    expect(damage.values).toMatchObject({ 'hit-points': 2, 'temporary-hit-points': 0 });
    const fallen = run(edition, 'adjust-health', damage.values, [], -3);
    expect(fallen.values).toMatchObject({ 'hit-points': 0, 'death-failures': 0 });
    const failure = run(edition, 'death-save', fallen.values, [1]);
    expect(failure.values['death-failures']).toBe(2);
    const stable = run(edition, 'death-save', { ...failure.values, 'death-successes': 2 }, [10]);
    expect(stable.values['death-successes']).toBe(3);
    const recovery = run(edition, 'death-save', failure.values, [20]);
    expect(recovery.values).toMatchObject({ 'hit-points': 1, 'death-successes': 0, 'death-failures': 0 });
    const damaged = run(edition, 'adjust-health', stable.values, [], -1);
    expect(damaged.values).toMatchObject({ 'hit-points': 0, 'death-successes': 0, 'death-failures': 3 });
  });
});

it('derives Rogue Expertise and Alert from legal character choices', () => {
  const { definition, formId } = fixture('2024');
  const { values } = resolveDndLevelOne({ ...fighter('2024'), classId: 'rogue', backgroundId: 'criminal',
    classSkills: ['athletics', 'insight', 'investigation', 'perception'], expertise: ['stealth', 'perception'],
    abilityIncreases: { dexterity: 2, constitution: 1 } });
  expect(values).toMatchObject({ 'stealth-rank': 2, 'perception-rank': 2, 'sleight-of-hand-rank': 1 });
  expect(evaluateRuleFields(definition, formId, values)).toMatchObject({ ok: true, value: { initiative: 4, 'passive-perception': 15 } });
  expect(run('2024', 'stealth-check', values, [9]).score).toBe(15);
});

it('validates Wizard preparation limits and spends only an existing spell slot', () => {
  const book = ['burning-hands', 'charm-person', 'detect-magic', 'feather-fall', 'mage-armor', 'magic-missile'];
  for (const edition of ['2014', '2024'] as const) {
    const count = edition === '2014' ? 3 : 4;
    const raw = { ...fighter(edition), classId: 'wizard', classSkills: ['arcana', 'history'],
      ...(edition === '2024' && { speciesSkill: 'insight' }),
      abilityAllocation: { ...abilityAllocation, scores: { ...scores, strength: 8, constitution: 15, intelligence: 14 } },
      cantrips: ['fire-bolt', 'mage-hand', 'light'], spellbook: book, preparedSpells: book.slice(0, count) };
    expect(dndLevelOneCreationSchema.safeParse({ ...raw, preparedSpells: book }).success).toBe(false);
    const { values } = resolveDndLevelOne(raw);
    expect(readDndLevelOneProfile(values)?.preparedSpells).toEqual(book.slice(0, count));
    const { definition } = fixture(edition);
    expect(dndLevelOneActionInput(definition, 'spell-attack', values).spells?.map(spell => spell.id)).toEqual(['fire-bolt']);
    expect(dndLevelOneActionInput(definition, 'cast-level-one-slot', values).spells?.map(spell => spell.id)).toEqual(book.slice(0, count));
    expect(run(edition, 'cast-level-one-slot', values).values['spell-slots']).toBe(1);
  }
});

it('only grants Paladin spellcasting at character level one in the newer edition', () => {
  const options = ['bless', 'cure-wounds'];
  for (const edition of ['2014', '2024'] as const) {
    const raw = { ...fighter(edition), classId: 'paladin', classSkills: ['medicine', 'persuasion'] };
    const hasSpells = edition === '2024';
    expect(dndLevelOneCreationSchema.safeParse({ ...raw, preparedSpells: options }).success).toBe(hasSpells);
    const { values } = resolveDndLevelOne({ ...raw, ...(hasSpells && { preparedSpells: options }) });
    expect(values).toMatchObject({ 'lay-on-hands': 5, 'spell-slots': hasSpells ? 2 : 0 });
  }
});

it('rejects invalid edition choices, duplicate proficiency and unsupported adjustments', () => {
  const raw = fighter('2024');
  for (const patch of [
    { backgroundId: 'acolyte' }, { classSkills: ['athletics', 'history'] },
    { abilityIncreases: { intelligence: 2, wisdom: 1 } }, { speciesSkill: 'athletics' },
    { speciesSkill: null }, { classSkills: ['history', 'history'] },
  ]) expect(dndLevelOneCreationSchema.safeParse({ ...raw, ...patch }).success).toBe(false);
});
