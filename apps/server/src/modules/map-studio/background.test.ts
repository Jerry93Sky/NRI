import { expect, it } from 'vitest';
import sharp from 'sharp';
import { newMap } from '@nri/contracts/map-studio';
import { renderMapBackground } from './background.js';

it('retains the actual imported texture pixels on the published board and omits the private layer', async () => {
  const source = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#ec1020' } }).webp({ lossless: true }).toBuffer();
  const doc = newMap('Textured room', 256, 256);
  const resourceId = 'c103fc02-88be-4b67-8ef6-da9dd09dedc0';
  doc.resources = [{ id: resourceId, name: 'Red material', kind: 'MATERIAL', rights: 'OWNED',
    top: 'data:image/webp;base64,' + source.toString('base64'), width: 8, depth: 8, elevation: 0 }];
  const area = { kind: 'AREA', material: 'grass', id: '9545be29-b591-4d08-9b80-07fb5f8616ef',
    points: [{ x: 32, y: 32 }, { x: 220, y: 32 }, { x: 220, y: 220 }, { x: 32, y: 220 }], resourceId } as const;
  const sample = async (layer: 'TERRAIN' | 'HIDDEN') => {
    const background = await renderMapBackground({ ...doc, elements: [{ ...area, points: [...area.points], layer }] });
    return sharp(background).extract({ left: 128, top: 128, width: 1, height: 1 }).raw().toBuffer();
  };
  const visible = await sample('TERRAIN');
  expect(visible[0]).toBeGreaterThan(220);
  expect(visible[1]).toBeLessThan(30);
  const hidden = await sample('HIDDEN');
  expect(hidden[0]).toBeLessThan(140);
  expect(hidden[1]).toBeGreaterThan(55);
});
