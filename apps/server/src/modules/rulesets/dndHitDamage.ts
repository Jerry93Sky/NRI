import type { DndDamageComponents } from '@nri/contracts/dnd';
import { evaluateRuleFields, executeRuleAction, type RulesetDefinition } from '@nri/contracts/rules';
import { rollServerDie } from '../../domain/serverDice.js';
import type { ActionRecord } from './actions.js';
import { withDndWeapon, type DndWeaponId } from './dnd.js';
import { RulesFault } from './packages.js';

type DamageType = DndDamageComponents[number]['type'];
type DamageProfile = readonly [DamageType, number];
const weaponType: Record<DndWeaponId, DamageType> = {
  greatsword: 'slashing', longsword: 'slashing', shortsword: 'piercing', rapier: 'piercing', quarterstaff: 'bludgeoning',
  dagger: 'piercing', greataxe: 'slashing', handaxe: 'slashing', spear: 'piercing', mace: 'bludgeoning', sickle: 'slashing',
  'light-crossbow': 'piercing', longbow: 'piercing', shortbow: 'piercing', dart: 'piercing', scimitar: 'slashing',
  flail: 'bludgeoning', javelin: 'piercing',
};
const cantripDamage: Partial<Record<string, DamageProfile>> = {
  'fire-bolt': ['fire', 10], 'ray-of-frost': ['cold', 8], 'shocking-grasp': ['lightning', 8],
  'eldritch-blast': ['force', 10], 'produce-flame': ['fire', 8], 'thorn-whip': ['piercing', 6],
};

export function supportsHitDamage(actionId: string, weapon?: DndWeaponId, spellId?: string) {
  return Boolean(actionId === 'unarmed-attack'
    || weapon && /^weapon-attack-(strength|dexterity)$/.test(actionId)
    || actionId === 'spell-attack' && spellId && cantripDamage[spellId]
    || actionId === 'guiding-bolt-attack' && spellId === 'guiding-bolt');
}

export function rollHitDamage(definition: RulesetDefinition, attackId: string, record: ActionRecord) {
  const critical = record.result.outcomeId === 'critical';
  if (record.result.outcomeId !== 'hit' && !critical) throw new RulesFault(409, 'HIT_DAMAGE_UNAVAILABLE');
  if (record.weaponId && supportsHitDamage(attackId, record.weaponId)) {
    const ability = attackId.endsWith('-dexterity') ? 'dexterity' : 'strength';
    const actionId = `weapon-${critical ? 'critical' : 'damage'}-${ability}`;
    const result = executeRuleAction(withDndWeapon(definition, actionId, record.weaponId), {
      formId: record.formId!, actionId, values: record.inputs, states: record.initialStates, difficulty: 0,
    }, rollServerDie);
    if (!result.ok) throw new RulesFault(409, 'HIT_DAMAGE_UNAVAILABLE');
    return { rolls: result.value.rolls, components: result.value.score > 0 ? [{
      type: weaponType[record.weaponId], amount: result.value.score,
    }] : [] };
  }
  if (attackId === 'unarmed-attack') {
    const result = evaluateRuleFields(definition, record.formId!, record.inputs);
    if (!result.ok) throw new RulesFault(409, 'HIT_DAMAGE_UNAVAILABLE');
    const strength = result.value['strength-modifier'];
    if (strength === undefined) throw new RulesFault(409, 'HIT_DAMAGE_UNAVAILABLE');
    return { rolls: [], components: strength >= 0 ? [{ type: 'bludgeoning' as const, amount: 1 + strength }] : [] };
  }
  const guidingBolt = attackId === 'guiding-bolt-attack' && record.spellId === 'guiding-bolt';
  const spell: DamageProfile | undefined = guidingBolt ? ['radiant', 6] :
    attackId === 'spell-attack' && record.spellId ? cantripDamage[record.spellId] : undefined;
  if (!spell) throw new RulesFault(409, 'HIT_DAMAGE_UNAVAILABLE');
  const [type, sides] = spell;
  const count = (guidingBolt ? 4 : 1) * (critical ? 2 : 1);
  const rolls = Array.from({ length: count }, () => ({ sides, value: rollServerDie(sides) }));
  return { rolls, components: [{ type, amount: rolls.reduce((total, die) => total + die.value, 0) }] };
}
