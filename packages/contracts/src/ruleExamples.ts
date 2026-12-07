import type { CharacterSheetField } from '@nri/contracts/characters';
import type { CharacterSheetView } from '@nri/contracts/character-persistence';
import { audienceRank } from '#rule-compiler';
import { createDndExpandedLevelOneRules, createDndExecutionRules, createDndFighterProgressionRules, createDndFighterSubclassRules, createDndFoundation, createDndLevelOneRules } from '#dnd-rulesets';
import type { RuleAction, RuleAudience, RuleExpr, RuleField, RuleForm, RuleOp, RulesetDefinition } from '#rule-format';

export function projectRuleForm(form: RuleForm, viewer: RuleAudience): CharacterSheetView['form'] {
  const fields: CharacterSheetField[] = [];
  for (const f of form.fields) {
    if (audienceRank[f.read] > audienceRank[viewer]) continue;
    const meta = {
      id: f.id,
      label: f.label,
      edit: f.edit,
      editable: f.edit !== 'readonly' && (viewer === 'manager' || (viewer === 'owner' && f.edit === 'owner')),
      ...(f.description !== undefined ? { description: f.description } : {}),
      ...(f.groupId ? { groupId: f.groupId } : {}),
      ...(f.display ? { display: f.display } : {}),
    };
    if (f.kind === 'derived')
      fields.push({ ...meta, kind: 'derived', edit: 'readonly', editable: false, min: f.min, max: f.max });
    else if (f.kind !== 'custom') fields.push({ ...meta, kind: f.kind, min: f.min, max: f.max });
    else if (f.valueType === 'integer')
      fields.push({ ...meta, kind: 'custom', valueType: 'integer', min: f.min, max: f.max });
    else if (f.valueType === 'boolean') fields.push({ ...meta, kind: 'custom', valueType: 'boolean' });
    else if (f.valueType === 'choice')
      fields.push({ ...meta, kind: 'custom', valueType: 'choice', options: f.options.map((o) => ({ ...o })) });
    else
      fields.push({
        ...meta,
        kind: 'custom',
        valueType: 'text',
        maxLength: f.maxLength,
        multiline: f.valueType === 'multiline',
      });
  }
  return {
    id: form.id,
    label: form.label,
    fields,
    equipmentSlots: [],
    groups: form.groups.filter((g) => fields.some((f) => f.groupId === g.id)).map((g) => ({ ...g })),
  };
}

const literal = (value: number): RuleExpr => ({ op: 'literal', value });
const field = (fieldId: string): RuleExpr => ({ op: 'field', fieldId });
const op = (op: RuleOp, ...args: RuleExpr[]): RuleExpr => ({ op, args });
const score: RuleExpr = { op: 'score' },
  difficulty: RuleExpr = { op: 'difficulty' };
const stats = { groupId: 'training', read: 'owner', edit: 'owner', useInFormula: true } as const;
const trait = (
  id: string,
  label: string,
  kind: 'attribute' | 'skill' | 'resource',
  max: number,
  value: number,
): Extract<RuleField, { kind: 'attribute' | 'skill' | 'resource' }> => ({
  id,
  label,
  kind,
  ...stats,
  min: 0,
  max,
  default: value,
  groupId: kind === 'resource' ? 'supplies' : 'training',
});
const derived = (id: string, label: string, min: number, max: number, formula: RuleExpr): RuleField => ({
  ...stats,
  id,
  label,
  kind: 'derived',
  edit: 'readonly',
  min,
  max,
  formula,
});
const groups = () => [
  { id: 'training', label: 'Training' },
  { id: 'supplies', label: 'Supplies' },
];
const rest = (formId: string, resourceId: string, max: number): RuleAction => ({
  id: 'recover',
  formId,
  label: 'Gather strength',
  description: 'Restore one point before setting out again.',
  audience: 'owner',
  automation: 'auto',
  available: op('lt', field(resourceId), literal(max)),
  costs: [],
  check: literal(1),
  difficulty: 0,
  outcomes: [
    {
      id: 'rested',
      label: 'Rested',
      effects: [
        { type: 'resource', fieldId: resourceId, value: literal(1) },
        { type: 'removeState', stateId: 'focused' },
      ],
    },
  ],
});

export type RuleTemplate = 'blank' | 'lantern' | 'tide' | 'pool';

export function createRulesetExample(
  packageId: string,
  name?: string,
  template: RuleTemplate = 'lantern',
): RulesetDefinition {
  const formId = template === 'tide' ? 'survey-log' : template === 'lantern' ? 'guild-member' : 'traveller';
  const base: RulesetDefinition = {
    packageId,
    name:
      name ?? { blank: 'Untitled rules', lantern: 'Ember Guild', tide: 'Tide Survey', pool: 'Glass Chorus' }[template],
    author: 'EVERDOOR',
    language: 'en',
    version: '1.0.0',
    formatVersion: 2,
    semanticsVersion: 2,
    origin: 'Original EVERDOOR example',
    license: 'Original project content; see package author for reuse terms.',
    description: '',
    forms: [],
    actions: [],
    states: [],
  };
  const form: RuleForm = {
    id: formId,
    label: template === 'tide' ? 'Survey log' : template === 'lantern' ? 'Guild member' : 'Traveller',
    groups: groups(),
    fields: [],
  };
  base.forms.push(form);
  if (template === 'blank') {
    form.fields.push(trait('ability', 'Ability', 'attribute', 10, 1));
    return base;
  }
  base.states.push({
    id: 'focused',
    label: 'Focused',
    description: 'Mark the character until they gather strength.',
    icon: 'star',
    read: 'owner',
  });
  let resourceId: string, maximum: number, action: RuleAction;
  if (template === 'lantern') {
    base.description = 'Carry lanterns through the border mist. Resolve and wardcraft add to a twenty-sided check.';
    resourceId = 'embers';
    maximum = 12;
    form.fields.push(
      {
        ...stats,
        id: 'calling',
        label: 'Calling',
        kind: 'custom',
        valueType: 'choice',
        default: 'warden',
        options: [
          { id: 'warden', label: 'Warden' },
          { id: 'scribe', label: 'Scribe' },
        ],
      },
      trait('resolve', 'Resolve', 'attribute', 8, 4),
      trait('wardcraft', 'Wardcraft', 'skill', 5, 3),
      trait(resourceId, 'Embers', 'resource', maximum, 9),
      derived('ward', 'Ward', 0, 13, op('add', field('resolve'), field('wardcraft'))),
    );
    action = {
      id: 'ward-light',
      label: 'Hold the lantern',
      description: 'Steady the flame against the gathering mist.',
      formId,
      audience: 'owner',
      automation: 'auto',
      difficulty: 15,
      costs: [{ fieldId: resourceId, amount: 1 }],
      check: op('add', { op: 'dice', count: 1, sides: 20 }, field('ward')),
      outcomes: [
        {
          id: 'brilliant',
          label: 'Brilliant ward',
          when: op('gte', score, op('add', difficulty, literal(5))),
          effects: [{ type: 'addState', stateId: 'focused' }],
        },
        {
          id: 'steady',
          label: 'Steady ward',
          when: op('gte', score, difficulty),
          effects: [{ type: 'message', text: 'The flame holds.' }],
        },
        { id: 'flicker', label: 'Flickering ward', effects: [] },
      ],
    };
  } else if (template === 'tide') {
    base.description = 'Survey a drowned station. Roll percentile dice at or below the calibrated signal.';
    resourceId = 'charge';
    maximum = 8;
    form.fields.push(
      {
        ...stats,
        id: 'station',
        label: 'Station',
        kind: 'custom',
        valueType: 'text',
        maxLength: 40,
        default: 'Outer bank',
      },
      { ...stats, id: 'anchored', label: 'Anchored', kind: 'custom', valueType: 'boolean', default: true },
      { ...stats, id: 'signal', label: 'Signal', kind: 'custom', valueType: 'integer', min: -8, max: 8, default: 2 },
      trait(resourceId, 'Charge', 'resource', maximum, 6),
      { ...trait('drift', 'Drift', 'resource', 6, 3), edit: 'manager' },
      derived('balance', 'Balance', -6, 8, op('sub', field('charge'), field('drift'))),
      derived('margin', 'Margin', -8, 8, op('min', field('balance'), field('signal'))),
      derived('contact', 'Contact threshold', 10, 90, op('add', literal(50), op('mul', literal(5), field('signal')))),
    );
    action = {
      id: 'probe',
      label: 'Sound the channel',
      description: 'Spend charge to sound an underwater relay.',
      formId,
      audience: 'owner',
      automation: 'auto',
      costs: [{ fieldId: resourceId, amount: 1 }],
      difficulty: 0,
      check: { op: 'dice', count: 1, sides: 100 },
      outcomes: [
        {
          id: 'contact',
          label: 'Contact',
          when: op('lte', score, field('contact')),
          effects: [{ type: 'addState', stateId: 'focused' }],
        },
        { id: 'static', label: 'Static', effects: [{ type: 'message', text: 'Only static answers.' }] },
      ],
    };
  } else {
    base.description = 'Sing glass bridges into resonance. Count dice showing five or six after rerolling ones once.';
    resourceId = 'breath';
    maximum = 8;
    form.fields.push(trait('rhythm', 'Rhythm', 'skill', 4, 1), trait(resourceId, 'Breath', 'resource', maximum, 5));
    action = {
      id: 'resonate',
      label: 'Resonate',
      description: 'Find a safe path with four singing stones.',
      formId,
      audience: 'owner',
      automation: 'auto',
      difficulty: 2,
      costs: [{ fieldId: resourceId, amount: 1 }],
      check: { op: 'dice', count: 4, sides: 6, rerollBelow: 2, successAt: 5 },
      outcomes: [
        {
          id: 'harmony',
          label: 'Harmony',
          when: op('gte', score, difficulty),
          effects: [{ type: 'addState', stateId: 'focused' }],
        },
        {
          id: 'echo',
          label: 'Echo',
          when: op('eq', score, literal(1)),
          effects: [{ type: 'message', text: 'One stone answers.' }],
        },
        { id: 'silence', label: 'Silence', effects: [] },
      ],
    };
  }
  base.actions.push(action, rest(formId, resourceId, maximum));
  return base;
}

export function builtInRulesets(): RulesetDefinition[] {
  const historical = [
    { ...createRulesetExample('everdoor.ember-guild', 'Ember Guild', 'lantern'), version: '2.0.0' },
    { ...createRulesetExample('everdoor.tide-survey', 'Tide Survey', 'tide'), version: '2.0.0' },
    createRulesetExample('everdoor.glass-chorus', 'Glass Chorus', 'pool'),
  ];
  const additions = [
    {name:'Beacon Wardens',currency:'crowns',unit:'Guild crowns',slot:'hand',slotLabel:'Lantern hand',weighted:true},
    {name:'Channel Keepers',currency:'scrip',unit:'Harbour scrip',slot:'rig',slotLabel:'Instrument rig',weighted:true},
    {name:'Resonance Couriers',currency:'facets',unit:'Facets',slot:'voice',slotLabel:'Resonator',weighted:false},
  ];
  return [...historical,...historical.map((source,index) => {
    const d=structuredClone(source), edition=additions[index]!;
    d.packageId += '-expedition'; d.name=edition.name; d.version='1.0.0';
    d.forms[0]!.fields.push(trait(edition.currency,edition.unit,'resource',1000,25));
    d.itemPolicy={categories:[{id:'instrument',label:'Instrument'},{id:'supply',label:'Supply'},
        {id:'keepsake',label:'Keepsake'},{id:'container',label:'Container'},{id:'weapon',label:'Weapon'},{id:'armour',label:'Armour'}],
      slots:[{id:edition.slot,label:edition.slotLabel}],properties:[{id:'potency',label:'Potency',min:0,max:10}],
      currencies:[edition.currency],allowWeight:edition.weighted};
    return d;
  }), createDndFoundation('2014'), createDndFoundation('2024'), createDndLevelOneRules('2014'), createDndLevelOneRules('2024'),
    createDndExpandedLevelOneRules('2014'), createDndExpandedLevelOneRules('2024'),
    createDndFighterProgressionRules('2014'), createDndFighterProgressionRules('2024'),
    createDndFighterSubclassRules('2014'), createDndFighterSubclassRules('2024'),
    createDndExecutionRules('2014'), createDndExecutionRules('2024')];
}
