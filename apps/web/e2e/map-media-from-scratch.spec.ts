import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mapDocumentSchema, type MapPoint, type MapProject } from '@nri/contracts/map-studio';

test.use({ viewport: { width: 1366, height: 900 }, video: process.env.NRI_MAP_STUDIO_EVIDENCE === '1' ? 'on' : 'off' });
const path = '/api/map-studio/projects';
const canvas = (page: Page) => page.getByTestId('map-studio-canvas');

async function screenPoint(page: Page, at: MapPoint, dimetric = false) {
  return canvas(page).evaluate((node, { x, y, dimetric }) => {
    const matrix = (node as SVGSVGElement).getScreenCTM()!;
    const point = new DOMPoint(dimetric ? x - y : x, dimetric ? (x + y) / 2 : y).matrixTransform(matrix);
    return { x: point.x, y: point.y };
  }, { ...at, dimetric });
}

class MapEditor {
  constructor(readonly page: Page) {}
  button(name: string) { return this.page.getByRole('button', { name, exact: true }); }
  action(name: string) { return this.button(name).click(); }
  async use(name: string) {
    await this.page.getByRole('searchbox', { name: 'Find media' }).fill(name);
    await this.button('Use ' + name).click();
    await expect(this.button(name)).toHaveAttribute('aria-pressed', 'true');
  }
  async click(x: number, y: number) {
    const point = await screenPoint(this.page, { x, y });
    await this.page.mouse.click(point.x, point.y);
  }
  async draw(x: number, y: number, toX: number, toY: number) {
    const start = await screenPoint(this.page, { x, y });
    const end = await screenPoint(this.page, { x: toX, y: toY });
    await this.page.mouse.move(start.x, start.y);
    await this.page.mouse.down();
    await this.page.mouse.move(end.x, end.y, { steps: 8 });
    await this.page.mouse.up();
  }
  async stamp(name: string, coordinates: [number, number][]) {
    await this.use(name);
    for (const [x, y] of coordinates) await this.click(x, y);
  }
  async drop(name: string, x: number, y: number) {
    await this.page.getByRole('searchbox', { name: 'Find media' }).fill(name);
    const source = this.button('Use ' + name);
    await expect(source).toBeVisible();
    const point = await screenPoint(this.page, { x, y });
    const box = (await canvas(this.page).boundingBox())!;
    await source.dragTo(canvas(this.page), { targetPosition: { x: point.x - box.x, y: point.y - box.y } });
    await expect(this.button(name)).toBeVisible();
  }
  async save() {
    const button = this.button('Save');
    await expect.poll(async () => {
      if (await button.isEnabled()) await button.click();
      return this.page.locator('.map-editor-footer [role=status]').textContent();
    }).toContain('Saved');
  }
}

const builds = [
  {
    key: 'forest-road', title: 'R6 from scratch · Forest road', asset: 'Broad oak', count: 15,
    async author(editor: MapEditor) {
      await editor.use('Forest loam');
      await editor.draw(144, 192, 336, 240);
      await editor.draw(672, 528, 864, 576);
      await editor.use('Shallow stream'); await editor.action('Water');
      await editor.draw(480, 48, 576, 720);
      await editor.use('Packed cart road'); await editor.action('Road');
      await editor.draw(48, 576, 960, 192);
      await editor.drop('Timber footbridge', 528, 384);
      await editor.stamp('Broad oak', [[192,192],[288,288],[768,480],[864,624]]);
      await editor.stamp('Scots pine', [[144,336],[336,144],[768,576],[864,432],[432,624]]);
      await editor.stamp('Fern clump', [[240,336],[432,288],[720,480]]);
      await editor.stamp('Woodland boulders', [[336,576],[720,192]]);
      await editor.stamp('Riverbank reeds', [[480,288],[576,528]]);
    },
  },
  {
    key: 'tavern', title: 'R6 from scratch · Tavern', asset: 'Tavern table', count: 18,
    async author(editor: MapEditor) {
      await editor.use('Weathered floorboards'); await editor.action('Room');
      await editor.draw(192, 144, 816, 624);
      await editor.action('Door'); await editor.click(480,624);
      await editor.action('Window'); await editor.click(192,384);
      await editor.use('Woven runner'); await editor.action('Road');
      await editor.page.getByRole('combobox', { name: 'Active layer' }).selectOption('FLOORS');
      await editor.draw(480, 576, 480, 288);
      await editor.stamp('Tavern table', [[336,336],[624,336],[336,480],[624,480]]);
      await editor.stamp('Oak bench', [[336,288],[624,288],[336,528],[624,528]]);
      await editor.stamp('Ale casks', [[720,192],[768,528]]);
      await editor.stamp('Linen bed', [[288,192]]);
      await editor.stamp('Stone hearth', [[480,192]]);
      await editor.stamp('Brass lantern', [[528,240],[240,432],[720,432]]);
      await editor.action('Light'); await editor.click(528,240);
    },
  },
  {
    key: 'village', title: 'R6 from scratch · Village', asset: 'Limewashed cottage', count: 14,
    async author(editor: MapEditor) {
      await editor.use('Packed cart road'); await editor.action('Road');
      await editor.draw(48, 432, 960, 432);
      await editor.use('Village cobbles'); await editor.action('Road');
      await editor.draw(480, 192, 480, 672);
      await editor.stamp('Stone well', [[528,384]]);
      await editor.stamp('Limewashed cottage', [[288,240],[720,288],[288,624]]);
      await editor.stamp('Red-tiled cottage', [[672,192],[672,576],[432,576]]);
      await editor.stamp('Split oak fence', [[192,336],[288,336],[768,480],[864,480]]);
      await editor.stamp('Road milestone', [[144,480]]);
      await editor.stamp('Broad oak', [[144,192],[864,192],[864,624],[144,624]]);
    },
  },
];

for (const build of builds) {
  test('authors ' + build.key + ' from an empty R6 canvas using the media library', async ({ page }, info) => {
    test.setTimeout(180_000);
    const registration = await page.request.post('/api/auth/register', {
      data: { displayName: 'Map Workshop', email: crypto.randomUUID() + '@example.test', password: crypto.randomUUID() },
    });
    expect(registration.status()).toBe(201);
    const editor = new MapEditor(page);
    await page.goto('/#maps');
    await editor.action('New map');
    await page.getByLabel('Map name', { exact: true }).fill(build.title);
    await editor.action('Create map');
    await expect(page.getByRole('heading', { name: build.title })).toBeVisible();
    const endpoint = path + '/' + new URL(page.url()).hash.split('/')[1]!;
    const project = async (): Promise<MapProject> => {
      const result = await page.request.get(endpoint);
      expect(result.status()).toBe(200);
      return (await result.json()).project;
    };
    expect((await project()).document.elements).toEqual([]);

    const start = performance.now();
    await build.author(editor);
    await editor.save();
    const authored = await project();
    expect(authored.document.elements.length).toBeGreaterThanOrEqual(build.count);
    expect(authored.document.resources?.every(resource => resource.media?.version === 1)).toBe(true);
    if (process.env.NRI_MAP_STUDIO_EVIDENCE === '1') await page.screenshot({ path: info.outputPath(build.key + '-2d.png') });

    await page.reload();
    await expect(page.getByRole('heading', { name: build.title })).toBeVisible();
    expect((await project()).document.elements).toEqual(authored.document.elements);
    const linked = authored.document.resources?.find(resource => resource.name === build.asset);
    const prop = authored.document.elements.find(element => element.kind === 'PROP' && element.resourceId === linked?.id);
    if (prop?.kind !== 'PROP') throw new Error('Named library object is absent');
    await editor.action('Select');
    await page.getByLabel('Map objects', { exact: true }).selectOption(prop.id);
    await page.getByLabel('Rotation', { exact: true }).fill('27');
    await page.getByLabel('Rotation', { exact: true }).press('Tab');
    await expect(page.getByLabel('Rotation', { exact: true })).toHaveValue('27');
    await editor.action('Undo');
    await expect(page.getByLabel('Rotation', { exact: true })).toHaveValue(String(prop.rotation));
    await editor.action('Redo');
    await expect(page.getByLabel('Rotation', { exact: true })).toHaveValue('27');
    await editor.action('2.5D');
    await editor.save();
    await page.reload();
    await expect(page.getByRole('heading', { name: build.title })).toBeVisible();
    const updated = await project();
    expect(updated.document.projection).toBe('DIMETRIC');
    expect(updated.document.elements.find(element => element.id === prop.id)).toMatchObject({ rotation: 27 });
    if (process.env.NRI_MAP_STUDIO_EVIDENCE === '1') {
      await page.getByRole('searchbox', { name: 'Find media' }).fill(build.asset);
      await expect.poll(() => editor.button('Use ' + build.asset).locator('img').evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
      await page.screenshot({ path: info.outputPath(build.key + '-25d.png') });
    }

    const pending = page.waitForEvent('download');
    await editor.action('Export project');
    const exportFile = await pending;
    const exported = JSON.parse(await readFile((await exportFile.path())!, 'utf8'));
    expect(mapDocumentSchema.parse(exported.document)).toEqual(updated.document);
    if (process.env.NRI_MAP_STUDIO_EVIDENCE === '1') await exportFile.saveAs(info.outputPath(build.key + '.map.json'));
    const image = page.waitForEvent('download');
    await editor.action('Export GM PNG');
    expect((await image).suggestedFilename()).toMatch(/\.png$/i);
    console.info(build.key + ' · ' + authored.document.elements.length + ' elements · ' + Math.round((performance.now() - start) / 1000) + ' s');
  });
}
