import { dndEditionForPackage, dndExecutionVersion, dndFighterProgressionVersion, dndFighterSubclassVersion } from '@nri/contracts/dnd';
import { exactPin, officialVersions, type PinColumns } from './packages.js';

export function equalRulesPins(left: PinColumns, right: PinColumns) {
  return left.packageId === right.packageId && left.version === right.version && left.digest === right.digest &&
    left.formatVersion === right.formatVersion && left.semanticsVersion === right.semanticsVersion;
}

const edges = [
  { from: dndFighterProgressionVersion, to: dndFighterSubclassVersion,
    changes: ['CHAMPION', 'ATTACK_CARDS', 'UNARMED_STRIKE'] },
  { from: dndFighterSubclassVersion, to: dndExecutionVersion,
    changes: ['ADVANCEMENT_DRAFT', 'ABILITY_INCREASE', 'LEVEL_FIVE'] },
] as const;

export function dndUpgradeTargets(source: PinColumns) {
  if (!dndEditionForPackage(source) || !officialVersions.some(entry => equalRulesPins(entry.pin, source))) return [];
  const targets = [];
  let version = source.version;
  for (const edge of edges) {
    if (edge.from !== version) continue;
    const entry = officialVersions.find(entry => entry.pin.packageId === source.packageId && entry.pin.version === edge.to);
    if (!entry) break;
    targets.push({ ...entry, changes: edge.changes });
    version = edge.to;
  }
  return targets;
}

export function dndUpgrade(source: PinColumns, requested?: PinColumns | string) {
  const targets = dndUpgradeTargets(source);
  const index = requested === undefined ? 0 : targets.findIndex(({ pin }) => typeof requested === 'string'
    ? pin.version === requested : equalRulesPins(pin, requested));
  const from = officialVersions.find(({ pin }) => equalRulesPins(pin, source));
  const to = targets[index];
  if (!from || !to) return null;
  return { from, to, path: targets.slice(0, index + 1) };
}

// Items retain their historical definitions and pins. Each edge must be a declared migration in the same edition.
export function compatibleItemPins(current: PinColumns) {
  const pin = exactPin(current);
  if (!dndEditionForPackage(pin)) return [pin];
  return [pin, ...officialVersions.filter(entry => entry.pin.packageId === pin.packageId &&
    dndUpgradeTargets(entry.pin).some(target => equalRulesPins(target.pin, pin))).map(entry => entry.pin)];
}
