import { describe, expect, it } from 'vitest';
import type { SceneLighting, SceneVision } from '@nri/contracts/geometry';
import type { VisionBlocker } from '../geometry/lineOfSight.js';
import { applyFogAreas, fogCellIsSet, fogLayout } from '../fog/mask.js';
import { composeFogPixels } from '../fog/raster.js';
import { createSceneIllumination, resolveTokenLights } from './illumination.js';
import { projectPlayerScene, type VisionToken } from './projection.js';

const observer: VisionToken = { id: 'observer', ownerUserId: 'player', hidden: false, deletedAt: null,
  x: 3, y: 5, width: 1, height: 1, rotation: 0, visionRadius: 8 };
const subject: VisionToken = { ...observer, id: 'subject', ownerUserId: null, x: 7 };
const nearby = { ...subject, id: 'nearby', x: 4 };
const secret = { ...nearby, id: 'secret', hidden: true };
const opaque: VisionBlocker = { id: 'wall', start: { x: 88, y: 0 }, end: { x: 88, y: 192 },
  kind: 'WALL', visibility: 'STANDARD', doorState: null, blocksVision: true };
const door: VisionBlocker = { ...opaque, kind: 'DOOR', doorState: 'CLOSED' };
const sample = { x: 112, y: 80 };
const lamp = { id: 'lamp', position: { x: 64, y: 80 }, radius: 96, brightRadius: 64, tint: '#ffeecc', intensity: 1 };
const night: SceneLighting = { ambient: 'NIGHT', lights: [], vision: { enabled: true } };
type Profile = NonNullable<SceneVision['profiles']>[number]['profile'];

function project(lighting: SceneLighting, blockers: VisionBlocker[] = [], source = observer) {
  return projectPlayerScene({ enabled: true, viewerUserId: 'player', gridSize: 16, sceneWidth: 192, sceneHeight: 192,
    sourceTokens: [source], tokens: [source, subject, nearby, secret], objects: [], blockers, lighting })!;
}

function withProfile(edition: Profile['edition'], abilities: Profile['capabilities'], blinded = false) {
  return { ...night, vision: { enabled: true, profiles: [{ tokenId: observer.id, profile: { edition, capabilities: abilities, blinded } }] } };
}

describe('dynamic vision', () => {
  it('distinguishes daylight, twilight, unlit night and local light for a normal observer', () => {
    expect(project({ ...night, ambient: 'DAY' }).tokenIds).toEqual(new Set(['observer', 'nearby', 'subject']));
    expect(project({ ...night, ambient: 'TWILIGHT' }).canSeePoint(sample)).toBe(true);
    expect(project(night).tokenIds).toEqual(new Set(['observer']));
    expect(project({ ...night, lights: [lamp] }).canSeePoint(sample)).toBe(true);
    expect(project({ ...night, lights: [{ ...lamp, enabled: false }] }).canSeePoint(sample)).toBe(false);
    expect(project({ ambient: 'NIGHT', lights: [] }).canSeePoint(sample)).toBe(true);
    expect(project({ ...night, ambientLevel: 0.6 }).canSeePoint(sample)).toBe(true);
  });

  it.each(['2014', '2024'] as const)('uses the pinned %s senses, darkness, blindness and cover', (edition) => {
    const darkvision = withProfile(edition, [{ sense: 'normal' }, { sense: 'darkvision', rangeFt: 60 }]);
    expect(project(darkvision, [], { ...observer, visionRadius: 0 }).tokenIds).toContain(subject.id);
    expect(project(darkvision, [opaque]).tokenIds).not.toContain(subject.id);
    expect(project(withProfile(edition, [{ sense: 'darkvision', rangeFt: 10 }])).canSeePoint(sample)).toBe(false);
    expect(project(withProfile(edition, [{ sense: 'darkvision', rangeFt: 60 }], true)).canSeePoint(sample)).toBe(false);
    const magicalDarkness = { id: 'zone', position: sample, radius: 32, effect: 'MAGICAL_DARKNESS' as const };
    expect(project({ ...darkvision, vision: { ...darkvision.vision, zones: [magicalDarkness] } }).canSeePoint(sample)).toBe(false);
    const truesight = withProfile(edition, [{ sense: 'truesight', rangeFt: 60 }]);
    const piercing = { ...truesight, vision: { ...truesight.vision, zones: [magicalDarkness] } };
    expect(project(piercing).canSeePoint(sample)).toBe(true);
    expect(project(piercing, [opaque]).canSeePoint(sample)).toBe(false);
    expect(project(withProfile(edition, [{ sense: 'blindsight', rangeFt: 60 }], true)).canSeePoint(sample)).toBe(true);
    expect(project(withProfile(edition, [{ sense: 'tremorsense', rangeFt: 60 }])).tokenIds).toEqual(new Set(['observer']));
  });

  it('gates light direction separately from sight, inherits barriers, and responds to opening a door', () => {
    const lighting = { ...night, lights: [{ ...lamp, cone: { heading: 0, spread: 60 } }] };
    const scene = { width: 192, height: 192 };
    expect(createSceneIllumination(scene, lighting, [])([sample])).toEqual({ light: 'bright', obscurement: 'none' });
    expect(createSceneIllumination(scene, lighting, [])([{ x: 48, y: 80 }]).light).toBe('darkness');
    expect(project(lighting, [door]).canSeePoint(sample)).toBe(false);
    expect(project(lighting, [{ ...door, doorState: 'OPEN' }]).canSeePoint(sample)).toBe(true);
    const glass = { ...opaque, kind: 'WINDOW' as const, blocksVision: false };
    expect(project(lighting, [glass]).canSeePoint(sample)).toBe(true);
    const blockedLight = { ...lighting, vision: { ...night.vision!, lightBlocking: [{ obstacleId: glass.id, blocksLight: true }] } };
    expect(project(blockedLight, [glass]).canSeePoint(sample)).toBe(false);
    expect(project({ ...blockedLight, ambient: 'DAY' }, [glass]).canSeePoint(sample)).toBe(true);
  });

  it('moves an attached light and suppresses hidden or absent sources', () => {
    const stored = { ...night, lights: [{ ...lamp, tokenId: observer.id }] };
    expect(resolveTokenLights(stored, [observer], 16).lights[0]?.position).toEqual({ x: 48, y: 80 });
    expect(resolveTokenLights(stored, [{ ...observer, x: 7 }], 16).lights[0]?.position).toEqual(sample);
    expect(resolveTokenLights(stored, [{ ...observer, hidden: true }], 16).lights).toEqual([]);
    expect(resolveTokenLights(stored, [], 16).lights).toEqual([]);
  });

  it('shares only live Player-owned vision and never treats GM tokens as shared sources', () => {
    const ally = { ...observer, id: 'ally-token', ownerUserId: 'ally' };
    const gm = { ...observer, id: 'manager-token', ownerUserId: 'manager' };
    const profile: Profile = { edition: '2024', blinded: false, capabilities: [{ sense: 'darkvision', rangeFt: 60 }] };
    const lighting: SceneLighting = { ...night, vision: { enabled: true, shareParty: true,
      profiles: [{ tokenId: ally.id, profile }, { tokenId: gm.id, profile }] } };
    const input = { enabled: true, viewerUserId: 'player', gridSize: 16, sceneWidth: 192, sceneHeight: 192,
      sourceTokens: [observer, ally, gm], tokens: [observer, subject], objects: [], blockers: [], lighting };
    expect(projectPlayerScene({ ...input, party: new Set(['player', 'ally']) })?.tokenIds).toContain(subject.id);
    expect(projectPlayerScene({ ...input, party: new Set(['player']) })?.tokenIds).not.toContain(subject.id);
    expect(projectPlayerScene({ ...input, sourceTokens: [observer, { ...ally, hidden: true }, gm], party: new Set(['player', 'ally']) })
      ?.tokenIds).not.toContain(subject.id);
  });

  it('preserves personal exploration while manual hide takes priority over display-only reveal', () => {
    const layout = fogLayout(96, 96);
    const explored = Buffer.alloc(layout.bytes);
    const areas: NonNullable<SceneVision['fogAreas']> = [
      { id: 'reveal', effect: 'REVEAL_EXPLORED', position: { x: 0, y: 0 }, width: 96, height: 32 },
      { id: 'hide', effect: 'HIDE', position: { x: 70, y: 4 }, width: 16, height: 16 },
    ];
    const result = applyFogAreas(layout, explored, areas);
    expect([0, 1, 2, 3].map((cell) => fogCellIsSet(result, cell))).toEqual([true, true, false, false]);
    expect(explored.every((byte) => byte === 0)).toBe(true);
    const lighting = { ...night, ambient: 'DAY' as const, vision: { enabled: true, fogAreas: areas } };
    expect(project(lighting).canSeePoint({ x: 75, y: 10 })).toBe(false);
  });

  it('renders authorized darkvision pixels in grayscale without painting the unknown grid', () => {
    const layout = fogLayout(64, 32);
    const visible = Buffer.from([1]);
    const source = { width: 64, height: 32, pixels: Buffer.alloc(64 * 32 * 3, Buffer.from([220, 100, 30])) };
    const raster = composeFogPixels(layout, visible, visible, source, () => ({ factors: [.3, .3, .3], monochrome: true }));
    const first = [...raster.pixels.subarray(0, 3)];
    expect(first[0]).toBeGreaterThan(26);
    expect(first).toEqual([first[0], first[0], first[0]]);
    expect([...raster.pixels.subarray(48 * 3, 48 * 3 + 3)]).toEqual([22, 24, 26]);
  });
});
