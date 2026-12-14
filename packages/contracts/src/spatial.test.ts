import { describe, expect, it } from 'vitest';
import { studioSchema, spatialScale, spatialSceneSchema, isFordScene } from './spatial.js';

describe('public spatial view', () => {
  it('limits scene objects and validates private encounter data', () => {
    const id = '07074a84-b383-4578-84cf-c252363f5a5e';
    const item = { id, group: id, kind: 'tent', x: 932, y: 992, angle: 15, scale: 1, material: 1 };
    const plan = {
      revision: 0,
      props: [item],
      dusk: false,
      private: { note: 'ambush', enemies: [id], kits: [{ name: 'Camp', parts: [item] }], zone: null },
    };
    expect(studioSchema.parse(plan)).toEqual(plan);
    for (const patch of [
      { props: [item, item] },
      { props: [{ ...item, x: -1 }] },
      { props: [{ ...item, kind: 'url' }] },
      { note: 'ambush' },
      { private: { ...plan.private, scores: { [id]: NaN } } },
    ]) {
      expect(studioSchema.safeParse({ ...plan, ...patch }).success).toBe(false);
    }
  });
  it('uses the same cell and terrain coordinates at distinct grid sizes', () => {
    for (const grid of [32, 48, 64, 256]) {
      const scale = spatialScale(grid, 5);
      const scene = { x: 3 * grid, y: 4 * grid };
      expect(scale.distance({ x: 0, y: 0 }, scene)).toBeCloseTo(25);
      expect(scale.token({ x: 3, y: 4 })).toEqual(scale.scene(scene));
      expect(scale.scenePoint(scale.token({ x: 3, y: 4 })).x).toBeCloseTo(scene.x);
      expect(scale.cell).toBeCloseTo(1.524);
    }
    expect(() => spatialScale(0, 5)).toThrow();
  });
  it('declines unsupported classic scenes', () => {
    const scene = {
      title: 'Ольховый брод · 3D',
      backgroundAssetId: null,
      unitsPerCell: 5,
      unitLabel: 'ft',
      gridOffsetX: 0,
      gridOffsetY: 0,
    };
    expect(isFordScene(scene)).toBe(true);
    for (const patch of [
      { title: 'Closed' },
      { backgroundAssetId: 'private' },
      { projection: 'DIMETRIC' },
      { gridOffsetY: 2 },
      { unitLabel: 'm' },
    ])
      expect(isFordScene({ ...scene, ...patch })).toBe(false);
  });
  it('rejects unexpected secret fields and malformed segments', () => {
    const ok = { sceneId: '07074a84-b383-4578-84cf-c252363f5a5e', revision: 4, segments: [] };
    expect(spatialSceneSchema.safeParse(ok).success).toBe(true);
    expect(spatialSceneSchema.safeParse({ ...ok, gmNote: 'hidden' }).success).toBe(false);
    expect(spatialSceneSchema.safeParse({ ...ok, segments: [{ visibility: 'SECRET' }] }).success).toBe(false);
  });
});
