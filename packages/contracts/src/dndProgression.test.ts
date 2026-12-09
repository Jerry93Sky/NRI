import { describe, expect, it } from 'vitest';
import { dndExecutionVersion, dndFighterProgressionVersion, dndFighterSubclassVersion } from '@nri/contracts/dnd';
import { resolveDndLevelOne } from '@nri/contracts/dnd-level-one';
import { dndFighterSecondLevel } from '@nri/contracts/dnd-progression';
import { builtInRulesets, compileRuleset, evaluateRuleFields, executeRuleAction, type RuleValues } from '@nri/contracts/rules';

describe.each(['2014', '2024'] as const)('D&D %s Fighter progression', edition => {
  const definition = builtInRulesets().find(rule => rule.packageId === 'everdoor.dnd-' + edition &&
    rule.version === dndFighterProgressionVersion)!;
  const { values, formId } = resolveDndLevelOne({
    edition, packageVersion: dndFighterProgressionVersion, classId: 'fighter', originId: 'human',
    backgroundId: edition === '2014' ? 'acolyte' : 'soldier',
    abilityAllocation: { method: 'standard-array', scores: { strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10 } },
    classSkills: edition === '2014' ? ['athletics', 'history'] : ['insight', 'history'],
    ...(edition === '2024' && { abilityIncreases: { strength: 2, constitution: 1 }, speciesSkill: 'arcana' }),
  });
  const rules = dndFighterSecondLevel[edition];
  const advanced = { ...values, level: 2, 'fighter-level-two-hit-die': rules.fixedHitPoints, 'hit-dice': 2, 'action-surge': 1 };
  const run = (actionId: string, snapshot: RuleValues) =>
    executeRuleAction(definition, { actionId, formId, values: snapshot, states: [], difficulty: 0 }, () => 4);

  it('uses the pinned health and proficiency formulas and includes continuing origin HP', () => {
    expect(evaluateRuleFields(definition, formId, values)).toMatchObject({ ok: true, value: {
      'hit-points-max': edition === '2014' ? 12 : 14, 'proficiency-bonus': 2, 'action-surge-max': 0,
    } });
    expect(evaluateRuleFields(definition, formId, advanced)).toMatchObject({ ok: true, value: {
      'hit-points-max': edition === '2014' ? 20 : 24, 'proficiency-bonus': 2, 'action-surge-max': 1,
    } });
  });

  it('spends one Action Surge, disallows another until rest and preserves edition rest differences', () => {
    expect(run('action-surge', values).ok).toBe(false);
    const used = run('action-surge', advanced);
    expect(used).toMatchObject({ ok: true, value: { values: { 'action-surge': 0 } } });
    if (!used.ok) throw Error('Action Surge must be ready at level 2');
    expect(run('action-surge', used.value.values).ok).toBe(false);
    expect(run('short-rest', used.value.values)).toMatchObject({ ok: true, value: { values: { 'action-surge': 1 } } });
    expect(run('long-rest', { ...used.value.values, 'hit-dice': 0 })).toMatchObject({ ok: true, value: { values: {
      'action-surge': 1, 'hit-dice': edition === '2014' ? 1 : 2,
    } } });
    expect(definition.actions.find(action => action.id === 'action-surge')?.description?.includes('non-Magic')).toBe(edition === '2024');
  });
});

describe.each(['2014', '2024'] as const)('D&D %s Champion at level 3', edition => {
  const definition = builtInRulesets().find(rule => rule.packageId === 'everdoor.dnd-' + edition &&
    rule.version === dndFighterSubclassVersion)!;
  const { values, formId } = resolveDndLevelOne({
    edition, packageVersion: dndFighterSubclassVersion, classId: 'fighter', originId: 'human',
    backgroundId: edition === '2014' ? 'acolyte' : 'soldier',
    abilityAllocation: { method: 'standard-array', scores: { strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10 } },
    classSkills: edition === '2014' ? ['athletics', 'history'] : ['insight', 'history'],
    ...(edition === '2024' && { abilityIncreases: { strength: 2, constitution: 1 }, speciesSkill: 'arcana' }),
  });
  const second = { ...values, level: 2, 'fighter-level-two-hit-die': 6, 'hit-dice': 2, 'action-surge': 1 };
  const champion = { ...second, level: 3, 'fighter-level-three-hit-die': 6, 'fighter-champion': 1, 'hit-dice': 3 };
  const run = (actionId: string, snapshot: RuleValues, die: number, difficulty = 50) =>
    executeRuleAction(definition, { actionId, formId, values: snapshot, states: [], difficulty }, () => die);

  it('automatically hits on 19 and 20 with an attack, including through high AC', () => {
    for (const actionId of ['weapon-attack-strength', 'weapon-attack-dexterity', 'unarmed-attack']) {
      expect(run(actionId, champion, 18)).toMatchObject({ ok: true, value: { outcomeId: 'miss' } });
      for (const die of [19, 20]) {
        expect(run(actionId, champion, die)).toMatchObject({ ok: true, value: { outcomeId: 'critical' } });
      }
      expect(run(actionId, champion, 1, 0)).toMatchObject({ ok: true, value: { outcomeId: 'miss' } });
    }
    expect(run('weapon-attack-strength', second, 19)).toMatchObject({ ok: true, value: { outcomeId: 'miss' } });
    expect(run('unarmed-attack', second, 19).ok).toBe(false);
  });

  it('retains Hit Point gains, the proficiency bonus and the edition’s long-rest recovery', () => {
    expect(evaluateRuleFields(definition, formId, champion)).toMatchObject({ ok: true, value: {
      'hit-points-max': edition === '2014' ? 28 : 34, 'proficiency-bonus': 2, 'action-surge-max': 1,
    } });
    expect(run('long-rest', { ...champion, 'hit-dice': 0, 'action-surge': 0 }, 4, 0))
      .toMatchObject({ ok: true, value: { values: { 'action-surge': 1, 'hit-dice': edition === '2014' ? 1 : 3 } } });
  });
});

describe.each(['2014', '2024'] as const)('D&D %s execution package', edition => {
  const definition = builtInRulesets().find(rule => rule.packageId === 'everdoor.dnd-' + edition &&
    rule.version === dndExecutionVersion)!;
  const { values, formId } = resolveDndLevelOne({
    edition, packageVersion: dndExecutionVersion, classId: 'fighter', originId: 'human',
    backgroundId: edition === '2014' ? 'acolyte' : 'soldier',
    abilityAllocation: { method: 'standard-array', scores: { strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10 } },
    classSkills: edition === '2014' ? ['athletics', 'history'] : ['insight', 'history'],
    ...(edition === '2024' && { abilityIncreases: { strength: 2, constitution: 1 }, speciesSkill: 'arcana' }),
  });
  const grown = { ...values, constitution: 17, level: 5, 'fighter-level-two-hit-die': 6,
    'fighter-level-three-hit-die': 6, 'fighter-champion': 1, 'level-four-hit-die': 6, 'level-five-hit-die': 6,
    'second-wind-max': edition === '2014' ? 1 : 3, 'second-wind': 0, 'hit-dice': 0 };
  it('counts all five Hit Dice, the new Constitution modifier and level-five proficiency', () => {
    expect(compileRuleset(definition)).toMatchObject({ ok: true });
    expect(evaluateRuleFields(definition, formId, grown)).toMatchObject({ ok: true, value: {
      'hit-points-max': edition === '2014' ? 49 : 59, 'proficiency-bonus': 3,
    } });
  });
  it('recovers the edition-specific number of spent Hit Dice and restores Second Wind up to its current cap', () => {
    expect(executeRuleAction(definition, { actionId: 'long-rest', formId, values: grown, states: [], difficulty: 0 }, () => 1))
      .toMatchObject({ ok: true, value: { values: { 'hit-dice': edition === '2014' ? 2 : 5,
        'second-wind': edition === '2014' ? 1 : 3 } } });
  });
});
