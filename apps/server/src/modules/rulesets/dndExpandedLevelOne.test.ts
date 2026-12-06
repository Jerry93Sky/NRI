import { describe, expect, it } from 'vitest';
import { dndExpandedLevelOneVersion, dndLevelOneCreationSchema, readDndLevelOneProfile, resolveDndLevelOne } from '@nri/contracts/dnd-level-one';
import type { DndEdition } from '@nri/contracts/dnd';
import { blankItem, validateItemPolicy } from '@nri/contracts/item-studio';
import { ruleCommandSchema } from '@nri/contracts/rule-http';
import { compileRuleset, evaluateRuleFields, executeRuleAction, replayRuleAction, type RuleValues } from '@nri/contracts/rules';
import { applyModifiers } from '../inventory/effective.js';
import { dndActionCircumstances, dndEquippedWeapon, dndLevelOneActionInput, dndWeaponUsesAbility, withDndD20, withDndWeapon } from './dnd.js';
import { resolveTypedDndDamage } from './dndDamage.js';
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

function action(example: ReturnType<typeof fixture>, actionId: string, values: RuleValues, draws: number[] = [], states: string[] = []) {
  const input = { actionId, formId: example.formId, values, states };
  const available = [...draws];
  const result = executeRuleAction(example.definition, input, () => available.shift()!);
  if (!result.ok) throw Error(JSON.stringify(result.diagnostics));
  expect(available).toHaveLength(0);
  expect(replayRuleAction(example.definition, input, result.value.rolls)).toEqual(result);
  return result.value;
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

  it('compiles the published package and keeps both historical digests', () => {
    const pins = officialVersions.filter(entry => entry.pin.packageId === 'everdoor.dnd-' + edition);
    expect(pins.map(entry => entry.pin.version)).toEqual(['0.1.0', '0.2.0', '0.3.0']);
    expect(pins.map(entry => compileRuleset(entry.definition).ok)).toEqual([true, true, true]);
    expect(pins.slice(0, 2).map(entry => entry.pin.digest)).toEqual(edition === '2014' ? [
      '3b6ac25e1ea7caaa39de05698bb039ff2a39f414c205050c5a364caeb92530a7',
      '560801ad540b3ea968dc5036af90fe209e7f712f3496a9be5b24adb6269cf596',
    ] : [
      'e9cee26e22829796cfcb878cba4c961d0d67e783980fcc5e85f0cad497b2ad8a',
      '4ce5b96e0b19394801bf9e3aa4de28969b791092c649e3b55adf6b26b7aa05ca',
    ]);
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
