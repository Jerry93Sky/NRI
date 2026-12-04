import { expect, it } from 'vitest';
import { newMap } from '@nri/contracts/map-studio';
import { addRoom, placeProp } from './editorModel';
import { captureSelection, makePrefab, pasteSelection } from './mapClipboard';

it('preserves locked-source privacy and visibility for lights and objects across projects', () => {
  const source = newMap('Origin'), target = newMap('Target');
  const tree = placeProp('pine', { x: 120, y: 120 }, 'NATURE');
  source.elements = [tree];
  source.layers.find(l => l.id === 'NATURE')!.visible = false;
  const clip = captureSelection('author', source, new Set([tree.id]));
  expect(pasteSelection(target, clip)).toEqual({ error: 'visibility' });
  target.layers.find(l => l.id === 'NATURE')!.visible = false;
  expect('document' in pasteSelection(target, clip)).toBe(true);
  const light = { id: crypto.randomUUID(), position: { x: 120, y: 125 }, radius: 48, intensity: 1, tint: '#ffffff' };
  source.lighting.lights.push(light);
  source.layers.find(l => l.id === 'LIGHTING')!.private = true;
  const lights = captureSelection('author', source, new Set([light.id]));
  expect(pasteSelection(target, lights)).toEqual({ error: 'visibility' });
  target.layers.find(l => l.id === 'LIGHTING')!.private = true;
  expect('document' in pasteSelection(target, lights)).toBe(true);
});

it('creates independent editable prefab documents and remaps room references in each instance', () => {
  const origin = newMap('Town');
  origin.elements = addRoom({ x: 40, y: 40 }, { x: 250, y: 180 }, 'wood', 'FLOORS');
  const clip = captureSelection('author', origin, new Set([origin.elements[0]!.id]));
  const saved = makePrefab('Hall', origin, clip);
  if ('error' in saved) throw new Error(saved.error);
  expect(saved.document.library?.prefab).toBe(true);
  const target = newMap('Another town');
  const instance = pasteSelection(target, captureSelection('author', saved.document), { x: 460, y: 480 });
  if ('error' in instance) throw new Error(instance.error);
  const floor = instance.document.elements[0]!;
  expect(instance.document.elements).toHaveLength(5);
  expect(instance.document.elements.every(e => e.roomId === floor.id)).toBe(true);
  expect(saved.document.elements[0]!.id).not.toBe(floor.id);
  expect(origin.elements[0]!.id).not.toBe(saved.document.elements[0]!.id);
  expect(target.elements).toHaveLength(0);
});
