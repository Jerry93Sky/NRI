import { expect, test } from '@playwright/test';
import type { MapProject } from '@nri/contracts/map-studio';

test('imports, previews, favorites and replaces an artwork version through Map Studio', async ({ page }) => {
  const signup = await page.request.post('/api/auth/register', {
    data: { displayName: 'Media manager', email: crypto.randomUUID() + '@example.test', password: crypto.randomUUID() },
  });
  expect(signup.status()).toBe(201);
  const title = 'Artwork history workshop';
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const canvas = page.getByTestId('map-studio-canvas');
  const save = async () => {
    await expect.poll(async () => {
      if (await button('Save').isEnabled()) await button('Save').click();
      return page.locator('.map-editor-footer [role=status]').textContent();
    }).toContain('Saved');
  };
  const upload = async (color: string) => {
    const bytes = Buffer.from(await page.evaluate(fill => {
      const field = document.createElement('canvas');
      field.width = field.height = 42;
      const shape = field.getContext('2d')!;
      shape.fillStyle = fill;
      shape.fillRect(6, 8, 24, 21);
      return field.toDataURL('image/png').split(',')[1]!;
    }, color), 'base64');
    for (const label of ['Top view', 'Dimetric view (optional)']) {
      await page.getByLabel(label, { exact: true }).setInputFiles({ name: 'stool.png', mimeType: 'image/png', buffer: bytes });
    }
  };

  await page.goto('/#maps');
  await button('New map').click();
  await page.getByLabel('Map name', { exact: true }).fill(title);
  await button('Create map').click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const endpoint = '/api/map-studio/projects/' + new URL(page.url()).hash.split('/')[1]!;
  const project = async (): Promise<MapProject> => {
    const value = await page.request.get(endpoint);
    expect(value.status()).toBe(200);
    return (await value.json()).project;
  };

  const name = 'Cherry stool';
  await page.getByText('Import artwork', { exact: true }).click();
  await page.getByLabel('Asset name', { exact: true }).fill(name);
  await page.getByRole('combobox', { name: 'Import category', exact: true }).selectOption('INTERIORS');
  await page.getByRole('combobox', { name: 'Image rights', exact: true }).selectOption('OWNED');
  await upload('#8a432c');
  await button('Add asset').click();
  await expect(button(name)).toHaveAttribute('aria-pressed', 'true');
  await canvas.click();
  await save();
  const first = await project();
  const firstPin = first.document.resources?.[0]?.media;
  expect(firstPin?.version).toBe(1);
  const piece = first.document.elements[0]!;
  expect(piece.kind).toBe('PROP');

  const library = page.getByRole('region', { name: 'Media library' });
  await library.getByRole('searchbox', { name: 'Find media' }).fill(name);
  await button('Favorite ' + name).click();
  await library.getByRole('combobox', { name: 'Media collection' }).selectOption('favorite');
  await expect(button('Favorite ' + name)).toHaveAttribute('aria-pressed', 'true');
  await button('Preview ' + name).click();
  const preview = library.getByRole('region', { name: 'Artwork preview' });
  await preview.getByRole('button', { name: '2.5D', exact: true }).click();
  await expect.poll(() => preview.getByRole('img').evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  await preview.getByRole('button', { name: 'Use artwork', exact: true }).click();
  await library.getByRole('combobox', { name: 'Media collection' }).selectOption('recent');
  await expect(button('Use ' + name)).toBeVisible();
  await preview.getByRole('button', { name: 'Upload new version', exact: true }).click();
  await upload('#829458');
  await button('Publish version').click();
  await expect(button('Publish version')).toHaveCount(0);
  await save();
  const attached = await project();
  expect(attached.document.elements[0]?.resourceId).toBe(piece.resourceId);
  expect(attached.document.resources?.map(resource => resource.media?.version)).toEqual([1, 2]);

  await button('Select').click();
  await page.getByLabel('Map objects', { exact: true }).selectOption(piece.id);
  await button('Preview ' + name).click();
  await expect(preview.getByRole('combobox', { name: 'Version' })).toHaveValue('2');
  await preview.getByRole('button', { name: 'Replace selected artwork', exact: true }).click();
  await page.getByLabel('Width', { exact: true }).fill('94');
  await page.getByLabel('Width', { exact: true }).press('Tab');
  await save();
  const replaced = await project();
  const item = replaced.document.elements[0]!;
  expect(item).toMatchObject({ width: 94 });
  expect(replaced.document.resources?.find(resource => resource.id === item.resourceId)?.media).toEqual({ assetId: firstPin!.assetId, version: 2 });
  const archive = await page.request.get(endpoint + '/revisions/' + first.revision);
  expect((await archive.json()).document.elements[0]).toEqual(piece);

  await page.getByLabel('Map objects', { exact: true }).selectOption(piece.id);
  await button('Delete').click();
  await save();
  expect((await project()).document.elements).toHaveLength(0);
  await button('Undo').click();
  await save();
  expect((await project()).document.elements[0]).toEqual(item);
  await button('Redo').click();
  await save();
  expect((await project()).document.elements).toHaveLength(0);
});
