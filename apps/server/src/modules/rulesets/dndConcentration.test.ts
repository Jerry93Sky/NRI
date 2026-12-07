import { describe, expect, it, vi } from 'vitest';
import { concentrationDifficulty, spellRequiresConcentration } from './dndConcentration.js';

vi.mock('../../db/index.js', () => ({ db: {} }));

describe('concentration by D&D edition', () => {
  it('rounds damage down and applies the 2024 ceiling only', () => {
    expect(concentrationDifficulty('2014', 15)).toBe(10);
    expect(concentrationDifficulty('2014', 23)).toBe(11);
    expect(concentrationDifficulty('2014', 69)).toBe(34);
    expect(concentrationDifficulty('2024', 69)).toBe(30);
  });

  it('selects separate concentration rules for Sleep and Divine Favor', () => {
    expect(spellRequiresConcentration('2014', 'sleep')).toBe(false);
    expect(spellRequiresConcentration('2024', 'sleep')).toBe(true);
    expect(spellRequiresConcentration('2014', 'divine-favor')).toBe(true);
    expect(spellRequiresConcentration('2024', 'divine-favor')).toBe(false);
    expect(spellRequiresConcentration('2024', 'bless')).toBe(true);
  });
});
