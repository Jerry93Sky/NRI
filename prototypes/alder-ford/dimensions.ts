import type { Kind } from './world';
import { furniture } from './interior';
import { metre } from './units';
const sizes: Partial<Record<Kind, number>> = {
  horse: 0.365,
  cart: 0.415,
  stall: 0.47,
  tent: 0.38,
  well: 0.395,
  lamp: 0.47,
  sheep: 0.345,
  wolf: 0.3,
  fire: 0.36,
  flowers: 0.31,
  rock: 0.38,
  sign: 0.375,
  hay: 0.39,
  fountain: 0.46,
  shrine: 0.69,
  apple: 0.62,
  reeds: 0.67,
  stairs: 0.47,
  hatch: 0.47,
};
export function outdoorScale(kind: Kind) {
  return furniture.includes(kind) ? metre : (sizes[kind] ?? 1);
}
