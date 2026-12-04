import { cpus, platform, release, arch, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import {
  builtInRulesets,
  compileRuleset,
  createRulesetExample,
  defaultRuleValues,
  evaluateRuleFields,
  executeRuleAction,
  seededRuleRoll,
  simulateRuleAction,
} from '@nri/contracts/rules';

function unwrap(result) {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const samples = 31;
function profile(name, batch, callback) {
  for (let i = 0; i < batch * 2; i++) callback();
  const times = [];
  for (let i = 0; i < samples; i++) {
    const start = performance.now();
    for (let j = 0; j < batch; j++) callback();
    times.push((performance.now() - start) / batch);
  }
  times.sort((a, b) => a - b);
  const percentile = (q) => Number(times[Math.ceil(q * samples) - 1].toFixed(6));
  return { name, samples, operationsPerSample: batch, p50Ms: percentile(0.5), p95Ms: percentile(0.95) };
}

const inputPackage = builtInRulesets()[0];
const definition = unwrap(compileRuleset(inputPackage));
const form = definition.forms[0];
const input = { formId: form.id, actionId: definition.actions[0].id, values: defaultRuleValues(form), states: [] };
const roll = seededRuleRoll(42);

function expressionPackage(expressions) {
  const pkg = createRulesetExample('profile.source', 'Source', 'blank');
  for (const [index, formula] of expressions.entries()) {
    pkg.forms[0].fields.push({
      id: 'value-' + index,
      label: 'Value ' + index,
      kind: 'derived',
      formula,
      min: -1000000,
      max: 1000000,
      read: 'owner',
      edit: 'readonly',
      useInFormula: true,
    });
  }
  const def = unwrap(compileRuleset(pkg));
  const f = def.forms[0];
  const values = defaultRuleValues(f);
  return () => unwrap(evaluateRuleFields(def, f.id, values));
}
const ref = (fieldId) => ({ op: 'field', fieldId });
const one = { op: 'literal', value: 1 };
const sum = (a, b) => ({ op: 'add', args: [a, b] });
const simple = expressionPackage([sum(ref('ability'), one)]);
const threshold = { op: 'gte', args: [ref('ability'), one] };
const complex = expressionPackage([
  {
    op: 'if',
    args: [
      threshold,
      {
        op: 'max',
        args: Array.from({ length: 8 }, () => ({
          op: 'round',
          args: [{ op: 'div', args: [sum(ref('ability'), one), one] }],
        })),
      },
      one,
    ],
  },
]);
const dependencies = expressionPackage(
  Array.from({ length: 32 }, (_, i) => sum(ref(i ? 'value-' + (i - 1) : 'ability'), one)),
);
const withEffects = structuredClone(inputPackage);
withEffects.actions[0].outcomes = [
  {
    id: 'done',
    label: 'Done',
    effects: [
      { type: 'addState', stateId: 'focused' },
      { type: 'resource', fieldId: 'embers', value: one },
      { type: 'set', fieldId: 'resolve', value: one },
      { type: 'message', text: 'Ready.' },
    ],
  },
];
const grouped = unwrap(compileRuleset(withEffects));
const metrics = [
  profile('compile parsed package', 20, () => unwrap(compileRuleset(inputPackage))),
  profile('simple derived expression including state checks', 100, simple),
  profile('complex derived expression including state checks', 100, complex),
  profile('32 dependent derived fields', 50, dependencies),
  profile('D20 action including cost, check and audit trace', 100, () =>
    unwrap(executeRuleAction(definition, input, roll)),
  ),
  profile('action with cost and four effects', 100, () => unwrap(executeRuleAction(grouped, input, roll))),
  profile('100 independent sandbox trials', 2, () => unwrap(simulateRuleAction(definition, input, 100, 42))),
];
console.log(
  JSON.stringify(
    {
      dateUtc: new Date().toISOString(),
      node: process.version,
      os: platform() + ' ' + release(),
      arch: arch(),
      cpu: cpus()[0]?.model,
      logicalCpus: cpus().length,
      memoryGiB: +(totalmem() / 2 ** 30).toFixed(1),
      metrics,
    },
    null,
    2,
  ),
);
