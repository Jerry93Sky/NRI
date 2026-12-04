import { randomInt } from 'node:crypto';

export function rollServerDie(sides: number): number {
  return randomInt(1, sides + 1);
}
