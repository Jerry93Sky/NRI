import { dndD20Expression, dndEditionForPackage, dndLevelOneVersion, type DndD20Context } from '@nri/contracts/dnd';
import { dndLevelOneOptions, readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import type { RuleAction, RulesetDefinition, RuleValues } from '@nri/contracts/rules';
import { RulesFault } from './packages.js';

const weaponProfiles = {
  greatsword: { label: 'Greatsword', count: 2, sides: 6, finesse: false },
  longsword: { label: 'Longsword', count: 1, sides: 8, finesse: false },
  shortsword: { label: 'Shortsword', count: 1, sides: 6, finesse: true },
  rapier: { label: 'Rapier', count: 1, sides: 8, finesse: true },
  quarterstaff: { label: 'Quarterstaff', count: 1, sides: 6, finesse: false },
} as const;
export type DndWeaponId = keyof typeof weaponProfiles;
export type DndWeapon = { id: DndWeaponId } & typeof weaponProfiles[DndWeaponId];

export function isDndLevelOneWeaponAction(actionId: string) {
  return /^weapon-(attack|damage|critical)-(strength|dexterity)$/.test(actionId);
}

export function dndEquippedWeapon(definition: RulesetDefinition, values: RuleValues, mainHandTags: readonly string[]): DndWeapon | null {
  const edition = dndEditionForPackage(definition);
  if (!edition || definition.version !== dndLevelOneVersion) return null;
  const profile = readDndLevelOneProfile(values);
  if (!profile) return null;
  const matches = (Object.keys(weaponProfiles) as DndWeaponId[]).filter(id => mainHandTags.includes('dnd-weapon-' + id));
  const id = matches.length === 1 ? matches[0] : undefined;
  if (!id) return null;
  if (profile.classId === 'wizard' && id !== 'quarterstaff' &&
      !(edition === '2014' && profile.originId === 'high-elf' && ['longsword', 'shortsword'].includes(id))) return null;
  if (profile.classId === 'rogue' && id === 'greatsword') return null;
  if (profile.classId === 'rogue' && edition === '2024' && id === 'longsword') return null;
  return { id, ...weaponProfiles[id] };
}

export function withDndWeapon(definition: RulesetDefinition, actionId: string, equippedId?: DndWeaponId): RulesetDefinition {
  if (!equippedId || !/^weapon-(damage|critical)-(strength|dexterity)$/.test(actionId)) return definition;
  const weapon = weaponProfiles[equippedId];
  if (!weapon) throw new RulesFault(409, 'REPLAY_MISMATCH');
  const count = weapon.count * (actionId.startsWith('weapon-critical-') ? 2 : 1);
  const modifier = actionId.endsWith('-dexterity') ? 'dexterity-modifier' : 'strength-modifier';
  return { ...definition, actions: definition.actions.map(action => action.id !== actionId ? action : {
    ...action, check: { op: 'max', args: [
      { op: 'literal', value: 0 },
      { op: 'add', args: [{ op: 'dice', sides: weapon.sides, count }, { op: 'field', fieldId: modifier }] },
    ] },
  }) };
}

// Keep the published definition and its digest fixed. Only the selected Test's
// dice pool changes for this execution. Replay uses the recorded circumstances.
export function withDndD20(definition: RulesetDefinition, actionId: string, context?: DndD20Context): RulesetDefinition {
  if (!context) return definition;
  const action = definition.actions.find((entry) => entry.id === actionId);
  const [die, bonus, extra] = action?.check.op === 'add' ? action.check.args : [];
  if (!dndEditionForPackage(definition) || !action || die?.op !== 'dice' ||
      die.sides !== 20 || die.count !== 1 || !bonus || extra) {
    throw new RulesFault(422, 'INVALID_D20_CONTEXT');
  }
  if (context.advantage === context.disadvantage) return definition;
  const adjusted: RuleAction = { ...action, check: { op: 'add', args: [dndD20Expression(context), bonus] } };
  return { ...definition, actions: definition.actions.map((entry) => entry === action ? adjusted : entry) };
}

export function isDndD20Action(definition: RulesetDefinition, action: RuleAction) {
  const [die, bonus, extra] = action.check.op === 'add' ? action.check.args : [];
  return Boolean(dndEditionForPackage(definition) && die?.op === 'dice' && die.sides === 20 && die.count === 1 && bonus && !extra);
}

export function dndLevelOneActionInput(definition: RulesetDefinition, actionId: string, values: RuleValues) {
  const edition = dndEditionForPackage(definition);
  if (!edition || definition.version !== dndLevelOneVersion) return {};
  if (actionId === 'adjust-health') return { manualDifficulty: 'health' as const };
  if (actionId.startsWith('weapon-attack-')) return { manualDifficulty: 'armour-class' as const };
  if (actionId !== 'cast-level-one-slot' && actionId !== 'spell-attack') return {};
  const options = dndLevelOneOptions(edition);
  const profile = readDndLevelOneProfile(values);
  if (actionId === 'cast-level-one-slot') {
    const catalog = profile?.classId === 'paladin' ? options.paladinSpells : options.wizardSpells;
    return { spells: catalog.filter(spell => profile?.preparedSpells.includes(spell.id)) };
  }
  const spells = options.wizardCantrips.filter(spell =>
    ['fire-bolt', 'ray-of-frost', 'shocking-grasp'].includes(spell.id) && profile?.cantrips.includes(spell.id));
  return { manualDifficulty: 'armour-class' as const, spells };
}
