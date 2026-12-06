import {
  dndAbilities, dndAbilitySchema, dndD20Expression, dndFoundations, dndSkills, dndStandardArray,
  type DndAbility, type DndEdition,
} from '@nri/contracts/dnd';
import type { RuleAction, RuleExpr, RuleField, RuleOp, RulesetDefinition } from '#rule-format';

const normalD20 = dndD20Expression({ advantage: false, disadvantage: false });
const literal = (value: number): RuleExpr => ({ op: 'literal', value });
const field = (fieldId: string): RuleExpr => ({ op: 'field', fieldId });
const op = (op: RuleOp, ...args: RuleExpr[]): RuleExpr => ({ op, args });
const formId = 'foundation-character';
const visible = { read: 'owner', useInFormula: true } as const;
const editable = { ...visible, edit: 'owner' } as const;

function derived(id: string, label: string, groupId: string, min: number, max: number, formula: RuleExpr): RuleField {
  return { ...visible, id, label, groupId, min, max, formula, kind: 'derived', edit: 'readonly' };
}

function testModifier(ability: DndAbility, proficiency: string) {
  return op('add', field(ability + '-modifier'), op('mul', field(proficiency), field('proficiency-bonus')));
}

function testAction(id: string, label: string, bonusField: string): RuleAction {
  return {
    id, label, formId, audience: 'owner', automation: 'calculate', difficulty: 0,
    description: 'Roll and show the total. The GM adjudicates its effect.',
    check: op('add', normalD20, field(bonusField)),
    costs: [],
    outcomes: [{ id: 'rolled', label: 'Roll total', effects: [] }],
  };
}

export function createDndFoundation(edition: DndEdition): RulesetDefinition {
  const foundation = dndFoundations[edition];
  const fields: RuleField[] = [
    { ...editable, id: 'level', label: 'Total character level', groupId: 'basics', kind: 'attribute', min: 1, max: 20, default: 1 },
    derived('proficiency-bonus', 'Proficiency bonus', 'basics', 2, 6, op('add', literal(2),
      ...[5, 9, 13, 17].map(level => op('if', op('gte', field('level'), literal(level)), literal(1), literal(0))))),
  ];
  const actions: RuleAction[] = [];
  dndAbilitySchema.options.forEach((ability, index) => {
    const label = dndAbilities[ability];
    fields.push(
      { ...editable, id: ability, label, groupId: 'abilities', kind: 'attribute', min: 1, max: 30, default: dndStandardArray[index]! },
      // round((2 × score − 21) / 4) implements floor((score − 10) / 2) for integer scores.
      derived(ability + '-modifier', label + ' modifier', 'abilities', -5, 10,
        op('round', op('div', op('sub', op('mul', literal(2), field(ability)), literal(21)), literal(4)))),
      { ...editable, id: ability + '-save-rank', label: label + ' save proficiency', groupId: 'saves',
        kind: 'skill', min: 0, max: 1, default: 0, description: '0 untrained · 1 proficient' },
      derived(ability + '-save', label + ' save modifier', 'saves', -5, 16, testModifier(ability, ability + '-save-rank')),
    );
    actions.push(testAction(ability + '-check', label + ' check', ability + '-modifier'),
      testAction(ability + '-save', label + ' saving throw', ability + '-save'));
  });
  for (const [skill, { ability, label }] of Object.entries(dndSkills)) {
    fields.push(
      { ...editable, id: skill + '-rank', label: label + ' proficiency', groupId: 'skills', kind: 'skill',
        min: 0, max: 2, default: 0, description: '0 untrained · 1 proficient · 2 expertise' },
      derived(skill + '-modifier', label + ' modifier', 'skills', -5, 22, testModifier(ability, skill + '-rank')),
    );
    actions.push(testAction(skill + '-check', label + ' check', skill + '-modifier'));
  }
  fields.push(derived('passive-perception', 'Passive Perception', 'basics', 5, 32,
    op('add', literal(10), field('perception-modifier'))));
  return {
    packageId: foundation.packageId, version: foundation.version, formatVersion: 2, semanticsVersion: 2,
    name: foundation.label, author: 'EVERDOOR', language: 'en',
    origin: `System Reference Document ${foundation.revision}, Wizards of the Coast LLC, ${foundation.source}`,
    license: 'CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/ · Basic D20 rules adapted for EVERDOOR',
    description: 'D0 foundation for basic checks. Class rules, progression, spells and combat are future work.',
    forms: [{
      id: formId, label: 'Foundation character', fields,
      groups: [
        { id: 'basics', label: 'Overview' },
        { id: 'abilities', label: 'Abilities' },
        { id: 'saves', label: 'Saving throws' },
        { id: 'skills', label: 'Skills' },
      ],
    }],
    actions,
    states: [],
  };
}
