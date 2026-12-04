import { describe, expect, it } from 'vitest';
import type { PublicSceneObject } from '@nri/contracts';
import { decorationOpacity, occupiedRoofs } from './sceneArt';

function piece(asset: 'roof' | 'wall', x: number, y: number, width: number, height: number, rotation = 0): PublicSceneObject {
  return { id: asset, sceneId: 's', layerId: 'l', kind: 'RECTANGLE', x, y, width, height, rotation, opacity: 1, zIndex: 0,
    assetId: null, color: null, strokeWidth: null, points: null, text: null, visible: true, locked: true, version: 1,
    mapAppearance: { asset, elevation: 52 } };
}

describe('interior cutaway', () => {
  it('cuts front boundary segments from the visible furnished building when a focus token enters', () => {
    const roof = piece('roof', 0, 0, 180, 160);
    const front = piece('wall', 6, 150, 46, 8);
    const back = piece('wall', 6, 2, 46, 8);
    const far = piece('wall', 220, 150, 46, 8);
    const inside = [{ x: 90, y: 80 }];
    const roofs = occupiedRoofs([roof, front, back, far], inside);
    expect(decorationOpacity(roof, inside, 'DIMETRIC', roofs)).toBe(0);
    expect(decorationOpacity(front, inside, 'DIMETRIC', roofs)).toBe(.18);
    expect(decorationOpacity(front, inside, 'TOP_DOWN', roofs)).toBe(1);
    expect(decorationOpacity(back, inside, 'DIMETRIC', roofs)).toBe(1);
    expect(decorationOpacity(far, inside, 'DIMETRIC', roofs)).toBe(1);
    expect(occupiedRoofs([roof], [{ x: 200, y: 300 }])).toEqual([]);
    expect(occupiedRoofs([front], inside)).toEqual([]);
    expect(decorationOpacity(front, [], 'DIMETRIC', [])).toBe(1);
  });
  it('accounts for rotation when testing the roof footprint and front facade', () => {
    const roof = piece('roof', 0, 0, 180, 80, 90);
    const focus = [{ x: 88, y: 110 }];
    const front = piece('wall', 94, 86, 60, 8, 90);
    const roofs = occupiedRoofs([roof, front], focus);
    expect(roofs).toEqual([roof]);
    expect(decorationOpacity(front, focus, 'DIMETRIC', roofs)).toBe(.18);
  });
});
