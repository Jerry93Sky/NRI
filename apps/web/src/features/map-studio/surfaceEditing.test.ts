import { expect, it } from 'vitest';
import { newMap } from '@nri/contracts/map-studio';
import { applyMapTool } from './editorModel';

it('repaints a saved surface in place and protects a locked stroke from both tools', () => {
  const settings = { tool: 'brush', layer: 'TERRAIN', material: 'wood', asset: 'boulder', width: 32, opacity: 1,
    soft: false, square: false, smooth: false, density: 1, lightTint: '#ffffff', lightIntensity: 1 } as const;
  const at = { x: 120, y: 120 };
  const doc = applyMapTool(newMap('Trail'), [at], settings);
  const paint = { ...settings, tool: 'fill', material: 'stone' } as const;
  const painted = applyMapTool(doc, [at], paint);
  expect(painted.elements).toEqual([{ ...doc.elements[0], material: 'stone' }]);
  expect(painted.ground).toBe(doc.ground);
  const locked = { ...painted, elements: painted.elements.map(item => ({ ...item, locked: true })) };
  expect(applyMapTool(locked, [at], { ...paint, material: 'wood' })).toEqual(locked);
  expect(applyMapTool(locked, [at], { ...settings, tool: 'erase' })).toEqual(locked);
});
