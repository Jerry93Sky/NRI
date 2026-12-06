import { describe, expect, it } from 'vitest';
import { parseDiceExpression } from '@nri/contracts';
import {
  dndAbilitySchema, dndCharacterSnapshotSchema, dndEditionForPackage, dndPerceptionResultSchema,
  dndScoreAllocationSchema, dndVisionEnvironmentSchema, dndVisionProfileSchema,
} from '@nri/contracts/dnd';
import { ruleCommandSchema, ruleReplayResponseSchema } from '@nri/contracts/rule-http';
import { defaultRuleValues, evaluateRuleFields, executeRuleAction, replayRuleAction } from '@nri/contracts/rules';
import { withDndD20 } from './dnd.js';
import { officialVersions } from './packages.js';

// Independently transcribed expected outcomes from the two SRD tables.
const modifiers = [-5, -4, -4, -3, -3, -2, -2, -1, -1, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10];
const proficiency = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6];
const editionCases = [
  ['2014', 'everdoor.dnd-2014'],
  ['2024', 'everdoor.dnd-2024'],
] as const;
function scores(...values: [number, number, number, number, number, number]) {
  return {
    strength: values[0], dexterity: values[1], constitution: values[2],
    intelligence: values[3], wisdom: values[4], charisma: values[5],
  };
}
function fixture(packageId: string) {
  const { definition, pin } = officialVersions.find((entry) => entry.pin.packageId === packageId)!;
  const form = definition.forms[0]!;
  return { definition, pin, form, defaults: defaultRuleValues(form) };
}

describe.each(editionCases)('D&D %s D0', (edition, packageId) => {
  const { definition, pin, form, defaults } = fixture(packageId);
  it('pins its own rules package independently of the other edition', () => {
    expect(dndEditionForPackage(pin)).toBe(edition);
    expect(pin).toMatchObject({ version: '0.1.0', formatVersion: 2, semanticsVersion: 2 });
    const otherPin = fixture(edition === '2014' ? 'everdoor.dnd-2024' : 'everdoor.dnd-2014').pin;
    expect(pin.digest).not.toBe(otherPin.digest);
    expect(dndEditionForPackage({ ...pin, version: '9.0.0' })).toBeUndefined();
  });
  it('matches every ability and level in the independent reference tables', () => {
    for (const [offset, expected] of modifiers.entries()) {
      const uniform = scores(offset + 1, offset + 1, offset + 1, offset + 1, offset + 1, offset + 1);
      const result = evaluateRuleFields(definition, form.id, { ...defaults, ...uniform });
      expect(result.ok).toBe(true);
      if (!result.ok) throw Error(JSON.stringify(result.diagnostics));
      for (const ability of dndAbilitySchema.options) expect(result.value[ability + '-modifier']).toBe(expected);
    }
    for (const [offset, expected] of proficiency.entries()) {
      const result = evaluateRuleFields(definition, form.id, { ...defaults, level: offset + 1 });
      expect(result).toMatchObject({ ok: true, value: { 'proficiency-bonus': expected } });
    }
  });
  it.each([
    { level: 0 }, { level: 21 }, { wisdom: 0 }, { wisdom: 31 }, { wisdom: 5.5 },
    { 'stealth-rank': 3 }, { 'constitution-save-rank': 2 },
  ])('rejects invalid numbers and out-of-scope proficiency ranks %o', (invalid) => {
    expect(evaluateRuleFields(definition, form.id, { ...defaults, ...invalid }).ok).toBe(false);
  });
  const values = {
    ...defaults, level: 5, dexterity: 16, wisdom: 8, 'stealth-rank': 2, 'perception-rank': 1, 'dexterity-save-rank': 1,
  };
  it('adds ability, trained skill, expertise, save and passive modifiers from one snapshot', () => {
    expect(evaluateRuleFields(definition, form.id, values)).toMatchObject({ ok: true, value: {
      'dexterity-modifier': 3, 'wisdom-modifier': -1, 'stealth-modifier': 9, 'perception-modifier': 2,
      'dexterity-save': 6, 'wisdom-save': -1, 'passive-perception': 12,
    } });
    for (const [actionId, score] of [['dexterity-check', 13], ['dexterity-save', 16], ['stealth-check', 19]] as const) {
      const result = executeRuleAction(definition, { actionId, formId: form.id, states: [], values }, () => 10);
      expect(result).toMatchObject({ ok: true, value: { score, effects: [], rolls: [{ sides: 20, value: 10 }] } });
    }
  });
  it.each([
    { advantage: false, disadvantage: false, draws: [4], score: 13 },
    { advantage: true, disadvantage: false, draws: [4, 16], score: 25 },
    { advantage: false, disadvantage: true, draws: [4, 16], score: 13 },
    { advantage: true, disadvantage: true, draws: [4], score: 13 },
    { advantage: true, disadvantage: false, draws: [20, 20], score: 29 },
  ])('evaluates and replays a bounded D20 pool %o', ({ draws, score, ...d20 }) => {
    const input = {
      actionId: 'stealth-check', formId: form.id, states: [], values,
    };
    const contextual = withDndD20(definition, input.actionId, d20);
    const queue = [...draws];
    const result = executeRuleAction(contextual, input, () => queue.shift()!);
    expect(result).toMatchObject({ ok: true, value: { score, effects: [] } });
    expect(queue).toEqual([]);
    if (!result.ok) throw Error(JSON.stringify(result.diagnostics));
    expect(replayRuleAction(contextual, input, draws.map((value) => ({ sides: 20, value })))).toEqual(result);
    expect(replayRuleAction(contextual, input, []).ok).toBe(false);
  });
});

it('preserves each historical format-2 package digest from the R1 baseline', () => {
  const baseline = [
    ['everdoor.ember-guild', '2.0.0', 'ca2942e454190197ccc3894ebd9efdc199f0fb01ccb3186a2f60a5f687fb3721'],
    ['everdoor.tide-survey', '2.0.0', '5822669e7d623e7b4db12c7bed3f55f77e2f07fb87d9c0763ad32279b7d98ad2'],
    ['everdoor.glass-chorus', '1.0.0', '87f1b6b3606092c50b05b71cca48b088dbbb3bcb8168ebe61c1d393155bda48a'],
    ['everdoor.ember-guild-expedition', '1.0.0', '18f103abe745693c6f04366f5f205041c42089a0f8e2342db897ff5b91975a91'],
    ['everdoor.tide-survey-expedition', '1.0.0', '0320cb267b9992bb262efd0ba561ead33d5f0539c36efca45fdce1c0d94b3549'],
    ['everdoor.glass-chorus-expedition', '1.0.0', 'aba5fd4cf44b6d286dd2d4b26e3ab9394fd598015da1bae5253c011c2f6f86fb'],
  ];
  for (const [packageId, version, digest] of baseline) {
    expect(officialVersions.find((item) => item.pin.packageId === packageId && item.pin.version === version)?.pin.digest)
      .toBe(digest);
  }
});

it('scopes d20 context to the foundation and rejects supplied draws', () => {
  const { definition, pin } = fixture('everdoor.ember-guild');
  expect(pin.version).toBe('2.0.0');
  expect(dndEditionForPackage(pin)).toBeUndefined();
  expect(() => withDndD20(definition, 'ward-light', { advantage: true, disadvantage: false })).toThrow('INVALID_D20_CONTEXT');
  expect(withDndD20(definition, 'ward-light')).toBe(definition);
  expect(ruleCommandSchema.safeParse({
    actionId: 'strength-check', mode: 'calculate', expectedRevision: 1, d20: { advantage: true, disadvantage: false, draws: [20] },
  }).success).toBe(false);
  expect(ruleReplayResponseSchema.shape.input.shape.d20.safeParse({ advantage: true, disadvantage: false }).success).toBe(true);
});

it('accepts standard-array assignments and rejects duplicates and partial scores', () => {
  expect(dndScoreAllocationSchema.safeParse({ method: 'standard-array', scores: scores(8, 15, 14, 12, 10, 13) }).success).toBe(true);
  expect(dndScoreAllocationSchema.safeParse({ method: 'standard-array', scores: scores(8, 15, 14, 12, 10, 12) }).success).toBe(false);
  expect(dndScoreAllocationSchema.safeParse({ method: 'standard-array', scores: { strength: 15 } }).success).toBe(false);
});

it('validates point buy before bonuses, including the 27-point boundary', () => {
  expect(dndScoreAllocationSchema.safeParse({ method: 'point-buy', scores: scores(15, 15, 15, 8, 8, 8) }).success).toBe(true);
  expect(dndScoreAllocationSchema.safeParse({ method: 'point-buy', scores: scores(15, 14, 13, 12, 10, 8) }).success).toBe(true);
  expect(dndScoreAllocationSchema.safeParse({ method: 'point-buy', scores: scores(15, 15, 15, 9, 8, 8) }).success).toBe(false);
  expect(dndScoreAllocationSchema.safeParse({ method: 'point-buy', scores: scores(16, 8, 8, 8, 8, 8) }).success).toBe(false);
  expect(dndScoreAllocationSchema.safeParse({ method: 'point-buy', scores: scores(7, 8, 8, 8, 8, 8) }).success).toBe(false);
});

it.each([
  ['d20', { count: 1, sides: 20, modifier: 0 }],
  ['2d6+3', { count: 2, sides: 6, modifier: 3 }],
  ['1d12-5', { count: 1, sides: 12, modifier: -5 }],
  ['21d6', null], ['1d20+1001', null], ['0d4', null], ['1d7', null],
])('uses the ordinary table dice parser for %s', (expression, expected) => {
  expect(parseDiceExpression(expression)).toEqual(expected);
});

it('validates edition-specific snapshot origins and rejects incompatible entries', () => {
  const fighter = { id: 'fighter', source: 'srd' };
  const elf = { id: 'elf', source: 'srd' };
  const background = { id: 'acolyte', source: 'srd' };
  const state = {
    classes: [{ class: fighter, level: 1 }], abilityScores: scores(15, 14, 13, 12, 10, 8),
    skillProficiencies: { perception: 'proficient' }, savingThrowProficiencies: { strength: 'proficient' },
    armourClass: 16, health: { maximum: 12, current: 12, temporary: 0 },
    hitDice: [{ sides: 10, available: 1, maximum: 1 }], speed: { walk: 30 }, size: 'medium',
    conditions: [], resources: [], items: [], actions: [], spells: [],
  };
  expect(dndCharacterSnapshotSchema.safeParse({ ...state, edition: '2014', origin: { race: elf, background } }).success).toBe(true);
  expect(dndCharacterSnapshotSchema.safeParse({ ...state, edition: '2024', origin: { species: elf, background } }).success).toBe(true);
  expect(dndCharacterSnapshotSchema.safeParse({ ...state, edition: '2024', origin: { race: elf, background } }).success).toBe(false);
  expect(dndCharacterSnapshotSchema.safeParse({
    ...state, edition: '2014', origin: { race: elf, background },
    classes: [{ class: fighter, level: 19 }, { class: { id: 'wizard', source: 'srd' }, level: 2 }],
  }).success).toBe(false);
});

it('keeps senses, lighting and recipient outcomes separate in the R3 contract', () => {
  for (const [edition] of editionCases) {
    expect(dndVisionProfileSchema.safeParse({ edition, blinded: false,
      capabilities: [{ sense: 'normal' }, { sense: 'darkvision', rangeFt: 60 },
        { sense: 'blindsight', rangeFt: 10 }, { sense: 'tremorsense', rangeFt: 30 }, { sense: 'truesight', rangeFt: 120 }],
    }).success).toBe(true);
  }
  expect(dndVisionProfileSchema.safeParse({ edition: '2024', blinded: false, capabilities: [{ sense: 'darkvision' }] }).success).toBe(false);
  expect(dndVisionEnvironmentSchema.safeParse({ light: 'magical-darkness', obscurement: 'heavy' }).success).toBe(true);
  expect(dndPerceptionResultSchema.safeParse({
    mapPixels: 'explored', creature: 'detected', object: 'hidden', targeting: 'requires-ruling',
  }).success).toBe(true);
});
