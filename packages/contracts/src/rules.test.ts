import { describe, expect, it } from 'vitest';
import { characterPackagePinSchema } from '@nri/contracts/characters';
import { characterPersistenceResponses } from '@nri/contracts/character-persistence';
import {
  builtInRulesets,
  canonicalRulesJson,
  checkRuleActionAvailability,
  compileRuleset,
  createRulesetExample,
  defaultRuleValues,
  evaluateRuleFields,
  executeRuleAction,
  parseRuleDraft,
  projectRuleForm,
  replayRuleAction,
  ruleLimits,
  seededRuleRoll,
  simulateRuleAction,
  type RuleActionInput,
  type RuleExpr,
  type RuleOp,
  type RuleResult,
  type RulesetDefinition,
} from '@nri/contracts/rules';

const literal = (value: number | boolean): RuleExpr => ({ op: 'literal', value });
const op = (op: RuleOp, ...args: RuleExpr[]): RuleExpr => ({ op, args });
const field = (fieldId: string): RuleExpr => ({ op: 'field', fieldId });
const custom = () => createRulesetExample('author.lantern');
function inputFor(d: RulesetDefinition): RuleActionInput {
  const form = d.forms[0]!;
  return { formId: form.id, actionId: d.actions[0]!.id, states: [], values: defaultRuleValues(form) };
}
function success<T>(result: RuleResult<T>): T {
  if (!result.ok) throw Error(JSON.stringify(result.diagnostics));
  return result.value;
}
function code(result: RuleResult<unknown>) {
  if (result.ok) throw Error('Expected failure.');
  return result.diagnostics[0]!.code;
}
function run(expression: RuleExpr) {
  const d = custom();
  d.actions[0]!.check = expression;
  return executeRuleAction(d, inputFor(d), () => 6);
}

describe('typed package compiler and historical compatibility', () => {
  it('pins historical and upgraded formats separately', () => {
    const historical = {
      packageId: 'everdoor.ember-guild',
      version: '1.0.0',
      formatVersion: 1,
      semanticsVersion: 1,
      digest: 'a'.repeat(64),
    };
    expect(characterPackagePinSchema.parse(historical)).toEqual(historical);
    expect(characterPackagePinSchema.safeParse({ ...historical, semanticsVersion: 2 }).success).toBe(false);
    expect(characterPackagePinSchema.safeParse({ ...historical, formatVersion: 2, semanticsVersion: 2 }).success).toBe(
      true,
    );
    for (const d of builtInRulesets()) expect(success(compileRuleset(d))).toEqual(d);
  });
  it('keeps canonical builtin source bytes stable for each existing version', async () => {
    const expected: Record<string, string> = {
      'everdoor.ember-guild@2.0.0': 'ca2942e454190197ccc3894ebd9efdc199f0fb01ccb3186a2f60a5f687fb3721',
      'everdoor.tide-survey@2.0.0': '5822669e7d623e7b4db12c7bed3f55f77e2f07fb87d9c0763ad32279b7d98ad2',
      'everdoor.glass-chorus@1.0.0': '87f1b6b3606092c50b05b71cca48b088dbbb3bcb8168ebe61c1d393155bda48a',
    };
    for (const [key, digest] of Object.entries(expected)) {
      const d = builtInRulesets().find(p => p.packageId + '@' + p.version === key);
      expect(d, key).toBeDefined();
      const bytes = new TextEncoder().encode(canonicalRulesJson(d));
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      expect(Array.from(hash, b => b.toString(16).padStart(2, '0')).join('')).toBe(digest);
    }
  });

  it('normalizes object key order while preserving array order and immutable snapshots', () => {
    expect(canonicalRulesJson({ b: 2, a: [2, 1] })).toBe('{"a":[2,1],"b":2}');
    expect(canonicalRulesJson({ a: [1, 2], b: 2 })).not.toBe(canonicalRulesJson({ a: [2, 1], b: 2 }));
    const original = custom(),
      frozen = success(compileRuleset(original));
    original.name = 'changed';
    expect(frozen.name).toBe('Ember Guild');
    expect(Object.isFrozen(frozen.forms[0]!.fields[0])).toBe(true);
    expect(success(compileRuleset(frozen))).toBe(frozen);
  });
  it('rejects unknown structure, excessive wire depth/size, reserved identifiers and incompatible types', () => {
    const d = custom();
    expect(code(parseRuleDraft({ ...d, script: 'unsupported' }))).toBe('INVALID_SHAPE');
    expect(code(parseRuleDraft({ ...d, name: 'x'.repeat(ruleLimits.bytes + 1) }))).toBe('BUDGET_EXCEEDED');
    let deep: unknown = {};
    for (let i = 0; i < 1000; i++) deep = { child: deep };
    expect(code(compileRuleset(deep))).toBe('BUDGET_EXCEEDED');
    const cyclic: Record<string, unknown> = {};
    cyclic.child = cyclic;
    expect(code(parseRuleDraft(cyclic))).toBe('BUDGET_EXCEEDED');
    d.forms[0]!.fields[0]!.id = 'constructor';
    expect(code(compileRuleset(d))).toBe('INVALID_SHAPE');
    expect(code(run(op('add', literal(1), literal(true))))).toBe('TYPE_MISMATCH');
    expect(code(run(op('if', literal(1), literal(2), literal(3))))).toBe('TYPE_MISMATCH');
    expect(code(run(op('sub', literal(1))))).toBe('INVALID_ARITY');
  });
  it('prevents publishing a form whose default sheet cannot be evaluated', () => {
    const d = custom(),
      derived = d.forms[0]!.fields.find((f) => f.kind === 'derived')!;
    if (derived.kind !== 'derived') throw Error();
    derived.formula = op('div', literal(1), literal(0));
    const result = compileRuleset(d);
    expect(code(result)).toBe('DIVIDE_BY_ZERO');
    if (!result.ok) expect(result.diagnostics[0]!.path).toEqual(['forms', 0, 'fields', 4, 'formula']);
    expect(parseRuleDraft(d).ok).toBe(true);
  });

  it('resolves derived dependencies regardless of display order, detects cycles with a path', () => {
    const d = custom(),
      f = d.forms[0]!;
    f.fields.unshift({
      id: 'double',
      label: 'Double',
      kind: 'derived',
      read: 'owner',
      edit: 'readonly',
      useInFormula: true,
      min: 0,
      max: 50,
      formula: op('mul', literal(2), field('ward')),
    });
    const values = defaultRuleValues(f);
    expect(success(evaluateRuleFields(d, f.id, values))).toEqual({ ward: 7, double: 14 });
    const ward = f.fields.find((f) => f.id === 'ward')!;
    if (ward.kind !== 'derived') throw Error();
    ward.formula = field('double');
    const result = compileRuleset(d);
    expect(code(result)).toBe('CYCLE');
    if (!result.ok) expect(result.diagnostics[0]!.path).toContain('formula');
  });
  it('reports references, form mismatch, disabled usage and missing defaults', () => {
    expect(code(run(field('removed')))).toBe('UNKNOWN_REFERENCE');
    const d = custom();
    d.forms[0]!.fields.find((f) => f.id === 'resolve')!.useInFormula = false;
    expect(code(compileRuleset(d))).toBe('FIELD_RESTRICTED');
    const fresh = custom();
    const item = fresh.forms[0]!.fields.find((f) => f.id === 'resolve')!;
    if (item.kind === 'attribute') item.default = 40;
    expect(code(compileRuleset(fresh))).toBe('INVALID_DEFAULT');
  });
});

describe('private inputs and projected sheets', () => {
  it('rejects readable computed fields and boolean conditions that disclose private inputs', () => {
    const d = custom(),
      form = d.forms[0]!;
    const secret = form.fields.find((f) => f.id === 'resolve')!;
    secret.read = 'manager';
    secret.edit = 'manager';
    expect(code(compileRuleset(d))).toBe('PRIVATE_DEPENDENCY');
    const derived = form.fields.find((f) => f.id === 'ward')!;
    derived.read = 'manager';
    expect(code(compileRuleset(d))).toBe('PRIVATE_DEPENDENCY');
    const action = d.actions[0]!;
    action.audience = 'manager';
    expect(code(compileRuleset(d))).toBe('PRIVATE_DEPENDENCY');
  });
  it('does not disclose prior restricted state through an add/remove acknowledgement', () => {
    const d = custom();
    d.states[0]!.read = 'manager';
    expect(code(compileRuleset(d))).toBe('PRIVATE_DEPENDENCY');
  });
  it('keeps a private difficulty out of field updates, including an outcome selected by its score', () => {
    const definition = custom();
    const action = definition.actions[0]!;
    const field = definition.forms[0]!.fields.find(field => field.id === 'resolve')!;
    action.costs = [];
    action.audience = 'manager';
    action.check = literal(1);
    field.read = 'public';
    action.outcomes = [{ id: 'apply', label: 'Apply', effects: [{ type: 'set', fieldId: field.id, value: { op: 'difficulty' } }] }];
    expect(code(compileRuleset(definition))).toBe('PRIVATE_DEPENDENCY');
    action.check = { op: 'difficulty' };
    action.outcomes = [
      { id: 'apply', label: 'Apply', when: op('gt', { op: 'score' }, literal(2)), effects: [{ type: 'set', fieldId: field.id, value: literal(1) }] },
      { id: 'skip', label: 'Skip', effects: [] },
    ];
    field.read = 'owner';
    expect(code(compileRuleset(definition))).toBe('PRIVATE_DEPENDENCY');
    action.audience = 'owner';
    expect(compileRuleset(definition).ok).toBe(true);
  });
  it.each(['addState', 'removeState'] as const)('protects visible states and costs controlled by a manager difficulty (%s)', type => {
    const definition = custom();
    const action = definition.actions[0]!;
    definition.actions = [action];
    action.audience = 'manager';
    action.costs = [];
    action.check = literal(1);
    action.available = op('gt', { op: 'difficulty' }, literal(2));
    const state = definition.states[0]!;
    state.read = 'public';
    action.outcomes = [{ id: 'apply', label: 'Apply', effects: [{ type, stateId: state.id }] }];
    expect(code(compileRuleset(definition))).toBe('PRIVATE_DEPENDENCY');
    state.read = 'manager';
    expect(compileRuleset(definition).ok).toBe(true);
    action.costs = [{ fieldId: 'embers', amount: 1 }];
    expect(code(compileRuleset(definition))).toBe('PRIVATE_DEPENDENCY');
  });
  it('requires an explicitly allowed public numeric target field', () => {
    const d = custom(),
      action = d.actions[0]!;
    action.check = { op: 'target' };
    expect(code(compileRuleset(d))).toBe('INVALID_CONTEXT');
    action.targetFieldId = 'resolve';
    expect(code(compileRuleset(d))).toBe('INVALID_REFERENCE');
    d.forms[0]!.fields.find((f) => f.id === 'resolve')!.read = 'public';
    expect(code(executeRuleAction(d, inputFor(d), () => 6))).toBe('MISSING_TARGET');
    expect(success(executeRuleAction(d, { ...inputFor(d), target: 3 }, () => 6)).score).toBe(3);
    expect(code(executeRuleAction(d, { ...inputFor(d), target: 1_000_000 }, () => 6))).toBe('MISSING_TARGET');
  });
  it('filters fields, groups, defaults, formulas and edit rights from sheet definitions', () => {
    const d = custom(),
      f = d.forms[0]!;
    const owner = projectRuleForm(f, 'owner');
    expect(owner.fields.find((f) => f.id === 'ward')).not.toHaveProperty('formula');
    expect(owner.fields.find((f) => f.id === 'resolve')).not.toHaveProperty('default');
    expect(projectRuleForm(f, 'public')).toMatchObject({ fields: [], groups: [] });
    const schema = characterPersistenceResponses.sheet.shape.form;
    expect(schema.parse(owner)).toEqual(owner);
    expect(schema.parse(projectRuleForm(f, 'public')).fields).toEqual([]);
  });
});

describe('semantics 2 expressions and budgets', () => {
  it('uses a bounded fractional derived value as an authorized target and rejects excess precision', () => {
    const definition = custom();
    const form = definition.forms[0]!;
    const derived = form.fields.find(field => field.kind === 'derived')!;
    derived.formula = op('div', literal(5), literal(4));
    derived.read = 'public';
    const action = definition.actions[0]!;
    action.targetFieldId = derived.id;
    action.check = { op: 'target' };
    const input = inputFor(definition);
    const target = success(evaluateRuleFields(definition, form.id, input.values))[derived.id];
    expect(target).toBe(1.25);
    expect(success(executeRuleAction(definition, { ...input, target }, () => 1)).score).toBe(1.25);
    expect(code(executeRuleAction(definition, { ...input, target: 1.2501 }, () => 1))).toBe('MISSING_TARGET');
    input.values.embers = 1.25;
    expect(code(evaluateRuleFields(definition, form.id, input.values))).toBe('INVALID_VALUE');
  });
  it('lists only affordable actions and defers target-dependent conditions until selection', () => {
    const definition = custom();
    const action = definition.actions[0]!;
    const target = definition.forms[0]!.fields.find(field => field.id === 'resolve')!;
    target.read = 'public';
    action.targetFieldId = target.id;
    action.available = op('gt', { op: 'target' }, literal(2));
    const input = inputFor(definition);
    expect(success(checkRuleActionAvailability(definition, input))).toBe(true);
    expect(success(checkRuleActionAvailability(definition, { ...input, target: 2 }))).toBe(false);
    expect(success(checkRuleActionAvailability(definition, { ...input, target: 3 }))).toBe(true);
    expect(success(checkRuleActionAvailability(definition, { ...input, values: { ...input.values, embers: 0 } }))).toBe(false);
    expect(code(executeRuleAction(definition, input, () => 1))).toBe('MISSING_TARGET');
    expect(code(checkRuleActionAvailability(definition, { ...input, target: 100 }))).toBe('MISSING_TARGET');
  });
  it.each([
    [op('div', literal(-2), literal(3)), -0.666],
    [op('round', op('div', literal(-3), literal(2))), -2],
    [op('round', op('div', literal(3), literal(2))), 2],
    [op('abs', literal(-7)), 7],
    [op('clamp', literal(10), literal(-3), literal(4)), 4],
    [op('max', literal(1), literal(8), literal(2)), 8],
    [op('min', literal(1), literal(8), literal(-2)), -2],
    [op('if', op('and', op('not', literal(false)), op('eq', literal(3), literal(3))), literal(7), literal(8)), 7],
    [
      op('if', op('or', op('ne', literal(3), literal(3)), op('lte', literal(4), literal(3))), literal(7), literal(8)),
      8,
    ],
    [op('if', op('gt', literal(3), literal(2)), literal(7), op('div', literal(1), literal(0))), 7],
  ] as const)('calculates bounded expression %#', (expr, expected) => expect(success(run(expr)).score).toBe(expected));
  it('diagnoses zero division, intermediate overflow, invalid ranges, and untrusted stored field values', () => {
    expect(code(run(op('div', literal(1), literal(0))))).toBe('DIVIDE_BY_ZERO');
    expect(code(run(op('mul', literal(10000), literal(10000))))).toBe('OUT_OF_RANGE');
    expect(code(run(op('add', literal(1_000_000), literal(1), literal(-1))))).toBe('OUT_OF_RANGE');
    expect(code(run(op('clamp', literal(1), literal(2), literal(0))))).toBe('INVALID_RANGE');
    const d = custom(),
      input = inputFor(d);
    expect(code(executeRuleAction(d, { ...input, values: { ...input.values, injected: 3 } }, () => 4))).toBe(
      'UNKNOWN_FIELD',
    );
    expect(code(executeRuleAction(d, { ...input, values: {} }, () => 4))).toBe('INVALID_VALUE');
    expect(code(executeRuleAction(d, { ...input, states: ['missing'] }, () => 4))).toBe('INVALID_STATE');
  });
  it('bounds expression depth, aggregate nodes and potential draws before random evaluation', () => {
    let expr: RuleExpr = literal(1);
    for (let i = 0; i < ruleLimits.expressionDepth; i++) expr = op('abs', expr);
    expect(code(run(expr))).toBe('BUDGET_EXCEEDED');
    const dice: RuleExpr = { op: 'dice', count: 32, sides: 6, rerollBelow: 2 };
    expect(code(run(op('add', dice, dice, dice)))).toBe('BUDGET_EXCEEDED');
    const broad = op(
      'add',
      ...Array.from({ length: 8 }, () => op('add', ...Array.from({ length: 8 }, () => literal(1)))),
    );
    const d = custom(),
      action = d.actions[0]!;
    d.actions = Array.from({ length: 16 }, (_, i) => ({ ...action, id: 'check-' + i, check: broad }));
    expect(code(compileRuleset(d))).toBe('BUDGET_EXCEEDED');
  });
});

describe('random trace, execution and isolated simulation', () => {
  it('records each original/replacement draw, retains the best subgroup with stable ties, and replays', () => {
    const d = custom();
    d.actions[0]!.check = {
      op: 'dice',
      sides: 6,
      count: 4,
      keep: 'highest',
      keepCount: 2,
      rerollBelow: 2,
      successAt: 5,
    };
    const input = inputFor(d),
      tape = [1, 5, 4, 5, 6];
    const result = success(executeRuleAction(d, input, () => tape.shift()!));
    expect(result.dice).toEqual([{ sides: 6, initial: [1, 4, 5, 6], final: [5, 4, 5, 6], kept: [3, 0], result: 2 }]);
    expect(result.score).toBe(2);
    expect(success(replayRuleAction(d, input, result.rolls))).toEqual(result);
    expect(code(replayRuleAction(d, input, result.rolls.slice(0, -1)))).toBe('REPLAY_MISMATCH');
    expect(code(replayRuleAction(d, input, [...result.rolls, { sides: 6, value: 2 }]))).toBe('REPLAY_MISMATCH');
    expect(code(replayRuleAction(d, input, [{ sides: 6, value: 7 }]))).toBe('INVALID_DRAW');
    d.actions[0]!.check = { op: 'dice', sides: 6, count: 4, keep: 'lowest', keepCount: 2 };
    let i = 0;
    expect(success(executeRuleAction(d, input, () => [1, 6, 3, 2][i++]!)).score).toBe(3);
  });
  it('fails before rolling an unaffordable cost and leaves source state intact on invalid later effects', () => {
    const d = custom(),
      input = inputFor(d);
    input.values.embers = 0;
    expect(
      code(
        executeRuleAction(d, input, () => {
          throw Error('drawn before cost validation');
        }),
      ),
    ).toBe('INSUFFICIENT_RESOURCE');
    input.values.embers = 1;
    const action = d.actions[0]!;
    action.outcomes = [
      {
        id: 'done',
        label: 'Done',
        effects: [
          { type: 'addState', stateId: 'focused' },
          { type: 'resource', fieldId: 'embers', value: literal(-1) },
        ],
      },
    ];
    expect(code(executeRuleAction(d, input, () => 6))).toBe('EFFECT_OUT_OF_RANGE');
    expect(input.values.embers).toBe(1);
    expect(input.states).toEqual([]);
  });
  it('applies ordered changes once to a copy and validates final dependent values', () => {
    const d = custom(),
      input = inputFor(d),
      action = d.actions[0]!;
    action.outcomes = [
      {
        id: 'done',
        label: 'Done',
        effects: [
          { type: 'set', fieldId: 'resolve', value: literal(5) },
          { type: 'resource', fieldId: 'embers', value: literal(2) },
          { type: 'addState', stateId: 'focused' },
          { type: 'addState', stateId: 'focused' },
          { type: 'message', text: 'Lit.' },
        ],
      },
    ];
    const result = success(executeRuleAction(d, input, () => 4));
    expect(result.values).toMatchObject({ resolve: 5, embers: 10 });
    expect(result.states).toEqual(['focused']);
    expect(result.messages).toEqual(['Lit.']);
    expect(result.effects).toHaveLength(6);
    expect(input.values).toMatchObject({ resolve: 4, embers: 9 });
    expect(success(evaluateRuleFields(d, input.formId, result.values)).ward).toBe(8);
  });
  it('supports independent percentile, dice pool, and D20 demonstrations through one entry point', () => {
    for (const d of builtInRulesets()) {
      const input = inputFor(d),
        before = structuredClone(input);
      const stats = success(simulateRuleAction(d, input, 100, 42));
      expect(stats).toEqual(success(simulateRuleAction(d, input, 100, 42)));
      expect(Object.values(stats.outcomes).reduce((a, b) => a + b, 0)).toBe(100);
      expect(Object.values(stats.scores).reduce((a, b) => a + b, 0)).toBe(stats.trials);
      expect(Math.min(...Object.keys(stats.scores).map(Number))).toBe(stats.min);
      expect(Math.max(...Object.keys(stats.scores).map(Number))).toBe(stats.max);
      expect(stats.min).toBeLessThan(stats.max);
      expect(stats.mean).toBeGreaterThanOrEqual(stats.min);
      expect(input).toEqual(before);
      const r = success(executeRuleAction(d, input, seededRuleRoll(42)));
      expect(success(replayRuleAction(d, input, r.rolls))).toEqual(r);
      expect(code(simulateRuleAction(d, input, ruleLimits.trials + 1, 42))).toBe('BUDGET_EXCEEDED');
      expect(code(simulateRuleAction(d, input, 1, -1))).toBe('INVALID_SEED');
    }
  });
});
