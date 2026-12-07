import { describe, expect, it } from 'vitest';
import { dndExpandedLevelOneVersion, dndLevelOneCreationSchema, readDndLevelOneProfile, resolveDndLevelOne } from '@nri/contracts/dnd-level-one';
import { dndFighterSubclassVersion, type DndEdition } from '@nri/contracts/dnd';
import { blankItem, validateItemPolicy } from '@nri/contracts/item-studio';
import { ruleCommandSchema } from '@nri/contracts/rule-http';
import { compileRuleset, evaluateRuleFields, executeRuleAction, replayRuleAction, type RuleValues } from '@nri/contracts/rules';
import { applyModifiers } from '../inventory/effective.js';
import { dndActionCircumstances, dndEquippedWeapon, dndLevelOneActionInput, dndWeaponUsesAbility, withDndD20, withDndWeapon } from './dnd.js';
import { resolveTypedDndDamage } from './dndDamage.js';
import { rollHitDamage } from './dndHitDamage.js';
import { officialVersions } from './packages.js';

const scores = { strength: 15, dexterity: 14, constitution: 13, intelligence: 12, wisdom: 10, charisma: 8 };
const allocation = { method: 'standard-array', scores };
type Reference = {
  classId: string; hitDie: number; hp: number; ac: number; saves: readonly [string, string]; skills: string[];
  skillScore: number; saveScore: number; slots?: number; cantrips?: string[]; spellbook?: string[];
  preparedSpells?: string[]; classFeature?: string; resource?: readonly [string, number];
};
const wizardBook = ['burning-hands', 'charm-person', 'detect-magic', 'feather-fall', 'mage-armor', 'magic-missile'];

// Values derived independently from the Classes and Equipment tables in SRD 5.1 pp. 8–48
// and SRD 5.2.1 pp. 28–80. Check and save totals use a fixed die roll of 11.
const references: Record<DndEdition, Reference[]> = {
  '2014': [
    { classId: 'barbarian', hitDie: 12, hp: 14, ac: 14, saves: ['strength', 'constitution'], skills: ['athletics', 'nature'], skillScore: 16, saveScore: 16, resource: ['rage', 2] },
    { classId: 'bard', hitDie: 8, hp: 10, ac: 13, saves: ['dexterity', 'charisma'], skills: ['acrobatics', 'deception', 'performance'], skillScore: 15, saveScore: 15, slots: 2,
      cantrips: ['light', 'mage-hand'], preparedSpells: ['charm-person', 'cure-wounds', 'detect-magic', 'healing-word'], resource: ['bardic-inspiration', 1] },
    { classId: 'cleric', hitDie: 8, hp: 10, ac: 18, saves: ['wisdom', 'charisma'], skills: ['medicine', 'history'], skillScore: 13, saveScore: 13, slots: 2,
      cantrips: ['guidance', 'sacred-flame', 'thaumaturgy'], preparedSpells: ['guiding-bolt'] },
    { classId: 'druid', hitDie: 8, hp: 10, ac: 15, saves: ['intelligence', 'wisdom'], skills: ['perception', 'nature'], skillScore: 13, saveScore: 14, slots: 2,
      cantrips: ['produce-flame', 'thorn-whip'], preparedSpells: ['entangle'] },
    { classId: 'fighter', hitDie: 10, hp: 12, ac: 17, saves: ['strength', 'constitution'], skills: ['athletics', 'history'], skillScore: 16, saveScore: 16, resource: ['second-wind', 1] },
    { classId: 'monk', hitDie: 8, hp: 10, ac: 12, saves: ['strength', 'dexterity'], skills: ['acrobatics', 'stealth'], skillScore: 15, saveScore: 16 },
    { classId: 'paladin', hitDie: 10, hp: 12, ac: 18, saves: ['wisdom', 'charisma'], skills: ['athletics', 'medicine'], skillScore: 16, saveScore: 13, resource: ['lay-on-hands', 5] },
    { classId: 'ranger', hitDie: 10, hp: 12, ac: 13, saves: ['strength', 'dexterity'], skills: ['stealth', 'perception', 'survival'], skillScore: 15, saveScore: 16 },
    { classId: 'rogue', hitDie: 8, hp: 10, ac: 13, saves: ['dexterity', 'intelligence'], skills: ['stealth', 'acrobatics', 'perception', 'deception'], skillScore: 17, saveScore: 15 },
    { classId: 'sorcerer', hitDie: 6, hp: 9, ac: 15, saves: ['constitution', 'charisma'], skills: ['persuasion', 'arcana'], skillScore: 12, saveScore: 15, slots: 2,
      cantrips: ['fire-bolt', 'mage-hand', 'light', 'ray-of-frost'], preparedSpells: ['burning-hands', 'magic-missile'] },
    { classId: 'warlock', hitDie: 8, hp: 10, ac: 13, saves: ['wisdom', 'charisma'], skills: ['arcana', 'deception'], skillScore: 14, saveScore: 13,
      cantrips: ['eldritch-blast', 'mage-hand'], preparedSpells: ['armor-of-agathys', 'burning-hands'], resource: ['pact-slots', 1] },
    { classId: 'wizard', hitDie: 6, hp: 8, ac: 12, saves: ['intelligence', 'wisdom'], skills: ['arcana', 'history'], skillScore: 14, saveScore: 14, slots: 2,
      cantrips: ['fire-bolt', 'mage-hand', 'light'], spellbook: wizardBook, preparedSpells: ['burning-hands', 'mage-armor'], resource: ['arcane-recovery', 1] },
  ],
  '2024': [
    { classId: 'barbarian', hitDie: 12, hp: 16, ac: 14, saves: ['strength', 'constitution'], skills: ['perception', 'nature'], skillScore: 13, saveScore: 16, resource: ['rage', 2] },
    { classId: 'bard', hitDie: 8, hp: 12, ac: 13, saves: ['dexterity', 'charisma'], skills: ['acrobatics', 'deception', 'performance'], skillScore: 15, saveScore: 15, slots: 2,
      cantrips: ['light', 'mage-hand'], preparedSpells: ['charm-person', 'cure-wounds', 'detect-magic', 'healing-word'], resource: ['bardic-inspiration', 1] },
    { classId: 'cleric', hitDie: 8, hp: 12, ac: 17, saves: ['wisdom', 'charisma'], skills: ['medicine', 'history'], skillScore: 13, saveScore: 13, slots: 2,
      classFeature: 'thaumaturge', cantrips: ['guidance', 'light', 'sacred-flame', 'thaumaturgy'], preparedSpells: ['bless', 'cure-wounds', 'guiding-bolt', 'sanctuary'] },
    { classId: 'druid', hitDie: 8, hp: 12, ac: 15, saves: ['intelligence', 'wisdom'], skills: ['perception', 'nature'], skillScore: 13, saveScore: 14, slots: 2,
      classFeature: 'magician', cantrips: ['guidance', 'produce-flame', 'thorn-whip'], preparedSpells: ['entangle', 'faerie-fire', 'fog-cloud', 'goodberry'] },
    { classId: 'fighter', hitDie: 10, hp: 14, ac: 17, saves: ['strength', 'constitution'], skills: ['history', 'perception'], skillScore: 14, saveScore: 16, resource: ['second-wind', 2] },
    { classId: 'monk', hitDie: 8, hp: 12, ac: 12, saves: ['strength', 'dexterity'], skills: ['acrobatics', 'stealth'], skillScore: 15, saveScore: 16 },
    { classId: 'paladin', hitDie: 10, hp: 14, ac: 18, saves: ['wisdom', 'charisma'], skills: ['medicine', 'religion'], skillScore: 13, saveScore: 13, slots: 2,
      preparedSpells: ['bless', 'cure-wounds'], resource: ['lay-on-hands', 5] },
    { classId: 'ranger', hitDie: 10, hp: 14, ac: 14, saves: ['strength', 'dexterity'], skills: ['stealth', 'perception', 'survival'], skillScore: 15, saveScore: 16, slots: 2,
      preparedSpells: ['cure-wounds', 'goodberry'], resource: ['hunters-mark', 2] },
    { classId: 'rogue', hitDie: 8, hp: 12, ac: 13, saves: ['dexterity', 'intelligence'], skills: ['stealth', 'acrobatics', 'perception', 'deception'], skillScore: 17, saveScore: 15 },
    { classId: 'sorcerer', hitDie: 6, hp: 10, ac: 12, saves: ['constitution', 'charisma'], skills: ['persuasion', 'arcana'], skillScore: 12, saveScore: 15, slots: 2,
      cantrips: ['fire-bolt', 'mage-hand', 'light', 'ray-of-frost'], preparedSpells: ['burning-hands', 'magic-missile'], resource: ['innate-sorcery', 2] },
    { classId: 'warlock', hitDie: 8, hp: 12, ac: 13, saves: ['wisdom', 'charisma'], skills: ['arcana', 'deception'], skillScore: 14, saveScore: 13,
      classFeature: 'armor-of-shadows', cantrips: ['eldritch-blast', 'mage-hand'], preparedSpells: ['armor-of-agathys', 'hex'], resource: ['pact-slots', 1] },
    { classId: 'wizard', hitDie: 6, hp: 10, ac: 12, saves: ['intelligence', 'wisdom'], skills: ['arcana', 'history'], skillScore: 14, saveScore: 14, slots: 2,
      cantrips: ['fire-bolt', 'mage-hand', 'light'], spellbook: wizardBook, preparedSpells: ['burning-hands', 'charm-person', 'detect-magic', 'mage-armor'], resource: ['arcane-recovery', 1] },
  ],
};

function prepare(edition: DndEdition, guide: Reference, extra: Record<string, unknown> = {}) {
  return {
    edition, packageVersion: dndExpandedLevelOneVersion, classId: guide.classId, originId: 'human',
    backgroundId: edition === '2014' ? 'acolyte' : 'soldier', abilityAllocation: allocation,
    classSkills: guide.skills, classFeature: guide.classFeature, cantrips: guide.cantrips, spellbook: guide.spellbook, preparedSpells: guide.preparedSpells,
    ...(edition === '2024' && { abilityIncreases: { strength: 2, constitution: 1 }, speciesSkill: 'sleight-of-hand' }),
    ...(guide.classId === 'rogue' && { expertise: ['stealth', 'perception'] }), ...extra,
  };
}

function fixture(edition: DndEdition, classId: string, extra?: Record<string, unknown>) {
  const { definition } = officialVersions.find(entry => entry.pin.packageId === 'everdoor.dnd-' + edition && entry.pin.version === dndExpandedLevelOneVersion)!;
  const guide = references[edition].find(reference => reference.classId === classId)!;
  const { formId, values } = resolveDndLevelOne(prepare(edition, guide, extra));
  return { definition, formId, values };
}

function action(example: ReturnType<typeof fixture>, actionId: string, values: RuleValues, draws: number[] = [], states: string[] = [], difficulty?: number) {
  const input = { actionId, formId: example.formId, values, states, difficulty };
  const available = [...draws];
  const result = executeRuleAction(example.definition, input, () => available.shift()!);
  if (!result.ok) throw Error(JSON.stringify(result.diagnostics));
  expect(available).toHaveLength(0);
  expect(replayRuleAction(example.definition, input, result.value.rolls)).toEqual(result);
  return result.value;
}

function expectUnavailable(example: ReturnType<typeof fixture>, actionId: string, values: RuleValues, states: string[] = []) {
  const result = executeRuleAction(example.definition, { actionId, formId: example.formId, values, states },
    () => { throw Error('Unavailable action must not roll'); });
  expect(result.ok).toBe(false);
}

describe.each(['2014', '2024'] as const)('Expanded D&D %s', edition => {
  it.each(references[edition])('matches the independent $classId sheet and action reference', guide => {
    const example = fixture(edition, guide.classId);
    const { definition, formId, values } = example;
    expect(dndLevelOneCreationSchema.safeParse(prepare(edition, guide)).success).toBe(true);
    expect(values).toMatchObject({ 'hit-die': guide.hitDie, 'hit-points': guide.hp, 'spell-slots': guide.slots ?? 0 });
    expect(evaluateRuleFields(definition, formId, values)).toMatchObject({ ok: true, value: {
      'hit-points-max': guide.hp, 'armour-class': guide.ac, 'proficiency-bonus': 2,
    } });
    expect(action(example, guide.skills[0]! + '-check', values, [11]).score).toBe(guide.skillScore);
    expect(action(example, guide.saves[0] + '-save', values, [11]).score).toBe(guide.saveScore);
    for (const ability of guide.saves) expect(values[ability + '-save-rank']).toBe(1);
    expect(Object.values(values).some(value => value === undefined)).toBe(false);
    if (guide.resource) expect(values[guide.resource[0]]).toBe(guide.resource[1]);
    const reset = { ...values, 'hit-points': 1, 'hit-dice': 0, 'spell-slots': 0,
      ...(guide.resource && { [guide.resource[0]]: 0 }) };
    expect(action(example, 'long-rest', reset).values).toMatchObject({ 'hit-points': guide.hp,
      'hit-dice': 1, 'spell-slots': guide.slots ?? 0, ...(guide.resource && { [guide.resource[0]]: guide.resource[1] }) });
  });

  it('compiles the published packages and keeps all published digests', () => {
    const pins = officialVersions.filter(entry => entry.pin.packageId === 'everdoor.dnd-' + edition);
    expect(pins.map(entry => entry.pin.version)).toEqual(['0.1.0', '0.2.0', '0.3.0', '0.4.0', '0.5.0', '0.6.0']);
    for (const entry of pins) expect(compileRuleset(entry.definition)).toMatchObject({ ok: true });
    expect(pins.map(entry => entry.pin.digest)).toEqual(edition === '2014' ? [
      '3b6ac25e1ea7caaa39de05698bb039ff2a39f414c205050c5a364caeb92530a7',
      '560801ad540b3ea968dc5036af90fe209e7f712f3496a9be5b24adb6269cf596',
      '60e3aa0429f97f40d4bb15fca469248120526c684e4e4928c8612bb9fdff45ed',
      'fc038d71dd3392f1b0ce8cb5b56bfd06e2c325c3e1c8e563df1a762a4ed6416d',
      'aa66116c7ab98c2915253deb8c2a1062ba72c28262ce951a9cd9b8df80ce6876',
      '4658d8d4bde5f87c1aaa948ad331d695b95f238a03079af4742ba3f694e09de4',
    ] : [
      'e9cee26e22829796cfcb878cba4c961d0d67e783980fcc5e85f0cad497b2ad8a',
      '4ce5b96e0b19394801bf9e3aa4de28969b791092c649e3b55adf6b26b7aa05ca',
      '027196afd2c7118a2206c46526e21ef8a1c4c3577c49b42b73a9077999511305',
      'be10c80269acbfcf5f491e1e04840ed80cc17924167fbf3684cf3e43ae7d86fc',
      '7c289a97a6fa46000ee9499561f9278b0326a3850afe255a29a53ba810566879',
      'c9ae72e2107e9139e899d1df6cf78069319461ce48ce3105d1ad4a9a7d5f740a',
    ]);
  });
});

describe.each(['2014', '2024'] as const)('D&D %s class play scenarios', edition => {
  it('Barbarian enters Rage, survives a typed hit, then ends Rage and rests', () => {
    const example = fixture(edition, 'barbarian');
    const raging = action(example, 'start-rage', example.values);
    expect(raging.values.rage).toBe(1);
    expect(raging.states).toContain('rage-active');
    expectUnavailable(example, 'start-rage', raging.values, raging.states);
    const damage = [{ type: 'slashing', amount: 7 }] as const;
    expect(resolveTypedDndDamage([...damage], raging.values, raging.states).total).toBe(3);
    const injured = action(example, 'adjust-health', raging.values, [], raging.states, -3);
    expect(injured.values['hit-points']).toBe(edition === '2014' ? 11 : 13);
    const ended = action(example, 'end-rage', injured.values, [], injured.states);
    expect(ended.states).not.toContain('rage-active');
    expect(resolveTypedDndDamage([...damage], ended.values, ended.states).total).toBe(7);
    const rested = action(example, 'short-rest', ended.values, [], ended.states);
    expect(rested.values.rage).toBe(edition === '2014' ? 1 : 2);
    expect(action(example, 'long-rest', rested.values, [], rested.states).values.rage).toBe(2);
  });

  it('Bard grants an inspiration die, runs out, and recovers after a long rest', () => {
    const example = fixture(edition, 'bard');
    const grant = action(example, 'grant-bardic-inspiration', example.values);
    expect(grant).toMatchObject({ score: 6, rolls: [], values: { 'bardic-inspiration': 0 } });
    expectUnavailable(example, 'grant-bardic-inspiration', grant.values);
    const rested = action(example, 'short-rest', grant.values);
    expect(rested.values['bardic-inspiration']).toBe(0);
    expect(action(example, 'long-rest', rested.values).values['bardic-inspiration']).toBe(1);
  });

  it('Cleric spends a Guiding Bolt slot and rolls only linked hit or critical damage', () => {
    const example = fixture(edition, 'cleric');
    const { definition, formId, values } = example;
    const { pin } = officialVersions.find(entry => entry.definition === definition)!;
    const spellId = 'guiding-bolt';
    const actionId = 'guiding-bolt-attack';
    expect(dndLevelOneActionInput(definition, actionId, values))
      .toMatchObject({ spells: [{ id: 'guiding-bolt' }] });
    const hit = action(example, actionId, values, [11], [], 13);
    expect(hit).toMatchObject({ score: 13, outcomeId: 'hit', values: { 'spell-slots': 1 } });
    const miss = action(example, actionId, hit.values, [1], [], 13);
    expect(miss).toMatchObject({ score: 3, outcomeId: 'miss', values: { 'spell-slots': 0 } });
    const critical = action(example, actionId, values, [20], [], 13);
    expect(critical.outcomeId).toBe('critical');
    const record = { formId, inputs: values, initialStates: [], pin, ownerAtExecution: null, audience: 'owner' as const,
      label: 'Guiding Bolt', summary: 'Guiding Bolt', spellId, difficulty: 13, policyRevision: 0, target: null };
    for (const [result, count] of [[hit, 4], [critical, 8]] as const) {
      const damage = rollHitDamage(definition, actionId, { ...record, result });
      expect(damage.rolls.map(roll => roll.sides)).toEqual(Array<number>(count).fill(6));
      expect(damage.components).toEqual([{ type: 'radiant', amount: damage.rolls.reduce((sum, roll) => sum + roll.value, 0) }]);
    }
    expect(() => rollHitDamage(definition, actionId, { ...record, result: miss })).toThrow();
    expectUnavailable(example, actionId, miss.values);
    expect(action(example, 'long-rest', miss.values).values['spell-slots']).toBe(2);
  });

  it('Druid spends an Entangle slot and attacks with a cantrip without spending another', () => {
    const example = fixture(edition, 'druid');
    expect(dndLevelOneActionInput(example.definition, 'cast-level-one-slot', example.values).spells?.map(spell => spell.id))
      .toContain('entangle');
    const cast = action(example, 'cast-level-one-slot', example.values);
    expect(cast.values['spell-slots']).toBe(1);
    expect(dndLevelOneActionInput(example.definition, 'spell-attack', cast.values).spells?.map(spell => spell.id))
      .toContain('thorn-whip');
    const cantrip = action(example, 'spell-attack', cast.values, [11], [], 13);
    expect(cantrip).toMatchObject({ score: 13, outcomeId: 'hit', values: { 'spell-slots': 1 } });
    expect(action(example, 'long-rest', cantrip.values).values['spell-slots']).toBe(2);
  });

  it('Fighter uses Second Wind and recovers one charge after a short rest', () => {
    const example = fixture(edition, 'fighter');
    const healed = action(example, 'second-wind', { ...example.values, 'hit-points': 4 }, [5]);
    expect(healed).toMatchObject({ score: 6, values: { 'hit-points': 10, 'second-wind': edition === '2014' ? 0 : 1 } });
    const spent = edition === '2014' ? healed : action(example, 'second-wind', healed.values, [5]);
    if (edition === '2024') expect(spent.values['hit-points']).toBe(14);
    expectUnavailable(example, 'second-wind', spent.values);
    const short = action(example, 'short-rest', spent.values);
    expect(short.values['second-wind']).toBe(1);
    expect(action(example, 'long-rest', short.values).values['second-wind']).toBe(edition === '2014' ? 1 : 2);
  });

  it('Monk hits with Martial Arts, rolls the edition die, and is restricted by a shield', () => {
    const example = fixture(edition, 'monk');
    const highest = edition === '2014' ? 4 : 6;
    expect(action(example, 'martial-arts-attack', example.values, [11], [], 15)).toMatchObject({ score: 15, outcomeId: 'hit' });
    expect(action(example, 'martial-arts-damage', example.values, [highest]).score).toBe(highest + 2);
    const shielded = { ...example.values, 'shield-equipped': 1 };
    expectUnavailable(example, 'martial-arts-attack', shielded);
    expectUnavailable(example, 'martial-arts-damage', shielded);
  });

  it('Paladin heals with Lay on Hands and follows the edition spell slot rules', () => {
    const example = fixture(edition, 'paladin');
    expectUnavailable(example, 'lay-on-hands', example.values);
    const treated = action(example, 'lay-on-hands', { ...example.values, 'hit-points': 4 });
    expect(treated.values).toMatchObject({ 'hit-points': 5, 'lay-on-hands': 4 });
    let values = treated.values;
    if (edition === '2024') {
      expect(dndLevelOneActionInput(example.definition, 'cast-level-one-slot', values).spells?.map(spell => spell.id))
        .toContain('bless');
      values = action(example, 'cast-level-one-slot', values).values;
      expect(values['spell-slots']).toBe(1);
    } else {
      expectUnavailable(example, 'cast-level-one-slot', values);
    }
    expect(action(example, 'long-rest', values).values)
      .toMatchObject({ 'lay-on-hands': 5, 'spell-slots': edition === '2014' ? 0 : 2 });
  });

  it('Ranger uses a longbow and resolves the edition-specific Favored Enemy resource', () => {
    const example = fixture(edition, 'ranger');
    const bow = dndEquippedWeapon(example.definition, example.values, ['dnd-weapon-longbow']);
    expect(bow?.id).toBe('longbow');
    expect(dndWeaponUsesAbility('weapon-attack-dexterity', bow!)).toBe(true);
    expect(dndWeaponUsesAbility('weapon-attack-strength', bow!)).toBe(false);
    expect(action(example, 'weapon-attack-dexterity', example.values, [11], [], 15)).toMatchObject({ score: 15, outcomeId: 'hit' });
    const damage = { ...example, definition: withDndWeapon(example.definition, 'weapon-damage-dexterity', bow!.id) };
    expect(action(damage, 'weapon-damage-dexterity', example.values, [6]).score).toBe(8);
    if (edition === '2014') {
      expectUnavailable(example, 'cast-level-one-slot', example.values);
      return;
    }
    const first = action(example, 'hunters-mark-free', example.values);
    expect(first.values).toMatchObject({ 'hunters-mark': 1, 'spell-slots': 2 });
    const second = action(example, 'hunters-mark-free', first.values);
    expect(second.values).toMatchObject({ 'hunters-mark': 0, 'spell-slots': 2 });
    expectUnavailable(example, 'hunters-mark-free', second.values);
    expect(action(example, 'short-rest', second.values).values['hunters-mark']).toBe(0);
    expect(action(example, 'long-rest', second.values).values['hunters-mark']).toBe(2);
  });

  it('Rogue applies Stealth Expertise and doubles only the rapier dice on a critical hit', () => {
    const example = fixture(edition, 'rogue');
    expect(action(example, 'stealth-check', example.values, [11]).score).toBe(17);
    const rapier = dndEquippedWeapon(example.definition, example.values, ['dnd-weapon-rapier']);
    expect(rapier?.id).toBe('rapier');
    expect(action(example, 'weapon-attack-dexterity', example.values, [20], [], 30)).toMatchObject({ score: 24, outcomeId: 'critical' });
    const damage = { ...example, definition: withDndWeapon(example.definition, 'weapon-critical-dexterity', rapier!.id) };
    expect(action(damage, 'weapon-critical-dexterity', example.values, [3, 7]).score).toBe(12);
  });

  it('Sorcerer uses the edition-specific Draconic Resilience or Innate Sorcery', () => {
    const example = fixture(edition, 'sorcerer');
    if (edition === '2014') {
      expect(evaluateRuleFields(example.definition, example.formId, example.values))
        .toMatchObject({ ok: true, value: { 'armour-class': 15, 'hit-points-max': 9 } });
      expect(dndLevelOneActionInput(example.definition, 'cast-level-one-slot', example.values).spells?.map(spell => spell.id))
        .toContain('magic-missile');
      const cast = action(example, 'cast-level-one-slot', example.values);
      expect(cast.values['spell-slots']).toBe(1);
      expect(action(example, 'long-rest', cast.values).values['spell-slots']).toBe(2);
      return;
    }
    const innate = action(example, 'start-innate-sorcery', example.values);
    expect(innate.values).toMatchObject({ 'innate-sorcery': 1, 'innate-sorcery-active': 1 });
    expectUnavailable(example, 'start-innate-sorcery', innate.values);
    const circumstances = dndActionCircumstances(example.definition, 'spell-attack', innate.values, innate.states);
    const advantaged = { ...example, definition: withDndD20(example.definition, 'spell-attack', circumstances) };
    expect(action(advantaged, 'spell-attack', innate.values, [4, 13], innate.states, 14))
      .toMatchObject({ score: 14, outcomeId: 'hit' });
    expect(evaluateRuleFields(example.definition, example.formId, innate.values)).toMatchObject({ ok: true, value: { 'spell-dc': 10 } });
    const ended = action(example, 'end-innate-sorcery', innate.values);
    expect(evaluateRuleFields(example.definition, example.formId, ended.values)).toMatchObject({ ok: true, value: { 'spell-dc': 9 } });
    expect(action(example, 'long-rest', ended.values).values['innate-sorcery']).toBe(2);
  });

  it('Warlock spends a Pact Magic slot and recovers it without gaining an ordinary slot', () => {
    const example = fixture(edition, 'warlock');
    expect(dndLevelOneActionInput(example.definition, 'cast-pact-spell', example.values).spells?.map(spell => spell.id))
      .toContain('armor-of-agathys');
    const cast = action(example, 'cast-pact-spell', example.values);
    expect(cast.values).toMatchObject({ 'pact-slots': 0, 'spell-slots': 0 });
    expectUnavailable(example, 'cast-pact-spell', cast.values);
    const rested = action(example, 'short-rest', cast.values);
    expect(rested.values).toMatchObject({ 'pact-slots': 1, 'spell-slots': 0 });
    expect(action(example, 'cast-pact-spell', rested.values).values['pact-slots']).toBe(0);
  });

  it('Wizard uses two prepared spell slots and can restore one with Arcane Recovery', () => {
    const example = fixture(edition, 'wizard');
    expect(dndLevelOneActionInput(example.definition, 'cast-level-one-slot', example.values).spells?.map(spell => spell.id))
      .toContain('burning-hands');
    const first = action(example, 'cast-level-one-slot', example.values);
    const second = action(example, 'cast-level-one-slot', first.values);
    expectUnavailable(example, 'cast-level-one-slot', second.values);
    const rested = action(example, 'short-rest', second.values);
    expect(rested.values['spell-slots']).toBe(0);
    const recovered = action(example, 'arcane-recovery', rested.values);
    expect(recovered.values).toMatchObject({ 'spell-slots': 1, 'arcane-recovery': 0 });
    expectUnavailable(example, 'arcane-recovery', recovered.values);
    expect(action(example, 'long-rest', recovered.values).values).toMatchObject({ 'spell-slots': 2, 'arcane-recovery': 1 });
  });
});

it('keeps Rage, Pact Magic and arcane recovery separate by edition and by rest', () => {
  for (const edition of ['2014', '2024'] as const) {
    const barbarian = fixture(edition, 'barbarian');
    const started = action(barbarian, 'start-rage', barbarian.values);
    expect(started.values.rage).toBe(1);
    expect(started.states).toContain('rage-active');
    expect(dndActionCircumstances(barbarian.definition, 'athletics-check', started.values, started.states)).toEqual({ advantage: true, disadvantage: false });
    const enraged = { ...barbarian, definition: withDndWeapon(barbarian.definition, 'weapon-damage-strength', 'greataxe') };
    expect(action(enraged, 'weapon-damage-strength', started.values, [8], started.states).score).toBe(13);
    expect(action(barbarian, 'short-rest', started.values, [], started.states).values.rage).toBe(edition === '2014' ? 1 : 2);
    const warlock = fixture(edition, 'warlock');
    const spent = action(warlock, 'cast-pact-spell', warlock.values);
    expect(spent.values).toMatchObject({ 'pact-slots': 0, 'spell-slots': 0 });
    expect(action(warlock, 'short-rest', spent.values).values['pact-slots']).toBe(1);
    const wizard = fixture(edition, 'wizard');
    const drained = { ...wizard.values, 'spell-slots': 0 };
    expect(action(wizard, 'arcane-recovery', drained).values).toMatchObject({ 'spell-slots': 1, 'arcane-recovery': 0 });
  }
});

it('checks spell selection, armor item modifiers, spending and unsupported options', () => {
  const cleric = fixture('2024', 'cleric');
  expect(dndLevelOneActionInput(cleric.definition, 'guiding-bolt-attack', cleric.values)).toMatchObject({ spells: [{ id: 'guiding-bolt' }] });
  expect(dndLevelOneActionInput(cleric.definition, 'cast-pact-spell', cleric.values)).toMatchObject({ spells: [] });
  const { values: wealthy } = fixture('2024', 'cleric', { equipment: 'wealth' });
  const form = cleric.definition.forms[0]!;
  const modifiers = [{ fieldId: 'armour-base', amount: 3, stack: 'highest' }, { fieldId: 'armour-grade', amount: 2, stack: 'highest' }] as const;
  expect(wealthy).toMatchObject({ gold: 124, 'armour-base': 10, 'shield-equipped': 0 });
  expect(validateItemPolicy({ ...blankItem('Chain Shirt'), category: 'armour', slots: ['armour'], modifiers: [...modifiers] }, cleric.definition)).toBe(true);
  expect(evaluateRuleFields(cleric.definition, cleric.formId, applyModifiers({ ...wealthy, dexterity: 18 }, form, [...modifiers])))
    .toMatchObject({ ok: true, value: { 'armour-class': 15 } });
  const first = references['2024'][0]!;
  expect(dndLevelOneCreationSchema.safeParse(prepare('2024', first, { packageVersion: '0.2.0' })).success).toBe(false);
  expect(dndLevelOneCreationSchema.safeParse(prepare('2024', first, { equipment: 'scale-kit' })).success).toBe(false);
  const revised = references['2024'].find(example => example.classId === 'ranger')!;
  expect(dndLevelOneCreationSchema.safeParse(prepare('2024', revised, { preparedSpells: ['hunters-mark', 'goodberry'] })).success).toBe(false);
  const ranger = fixture('2024', 'ranger');
  expect(readDndLevelOneProfile(ranger.values)?.preparedSpells).toContain('hunters-mark');
  const bow = dndEquippedWeapon(ranger.definition, ranger.values, ['dnd-weapon-longbow']);
  expect(bow?.id).toBe('longbow');
  expect(dndWeaponUsesAbility('weapon-attack-dexterity', bow!)).toBe(true);
  expect(dndWeaponUsesAbility('weapon-attack-strength', bow!)).toBe(false);
  const known = action(ranger, 'hunters-mark-free', ranger.values);
  expect(known.values).toMatchObject({ 'hunters-mark': 1, 'spell-slots': 2 });
  const sorcerer = fixture('2024', 'sorcerer');
  const innate = action(sorcerer, 'start-innate-sorcery', sorcerer.values);
  expect(innate.values).toMatchObject({ 'innate-sorcery': 1, 'innate-sorcery-active': 1 });
  expect(evaluateRuleFields(sorcerer.definition, sorcerer.formId, innate.values)).toMatchObject({ ok: true, value: { 'spell-dc': 10 } });
  const automatic = dndActionCircumstances(sorcerer.definition, 'spell-attack', innate.values, [], { advantage: false, disadvantage: true });
  expect(withDndD20(sorcerer.definition, 'spell-attack', automatic)).toBe(sorcerer.definition);
});

it('groups typed damage before rounding, applies protections once, then consumes temporary HP', () => {
  const example = fixture('2024', 'barbarian');
  const components = [
    { type: 'fire', amount: 1 }, { type: 'fire', amount: 2 }, { type: 'cold', amount: 4 },
    { type: 'slashing', amount: 7 }, { type: 'poison', amount: 9 },
  ] as const;
  const values = { ...example.values, 'temporary-hit-points': 5,
    'damage-traits': JSON.stringify({ resistances: ['fire', 'fire', 'slashing'], immunities: ['poison'], vulnerabilities: ['fire', 'cold', 'poison'] }) };
  const damage = resolveTypedDndDamage([...components], values, ['rage-active']);
  expect(damage).toEqual({ total: 13, breakdown: [
    { type: 'fire', original: 3, applied: 2 }, { type: 'cold', original: 4, applied: 8 },
    { type: 'slashing', original: 7, applied: 3 }, { type: 'poison', original: 9, applied: 0 },
  ] });
  const input = { actionId: 'adjust-health', formId: example.formId, values, states: ['rage-active'], difficulty: -damage.total };
  const result = executeRuleAction(example.definition, input, () => { throw Error('Damage must not roll again'); });
  expect(result).toMatchObject({ ok: true, value: { outcomeId: 'damage', values: { 'hit-points': 8, 'temporary-hit-points': 0 } } });
  const immune = executeRuleAction(example.definition, { ...input, difficulty: 0 }, () => { throw Error('Damage must not roll again'); });
  expect(immune).toMatchObject({ ok: true, value: { outcomeId: 'damage', values: { 'hit-points': 16, 'temporary-hit-points': 5 } } });
});

it('requires confirmation and a bounded typed packet without a competing manual or board target', () => {
  const valid = { actionId: 'adjust-health', expectedRevision: 7, mode: 'confirm', damageComponents: [{ type: 'fire', amount: 7 }] };
  expect(ruleCommandSchema.safeParse(valid).success).toBe(true);
  for (const candidate of [{ ...valid, difficulty: -7 }, { ...valid, mode: 'apply' }, { ...valid, actionId: 'spell-attack' },
    { ...valid, damageComponents: [{ type: 'fire', amount: 300 }, { type: 'cold', amount: 101 }] }]) {
    expect(ruleCommandSchema.safeParse(candidate).success).toBe(false);
  }
});

describe.each(['2014', '2024'] as const)('D&D %s Champion action authority', edition => {
  const definitionEntry = officialVersions.find(entry => entry.pin.packageId === 'everdoor.dnd-' + edition &&
    entry.pin.version === dndFighterSubclassVersion)!;
  const guide = references[edition].find(reference => reference.classId === 'fighter')!;
  const { definition, pin } = definitionEntry;
  const { formId, values } = resolveDndLevelOne(prepare(edition, guide, { packageVersion: dndFighterSubclassVersion }));
  const champion = { ...values, level: 3, 'fighter-level-two-hit-die': 6, 'fighter-level-three-hit-die': 6, 'fighter-champion': 1 };

  it('resolves linked weapon and unarmed damage from the critical outcome', () => {
    const example = { definition, formId, values: champion };
    const weapon = withDndWeapon(definition, 'weapon-attack-strength', 'greatsword');
    const result = action({ ...example, definition: weapon }, 'weapon-attack-strength', champion, [19], [], 50);
    expect(result.outcomeId).toBe('critical');
    const record = { formId, inputs: champion, initialStates: [], pin, ownerAtExecution: null, audience: 'owner' as const,
      label: 'Champion attack', summary: 'Attack', difficulty: 50, policyRevision: 0, target: null, result };
    const damage = rollHitDamage(definition, 'weapon-attack-strength', { ...record, weaponId: 'greatsword' });
    expect(damage.rolls.map(roll => roll.sides)).toEqual([6, 6, 6, 6]);
    expect(damage.components).toEqual([{ type: 'slashing', amount: damage.rolls.reduce((sum, roll) => sum + roll.value, 3) }]);

    const unarmed = action(example, 'unarmed-attack', champion, [19], [], 50);
    expect(unarmed.outcomeId).toBe('critical');
    expect(rollHitDamage(definition, 'unarmed-attack', { ...record, result: unarmed })).toEqual({
      rolls: [], components: [{ type: 'bludgeoning', amount: 4 }],
    });
    expect(rollHitDamage(definition, 'unarmed-attack', { ...record, result: { ...unarmed, outcomeId: 'hit' } })).toEqual({
      rolls: [], components: [{ type: 'bludgeoning', amount: 4 }],
    });
  });

  it('applies Remarkable Athlete only to the 2024 Champion’s Athletics and Initiative', () => {
    for (const id of ['athletics-check', 'initiative-check']) {
      const circumstances = dndActionCircumstances(definition, id, champion, []);
      const modified = withDndD20(definition, id, circumstances);
      const revised = edition === '2024';
      expect(circumstances).toEqual(revised ? { advantage: true, disadvantage: false } : undefined);
      expect(action({ definition: modified, formId, values: champion }, id, champion, revised ? [4, 17] : [17]).rolls)
        .toHaveLength(revised ? 2 : 1);
      const disadvantages = dndActionCircumstances(definition, id, champion, [], { advantage: false, disadvantage: true });
      expect(disadvantages).toEqual({ advantage: revised, disadvantage: true });
      if (revised) expect(withDndD20(definition, id, disadvantages)).toBe(definition);
      expect(dndActionCircumstances(definition, id, values, [])).toBeUndefined();
    }
    expect(dndActionCircumstances(definition, 'strength-check', champion, [])).toBeUndefined();
  });

  it('does not change spell critical thresholds in the subclass package', () => {
    const caster = references[edition].find(reference => reference.classId === 'sorcerer')!;
    const { formId: casterForm, values: casterValues } = resolveDndLevelOne(prepare(edition, caster, { packageVersion: dndFighterSubclassVersion }));
    const example = { definition, formId: casterForm, values: casterValues };
    expect(action(example, 'spell-attack', casterValues, [19], [], 50).outcomeId).toBe('miss');
    expect(action(example, 'spell-attack', casterValues, [20], [], 50).outcomeId).toBe('critical');
  });
});
