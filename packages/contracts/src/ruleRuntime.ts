import { compileRuleset } from '#rule-compiler';
import { checked, fail, RuleFault, validFieldValue, type RulePath } from '#rule-checks';
import {
  numeric,
  evalNode,
  context,
  evaluateFields,
  type RuleRoll,
  type RuleTrace,
  type RuleDraw,
  type RuleDice,
} from '#rule-evaluation';
export { defaultRuleValues, type RuleRoll, type RuleTrace, type RuleDraw, type RuleDice } from '#rule-evaluation';
import {
  ruleLimits,
  type RuleAction,
  type RuleForm,
  type RuleResult,
  type RulesetDefinition,
  type RuleValue,
  type RuleValues,
} from '#rule-format';

export type RuleActionInput = {
  formId: string;
  actionId: string;
  values: RuleValues;
  states: string[];
  difficulty?: number | undefined;
  target?: number | undefined;
};
export type RuleChange = {
  type: 'cost' | 'set' | 'resource' | 'addState' | 'removeState' | 'message';
  id: string;
  before?: RuleValue;
  after?: RuleValue;
};
export type RuleExecution = {
  values: RuleValues;
  states: string[];
  rolls: RuleDraw[];
  dice: RuleDice[];
  score: number;
  outcomeId: string;
  messages: string[];
  effects: RuleChange[];
  trace: RuleTrace[];
};

function getForm(d: RulesetDefinition, formId: string): RuleForm {
  return d.forms.find((f) => f.id === formId) ?? fail('UNKNOWN_REFERENCE', ['formId'], 'Unknown character form.');
}

export function evaluateRuleFields(
  definition: RulesetDefinition,
  formId: string,
  values: RuleValues,
): RuleResult<Record<string, number>> {
  const compiled = compileRuleset(definition);
  if (!compiled.ok) return compiled;
  return checked(() =>
    evaluateFields(
      getForm(compiled.value, formId),
      values,
      context(() => fail('INVALID_CONTEXT', [], 'Unexpected random draw.'), [], 0),
    ),
  );
}

function selectAction(d: RulesetDefinition, input: RuleActionInput): RuleAction {
  const action = d.actions.find((a) => a.id === input.actionId && a.formId === input.formId);
  if (!action) fail('UNKNOWN_REFERENCE', ['actionId'], 'Unknown action for this form.');
  return action;
}

function prepareAction(d: RulesetDefinition, input: RuleActionInput, roll: RuleRoll, listing: boolean) {
  const action = selectAction(d, input),
    form = getForm(d, input.formId);
  const values = { ...input.values };
  if (
    !Array.isArray(input.states) ||
    input.states.length > d.states.length ||
    new Set(input.states).size !== input.states.length ||
    input.states.some((id) => !d.states.some((s) => s.id === id))
  )
    fail('INVALID_STATE', ['states'], 'Unknown or repeated state.');
  const difficulty = input.difficulty ?? action.difficulty;
  if (!Number.isInteger(difficulty) || Math.abs(difficulty) > ruleLimits.numeric)
    fail('INVALID_VALUE', ['difficulty'], 'Expected a bounded integer.');
  if (action.targetFieldId) {
    const f = form.fields.find((f) => f.id === action.targetFieldId)!;
    if (!(listing && input.target === undefined) && !validFieldValue(f, input.target))
      fail('MISSING_TARGET', ['target'], 'Expected an authorized target value.');
  } else if (input.target !== undefined) fail('INVALID_CONTEXT', ['target'], 'This action has no target.');
  const ctx = context(roll, input.states, difficulty, input.target);
  evaluateFields(form, values, ctx);
  ctx.tracing = !listing;
  if (action.available) {
    try {
      if (evalNode(action.available, ctx) !== true)
        fail('ACTION_UNAVAILABLE', ['available'], 'Action conditions are not met.');
    } catch (error) {
      // The chooser may still need a target. Continue checking costs on the source character.
      if (!(listing && error instanceof RuleFault && error.code === 'MISSING_TARGET')) throw error;
    }
  }

  const effects: RuleChange[] = [];
  const writes = new Map<string, RuleValue>();
  const fieldFor = (id: string) => form.fields.find((f) => f.id === id)!;
  // Cost and effect expressions read the authorized pre-action snapshot. Deltas accumulate on a separate write set.
  function write(type: 'cost' | 'resource' | 'set', id: string, change: RuleValue, p: RulePath) {
    const before = writes.get(id) ?? values[id]!;
    const after = type === 'set' ? change : numeric(before) + numeric(change);
    if (!validFieldValue(fieldFor(id), after))
      fail(
        type === 'cost' ? 'INSUFFICIENT_RESOURCE' : 'EFFECT_OUT_OF_RANGE',
        p,
        'Change exceeds the permitted field range.',
      );
    writes.set(id, after);
    effects.push({ type, id, before, after });
  }
  for (const [i, cost] of action.costs.entries()) write('cost', cost.fieldId, -cost.amount, ['costs', i]);
  return { action, form, ctx, effects, values, writes, write };
}

export function checkRuleActionAvailability(definition: RulesetDefinition, input: RuleActionInput): RuleResult<boolean> {
  const compiled = compileRuleset(definition);
  if (!compiled.ok) return compiled;
  const prepared = checked(() => {
    prepareAction(compiled.value, input, () => fail('INVALID_CONTEXT', [], 'Unexpected random draw.'), true);
    return true;
  });
  if (!prepared.ok && prepared.diagnostics.some(d => d.code === 'ACTION_UNAVAILABLE' || d.code === 'INSUFFICIENT_RESOURCE'))
    return { ok: true, value: false };
  return prepared;
}

function execute(d: RulesetDefinition, input: RuleActionInput, roll: RuleRoll): RuleExecution {
  const { action, form, ctx, effects, values, writes, write } = prepareAction(d, input, roll, false);
  const messages: string[] = [];
  ctx.score = numeric(evalNode(action.check, ctx));
  const outcome = action.outcomes.find((o) => !o.when || evalNode(o.when, ctx) === true)!;
  const states = new Set(ctx.states);
  for (const [i, e] of outcome.effects.entries()) {
    if ('fieldId' in e) write(e.type, e.fieldId, evalNode(e.value, ctx), ['effects', i]);
    else if ('stateId' in e) {
      const before = states.has(e.stateId);
      if (e.type === 'addState') states.add(e.stateId);
      else states.delete(e.stateId);
      effects.push({ type: e.type, id: e.stateId, before, after: states.has(e.stateId) });
    } else {
      messages.push(e.text);
      effects.push({ type: e.type, id: outcome.id });
    }
  }
  const resultValues = { ...values, ...Object.fromEntries(writes) };
  ctx.tracing = false;
  evaluateFields(form, resultValues, ctx);
  return {
    values: resultValues,
    states: [...states],
    rolls: ctx.draws,
    dice: ctx.dice,
    score: ctx.score,
    outcomeId: outcome.id,
    messages,
    effects,
    trace: ctx.trace,
  };
}

export function executeRuleAction(
  definition: RulesetDefinition,
  input: RuleActionInput,
  roll: RuleRoll,
): RuleResult<RuleExecution> {
  const compiled = compileRuleset(definition);
  if (!compiled.ok) return compiled;
  return checked(() => execute(compiled.value, input, roll));
}

export function replayRuleAction(
  definition: RulesetDefinition,
  input: RuleActionInput,
  record: readonly RuleDraw[],
): RuleResult<RuleExecution> {
  let index = 0;
  const result = executeRuleAction(definition, input, (sides) => {
    const draw = record[index++];
    if (!draw || draw.sides !== sides)
      fail('REPLAY_MISMATCH', ['rolls', index - 1], 'Recorded draw does not match the rule.');
    return draw.value;
  });
  if (result.ok && index !== record.length)
    return {
      ok: false,
      diagnostics: [{ code: 'REPLAY_MISMATCH', path: ['rolls'], message: 'Unused recorded draws.' }],
    };
  return result;
}

// Deterministic sandbox only. Real campaigns inject their existing cryptographic die generator.
export function seededRuleRoll(seed: number): RuleRoll {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    fail('INVALID_SEED', ['seed'], 'Expected an unsigned 32-bit seed.');
  let state = seed >>> 0;
  return (sides) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return 1 + Math.floor((state / 0x100000000) * sides);
  };
}

export function simulateRuleAction(
  definition: RulesetDefinition,
  input: RuleActionInput,
  trials: number,
  seed: number,
): RuleResult<{ trials: number; min: number; max: number; mean: number; outcomes: Record<string, number>; scores: Record<string, number> }> {
  const compiled = compileRuleset(definition);
  if (!compiled.ok) return compiled;
  return checked(() => {
    if (!Number.isInteger(trials) || trials < 1 || trials > ruleLimits.trials)
      fail('BUDGET_EXCEEDED', ['trials'], 'Simulation trial limit exceeded.');
    const roll = seededRuleRoll(seed);
    const counts = new Map<string, number>();
    const scores = new Map<number, number>();
    let min = Infinity,
      max = -Infinity,
      total = 0;
    for (let i = 0; i < trials; i++) {
      const result = execute(compiled.value, input, roll);
      counts.set(result.outcomeId, (counts.get(result.outcomeId) ?? 0) + 1);
      scores.set(result.score, (scores.get(result.score) ?? 0) + 1);
      min = Math.min(min, result.score);
      max = Math.max(max, result.score);
      total += result.score;
    }
    return { trials, min, max, mean: total / trials, outcomes: Object.fromEntries(counts), scores: Object.fromEntries(scores) };
  });
}
