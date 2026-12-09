import {
  dndAbilities, dndAbilitySchema, dndD20Expression, dndExpandedLevelOneVersion, dndExecutionVersion, dndFighterProgressionVersion, dndFighterSubclassVersion, dndFoundations, dndLevelOneVersion, dndSkills, dndStandardArray,
  type DndAbility, type DndEdition,
} from '@nri/contracts/dnd';
import { dndFighterSecondLevel } from '@nri/contracts/dnd-progression';
import type { RuleAction, RuleEffect, RuleExpr, RuleField, RuleOp, RulesetDefinition } from '#rule-format';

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

const score: RuleExpr = { op: 'score' };
const difficulty: RuleExpr = { op: 'difficulty' };
const tracked = (id: string, label: string, groupId: string, min: number, max: number, initial: number):
  Extract<RuleField, { kind: 'attribute' | 'skill' | 'resource' }> => ({
  ...visible, id, label, groupId, min, max, default: initial, kind: 'resource', edit: 'manager',
});
const set = (fieldId: string, value: RuleExpr): RuleEffect => ({ type: 'set', fieldId, value });
const resetDeaths = [set('death-successes', literal(0)), set('death-failures', literal(0))];
const hitPoints = field('hit-points');
const maxHealth = field('hit-points-max');
const temporaryHealth = field('temporary-hit-points');
const secondWind = field('second-wind');
const maxWind = field('second-wind-max');
const enoughWind = op('gt', maxWind, literal(0));
const die = (sides: number, count = 1): RuleExpr => ({ op: 'dice', sides, count });
const plus = (a: RuleExpr, b: RuleExpr) => op('add', a, b);
const isAlive = op('gt', hitPoints, literal(0));
const spellModifier = op('if', op('eq', field('spell-ability'), literal(2)), field('charisma-modifier'), field('intelligence-modifier'));
const readyToCast = op('gt', field('spell-ability'), literal(0));

function ruleAction(id: string, label: string, description: string, check: RuleExpr, config?: Partial<RuleAction>): RuleAction {
  return {
    id, label, description, check, formId, audience: 'owner', automation: 'calculate', difficulty: 0,
    costs: [], outcomes: [{ id: 'rolled', label: 'Result', effects: [] }], ...config,
  };
}
function apply(id: string, label: string, description: string, check: RuleExpr, effects: RuleEffect[], config: Partial<RuleAction> = {}) {
  return ruleAction(id, label, description, check, {
    automation: 'auto', outcomes: [{ id: 'resolved', label, effects }], ...config,
  });
}
function heals(value: RuleExpr) {
  return set('hit-points', op('min', maxHealth, plus(hitPoints, value)));
}

function attack(id: string, label: string, modifier: RuleExpr, available = isAlive, criticalFloor?: RuleExpr) {
  const raw = op('sub', score, modifier);
  return ruleAction(id, label, 'Enter the Armor Class given by the GM. Compare the total to it, then resolve damage separately.',
    plus(die(20), modifier), { available, outcomes: [
      { id: 'critical', label: 'Critical hit', when: criticalFloor ? op('gte', raw, criticalFloor) : op('eq', raw, literal(20)), effects: [] },
      { id: 'miss', label: 'Miss', when: op('or', op('eq', raw, literal(1)), op('lt', score, difficulty)), effects: [] },
      { id: 'hit', label: 'Hit', effects: [] },
    ] });
}

function levelOneActions(edition: DndEdition, expanded = false): RuleAction[] {
  const failures = field('death-failures');
  const successes = field('death-successes');
  const shortRestWind = edition === '2014' ? maxWind : expanded ? field('second-wind-after-short-rest') : op('min', maxWind, plus(secondWind, literal(1)));
  const isRaging: RuleExpr = { op: 'state', stateId: 'rage-active' };
  const shortRest = [set('second-wind', shortRestWind), ...(expanded ? [set('pact-slots', field('pact-slots-max')),
    ...(edition === '2024' ? [set('rage', field('rage-after-short-rest'))] : [])] : [])];
  const healFromDie = (sides: number) => apply(`spend-hit-die-d${sides}`, `Short Rest · D${sides}`,
    'Spend the remaining Hit Die and add Constitution to determine healing. The GM adjudicates the rest.',
    op('max', literal(0), plus(die(sides), field('constitution-modifier'))),
    [heals(score), ...shortRest], {
      costs: [{ fieldId: 'hit-dice', amount: 1 }],
      available: op('and', isAlive, op('eq', field('hit-die'), literal(sides))),
    });
  const bloodied = op('lt', hitPoints, maxHealth);
  const healAmount = op('min', maxHealth, plus(hitPoints, difficulty));
  const damageAmount = op('max', literal(0), op('sub', op('abs', difficulty), temporaryHealth));
  const damagedHealth = op('max', literal(0), op('sub', hitPoints, damageAmount));
  const injuredAtZero = op('and', op('eq', hitPoints, literal(0)), op('gt', damageAmount, literal(0)));
  const finishDeath = op('gte', damageAmount, plus(hitPoints, maxHealth));
  const damage = apply('adjust-health', 'Adjudicate healing or damage',
    'Enter healing as a positive value or adjudicated damage as a negative value. Apply resistance, immunity or vulnerability first. Confirm the result.',
    difficulty, [], { automation: 'confirm', available: op('lt', failures, literal(3)), outcomes: [
      { id: 'healing', label: 'Healing', when: op(expanded ? 'gt' : 'gte', score, literal(0)), effects: [
        set('hit-points', healAmount),
        set('death-successes', op('if', op('gt', healAmount, literal(0)), literal(0), successes)),
        set('death-failures', op('if', op('gt', healAmount, literal(0)), literal(0), failures)),
      ] },
      { id: 'damage', label: 'Damage after mitigation', effects: [
        set('hit-points', damagedHealth), set('temporary-hit-points', op('max', literal(0), plus(temporaryHealth, difficulty))),
        set('death-failures', op('if', finishDeath, literal(3),
          op('if', injuredAtZero, op('min', literal(3), plus(failures, literal(1))), failures))),
        set('death-successes', op('if', injuredAtZero, literal(0), successes)),
      ] },
    ] });
  const restoreLong = expanded ? ['pact-slots', 'rage', 'bardic-inspiration', 'arcane-recovery', 'hunters-mark', 'innate-sorcery']
    .map(id => set(id, field(id + '-max'))) : [];
  const longRestEffects: RuleEffect[] = [...restoreLong, ...(expanded ? [{ type: 'removeState' as const, stateId: 'rage-active' },
    set('innate-sorcery-active', literal(0)), set('mage-armour', literal(0))] : [])];
  const enhancedSpellModifier = expanded ? op('if', op('eq', field('spell-ability'), literal(3)), field('wisdom-modifier'), spellModifier) : spellModifier;
  return [
    apply('death-save', 'Death saving throw', 'Roll while at zero Hit Points. The run is stored before confirmation.',
      plus(die(20), literal(0)), [], {
        automation: 'confirm', available: op('and', op('eq', hitPoints, literal(0)), op('lt', failures, literal(3)), op('lt', successes, literal(3))),
        outcomes: [
          { id: 'revived', label: 'Natural 20 · regain 1 HP', when: op('eq', score, literal(20)),
            effects: [set('hit-points', literal(1)), ...resetDeaths] },
          { id: 'double-failure', label: 'Natural 1 · two failures', when: op('eq', score, literal(1)),
            effects: [set('death-failures', op('min', literal(3), plus(failures, literal(2))))] },
          { id: 'success', label: 'One success', when: op('gte', score, literal(10)),
            effects: [set('death-successes', plus(successes, literal(1)))] },
          { id: 'failure', label: 'One failure', effects: [set('death-failures', plus(failures, literal(1)))] },
        ],
      }),
    apply('second-wind', 'Second Wind', 'Spend one use to heal 1d10 + Fighter level.',
      plus(die(10), field('level')), [heals(score)], {
        available: isAlive, costs: [{ fieldId: 'second-wind', amount: 1 }],
      }),
    apply('short-rest', 'Short Rest · no Hit Die', 'Recover a used Second Wind if applicable. Spend a Hit Die with its separate rest action.',
      literal(0), shortRest, {
        available: expanded ? isAlive : op('and', isAlive, enoughWind, op('lt', secondWind, maxWind)),
      }),
    ...(expanded ? [6, 8, 10, 12] : [6, 8, 10]).map(healFromDie),
    apply('long-rest', 'Long Rest', 'Recover level-one health, Hit Die, spell slots and supported class resources.',
      literal(0), [
        set('hit-points', maxHealth), set('temporary-hit-points', literal(0)), set('hit-dice', literal(1)),
        set('second-wind', maxWind), set('spell-slots', field('spell-slots-max')),
        set('lay-on-hands', field('lay-on-hands-max')), ...resetDeaths, ...longRestEffects,
      ], { available: isAlive }),
    apply('lay-on-hands', 'Lay on Hands · heal self 1 HP',
      'Spend one point from the healing pool. Healing targets other than the Paladin is adjudicated by the GM.',
      literal(1), [heals(score)], {
        costs: [{ fieldId: 'lay-on-hands', amount: 1 }], available: op('and', isAlive, bloodied),
      }),
    apply('cast-level-one-slot', 'Cast a prepared spell',
      'Choose a prepared spell. This spends one first-level spell slot. The GM resolves the spell’s target and effect.',
      literal(1), [], { available: op('and', isAlive, readyToCast), costs: [{ fieldId: 'spell-slots', amount: 1 }] }),
    attack('spell-attack', 'Cantrip attack',
      plus(enhancedSpellModifier, field('proficiency-bonus')), op('and', isAlive, readyToCast)),
    attack('weapon-attack-strength', 'Proficient weapon attack · Strength',
      plus(field('strength-modifier'), field('proficiency-bonus'))),
    attack('weapon-attack-dexterity', 'Proficient weapon attack · Dexterity',
      plus(field('dexterity-modifier'), field('proficiency-bonus'))),
    ruleAction('initiative-check', 'Initiative', 'Roll initiative with the character’s current bonuses.',
      plus(die(20), field('initiative'))),
    damage,
    ruleAction('weapon-damage-dexterity', 'Damage · Dexterity', 'Use the equipped weapon’s damage dice. Apply damage after the GM confirms.',
      op('max', literal(0), plus(die(6), field('dexterity-modifier')))),
    ruleAction('weapon-critical-dexterity', 'Critical damage · Dexterity', 'Double the equipped weapon’s damage dice.',
      op('max', literal(0), plus(die(6, 2), field('dexterity-modifier')))),
    ruleAction('weapon-damage-strength', 'Damage · Strength', 'Use the equipped weapon’s damage dice. Apply damage after the GM confirms.',
      op('max', literal(0), plus(die(6), field('strength-modifier')))),
    ruleAction('weapon-critical-strength', 'Critical damage · Strength', 'Double the equipped weapon’s damage dice.',
      op('max', literal(0), plus(die(6, 2), field('strength-modifier')))),
    ...(expanded ? expandedClassActions(edition, enhancedSpellModifier, isRaging) : []),
  ];
}

function expandedClassActions(edition: DndEdition, spellcasting: RuleExpr, raging: RuleExpr): RuleAction[] {
  const isUnarmoured = op('eq', field('armour-grade'), literal(0));
  const hasShield = op('gt', field('shield-equipped'), literal(0));
  const monk = op('and', isAlive, isUnarmoured, op('not', hasShield), op('gt', field('martial-arts-die'), literal(0)));
  const maxSlot = field('spell-slots-max');
  const slots = field('spell-slots');
  const castAvailable = op('and', isAlive, readyToCast);
  const dexterity = field('dexterity-modifier');
  const innate = field('innate-sorcery-active');
  const mageArmour = field('mage-armour');
  return [
    apply('start-rage', 'Rage', 'Spend one Rage use and start Raging. End the effect when its duration or upkeep ends.',
      literal(0), [{ type: 'addState', stateId: 'rage-active' }], { costs: [{ fieldId: 'rage', amount: 1 }],
        available: op('and', isAlive, op('not', raging), op('lt', field('armour-grade'), literal(3))) }),
    apply('end-rage', 'End Rage', 'End the active Rage.', literal(0), [{ type: 'removeState', stateId: 'rage-active' }], { available: raging }),
    apply('grant-bardic-inspiration', 'Bardic Inspiration · grant d6',
      'Record the grant to an eligible ally. Roll and apply their die at the table when they spend it.', literal(6), [],
      { available: isAlive, costs: [{ fieldId: 'bardic-inspiration', amount: 1 }] }),
    attack('martial-arts-attack', 'Martial Arts · Unarmed Strike', plus(dexterity, field('proficiency-bonus')), monk),
    ruleAction('martial-arts-damage', 'Martial Arts · Damage', 'Roll unarmed bludgeoning damage. The GM applies the result.',
      op('max', literal(0), plus(die(edition === '2014' ? 4 : 6), dexterity)), { available: monk }),
    apply('arcane-recovery', 'Arcane Recovery', 'Recover one first-level spell slot after a short rest.',
      literal(1), [set('spell-slots', plus(slots, literal(1)))], { costs: [{ fieldId: 'arcane-recovery', amount: 1 }],
        available: op('and', isAlive, op('lt', slots, maxSlot)) }),
    apply('cast-pact-spell', 'Cast with Pact Magic', 'Spend a Pact Magic slot. Resolve the spell at the table.', literal(1), [],
      { available: castAvailable, costs: [{ fieldId: 'pact-slots', amount: 1 }] }),
    ruleAction('cast-cantrip', 'Cast a non-attack cantrip', 'Record the cantrip. The GM resolves saving throws and its effects.', literal(0), { available: isAlive }),
    { ...attack('guiding-bolt-attack', 'Guiding Bolt · spell attack', plus(spellcasting, field('proficiency-bonus')), castAvailable),
      automation: 'auto', costs: [{ fieldId: 'spell-slots', amount: 1 }] },
    ...(edition === '2014' ? [
      apply('dark-ones-blessing', 'Dark One’s Blessing', 'The GM confirms that you reduced a hostile creature to zero Hit Points.', literal(0),
        [set('temporary-hit-points', op('max', temporaryHealth, plus(field('charisma-modifier'), field('level'))))],
        { automation: 'confirm', available: op('and', isAlive, op('gt', field('fiend-patron'), literal(0))) }),
    ] : [
      apply('hunters-mark-free', 'Hunter’s Mark · Favored Enemy', 'Spend a free use. The GM adjudicates its target, concentration and damage.', literal(1), [],
        { available: isAlive, costs: [{ fieldId: 'hunters-mark', amount: 1 }] }),
      apply('start-innate-sorcery', 'Innate Sorcery', 'Spend a use and record the active effect until its duration ends.', literal(0),
        [set('innate-sorcery-active', literal(1))], { costs: [{ fieldId: 'innate-sorcery', amount: 1 }],
        available: op('and', isAlive, op('eq', innate, literal(0))) }),
      apply('end-innate-sorcery', 'End Innate Sorcery', 'End the active bonus to spell attacks and saving throw DC.', literal(0),
        [set('innate-sorcery-active', literal(0))], { available: op('gt', innate, literal(0)) }),
      apply('armour-of-shadows', 'Armor of Shadows · Mage Armor', 'Cast Mage Armor on yourself without spending a spell slot.', literal(0),
        [set('mage-armour', literal(1))], { available: op('and', isAlive, isUnarmoured, op('gt', field('armour-of-shadows'), literal(0)), op('eq', mageArmour, literal(0))) }),
      apply('end-mage-armour', 'End Mage Armor', 'Clear the Mage Armor effect when it expires.', literal(0),
        [set('mage-armour', literal(0))], { available: op('gt', mageArmour, literal(0)) }),
    ]),
  ];
}

export function createDndLevelOneRules(edition: DndEdition): RulesetDefinition {
  const original = createDndFoundation(edition);
  const form = original.forms[0]!;
  const fields = form.fields.filter(f => f.kind !== 'derived' || !['saves', 'skills'].includes(f.groupId ?? ''));
  const actions = original.actions.map(action => {
    const skill = Object.entries(dndSkills).find(([id]) => action.id === id + '-check');
    const save = dndAbilitySchema.options.find(ability => action.id === ability + '-save');
    const bonus = skill ? testModifier(skill[1].ability, skill[0] + '-rank') : save ? testModifier(save, save + '-save-rank') : null;
    return bonus ? { ...action, check: plus(die(20), bonus) } : action;
  });
  const passive = fields.find(f => f.id === 'passive-perception');
  if (passive?.kind === 'derived') passive.formula = plus(literal(10), testModifier('wisdom', 'perception-rank'));
  for (const existing of fields) if (existing.kind !== 'derived') {
    existing.edit = 'manager';
    const maximum = existing.id === 'level' ? 1 : dndAbilitySchema.safeParse(existing.id).success ? 20 : null;
    if ('max' in existing && maximum !== null) existing.max = maximum;
  }
  const groups = [...form.groups, { id: 'combat', label: 'Combat' }, { id: 'recovery', label: 'Health and rest' },
    { id: 'magic', label: 'Spellcasting' }, { id: 'identity', label: 'Character choices' }];
  const profile: RuleField = {
    ...visible, id: 'creation-profile', label: 'Creation choices', groupId: 'identity', kind: 'custom',
    useInFormula: false, valueType: 'multiline', maxLength: 512, default: '', edit: 'manager',
  };
  fields.push(profile,
    { ...profile, id: 'biography', label: 'Biography', edit: 'owner' },
    tracked('hit-die', 'Hit Die', 'recovery', 6, 10, 8),
    tracked('health-bonus', 'Hit Point maximum adjustment', 'recovery', 0, 100, 0),
    tracked('hit-points', 'Hit Points', 'recovery', 0, 200, 8),
    tracked('temporary-hit-points', 'Temporary Hit Points', 'recovery', 0, 200, 0),
    tracked('hit-dice', 'Hit Dice remaining', 'recovery', 0, 1, 1),
    tracked('death-successes', 'Death save successes', 'recovery', 0, 3, 0),
    tracked('death-failures', 'Death save failures', 'recovery', 0, 3, 0),
    derived('hit-points-max', 'Hit Point maximum', 'recovery', 1, 200,
      op('max', literal(1), op('add', field('hit-die'), field('constitution-modifier'), field('health-bonus')))),
    { ...tracked('armour-base', 'Base Armour Class', 'combat', 10, 30, 10), kind: 'attribute' },
    { ...tracked('armour-bonus', 'Armour Class adjustment', 'combat', -10, 20, 0), kind: 'attribute' },
    derived('armour-class', 'Armour Class', 'combat', 0, 50, op('max', literal(0),
      op('add', field('armour-base'), field('armour-bonus'),
        op('if', op('and', op('gt', field('armour-base'), literal(10)), enoughWind), literal(1), literal(0)),
        op('if', op('lt', field('armour-base'), literal(13)), field('dexterity-modifier'), literal(0))))),
    tracked('initiative-rank', 'Initiative proficiency', 'combat', 0, 1, 0),
    derived('initiative', 'Initiative', 'combat', -5, 7, testModifier('dexterity', 'initiative-rank')),
    tracked('speed', 'Walking speed (ft.)', 'combat', 0, 120, 30),
    { ...tracked('gold', 'Gold pieces', 'identity', 0, 100000, 0), edit: 'owner' },
    tracked('spell-slots', 'First-level slots remaining', 'magic', 0, 2, 0),
    tracked('spell-slots-max', 'First-level slot maximum', 'magic', 0, 2, 0),
    tracked('spell-ability', 'Spellcasting ability (1 INT · 2 CHA)', 'magic', 0, 2, 0),
    derived('spell-dc', 'Spell save DC', 'magic', 5, 15, op('if', op('eq', field('spell-ability'), literal(0)),
      literal(5), op('add', literal(8), field('proficiency-bonus'), spellModifier))),
    tracked('second-wind', 'Second Wind uses', 'recovery', 0, 2, 0),
    tracked('second-wind-max', 'Second Wind maximum', 'recovery', 0, 2, 0),
    tracked('lay-on-hands', 'Lay on Hands pool', 'recovery', 0, 5, 0),
    tracked('lay-on-hands-max', 'Lay on Hands maximum', 'recovery', 0, 5, 0),
  );
  return {
    ...original, version: dndLevelOneVersion, name: `D&D ${edition} · Level one`,
    description: 'First-level rules for Fighter, Rogue, Wizard and Paladin, with a bounded SRD origin and background selection.',
    license: 'CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/ · Level-one rules adapted for EVERDOOR',
    forms: [{ ...form, label: 'Level-one character', fields, groups }], actions: [...actions, ...levelOneActions(edition)],
    itemPolicy: {
      categories: [{ id: 'weapon', label: 'Weapon' }, { id: 'armour', label: 'Armour' },
        { id: 'supply', label: 'Supply' }, { id: 'container', label: 'Container' }],
      slots: [{ id: 'armour', label: 'Armour' }, { id: 'main-hand', label: 'Main hand' }, { id: 'off-hand', label: 'Off hand' }],
      properties: [], currencies: ['gold'], allowWeight: true,
    },
  };
}

export function createDndExpandedLevelOneRules(edition: DndEdition): RulesetDefinition {
  const foundation = createDndLevelOneRules(edition);
  const form = foundation.forms[0]!;
  const grade = field('armour-grade');
  const dexterity = field('dexterity-modifier');
  const unarmoured = field('unarmoured-defence');
  const shield = op('gt', field('shield-equipped'), literal(0));
  const unarmouredBonus = op('if', op('eq', unarmoured, literal(1)), field('constitution-modifier'),
    op('if', op('and', op('eq', unarmoured, literal(2)), op('not', shield)), field('wisdom-modifier'),
      op('if', op('eq', unarmoured, literal(3)), literal(3), literal(0))));
  const unarmouredBase = op('max', plus(literal(10), unarmouredBonus),
    op('if', op('gt', field('mage-armour'), literal(0)), literal(13), literal(10)));
  const wisdom = field('wisdom-modifier');
  const casterModifier = op('if', op('eq', field('spell-ability'), literal(3)), wisdom, spellModifier);
  const replacements = new Map<string, RuleField>([
    ['hit-die', tracked('hit-die', 'Hit Die', 'recovery', 6, 12, 8)],
    ['spell-ability', tracked('spell-ability', 'Spellcasting ability (1 INT · 2 CHA · 3 WIS)', 'magic', 0, 3, 0)],
    ['spell-dc', derived('spell-dc', 'Spell save DC', 'magic', 5, 16, op('if', op('eq', field('spell-ability'), literal(0)),
      literal(5), op('add', literal(8), field('proficiency-bonus'), casterModifier, field('innate-sorcery-active'))))],
    ['armour-class', derived('armour-class', 'Armour Class', 'combat', 0, 50, op('max', literal(0),
      op('add', field('armour-bonus'),
        op('if', op('eq', grade, literal(0)), plus(unarmouredBase, dexterity),
          plus(field('armour-base'), op('if', op('eq', grade, literal(1)), dexterity,
            op('if', op('eq', grade, literal(2)), op('min', dexterity, literal(2)), literal(0))))),
        op('if', op('and', op('gt', grade, literal(0)), enoughWind), literal(1), literal(0)))))],
  ]);
  form.fields = form.fields.map(existing => replacements.get(existing.id) ?? existing);
  form.fields.push(
    { ...tracked('armour-grade', 'Armour grade', 'combat', 0, 3, 0), kind: 'attribute' },
    { ...tracked('shield-equipped', 'Shield equipped', 'combat', 0, 1, 0), kind: 'attribute' },
    tracked('unarmoured-defence', 'Unarmoured defense method', 'combat', 0, 3, 0),
    tracked('martial-arts-die', 'Martial Arts die', 'combat', 0, 6, 0),
    tracked('fiend-patron', 'Fiend patron', 'magic', 0, 1, 0),
    tracked('armour-of-shadows', 'Armor of Shadows', 'magic', 0, 1, 0),
    tracked('mage-armour', 'Mage Armor active', 'magic', 0, 1, 0),
    tracked('innate-sorcery-active', 'Innate Sorcery active', 'magic', 0, 1, 0),
    tracked('thaumaturge', 'Divine Order · Thaumaturge', 'magic', 0, 1, 0),
    tracked('magician', 'Primal Order · Magician', 'magic', 0, 1, 0),
    { id: 'damage-traits', label: 'Damage traits', groupId: 'combat', kind: 'custom', valueType: 'multiline', read: 'manager',
      edit: 'manager', useInFormula: false, maxLength: 512, default: '{"resistances":[],"immunities":[],"vulnerabilities":[]}' },
  );
  const pools = [
    ['pact-slots', 'Pact Magic slots', 'magic', 1], ['rage', 'Rage uses', 'recovery', 2],
    ['bardic-inspiration', 'Bardic Inspiration uses', 'recovery', 5], ['arcane-recovery', 'Arcane Recovery uses', 'magic', 1],
    ['hunters-mark', 'Favored Enemy uses', 'magic', 2], ['innate-sorcery', 'Innate Sorcery uses', 'magic', 2],
  ] as const;
  for (const [id, label, group, maximum] of pools) form.fields.push(
    tracked(id, label, group, 0, maximum, 0), tracked(id + '-max', label + ' maximum', group, 0, maximum, 0),
  );
  if (edition === '2024') form.fields.push(
    derived('rage-after-short-rest', 'Rage after a short rest', 'recovery', 0, 2,
      op('min', field('rage-max'), plus(field('rage'), literal(1)))),
    derived('second-wind-after-short-rest', 'Second Wind after a short rest', 'recovery', 0, 2,
      op('min', maxWind, plus(secondWind, literal(1)))),
  );
  const skills = foundation.actions.slice(0, createDndFoundation(edition).actions.length).map(action => {
    const skill = action.id.replace(/-check$/, '');
    if (!['arcana', 'nature', 'religion'].includes(skill)) return action;
    const feature = skill === 'arcana' ? op('or', op('gt', field('thaumaturge'), literal(0)), op('gt', field('magician'), literal(0)))
      : op('gt', field(skill === 'religion' ? 'thaumaturge' : 'magician'), literal(0));
    return { ...action, check: plus(die(20), plus(testModifier('intelligence', skill + '-rank'),
      op('if', feature, op('max', literal(1), wisdom), literal(0)))) };
  });
  return {
    ...foundation, version: dndExpandedLevelOneVersion, name: `D&D ${edition} · Level one expanded`,
    description: 'First-level character creation for twelve SRD classes, with class-specific checks, resources, magic and a bounded equipment catalog.',
    actions: [...skills, ...levelOneActions(edition, true)],
    states: [{ id: 'rage-active', label: 'Raging', description: 'The current Rage is active.', icon: 'flame', read: 'owner' }],
  };
}

export function createDndFighterProgressionRules(edition: DndEdition): RulesetDefinition {
  const expanded = createDndExpandedLevelOneRules(edition);
  const form = expanded.forms[0]!;
  const levels = field('level');
  const constitution = field('constitution-modifier');
  const secondLevel = op('eq', levels, literal(2));
  const hitPointsAdded = op('max', literal(1), plus(field('fighter-level-two-hit-die'), constitution));
  const restoringSurge = set('action-surge', field('action-surge-max'));
  const restoredDice = edition === '2014' ? op('min', levels, plus(field('hit-dice'), literal(1))) : levels;
  const fields = form.fields.map((value): RuleField => {
    if (value.id === 'level' && value.kind === 'attribute') return { ...value, edit: 'readonly', max: 2 };
    if (value.id === 'proficiency-bonus' && value.kind === 'derived') return { ...value, formula: literal(2) };
    if (value.id === 'creation-profile') return { ...value, edit: 'readonly' };
    if (value.id === 'hit-dice' && value.kind === 'resource') return { ...value, max: 2 };
    if (value.id === 'hit-points-max' && value.kind === 'derived') return {
      ...value, formula: plus(value.formula, op('if', secondLevel, plus(hitPointsAdded, field('health-bonus-per-level')), literal(0))),
    };
    return value;
  });
  fields.push(
    { ...tracked('fighter-level-two-hit-die', 'Level-up Hit Die result', 'recovery', 0, 10, 0), kind: 'attribute', edit: 'readonly' },
    { ...tracked('health-bonus-per-level', 'Health bonus per added level', 'recovery', 0, 2, 0), kind: 'attribute', edit: 'readonly' },
    { ...tracked('action-surge', 'Action Surge remaining', 'recovery', 0, 1, 0), edit: 'readonly' },
    derived('action-surge-max', 'Action Surge maximum', 'recovery', 0, 1, op('if', secondLevel, literal(1), literal(0))),
  );
  const actions = expanded.actions.map(action => {
    if (action.id !== 'short-rest' && action.id !== 'long-rest' && !action.id.startsWith('spend-hit-die-')) return action;
    const long = action.id === 'long-rest';
    return {
      ...action, ...(long && { description: 'Recover Hit Points, Hit Dice and supported resources by the edition rules.' }),
      outcomes: action.outcomes.map(outcome => ({
        ...outcome, effects: [...outcome.effects.map(effect => long && 'fieldId' in effect && effect.fieldId === 'hit-dice'
          ? set('hit-dice', restoredDice) : effect), restoringSurge],
      })),
    };
  });
  const surgeDescription = dndFighterSecondLevel[edition].additionalMagicAction
    ? 'Spend one use to take one additional action on your turn.'
    : 'Spend one use to take one additional non-Magic action on your turn.';
  actions.push(apply('action-surge', 'Action Surge', surgeDescription, literal(0), [], {
    available: op('and', isAlive, secondLevel), costs: [{ fieldId: 'action-surge', amount: 1 }],
  }));
  return {
    ...expanded, version: dndFighterProgressionVersion, name: `D&D ${edition} · Fighter advancement`,
    description: 'Expanded first-level rules and single-class Fighter advancement to second level.',
    forms: [{ ...form, label: 'D&D character', fields }], actions,
  };
}

export function createDndFighterSubclassRules(edition: DndEdition): RulesetDefinition {
  const prior = createDndFighterProgressionRules(edition);
  const form = prior.forms[0]!;
  const level = field('level');
  const champion = op('eq', field('fighter-champion'), literal(1));
  const strength = field('strength-modifier');
  const constitution = field('constitution-modifier');
  const cantrip = prior.actions.find(action => action.id === 'spell-attack')!;
  if (cantrip.check.op !== 'add' || !cantrip.check.args[1]) throw new Error('D&D spell attack bonus is missing');
  const spellAttackBonus = cantrip.check.args[1];
  const thirdLevelHealth = op('if', op('eq', level, literal(3)),
    plus(op('max', literal(1), plus(field('fighter-level-three-hit-die'), constitution)), field('health-bonus-per-level')), literal(0));
  const fields = form.fields.map((value): RuleField => {
    if (value.id === 'level' && value.kind === 'attribute') return { ...value, kind: 'resource', max: 3 };
    if (value.id === 'hit-dice' && value.kind === 'resource') return { ...value, max: 3 };
    if (value.kind === 'attribute' && ['fighter-level-two-hit-die', 'health-bonus-per-level'].includes(value.id)) return { ...value, kind: 'resource' };
    if (value.id === 'hit-points-max' && value.kind === 'derived' && value.formula.op === 'add') {
      const [base] = value.formula.args;
      const second = op('if', op('gte', level, literal(2)),
        plus(op('max', literal(1), plus(field('fighter-level-two-hit-die'), constitution)), field('health-bonus-per-level')), literal(0));
      return { ...value, formula: op('add', base!, second, thirdLevelHealth) };
    }
    if (value.id === 'action-surge-max' && value.kind === 'derived') return {
      ...value, formula: op('if', op('gte', level, literal(2)), literal(1), literal(0)),
    };
    return value;
  });
  fields.push(
    { ...tracked('fighter-level-three-hit-die', 'Third-level Hit Die result', 'recovery', 0, 10, 0), edit: 'readonly' },
    { ...tracked('fighter-champion', 'Champion subclass', 'identity', 0, 1, 0), edit: 'readonly' },
    derived('spell-attack-bonus', 'Spell attack bonus', 'magic', -3, 7, spellAttackBonus),
  );
  const criticalFloor = op('sub', literal(20), field('fighter-champion'));
  const actions = prior.actions.map(action => {
    if (action.id === 'action-surge') return { ...action, available: op('and', isAlive, op('gte', level, literal(2))) };
    const spell = ['spell-attack', 'guiding-bolt-attack'].includes(action.id);
    const weapon = action.id.startsWith('weapon-attack-');
    if (!spell && !weapon || action.check.op !== 'add') return action;
    const bonus = spell ? field('spell-attack-bonus') : action.check.args[1]!;
    const adjusted = attack(action.id, action.label, bonus, action.available, weapon ? criticalFloor : undefined);
    return { ...action, check: adjusted.check, outcomes: adjusted.outcomes };
  });
  actions.push(attack('unarmed-attack', 'Unarmed Strike · damage option',
    plus(strength, field('proficiency-bonus')), op('and', isAlive, champion), criticalFloor));
  return {
    ...prior, version: dndFighterSubclassVersion, name: `D&D ${edition} · Fighter subclasses`,
    description: 'Expanded first-level rules and Fighter advancement through level three with the SRD Champion.',
    forms: [{ ...form, fields }], actions,
  };
}

export function createDndExecutionRules(edition: DndEdition): RulesetDefinition {
  const prior = createDndFighterSubclassRules(edition);
  const form = prior.forms[0]!;
  const level = field('level');
  const constitution = field('constitution-modifier');
  const healthGain = (at: number, id: string) => op('if', op('gte', level, literal(at)),
    plus(op('max', literal(1), plus(field(id), constitution)), field('health-bonus-per-level')), literal(0));
  const fields = form.fields.map((value): RuleField => {
    if (value.kind === 'resource' && ['level', 'hit-dice'].includes(value.id)) return { ...value, max: 5 };
    if (value.kind === 'derived' && value.id === 'proficiency-bonus')
      return { ...value, max: 3, formula: op('if', op('gte', level, literal(5)), literal(3), literal(2)) };
    if (value.kind === 'derived' && value.id === 'hit-points-max')
      return { ...value, formula: op('add',
        op('max', literal(1), op('add', field('hit-die'), constitution, field('health-bonus'))),
        healthGain(2, 'fighter-level-two-hit-die'), healthGain(3, 'fighter-level-three-hit-die'),
        healthGain(4, 'level-four-hit-die'), healthGain(5, 'level-five-hit-die')) };
    if (edition === '2024' && value.kind === 'resource' && ['second-wind', 'second-wind-max'].includes(value.id))
      return { ...value, max: 3 };
    if (edition === '2024' && value.kind === 'derived' && value.id === 'second-wind-after-short-rest')
      return { ...value, max: 3 };
    return value;
  });
  fields.push(
    { ...tracked('level-four-hit-die', 'Fourth-level Hit Die result', 'recovery', 0, 10, 0), edit: 'readonly' },
    { ...tracked('level-five-hit-die', 'Fifth-level Hit Die result', 'recovery', 0, 10, 0), edit: 'readonly' },
  );
  const recoveredDice = edition === '2014'
    ? op('min', level, plus(field('hit-dice'), op('if', op('gte', level, literal(4)), literal(2), literal(1))))
    : level;
  const actions = prior.actions.map(action => action.id !== 'long-rest' ? action : {
    ...action,
    outcomes: action.outcomes.map(outcome => ({ ...outcome, effects: outcome.effects.map(effect =>
      'fieldId' in effect && effect.fieldId === 'hit-dice' ? set('hit-dice', recoveredDice) : effect) })),
  });
  return { ...prior, version: dndExecutionVersion, name: 'D&D ' + edition + ' · Fighter level 5', actions,
    description: 'Server-reviewed Fighter advancement through level 5. Ability increases and Hit Dice apply to the live sheet.',
    forms: [{ ...form, fields }] };
}
