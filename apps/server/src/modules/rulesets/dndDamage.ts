import { dndDamageTraitsSchema, type DndDamageComponents, type DndDamageTraits } from '@nri/contracts/dnd';
import type { RuleValues } from '@nri/contracts/rules';
import { RulesFault } from './packages.js';

const rageTypes = ['bludgeoning', 'piercing', 'slashing'] as const;

function parseTraits(raw: unknown): DndDamageTraits {
  if (typeof raw !== 'string') throw new RulesFault(422, 'INVALID_CHARACTER_STATE');
  try { return dndDamageTraitsSchema.parse(JSON.parse(raw)); }
  catch { throw new RulesFault(422, 'INVALID_CHARACTER_STATE'); }
}

export function resolveTypedDndDamage(components: DndDamageComponents, values: RuleValues, states: readonly string[]) {
  const { resistances, immunities, vulnerabilities } = parseTraits(values['damage-traits']);
  const resisted = new Set(resistances);
  if (states.includes('rage-active') && Number(values['armour-grade']) < 3) for (const type of rageTypes) resisted.add(type);
  const amounts = new Map<DndDamageComponents[number]['type'], number>();
  for (const { type, amount } of components) amounts.set(type, (amounts.get(type) ?? 0) + amount);
  const breakdown = [...amounts].map(([type, original]) => {
    const adjusted = resisted.has(type) ? Math.floor(original / 2) : original;
    return { type, original, applied: immunities.includes(type) ? 0 : vulnerabilities.includes(type) ? adjusted * 2 : adjusted };
  });
  return { breakdown, total: breakdown.reduce((sum, component) => sum + component.applied, 0) };
}
