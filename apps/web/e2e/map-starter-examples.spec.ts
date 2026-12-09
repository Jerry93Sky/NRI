import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mapDocumentSchema, type MapProject } from '@nri/contracts/map-studio';

test('forest, tavern and village examples open as editable documents in both projections', async ({ page }, info) => {
  const registration = await page.request.post('/api/auth/register', {
    data: { displayName: 'Map Example Guide', email: crypto.randomUUID() + '@example.test', password: crypto.randomUUID() },
  });
  expect(registration.status()).toBe(201);

  for (const [title, key, asset] of [
    ['The Old Forest Road', 'forest', 'bridge'],
    ['The Lantern and Trough', 'tavern', 'bakingOven'],
    ['Brookhaven Village', 'village', 'crankWell'],
  ] as const) {
    await page.goto('/#maps');
    await page.getByRole('button', { name: 'Use example: ' + title, exact: true }).click();
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    const id = new URL(page.url()).hash.split('/')[1]!;
    const path = '/api/map-studio/projects/' + id;
    const project = async (): Promise<MapProject> => {
      const response = await page.request.get(path);
      expect(response.status()).toBe(200);
      return (await response.json()).project;
    };
    const original = await project();
    expect(original.document.elements.some(element => element.kind === 'PROP' && element.asset === asset)).toBe(true);
    await expect(page.getByTestId('map-studio-canvas')).toBeVisible();
    if (process.env.NRI_MAP_STUDIO_EVIDENCE === '1') await page.screenshot({ path: info.outputPath(key + '-2d.png') });
    await page.getByRole('button', { name: '2.5D', exact: true }).click();
    const save = page.getByRole('button', { name: 'Save', exact: true });
    if (await save.isEnabled()) await save.click();
    await expect(page.locator('.map-editor-footer [role=status]')).toContainText('Saved');
    await page.reload();
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    expect((await project()).document).toEqual({ ...original.document, projection: 'DIMETRIC' });
    if (process.env.NRI_MAP_STUDIO_EVIDENCE === '1') await page.screenshot({ path: info.outputPath(key + '-25d.png') });

    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export project', exact: true }).click();
    const download = await pending;
    const exported = JSON.parse(await readFile((await download.path())!, 'utf8'));
    expect(mapDocumentSchema.parse(exported.document).elements).toEqual(original.document.elements);
    if (process.env.NRI_MAP_STUDIO_EVIDENCE === '1') await download.saveAs(info.outputPath(key + '.map.json'));
  }
});
