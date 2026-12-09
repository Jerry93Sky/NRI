import type { LinkedSceneSight, SceneLighting } from '@nri/contracts/geometry';
import { describe, expect, it } from 'vitest';
import { officialVersions } from '../rulesets/packages.js';
import { resolveLinkedCharacterSight } from './characterSight.js';
import { projectPlayerScene, resolveTokenSight, type VisionToken } from './projection.js';

const placement = { id: 'elf-token', ownerUserId: 'player', characterId: 'elf', hidden: false, visionRadius: 0 };
const stored = { classId: 'fighter', originId: 'high-elf', backgroundId: 'acolyte', abilityMethod: 'standard-array',
  cantrips: [], preparedSpells: [], spellbook: [], languages: ['common', 'elvish'] };
const unequipped = { modifiers: [], states: [] };
const source: VisionToken = { ...placement, deletedAt: null, x: 2, y: 3, width: 1, height: 1, rotation: 0 };
const subject: VisionToken = { ...source, id: 'visible-target', ownerUserId: null, x: 6 };
const night: SceneLighting = { ambient: 'NIGHT', lights: [], vision: { enabled: true } };

function character(edition: '2014' | '2024', originId = stored.originId, version = '0.2.0') {
  const { pin } = officialVersions.find(({ pin }) => pin.packageId === `everdoor.dnd-${edition}` && pin.version === version)!;
  return { ...pin, id: 'elf', campaignId: 'camp', kind: 'PC' as const, ownerUserId: 'player', formId: 'foundation-character',
    values: { speed: 30, 'creation-profile': JSON.stringify({ ...stored, originId }) } };
}

function canSeeTarget(lighting: SceneLighting, profile: LinkedSceneSight | null, viewerUserId = 'player') {
  return projectPlayerScene({ enabled: true, viewerUserId, gridSize: 24, sceneWidth: 384, sceneHeight: 384, blockers: [],
    sourceTokens: [source], tokens: [source, subject, { ...subject, id: 'secret', hidden: true }], objects: [], lighting,
    ...(profile && { linked: new Map([[source.id, profile]]) }),
  })?.tokenIds;
}

describe('vision from a pinned character', () => {
  it.each(['2014', '2024'] as const)('uses the %s high elf only for the authorized placement', (edition) => {
    const resolved = resolveLinkedCharacterSight(placement, character(edition), [], unequipped);
    expect(resolved).toEqual({ tokenId: source.id, normalRangeCells: 64, speedFt: 30, size: 'medium',
      profile: { edition, capabilities: [{ sense: 'normal' }, { sense: 'darkvision', rangeFt: 60 }], blinded: false } });
    expect(canSeeTarget(night, resolved)).toEqual(new Set([source.id, subject.id]));
    expect(canSeeTarget(night, resolved, 'stranger')).toEqual(new Set());
    const human = resolveLinkedCharacterSight(placement, character(edition, 'human'), [], unequipped);
    expect(canSeeTarget(night, human)).toEqual(new Set([source.id]));
    expect(canSeeTarget({ ...night, ambient: 'DAY' }, human)).toEqual(new Set([source.id, subject.id]));
  });

  it('lets an explicit GM override replace the effective profile and restores the linked path on removal', () => {
    const linked = resolveLinkedCharacterSight(placement, character('2024'), [], unequipped)!;
    const override = { tokenId: source.id, normalRangeCells: 0,
      profile: { edition: '2024' as const, capabilities: [{ sense: 'normal' as const }], blinded: false } };
    const overridden = { ...night, ambient: 'DAY' as const, vision: { enabled: true, profiles: [override] } };
    expect(canSeeTarget(overridden, linked)).toEqual(new Set([source.id]));
    expect(resolveTokenSight({ visionRadius: 8 }, { tokenId: override.tokenId, profile: override.profile }, linked).normalRangeCells).toBe(8);
    expect(canSeeTarget(night, linked)).toContain(subject.id);
  });

  it('uses the pinned edition for expanded origins without granting the expanded origin to a legacy sheet', () => {
    expect(resolveLinkedCharacterSight(placement, character('2014', 'dwarf', '0.2.0'), [], unequipped)).toBeNull();
    const historic = character('2014', 'dwarf', '0.3.0');
    expect(resolveLinkedCharacterSight(placement, { ...historic, values: { ...historic.values, speed: 25 } }, [], unequipped))
      .toMatchObject({ speedFt: 25, profile: { edition: '2014', capabilities: [{ sense: 'normal' }, { sense: 'darkvision', rangeFt: 60 }] } });
    expect(resolveLinkedCharacterSight(placement, character('2024', 'dwarf', '0.3.0'), [], unequipped))
      .toMatchObject({ speedFt: 30, profile: { edition: '2024', capabilities: [{ sense: 'normal' }, { sense: 'darkvision', rangeFt: 120 }] } });
  });

  it('applies character and equipment conditions and ignores unavailable or mismatched characters', () => {
    const elf = character('2014');
    const impaired = resolveLinkedCharacterSight(placement, elf, [], { modifiers: [{ fieldId: 'speed', amount: 5, stack: 'sum' }], states: ['blinded'] });
    expect(impaired).toMatchObject({ speedFt: 35, profile: { blinded: true } });
    expect(canSeeTarget(night, impaired)).toEqual(new Set([source.id]));
    const unconscious = resolveLinkedCharacterSight(placement, elf, ['unconscious'], unequipped);
    expect(unconscious).toMatchObject({ speedFt: 0, profile: { capabilities: [] } });
    expect(canSeeTarget({ ...night, ambient: 'DAY' }, unconscious)).toEqual(new Set([source.id]));
    const down = resolveLinkedCharacterSight(placement, { ...elf, values: { ...elf.values, 'hit-points': 0 } }, [], unequipped);
    expect(down).toMatchObject({ speedFt: 0, profile: { capabilities: [] } });
    expect(resolveLinkedCharacterSight({ ...placement, hidden: true }, elf, [], unequipped)).toBeNull();
    expect(resolveLinkedCharacterSight(placement, { ...elf, ownerUserId: 'other' }, [], unequipped)).toBeNull();
    expect(resolveLinkedCharacterSight(placement, { ...elf, digest: '0'.repeat(64) }, [], unequipped)).toBeNull();
    expect(resolveLinkedCharacterSight(placement, { ...elf, values: { 'creation-profile': 'invalid' } }, [], unequipped)).toBeNull();
  });
});
