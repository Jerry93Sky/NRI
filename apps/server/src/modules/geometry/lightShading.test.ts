import { describe, expect, it } from 'vitest';
import type { SceneLighting } from '@nri/contracts/geometry';
import type { VisionBlocker } from './lineOfSight.js';
import { createLightShading } from './lightShading.js';

const scene = { width: 120, height: 100 };
const wall: VisionBlocker = { id: 'opaque', start: { x: 60, y: 0 }, end: { x: 60, y: 100 },
  kind: 'WALL', doorState: null, visibility: 'SECRET', blocksVision: true };
const lighting: SceneLighting = { ambient: 'NIGHT', lights: [
  { id: '6e3e1fe5-56ed-4bd0-8bb9-c9897d1b3dd0', position: { x: 40, y: 50 }, radius: 70, intensity: 1, tint: '#ff8000' },
] };

describe('viewer-authorized visual light', () => {
  it('uses day or night ambience without additional light', () => {
    const point = { x: 55, y: 55 };
    expect(createLightShading(scene, { ambient: 'DAY', lights: [] }, [], () => true)(point)).toEqual([1, 1, 1]);
    expect(createLightShading(scene, { ambient: 'NIGHT', lights: [] }, [], () => true)(point)).toEqual([0.3, 0.3, 0.3]);
  });

  it('tints current vision and is blocked by opaque segments and closed doors', () => {
    const near = { x: 50, y: 50 };
    const far = { x: 80, y: 50 };
    const shade = createLightShading(scene, lighting, [wall], () => true);
    expect(shade(near)[0]).toBeGreaterThan(shade(near)[1]);
    expect(shade(near)[2]).toBe(0.3);
    expect(shade(far)).toEqual([0.3, 0.3, 0.3]);
    const closed = { ...wall, kind: 'DOOR', doorState: 'CLOSED' } as const;
    expect(createLightShading(scene, lighting, [closed], () => true)(far)).toEqual([0.3, 0.3, 0.3]);
    expect(createLightShading(scene, lighting, [{ ...closed, doorState: 'OPEN' }], () => true)(far)[0]).toBeGreaterThan(0.3);
  });

  it('excludes lighting from an origin outside the player projection', () => {
    expect(createLightShading(scene, lighting, [], () => false)({ x: 50, y: 50 })).toEqual([0.3, 0.3, 0.3]);
  });

  it('uses only ambient light when a visible source is switched off', () => {
    const off = { ...lighting, lights: lighting.lights.map(light => ({ ...light, enabled: false })) };
    expect(createLightShading(scene, off, [], () => true)({ x: 50, y: 50 })).toEqual([0.3, 0.3, 0.3]);
  });
});
