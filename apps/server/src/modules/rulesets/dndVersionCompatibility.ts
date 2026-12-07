import { dndEditionForPackage, dndFighterProgressionVersion, dndFighterSubclassVersion } from '@nri/contracts/dnd';
import { exactPin, officialVersions, type PinColumns } from './packages.js';

export function equalRulesPins(left: PinColumns, right: PinColumns) {
  return left.packageId === right.packageId && left.version === right.version && left.digest === right.digest &&
    left.formatVersion === right.formatVersion && left.semanticsVersion === right.semanticsVersion;
}

export function dndFighterUpgrade(source: PinColumns, requested?: PinColumns) {
  if (source.version !== dndFighterProgressionVersion || !dndEditionForPackage(source)) return null;
  const from = officialVersions.find(entry => equalRulesPins(entry.pin, source));
  const to = officialVersions.find(entry =>
    entry.pin.packageId === source.packageId && entry.pin.version === dndFighterSubclassVersion);
  if (!from || !to || (requested && !equalRulesPins(to.pin, requested))) return null;
  return { from, to };
}

// Item revisions stay immutable. This exact built-in pair preserves the item policy.
// Compatibility is directional, so a newer item cannot introduce mechanics into an older game.
export function compatibleItemPins(current: PinColumns) {
  const pin = exactPin(current);
  if (pin.version !== dndFighterSubclassVersion || !dndEditionForPackage(pin)) return [pin];
  const previous = officialVersions.find(entry =>
    entry.pin.packageId === pin.packageId && entry.pin.version === dndFighterProgressionVersion);
  return previous && dndFighterUpgrade(previous.pin, pin) ? [pin, previous.pin] : [pin];
}
