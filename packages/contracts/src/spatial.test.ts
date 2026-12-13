import { describe, expect, it } from 'vitest';
import { spatialScale, spatialSceneSchema, isFordScene } from './spatial.js';

describe('public spatial view', () => {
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
