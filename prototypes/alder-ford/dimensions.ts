import type { Kind } from './world';
import { furniture } from './interior';
import { metre } from './units';
export const solidProps = [
  'rock',
  'flowers',
  'reeds',
  'stall',
  'well',
  'stairs',
  'hatch',
  'lamp',
  'fire',
  'cliff',
  'cave',
  'tent',
  'shrine',
  'mill',
  'fountain',
  'cart',
  'sign',
  'hay',
  'horse',
  'sheep',
  'wolf',
] as const;
const metric = new Set<Kind>(solidProps);
export function outdoorScale(kind: Kind) {
  return furniture.includes(kind) || metric.has(kind) ? metre : kind === 'apple' ? 0.62 : 1;
}
