import { describe, expect, it } from 'vitest';
import type { VisionBlocker } from './lineOfSight.js';
import { reachableDoor } from './doorReach.js';

const scene = { width: 480, height: 480, gridSize: 48 };
const door = { id: 'public-door', start: { x: 144, y: 82 }, end: { x: 144, y: 110 },
  kind: 'DOOR', doorState: 'CLOSED', visibility: 'STANDARD', blocksVision: true } satisfies VisionBlocker;
const adjacent = { id: 'scout', x: 2, y: 2, visionRadius: 4 };

describe('Player door reach', () => {
  it('uses the token anchor and includes the one-cell reach boundary for closed and open doors', () => {
    expect(reachableDoor(scene, door, [adjacent], [door])).toEqual({ tokenId: 'scout', distance: 48, direction: 'EAST' });
    expect(reachableDoor(scene, { ...door, doorState: 'OPEN' }, [{ ...adjacent, x: 3.5 }], [])).toMatchObject({ direction: 'WEST' });
  });

  it('requires both vision radius and adjacency and hides the existence of secret doors', () => {
    for (const source of [{ ...adjacent, visionRadius: 0 }, { ...adjacent, visionRadius: 0.99 },
      { ...adjacent, x: 1.99 }, { ...adjacent, y: -0.01 }]) {
      expect(reachableDoor(scene, door, [source], [])).toBeNull();
    }
    expect(reachableDoor(scene, { ...door, visibility: 'SECRET' }, [adjacent], [])).toBeNull();
  });

  it('keeps blocking geometry between the token and the aperture, including coincident doors', () => {
    const wall = { ...door, id: 'wall', start: { x: 120, y: 72 }, end: { x: 120, y: 120 }, kind: 'WALL', doorState: null } satisfies VisionBlocker;
    expect(reachableDoor(scene, door, [adjacent], [door, wall])).toBeNull();
    expect(reachableDoor(scene, door, [adjacent], [door, { ...door, id: 'secret-overlap', visibility: 'SECRET' }])).toBeNull();
    expect(reachableDoor(scene, door, [adjacent], [{ ...wall, blocksVision: false }])).not.toBeNull();
  });

  it('chooses the closest unobstructed source and keeps ties deterministic', () => {
    const blockedToken = { ...adjacent, id: 'a', x: 2.8 };
    const blockedWall = { ...door, id: 'cover', start: { x: 138, y: 91 }, end: { x: 138, y: 100 }, kind: 'WALL', doorState: null } satisfies VisionBlocker;
    const otherSide = { ...adjacent, id: 'z', x: 3.5 };
    expect(reachableDoor(scene, door, [blockedToken, otherSide], [blockedWall])?.tokenId).toBe('z');
    expect(reachableDoor(scene, door, [{ ...adjacent, id: 'b' }, { ...adjacent, id: 'a' }], [])?.tokenId).toBe('a');
  });
});
