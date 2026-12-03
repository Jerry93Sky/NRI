import { describe, expect, it } from 'vitest';
import { projectPlayerScene, type VisibleObject, type VisibleToken, type VisionToken } from './projection.js';
import type { VisionBlocker } from '../geometry/lineOfSight.js';

const noGeometry: VisionBlocker[] = [];

function source(id: string, ownerUserId: string, x: number, y: number, visionRadius: number): VisionToken {
  return { id, ownerUserId, hidden: false, deletedAt: null, x, y, width: 1, height: 1, rotation: 0, visionRadius };
}

function token(id: string, ownerUserId: string | null, x: number, y: number): VisibleToken {
  return { id, ownerUserId, hidden: false, deletedAt: null, x, y, width: 1, height: 1, rotation: 0 };
}

function object(id: string, x: number, y: number): VisibleObject {
  return { id, visible: true, deletedAt: null, x, y, width: 10, height: 10, rotation: 0 };
}

describe('player scene projection', () => {
  it('keeps prior behavior when tactical visibility is disabled', () => {
    expect(projectPlayerScene({ enabled: false, viewerUserId: 'player-a', gridSize: 10, sceneWidth: 100, sceneHeight: 100,
      sourceTokens: [], tokens: [], objects: [], blockers: noGeometry })).toBeNull();
  });

  it('restricts tokens and objects to the viewer-owned sources and keeps the owner token visible', () => {
    const projection = projectPlayerScene({ enabled: true, viewerUserId: 'player-a', gridSize: 10, sceneWidth: 100, sceneHeight: 100,
      sourceTokens: [source('owned-source', 'player-a', 2, 5, 3), source('other-source', 'player-b', 8, 5, 2)],
      tokens: [token('source', 'player-a', 2, 5), token('nearby', 'player-b', 3, 5), token('other-view', 'player-b', 8, 5)],
      objects: [object('nearby-object', 25, 45), object('far-object', 75, 45)], blockers: noGeometry });
    expect([...projection!.tokenIds].sort()).toEqual(['nearby', 'source']);
    expect([...projection!.objectIds]).toEqual(['nearby-object']);
    expect(projection!.canSeePoint({ x: 80, y: 50 })).toBe(false);
  });

  it('unions multiple sources for one Player without using another Player source', () => {
    const projection = projectPlayerScene({ enabled: true, viewerUserId: 'player-a', gridSize: 10, sceneWidth: 100, sceneHeight: 100,
      sourceTokens: [source('left', 'player-a', 1, 1, 1), source('right', 'player-a', 9, 9, 1), source('foreign', 'player-b', 5, 5, 10)],
      tokens: [token('middle', null, 5, 5)], objects: [], blockers: noGeometry });
    expect(projection!.tokenIds.has('middle')).toBe(false);
    expect(projection!.canSeePoint({ x: 10, y: 10 })).toBe(true);
    expect(projection!.canSeePoint({ x: 90, y: 90 })).toBe(true);
    expect(projection!.canSeePoint({ x: 50, y: 50 })).toBe(false);
  });

  it('omits hidden or deleted sources and entities', () => {
    const deleted = new Date();
    const hiddenSource = { ...source('hidden', 'player-a', 5, 5, 10), hidden: true };
    const projection = projectPlayerScene({ enabled: true, viewerUserId: 'player-a', gridSize: 10, sceneWidth: 100, sceneHeight: 100,
      sourceTokens: [hiddenSource], tokens: [{ ...token('deleted', null, 5, 5), deletedAt: deleted }],
      objects: [{ ...object('deleted-object', 45, 45), deletedAt: deleted }], blockers: noGeometry });
    expect(projection!.canSeePoint({ x: 50, y: 50 })).toBe(false);
    expect(projection!.tokenIds.size).toBe(0);
    expect(projection!.objectIds.size).toBe(0);
  });

  it('does not disclose a token or object that only partly crosses the visible boundary', () => {
    const projection = projectPlayerScene({ enabled: true, viewerUserId: 'player-a', gridSize: 10, sceneWidth: 100, sceneHeight: 100,
      sourceTokens: [source('source', 'player-a', 1, 4, 3)],
      tokens: [token('straddling-token', null, 3.8, 4)],
      objects: [{ ...object('straddling-object', 38, 40), width: 12, height: 10 }], blockers: noGeometry });
    expect(projection!.tokenIds.has('straddling-token')).toBe(false);
    expect(projection!.objectIds.has('straddling-object')).toBe(false);
  });

  it('uses the rendered token center even when a wide token crosses a wall with its footprint', () => {
    const blocker: VisionBlocker = { id: 'secret', start: { x: 40, y: 0 }, end: { x: 40, y: 100 },
      kind: 'WALL', doorState: null, visibility: 'SECRET', blocksVision: true };
    const projection = projectPlayerScene({ enabled: true, viewerUserId: 'player-a', gridSize: 10, sceneWidth: 100, sceneHeight: 100,
      sourceTokens: [{ ...source('owned', 'player-a', 3, 5, 6), width: 3 }],
      tokens: [token('left', null, 2, 5), token('right', null, 6, 5)], objects: [], blockers: [blocker] });
    expect([...projection!.tokenIds]).toEqual(['left']);
    expect(projection!.canSeePoint({ x: 40, y: 50 })).toBe(false);
  });

  it('keeps a short opaque segment inside an entity silhouette from leaking the entity', () => {
    const blocker: VisionBlocker = { id: 'short', start: { x: 40, y: 49 }, end: { x: 40, y: 51 },
      kind: 'WINDOW', doorState: null, visibility: 'SECRET', blocksVision: true };
    const projection = projectPlayerScene({ enabled: true, viewerUserId: 'player-a', gridSize: 10, sceneWidth: 100, sceneHeight: 100,
      sourceTokens: [source('owned', 'player-a', 2, 5, 6)], tokens: [{ ...token('target', null, 6, 5), width: 2, height: 2 }],
      objects: [{ ...object('rotated', 55, 45), rotation: 45 }], blockers: [blocker] });
    expect(projection!.canSeePoint({ x: 50, y: 40 })).toBe(true);
    expect(projection!.canSeePoint({ x: 60, y: 50 })).toBe(false);
    expect(projection!.tokenIds.size).toBe(0);
    expect(projection!.objectIds.size).toBe(0);
  });

  it('keeps a source on a blocker from revealing either side, but allows a source on the map border', () => {
    const blocker: VisionBlocker = { id: 'edge', start: { x: 40, y: 10 }, end: { x: 40, y: 90 },
      kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksVision: true };
    const input = { enabled: true, viewerUserId: 'player-a', gridSize: 10, sceneWidth: 100, sceneHeight: 100,
      sourceTokens: [source('owned', 'player-a', 4, 5, 6)], tokens: [], objects: [], blockers: [blocker] };
    const onWall = projectPlayerScene(input)!;
    expect(onWall.canSeePoint({ x: 30, y: 50 })).toBe(false);
    expect(onWall.canSeePoint({ x: 50, y: 50 })).toBe(false);
    const atBorder = projectPlayerScene({ ...input, sourceTokens: [source('owned', 'player-a', 0, 5, 6)] })!;
    expect(atBorder.canSeePoint({ x: 30, y: 50 })).toBe(true);
    expect(atBorder.canSeePoint({ x: -1, y: 50 })).toBe(false);
  });
});
