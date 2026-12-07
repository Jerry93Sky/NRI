import { dndD20Expression, dndEditionForPackage, dndExecutionVersion, dndFighterSubclassVersion, hasExpandedDndRules, isDndLevelOnePackageVersion, type DndD20Context } from '@nri/contracts/dnd';
import { dndCantripAttacks, dndLevelOneMagic, dndLevelOneOptions, readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import type { RuleAction, RuleExpr, RulesetDefinition, RuleValues } from '@nri/contracts/rules';
import { RulesFault } from './packages.js';

const weaponProfiles = {
  greatsword: { label: 'Greatsword', count: 2, sides: 6, finesse: false },
  longsword: { label: 'Longsword', count: 1, sides: 8, finesse: false },
  shortsword: { label: 'Shortsword', count: 1, sides: 6, finesse: true },
  rapier: { label: 'Rapier', count: 1, sides: 8, finesse: true },
  quarterstaff: { label: 'Quarterstaff', count: 1, sides: 6, finesse: false },
  dagger: { label: 'Dagger', count: 1, sides: 4, finesse: true },
  greataxe: { label: 'Greataxe', count: 1, sides: 12, finesse: false },
  handaxe: { label: 'Handaxe', count: 1, sides: 6, finesse: false },
  spear: { label: 'Spear', count: 1, sides: 6, finesse: false },
  mace: { label: 'Mace', count: 1, sides: 6, finesse: false },
  sickle: { label: 'Sickle', count: 1, sides: 4, finesse: false },
  'light-crossbow': { label: 'Light Crossbow', count: 1, sides: 8, finesse: false },
  longbow: { label: 'Longbow', count: 1, sides: 8, finesse: false },
  shortbow: { label: 'Shortbow', count: 1, sides: 6, finesse: false },
  dart: { label: 'Dart', count: 1, sides: 4, finesse: true },
  scimitar: { label: 'Scimitar', count: 1, sides: 6, finesse: true },
  flail: { label: 'Flail', count: 1, sides: 8, finesse: false },
  javelin: { label: 'Javelin', count: 1, sides: 6, finesse: false },
} as const;
export type DndWeaponId = keyof typeof weaponProfiles;
export type DndWeapon = { id: DndWeaponId; ranged: boolean; monk: boolean } & typeof weaponProfiles[DndWeaponId];

const legacyWeaponIds = ['greatsword', 'longsword', 'shortsword', 'rapier', 'quarterstaff'];
const rangedWeapons = ['light-crossbow', 'longbow', 'shortbow', 'dart'];
const simpleWeapons = ['quarterstaff', 'dagger', 'handaxe', 'spear', 'mace', 'sickle', 'javelin', 'light-crossbow', 'shortbow', 'dart'];
const lightMartialWeapons = ['shortsword', 'scimitar'];
const oldLimitedArcane = ['dagger', 'dart', 'quarterstaff', 'light-crossbow'];

export function isDndLevelOneWeaponAction(actionId: string) {
  return /^weapon-(attack|damage|critical)-(strength|dexterity)$/.test(actionId);
}

export function dndEquippedWeapon(definition: RulesetDefinition, values: RuleValues, mainHandTags: readonly string[]): DndWeapon | null {
  const edition = dndEditionForPackage(definition);
  if (!edition || !isDndLevelOnePackageVersion(definition.version)) return null;
  const profile = readDndLevelOneProfile(values);
  if (!profile) return null;
  const matches = (Object.keys(weaponProfiles) as DndWeaponId[]).filter(id => mainHandTags.includes('dnd-weapon-' + id));
  const id = matches.length === 1 ? matches[0] : undefined;
  if (!id) return null;
  if (hasExpandedDndRules(definition.version)) {
    const simple = simpleWeapons.includes(id);
    const ranged = rangedWeapons.includes(id);
    const openClassWeapons = ['fighter', 'paladin', 'barbarian', 'ranger'].includes(profile.classId)
      || (profile.classId === 'cleric' && profile.classFeature === 'protector') || (profile.classId === 'druid' && profile.classFeature === 'warden');
    const elfWeapon = edition === '2014' && profile.originId === 'high-elf' && ['longsword', 'shortsword', 'longbow', 'shortbow'].includes(id);
    let proficient = openClassWeapons || elfWeapon || simple;
    if (edition === '2014' && !openClassWeapons && !elfWeapon) {
      if (profile.classId === 'wizard' || profile.classId === 'sorcerer') proficient = oldLimitedArcane.includes(id);
      else if (profile.classId === 'druid') proficient = ['dagger', 'dart', 'javelin', 'mace', 'quarterstaff', 'scimitar', 'sickle', 'spear'].includes(id);
      else if (profile.classId === 'monk') proficient ||= id === 'shortsword';
      else if (profile.classId === 'rogue' || profile.classId === 'bard') proficient ||= ['longsword', 'rapier', 'shortsword'].includes(id);
    }
    if (edition === '2024') {
      if (profile.classId === 'monk') proficient ||= lightMartialWeapons.includes(id);
      if (profile.classId === 'rogue') proficient ||= weaponProfiles[id].finesse || lightMartialWeapons.includes(id);
    }
    if (!proficient) return null;
    const monk = profile.classId === 'monk' && !ranged && (simple || id === 'shortsword' ||
      (edition === '2024' && lightMartialWeapons.includes(id))) && values['armour-grade'] === 0 && values['shield-equipped'] === 0;
    return { id, ...weaponProfiles[id], ranged, monk };
  }
  if (!legacyWeaponIds.includes(id)) return null;
  if (profile.classId === 'wizard' && id !== 'quarterstaff' &&
      !(edition === '2014' && profile.originId === 'high-elf' && ['longsword', 'shortsword'].includes(id))) return null;
  if (profile.classId === 'rogue' && id === 'greatsword') return null;
  if (profile.classId === 'rogue' && edition === '2024' && id === 'longsword') return null;
  return { id, ...weaponProfiles[id], ranged: false, monk: false };
}

export function dndWeaponUsesAbility(actionId: string, weapon: DndWeapon) {
  return actionId.endsWith('-dexterity') ? weapon.ranged || weapon.finesse || weapon.monk : !weapon.ranged || weapon.finesse;
}

export function withDndWeapon(definition: RulesetDefinition, actionId: string, equippedId?: DndWeaponId): RulesetDefinition {
  if (!equippedId || !/^weapon-(damage|critical)-(strength|dexterity)$/.test(actionId)) return definition;
  const weapon = weaponProfiles[equippedId];
  if (!weapon) throw new RulesFault(409, 'REPLAY_MISMATCH');
  const count = weapon.count * (actionId.startsWith('weapon-critical-') ? 2 : 1);
  const modifier = actionId.endsWith('-dexterity') ? 'dexterity-modifier' : 'strength-modifier';
  const rageBonus = hasExpandedDndRules(definition.version) && modifier === 'strength-modifier' && !rangedWeapons.includes(equippedId);
  const extra: RuleExpr[] = rageBonus ? [{ op: 'if', args: [{ op: 'and', args: [{ op: 'state', stateId: 'rage-active' },
    { op: 'lt', args: [{ op: 'field', fieldId: 'armour-grade' }, { op: 'literal', value: 3 }] }] },
  { op: 'literal', value: 2 }, { op: 'literal', value: 0 }] }] : [];
  return { ...definition, actions: definition.actions.map(action => action.id !== actionId ? action : {
    ...action, check: { op: 'max', args: [
      { op: 'literal', value: 0 },
      { op: 'add', args: [{ op: 'dice', sides: weapon.sides, count }, { op: 'field', fieldId: modifier }, ...extra] },
    ] },
  }) };
}

export function dndActionCircumstances(definition: RulesetDefinition, actionId: string, values: RuleValues,
  states: readonly string[], input?: DndD20Context) {
  if (!hasExpandedDndRules(definition.version)) return input;
  const raging = states.includes('rage-active') && Number(values['armour-grade']) < 3
    && ['strength-check', 'strength-save', 'athletics-check'].includes(actionId);
  const innate = values['innate-sorcery-active'] === 1 && ['spell-attack', 'guiding-bolt-attack'].includes(actionId);
  const athlete = (definition.version === dndFighterSubclassVersion || definition.version === dndExecutionVersion) && dndEditionForPackage(definition) === '2024' &&
    values['fighter-champion'] === 1 && ['athletics-check', 'initiative-check'].includes(actionId);
  return raging || innate || athlete ? { advantage: true, disadvantage: input?.disadvantage ?? false } : input;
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

type DndActionPresentation = { manualDifficulty?: 'health' | 'armour-class'; typedDamage?: true; spells?: { id: string; label: string }[] };

export function dndLevelOneActionInput(definition: RulesetDefinition, actionId: string, values: RuleValues): DndActionPresentation {
  const edition = dndEditionForPackage(definition);
  if (!edition || !isDndLevelOnePackageVersion(definition.version)) return {};
  if (actionId === 'adjust-health') return { manualDifficulty: 'health' as const,
    ...(hasExpandedDndRules(definition.version) && { typedDamage: true as const }) };
  if (actionId.startsWith('weapon-attack-') || actionId === 'unarmed-attack') return { manualDifficulty: 'armour-class' as const };
  if (hasExpandedDndRules(definition.version)) {
    const profile = readDndLevelOneProfile(values);
    const magic = profile && dndLevelOneMagic(edition, profile.classId, definition.version, undefined, profile.classFeature);
    const attacks = new Set<string>(dndCantripAttacks);
    if (actionId === 'martial-arts-attack') return { manualDifficulty: 'armour-class' as const };
    if (actionId === 'guiding-bolt-attack') return { manualDifficulty: 'armour-class' as const,
      spells: (magic?.spells ?? []).filter(spell => spell.id === 'guiding-bolt' && profile?.preparedSpells.includes(spell.id)) };
    if (actionId === 'cast-level-one-slot' || actionId === 'cast-pact-spell') {
      const pool = actionId === 'cast-pact-spell' ? magic?.pactSlots : magic?.slots;
      return { spells: pool ? (magic?.spells ?? []).filter(spell => profile?.preparedSpells.includes(spell.id)) : [] };
    }
    if (actionId === 'spell-attack' || actionId === 'cast-cantrip') {
      const known = (magic?.cantrips ?? []).filter(spell => profile?.cantrips.includes(spell.id));
      if (actionId === 'spell-attack') return { manualDifficulty: 'armour-class' as const, spells: known.filter(spell => attacks.has(spell.id)) };
      const racial = profile?.racialCantrip;
      return { spells: [...known, ...(racial && !known.some(spell => spell.id === racial) ? [{ id: racial,
        label: racial.split('-').map(word => word[0]!.toUpperCase() + word.slice(1)).join(' ') }] : [])].filter(spell => !attacks.has(spell.id)) };
    }
    return {};
  }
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
