import { describe, expect, it } from 'vitest';
import { dndFighterProgressionVersion } from '@nri/contracts/dnd';
import { resolveDndLevelOne } from '@nri/contracts/dnd-level-one';
import { dndFighterSecondLevel } from '@nri/contracts/dnd-progression';
import { builtInRulesets, evaluateRuleFields, executeRuleAction, type RuleValues } from '@nri/contracts/rules';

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
