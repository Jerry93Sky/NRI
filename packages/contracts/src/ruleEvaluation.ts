import { checked, fail, validFieldValue } from '#rule-checks';
import { ruleLimits, type RuleExpr, type RuleValue, type RuleValues, type RuleForm } from '#rule-format';

export type RuleRoll = (sides: number) => number;
export type RuleDraw = { sides: number; value: number };
export type RuleTrace = { op: string; fieldId?: string; value: RuleValue };
export type RuleDice = { sides: number; initial: number[]; final: number[]; kept: number[]; result: number };
export function defaultRuleValues(form: RuleForm): RuleValues {
  return Object.fromEntries(form.fields.filter((f) => f.kind !== 'derived').map((f) => [f.id, f.default]));
}

// Semantics 2 uses exact, bounded signed thousandths. Products/quotients truncate toward zero after each operation.
const unit = 1000n,
  limit = BigInt(ruleLimits.numeric) * unit;
function scaled(v: number): bigint {
  if (!Number.isFinite(v) || Math.abs(v) > ruleLimits.numeric)
    fail('OUT_OF_RANGE', [], 'Number exceeds the permitted range.');
  const raw = Math.round(v * Number(unit));
  if (raw / Number(unit) !== v) fail('INVALID_PRECISION', [], 'Expected at most three decimal places.');
  return BigInt(raw);
}
function unscale(v: bigint): number {
  if (v < -limit || v > limit) fail('OUT_OF_RANGE', [], 'Arithmetic exceeds the permitted range.');
  return Number(v) / Number(unit);
}
export function numeric(v: RuleValue): number {
  if (typeof v !== 'number') fail('TYPE_MISMATCH', [], 'Expected a number.');
  return v;
}

type Context = {
  field: (id: string) => RuleValue;
  states: Set<string>;
  difficulty: number;
  target: number | undefined;
  score: number | undefined;
  roll: RuleRoll;
  draws: RuleDraw[];
  dice: RuleDice[];
  steps: number;
  trace: RuleTrace[];
  tracing: boolean;
};

function rollPool(expr: Extract<RuleExpr, { op: 'dice' }>, ctx: Context): number {
  function draw() {
    if (ctx.draws.length >= ruleLimits.rolls) fail('BUDGET_EXCEEDED', [], 'Random draw budget exhausted.');
    const value = ctx.roll(expr.sides);
    if (!Number.isInteger(value) || value < 1 || value > expr.sides)
      fail('INVALID_DRAW', [], 'Unexpected random draw.');
    ctx.draws.push({ sides: expr.sides, value });
    return value;
  }
  const initial: number[] = [],
    final: number[] = [];
  for (let i = 0; i < expr.count; i++) {
    const n = draw();
    initial.push(n);
    final.push(expr.rerollBelow !== undefined && n < expr.rerollBelow ? draw() : n);
  }
  const indices = final.map((_, i) => i);
  if (expr.keep)
    indices.sort((a, b) => (expr.keep === 'highest' ? final[b]! - final[a]! : final[a]! - final[b]!) || a - b);
  const kept = indices.slice(0, expr.keepCount ?? final.length);
  const result = kept.reduce(
    (n, i) => n + (expr.successAt === undefined ? final[i]! : Number(final[i]! >= expr.successAt)),
    0,
  );
  ctx.dice.push({ sides: expr.sides, initial, final, kept, result });
  return result;
}

export function evalNode(expr: RuleExpr, ctx: Context): RuleValue {
  if (++ctx.steps > ruleLimits.steps) fail('BUDGET_EXCEEDED', [], 'Evaluation budget exhausted.');
  function run(): RuleValue {
    switch (expr.op) {
      case 'literal':
        return expr.value;
      case 'field':
        return ctx.field(expr.fieldId);
      case 'state':
        return ctx.states.has(expr.stateId);
      case 'difficulty':
        return ctx.difficulty;
      case 'target':
        return ctx.target ?? fail('MISSING_TARGET', [], 'An authorized target is required.');
      case 'score':
        return ctx.score ?? fail('INVALID_CONTEXT', [], 'Score is not available.');
      case 'dice':
        return rollPool(expr, ctx);
      case 'if':
        return evalNode(expr.args[evalNode(expr.args[0]!, ctx) ? 1 : 2]!, ctx);
      case 'and':
        return expr.args.every((arg) => evalNode(arg, ctx) === true);
      case 'or':
        return expr.args.some((arg) => evalNode(arg, ctx) === true);
      case 'not':
        return !evalNode(expr.args[0]!, ctx);
      case 'eq':
      case 'ne': {
        const equal = evalNode(expr.args[0]!, ctx) === evalNode(expr.args[1]!, ctx);
        return expr.op === 'eq' ? equal : !equal;
      }
      default: {
        const ns = expr.args.map((arg) => numeric(evalNode(arg, ctx)));
        const [a, b, c] = ns as [number, number, number];
        switch (expr.op) {
          case 'gt':
            return a > b;
          case 'lt':
            return a < b;
          case 'gte':
            return a >= b;
          case 'lte':
            return a <= b;
          case 'abs':
            return Math.abs(a);
          case 'min':
            return Math.min(...ns);
          case 'max':
            return Math.max(...ns);
          case 'clamp':
            if (b > c) fail('INVALID_RANGE', [], 'Clamp minimum exceeds maximum.');
            return Math.max(b, Math.min(c, a));
          case 'round': {
            const n = scaled(a);
            return Number(n < 0n ? -((-n + unit / 2n) / unit) : (n + unit / 2n) / unit);
          }
          case 'add':
            return ns.reduce((total, n) => unscale(scaled(total) + scaled(n)), 0);
          case 'sub':
            return unscale(scaled(a) - scaled(b));
          case 'mul':
            return ns.reduce((total, n) => unscale((scaled(total) * scaled(n)) / unit), 1);
          case 'div':
            if (b === 0) fail('DIVIDE_BY_ZERO', [], 'Division by zero.');
            return unscale((scaled(a) * unit) / scaled(b));
        }
      }
    }
  }
  const value = run();
  if (ctx.tracing)
    ctx.trace.push(expr.op === 'field' ? { op: expr.op, fieldId: expr.fieldId, value } : { op: expr.op, value });
  return value;
}

export function context(roll: RuleRoll, states: string[], difficulty: number, target?: number): Context {
  return {
    field: () => fail('UNKNOWN_REFERENCE', [], 'Field unavailable.'),
    roll,
    states: new Set(states),
    difficulty,
    target,
    score: undefined,
    steps: 0,
    draws: [],
    dice: [],
    trace: [],
    tracing: false,
  };
}

export function evaluateFields(form: RuleForm, values: RuleValues, ctx: Context) {
  const fields = new Map(form.fields.map((f) => [f.id, f]));
  const derived = new Map<string, number>(),
    visiting = new Set<string>();
  for (const id of Object.keys(values)) {
    const f = fields.get(id);
    if (!f || f.kind === 'derived') fail('UNKNOWN_FIELD', ['values', id], 'Unexpected stored field.');
  }
  for (const f of form.fields) {
    if (f.kind !== 'derived' && (!Object.hasOwn(values, f.id) || !validFieldValue(f, values[f.id]))) {
      fail('INVALID_VALUE', ['values', f.id], 'Stored input does not satisfy field constraints.');
    }
  }
  ctx.field = (id: string) => {
    if (Object.hasOwn(values, id)) return values[id]!;
    if (derived.has(id)) return derived.get(id)!;
    const f = fields.get(id);
    if (!f || f.kind !== 'derived') fail('UNKNOWN_REFERENCE', [id], 'Unknown field.');
    if (visiting.has(id)) fail('CYCLE', [id], 'Derived field cycle.');
    visiting.add(id);
    const result = checked(() => numeric(evalNode(f.formula, ctx)));
    if (!result.ok) {
      const diagnostic = result.diagnostics[0]!;
      fail(diagnostic.code, diagnostic.path.length ? diagnostic.path : ['derived', id], diagnostic.message);
    }
    const value = result.value;
    if (!validFieldValue(f, value)) fail('DERIVED_OUT_OF_RANGE', ['derived', id], 'Expected a bounded fixed-point result.');
    derived.set(id, value);
    visiting.delete(id);
    return value;
  };
  for (const f of form.fields) if (f.kind === 'derived') ctx.field(f.id);
  return Object.fromEntries(derived);
}
