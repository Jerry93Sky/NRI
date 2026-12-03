import { describe, expect, it } from 'vitest';
import { calculateVisionPolygon, pointInVisionPolygon, pointVisibleFromAny, type VisionBlocker } from './lineOfSight.js';

const scene = { sceneWidth: 100, sceneHeight: 100 };
const origin = { x: 20, y: 50 };

function wall(id: string, start: { x: number; y: number }, end: { x: number; y: number }, extra: Partial<VisionBlocker> = {}): VisionBlocker {
  return { id, start, end, kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksVision: true, ...extra };
}

describe('server line of sight geometry', () => {
  it('clips an unobstructed radial view to its radius and scene bounds', () => {
    const polygon = calculateVisionPolygon({ ...scene, origin, radius: 25, blockers: [] });
    expect(polygon.length).toBe(64);
    expect(pointInVisionPolygon({ x: 40, y: 50 }, polygon)).toBe(true);
    expect(pointInVisionPolygon({ x: 46, y: 50 }, polygon)).toBe(false);
    const clipped = calculateVisionPolygon({ ...scene, origin: { x: 2, y: 50 }, radius: 25, blockers: [] });
    expect(clipped.every(({ x }) => x >= -1e-8)).toBe(true);
  });

  it('blocks points behind a wall while keeping points before it visible', () => {
    const polygon = calculateVisionPolygon({ ...scene, origin, radius: 80,
      blockers: [wall('wall-a', { x: 45, y: 30 }, { x: 45, y: 70 })] });
    expect(pointInVisionPolygon({ x: 35, y: 50 }, polygon)).toBe(true);
    expect(pointInVisionPolygon({ x: 60, y: 50 }, polygon)).toBe(false);
  });

  it('treats open doors as clear and closed doors as vision blockers', () => {
    const door = wall('door-a', { x: 45, y: 30 }, { x: 45, y: 70 }, { kind: 'DOOR', doorState: 'CLOSED' });
    const closed = calculateVisionPolygon({ ...scene, origin, radius: 80, blockers: [door] });
    const open = calculateVisionPolygon({ ...scene, origin, radius: 80, blockers: [{ ...door, doorState: 'OPEN' }] });
    expect(pointInVisionPolygon({ x: 60, y: 50 }, closed)).toBe(false);
    expect(pointInVisionPolygon({ x: 60, y: 50 }, open)).toBe(true);
  });

  it('uses blocksVision independently from movement and visibility labels', () => {
    const transparentWindow = wall('window', { x: 45, y: 30 }, { x: 45, y: 70 }, { kind: 'WINDOW', blocksVision: false });
    const secretWall = wall('secret-wall', { x: 45, y: 30 }, { x: 45, y: 70 });
    const throughWindow = calculateVisionPolygon({ ...scene, origin, radius: 80, blockers: [transparentWindow] });
    const throughSecret = calculateVisionPolygon({ ...scene, origin, radius: 80, blockers: [{ ...secretWall, visibility: 'SECRET' }] });
    expect(pointInVisionPolygon({ x: 60, y: 50 }, throughWindow)).toBe(true);
    expect(pointInVisionPolygon({ x: 60, y: 50 }, throughSecret)).toBe(false);
  });

  it('has stable results when obstacle order and shared endpoints change', () => {
    const walls = [
      wall('z', { x: 45, y: 30 }, { x: 45, y: 50 }),
      wall('a', { x: 45, y: 50 }, { x: 45, y: 70 }),
    ];
    const first = calculateVisionPolygon({ ...scene, origin, radius: 80, blockers: walls });
    const second = calculateVisionPolygon({ ...scene, origin, radius: 80, blockers: [...walls].reverse() });
    expect(second).toEqual(first);
    expect(pointInVisionPolygon({ x: 60, y: 50 }, first)).toBe(false);
  });

  it('unions vision from multiple authorized sources without merging their geometry', () => {
    const left = calculateVisionPolygon({ ...scene, origin: { x: 10, y: 20 }, radius: 12, blockers: [] });
    const right = calculateVisionPolygon({ ...scene, origin: { x: 80, y: 80 }, radius: 12, blockers: [] });
    expect(pointVisibleFromAny({ x: 10, y: 20 }, [left, right])).toBe(true);
    expect(pointVisibleFromAny({ x: 80, y: 80 }, [left, right])).toBe(true);
    expect(pointVisibleFromAny({ x: 50, y: 50 }, [left, right])).toBe(false);
  });

  it('returns an empty polygon for disabled or invalid sources', () => {
    expect(calculateVisionPolygon({ ...scene, origin, radius: 0, blockers: [] })).toEqual([]);
    expect(calculateVisionPolygon({ ...scene, origin: { x: -1, y: 2 }, radius: 10, blockers: [] })).toEqual([]);
  });
});
