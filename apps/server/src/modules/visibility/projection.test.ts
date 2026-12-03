import { describe, expect, it } from 'vitest';
import { projectPlayerScene, type VisibleObject, type VisibleToken, type VisionToken } from './projection.js';
import type { VisionBlocker } from '../geometry/lineOfSight.js';

const noGeometry: VisionBlocker[] = [];

function source(id: string, ownerUserId: string, x: number, y: number, visionRadius: number): VisionToken {
  return { id, ownerUserId, hidden: false, deletedAt: null, x, y, width: 1, height: 1, visionRadius };
}

function token(id: string, ownerUserId: string | null, x: number, y: number): VisibleToken {
  return { id, ownerUserId, hidden: false, deletedAt: null, x, y, width: 1, height: 1 };
}

function object(id: string, x: number, y: number): VisibleObject {
  return { id, visible: true, deletedAt: null, x, y, width: 10, height: 10 };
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
    expect(projection!.polygons).toHaveLength(1);
  });

  it('unions multiple sources for one Player without using another Player source', () => {
    const projection = projectPlayerScene({ enabled: true, viewerUserId: 'player-a', gridSize: 10, sceneWidth: 100, sceneHeight: 100,
      sourceTokens: [source('left', 'player-a', 1, 1, 1), source('right', 'player-a', 9, 9, 1), source('foreign', 'player-b', 5, 5, 10)],
      tokens: [token('middle', null, 5, 5)], objects: [], blockers: noGeometry });
    expect(projection!.tokenIds.has('middle')).toBe(false);
    expect(projection!.polygons).toHaveLength(2);
  });

  it('omits hidden or deleted sources and entities', () => {
    const deleted = new Date();
    const hiddenSource = { ...source('hidden', 'player-a', 5, 5, 10), hidden: true };
    const projection = projectPlayerScene({ enabled: true, viewerUserId: 'player-a', gridSize: 10, sceneWidth: 100, sceneHeight: 100,
      sourceTokens: [hiddenSource], tokens: [{ ...token('deleted', null, 5, 5), deletedAt: deleted }],
      objects: [{ ...object('deleted-object', 45, 45), deletedAt: deleted }], blockers: noGeometry });
    expect(projection!.polygons).toHaveLength(0);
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
});
