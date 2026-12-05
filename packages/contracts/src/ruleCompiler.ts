import { checked, fail, validFieldValue, type RulePath } from '#rule-checks';
import { defaultRuleValues, evaluateFields, context } from '#rule-evaluation';
import {
  ruleLimits,
  rulesetDefinitionSchema,
  type RuleAction,
  type RuleAudience,
  type RuleExpr,
  type RuleField,
  type RuleForm,
  type RuleOp,
  type RuleResult,
  type RulesetDefinition,
} from '#rule-format';

// Bound a JSON tree before passing it to recursive schemas. Object identity guards also cover cyclic JS callers.
function boundInput(root: unknown) {
  const queue: { v: unknown; depth: number }[] = [{ v: root, depth: 0 }];
  let count = 0,
    characters = 0;
  while (queue.length) {
    const { v, depth } = queue.pop()!;
    if (++count > ruleLimits.inputNodes || depth > 40 || characters > ruleLimits.bytes) {
      fail('BUDGET_EXCEEDED', [], 'Package exceeds the structural input limit.');
    }
    if (typeof v === 'string') characters += v.length;
    else if (v !== null && typeof v === 'object') {
      if (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) {
        fail('INVALID_SHAPE', [], 'Expected plain JSON.');
      }
      const keys = Object.keys(v);
      if (keys.length + count + queue.length > ruleLimits.inputNodes)
        fail('BUDGET_EXCEEDED', [], 'Too many input nodes.');
      for (const key of keys) {
        characters += key.length;
        queue.push({ v: (v as Record<string, unknown>)[key], depth: depth + 1 });
      }
    } else if (v !== null && typeof v !== 'boolean' && !(typeof v === 'number' && Number.isFinite(v))) {
      fail('INVALID_SHAPE', [], 'Expected JSON data.');
    }
  }
  if (characters > ruleLimits.bytes || new TextEncoder().encode(JSON.stringify(root)).length > ruleLimits.bytes) {
    fail('BUDGET_EXCEEDED', [], 'Package exceeds the byte limit.');
  }
}

export function parseRuleDraft(input: unknown): RuleResult<RulesetDefinition> {
  const bounded = checked(() => boundInput(input));
  if (!bounded.ok) return bounded;
  const parsed = rulesetDefinitionSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      diagnostics: parsed.error.issues.slice(0, 16).map((issue) => ({
        code: 'INVALID_SHAPE',
        path: issue.path.map((p) => (typeof p === 'number' ? p : String(p))),
        message: issue.message,
      })),
    };
  return { ok: true, value: parsed.data };
}

export function canonicalRulesJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalRulesJson).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return (
      '{' +
      Object.keys(obj)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonicalRulesJson(obj[key]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value);
}

function unique<T extends { id: string }>(items: T[], path: RulePath) {
  const map = new Map<string, T>();
  items.forEach((item, index) => {
    if (map.has(item.id)) fail('DUPLICATE_ID', [...path, index, 'id'], 'IDs must be unique within this collection.');
    map.set(item.id, item);
  });
  return map;
}

export const audienceRank: Record<RuleAudience, number> = { public: 0, owner: 1, manager: 2 };
type ValueKind = 'number' | 'boolean' | 'string';
export function fieldKind(field: RuleField): ValueKind {
  if (field.kind !== 'custom' || field.valueType === 'integer') return 'number';
  return field.valueType === 'boolean' ? 'boolean' : 'string';
}
function requireType(actual: ValueKind, expected: ValueKind, path: RulePath) {
  if (actual !== expected) fail('TYPE_MISMATCH', path, 'Expected ' + expected + ', received ' + actual + '.');
}

const arity: Record<RuleOp, readonly [number, number]> = {
  add: [2, 8],
  sub: [2, 2],
  mul: [2, 8],
  div: [2, 2],
  min: [2, 8],
  max: [2, 8],
  abs: [1, 1],
  round: [1, 1],
  clamp: [3, 3],
  eq: [2, 2],
  ne: [2, 2],
  gt: [2, 2],
  lt: [2, 2],
  gte: [2, 2],
  lte: [2, 2],
  and: [2, 8],
  or: [2, 8],
  not: [1, 1],
  if: [3, 3],
};

type TypeContext = {
  fields: Map<string, RuleField>;
  states: RulesetDefinition['states'];
  phase: 'derived' | 'available' | 'check' | 'outcome';
  difficultyAudience: RuleAudience;
  sensitivity: number;
  dependencies: Set<string>;
  budget: { nodes: number };
  rolls: number;
  targetField?: string | undefined;
};
function inspect(expr: RuleExpr, c: TypeContext, path: RulePath, depth = 1): ValueKind {
  if (++c.budget.nodes > ruleLimits.nodes || depth > ruleLimits.expressionDepth)
    fail('BUDGET_EXCEEDED', path, 'Expression budget exceeded.');
  switch (expr.op) {
    case 'literal':
      return typeof expr.value === 'number' ? 'number' : 'boolean';
    case 'field': {
      const field = c.fields.get(expr.fieldId);
      if (!field) fail('UNKNOWN_REFERENCE', path, 'Unknown field ' + expr.fieldId);
      if (!field.useInFormula) fail('FIELD_RESTRICTED', path, 'This field disallows use in rules.');
      c.sensitivity = Math.max(c.sensitivity, audienceRank[field.read]);
      if (field.kind === 'derived') c.dependencies.add(field.id);
      return fieldKind(field);
    }
    case 'state': {
      const state = c.states.find((s) => s.id === expr.stateId);
      if (!state || c.phase === 'derived')
        fail('INVALID_CONTEXT', path, 'State references require an action and a defined state.');
      c.sensitivity = Math.max(c.sensitivity, audienceRank[state.read]);
      return 'boolean';
    }
    case 'score':
      if (c.phase !== 'outcome') fail('INVALID_CONTEXT', path, 'Score is available after the check.');
      return 'number';
    case 'difficulty':
      if (c.phase === 'derived') fail('INVALID_CONTEXT', path, 'Action context is unavailable.');
      c.sensitivity = Math.max(c.sensitivity, audienceRank[c.difficultyAudience]);
      return 'number';
    case 'target':
      if (c.phase === 'derived' || !c.targetField)
        fail('INVALID_CONTEXT', path, 'Action context is unavailable.');
      return 'number';
    case 'dice': {
      if (c.phase !== 'check') fail('INVALID_CONTEXT', path, 'Randomness belongs to the check expression.');
      if (
        (expr.keep !== undefined) !== (expr.keepCount !== undefined) ||
        (expr.keepCount ?? 0) > expr.count ||
        (expr.rerollBelow ?? 0) > expr.sides ||
        (expr.successAt ?? 0) > expr.sides
      ) {
        fail('INVALID_DICE', path, 'Invalid keep count, reroll threshold, or success threshold.');
      }
      c.rolls += expr.count * (expr.rerollBelow === undefined ? 1 : 2);
      if (c.rolls > ruleLimits.rolls) fail('BUDGET_EXCEEDED', path, 'Too many possible random draws.');
      return 'number';
    }
    default: {
      const [min, max] = arity[expr.op];
      if (expr.args.length < min || expr.args.length > max)
        fail('INVALID_ARITY', [...path, 'args'], 'Incorrect number of operands.');
      const types = expr.args.map((arg, i) => inspect(arg, c, [...path, 'args', i], depth + 1));
      if (expr.op === 'if') {
        requireType(types[0]!, 'boolean', [...path, 'args', 0]);
        requireType(types[2]!, types[1]!, [...path, 'args', 2]);
        return types[1]!;
      }
      if (expr.op === 'eq' || expr.op === 'ne') {
        requireType(types[1]!, types[0]!, path);
        return 'boolean';
      }
      const logical = expr.op === 'and' || expr.op === 'or' || expr.op === 'not';
      types.forEach((t, i) => requireType(t, logical ? 'boolean' : 'number', [...path, 'args', i]));
      return logical || ['gt', 'gte', 'lt', 'lte'].includes(expr.op) ? 'boolean' : 'number';
    }
  }
}

function inspectForm(form: RuleForm, p: RulePath, budget: { nodes: number }) {
  const groups = unique(form.groups, [...p, 'groups']);
  const fields = unique(form.fields, [...p, 'fields']);
  const dependencies = new Map<string, Set<string>>();
  for (const [i, field] of form.fields.entries()) {
    const path = [...p, 'fields', i];
    if (field.groupId && !groups.has(field.groupId))
      fail('UNKNOWN_REFERENCE', [...path, 'groupId'], 'Unknown sheet group.');
    if (field.edit === 'owner' && field.read === 'manager')
      fail('INVALID_POLICY', path, 'Editing requires read access.');
    if ('min' in field && field.min > field.max) fail('INVALID_RANGE', path, 'Minimum exceeds maximum.');
    if (field.kind === 'custom' && field.valueType === 'choice') unique(field.options, [...path, 'options']);
    if (field.kind !== 'derived') {
      if (!validFieldValue(field, field.default))
        fail('INVALID_DEFAULT', [...path, 'default'], 'Default does not satisfy field constraints.');
      continue;
    }
    const ctx: TypeContext = {
      fields,
      states: [],
      phase: 'derived',
      difficultyAudience: 'public',
      budget,
      sensitivity: 0,
      dependencies: new Set(),
      rolls: 0,
    };
    requireType(inspect(field.formula, ctx, [...path, 'formula']), 'number', path);
    if (ctx.sensitivity > audienceRank[field.read])
      fail('PRIVATE_DEPENDENCY', path, 'A derived value would reveal a restricted field.');
    dependencies.set(field.id, ctx.dependencies);
  }
  const done = new Set<string>(),
    active = new Set<string>();
  function visit(id: string) {
    if (active.has(id))
      fail(
        'CYCLE',
        [...p, 'fields', form.fields.findIndex((f) => f.id === id), 'formula'],
        'Cycle: ' + [...active, id].join(' → '),
      );
    if (done.has(id)) return;
    active.add(id);
    for (const next of dependencies.get(id) ?? []) visit(next);
    active.delete(id);
    done.add(id);
  }
  for (const id of dependencies.keys()) visit(id);
  const defaults = checked(() =>
    evaluateFields(
      form,
      defaultRuleValues(form),
      context(() => fail('INVALID_CONTEXT', p, 'Unexpected random draw in sheet defaults.'), [], 0),
    ),
  );
  if (!defaults.ok) {
    const diagnostic = defaults.diagnostics[0]!;
    const index = form.fields.findIndex((f) => f.id === diagnostic.path[1]);
    fail(diagnostic.code, index < 0 ? p : [...p, 'fields', index, 'formula'], diagnostic.message);
  }
}

function inspectAction(action: RuleAction, definition: RulesetDefinition, path: RulePath, budget: { nodes: number }) {
  const form = definition.forms.find((f) => f.id === action.formId);
  if (!form) fail('UNKNOWN_REFERENCE', [...path, 'formId'], 'Unknown character form.');
  const fields = new Map(form.fields.map((f) => [f.id, f]));
  const c: TypeContext = {
    fields,
    states: definition.states,
    phase: 'available',
    // A manager action may read the campaign's private difficulty or a private per-command override.
    difficultyAudience: action.audience === 'manager' ? 'manager' : 'public',
    sensitivity: 0,
    dependencies: new Set(),
    rolls: 0,
    budget,
    targetField: action.targetFieldId,
  };
  if (action.targetFieldId) {
    const target = fields.get(action.targetFieldId);
    if (!target || target.read !== 'public' || !target.useInFormula || fieldKind(target) !== 'number') {
      fail(
        'INVALID_REFERENCE',
        [...path, 'targetFieldId'],
        'Targets require a public numeric field allowed in formulas.',
      );
    }
  }
  if (action.available) requireType(inspect(action.available, c, [...path, 'available']), 'boolean', path);
  const writes: RuleAudience[] = [];
  const costIds = new Set<string>();
  for (const [i, cost] of action.costs.entries()) {
    const f = fields.get(cost.fieldId);
    if (f?.kind !== 'resource' || !f.useInFormula || costIds.has(f.id))
      fail('INVALID_COST', [...path, 'costs', i], 'Cost requires a distinct permitted resource.');
    c.sensitivity = Math.max(c.sensitivity, audienceRank[f.read]);
    writes.push(f.read);
    costIds.add(f.id);
  }
  c.phase = 'check';
  requireType(inspect(action.check, c, [...path, 'check']), 'number', path);
  unique(action.outcomes, [...path, 'outcomes']);
  c.phase = 'outcome';
  for (const [i, outcome] of action.outcomes.entries()) {
    const p = [...path, 'outcomes', i];
    if (!outcome.when !== (i === action.outcomes.length - 1))
      fail('OUTCOME_ORDER', p, 'Only the last outcome must be unconditional.');
    if (outcome.when) requireType(inspect(outcome.when, c, [...p, 'when']), 'boolean', p);
    for (const [j, e] of outcome.effects.entries()) {
      const ep = [...p, 'effects', j];
      if (e.type === 'message') continue;
      if ('stateId' in e) {
        const state = definition.states.find((s) => s.id === e.stateId);
        if (!state) fail('UNKNOWN_REFERENCE', ep, 'Unknown state.');
        writes.push(state.read);
        c.sensitivity = Math.max(c.sensitivity, audienceRank[state.read]);
      } else {
        const field = fields.get(e.fieldId);
        if (!field || field.kind === 'derived' || (e.type === 'resource' && field.kind !== 'resource'))
          fail('INVALID_EFFECT', ep, 'Invalid field for this effect.');
        writes.push(field.read);
        c.sensitivity = Math.max(c.sensitivity, audienceRank[field.read]);
        requireType(inspect(e.value, c, [...ep, 'value']), fieldKind(field), ep);
      }
    }
  }
  if (c.sensitivity > audienceRank[action.audience] || writes.some((rank) => audienceRank[rank] < c.sensitivity)) {
    fail('PRIVATE_DEPENDENCY', path, 'Action result or effects would reveal restricted data.');
  }
}

const compiledDefinitions = new WeakSet<RulesetDefinition>();

// Zod has already detached and bounded this tree. Freeze only validated copies and allow collection with the caller.
function freezeDefinition(value: object) {
  for (const child of Object.values(value)) {
    if (child !== null && typeof child === 'object') freezeDefinition(child);
  }
  Object.freeze(value);
}

export function compileRuleset(input: unknown): RuleResult<RulesetDefinition> {
  if (typeof input === 'object' && input !== null && compiledDefinitions.has(input as RulesetDefinition)) {
    return { ok: true, value: input as RulesetDefinition };
  }
  const parsed = parseRuleDraft(input);
  if (!parsed.ok) return parsed;
  return checked(() => {
    const d = parsed.value,
      budget = { nodes: 0 };
    unique(d.forms, ['forms']);
    unique(d.actions, ['actions']);
    unique(d.states, ['states']);
    d.forms.forEach((f, i) => inspectForm(f, ['forms', i], budget));
    for (const currency of d.itemPolicy?.currencies ?? []) {
      if (!d.forms.some(form=>form.fields.some(f=>f.id===currency&&f.kind==='resource'&&f.read!=='manager'&&f.edit==='owner')))
        fail('INVALID_REFERENCE',['itemPolicy','currencies'],'A currency must reference an owner-accessible resource.');
    }
    d.actions.forEach((a, i) => inspectAction(a, d, ['actions', i], budget));
    freezeDefinition(d);
    compiledDefinitions.add(d);
    return d;
  });
}
