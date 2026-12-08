import { expect, test, type Page } from '@playwright/test';
import type { MapPoint, MapProject } from '@nri/contracts/map-studio';

test.use({ actionTimeout: 12_000, viewport: { width: 1366, height: 900 } });
const evidence = process.env.NRI_R62_EVIDENCE === '1';

function controls(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const point = (at: MapPoint) => page.getByTestId('map-studio-canvas').evaluate((node, at) => {
    const p = new DOMPoint(at.x, at.y).matrixTransform((node as SVGSVGElement).getScreenCTM()!);
    return { x: p.x, y: p.y };
  }, at);
  return {
    button,
    async stroke(points: MapPoint[]) {
      const first = await point(points[0]!);
      await page.mouse.move(first.x, first.y); await page.mouse.down();
      for (const step of points.slice(1)) {
        const p = await point(step); await page.mouse.move(p.x, p.y, {steps: 6});
      }
      await page.mouse.up();
    },
    async use(name: string) {
      await page.getByRole('searchbox', { name: 'Find media' }).fill(name);
      await button('Use ' + name).click();
      await expect(button(name)).toHaveAttribute('aria-pressed', 'true');
    },
    async newMap(name: string) {
      await page.goto('/#maps');
      await button('New map').click();
      await page.getByLabel('Map name', { exact: true }).fill(name);
      await button('Create map').click();
      await expect(page.getByRole('heading', { name })).toBeVisible();
      const id = new URL(page.url()).hash.split('/')[1]!;
      return async () => {
        const response = await page.request.get('/api/map-studio/projects/' + id);
        expect(response.status()).toBe(200);
        return (await response.json()).project as MapProject;
      };
    },
    async saved() {
      await expect.poll(async () => {
        if (await button('Save').isEnabled()) await button('Save').click();
        return page.locator('.map-editor-footer [role=status]').textContent();
      }).toContain('Saved');
    }
  };
}
const at = (x: number,y: number) => ({x,y});

test('authors and revises tapered routes, banks, scattering, and an editable dungeon', async ({ page }, info) => {
  const registration = await page.request.post('/api/auth/register', { data: {
    displayName: 'Map Workshop', email: crypto.randomUUID() + '@example.test', password: crypto.randomUUID(),
  } });
  expect(registration.status()).toBe(201);
  const c = controls(page);
  const getMap = await c.newMap('Willow crossing');
  await c.use('Meadow turf');
  await c.stroke([at(144,144),at(288,192),at(528,240)]);
  await c.use('Shallow stream'); await c.button('Water').click();
  await c.stroke([at(624,48),at(576,192),at(672,384),at(576,576),at(672,720)]);
  await c.use('Packed earth with wheel ruts'); await c.button('Road').click();
  await c.stroke([at(48,576),at(240,480),at(424,432),at(624,384),at(864,480),at(960,432)]);
  await c.use('Timber footbridge'); await c.stroke([at(672,384)]);
  await c.use('Mossy river boulders'); await c.stroke([at(720,240)]); await c.stroke([at(528,576)]);
  await c.use('Weeping willow'); await c.stroke([at(480,240)]); await c.stroke([at(768,624)]);
  await c.button('Scatter').click();
  await c.button('Woodland ferns').click();
  const pattern = page.getByRole('listbox', { name: 'Scatter objects' });
  await pattern.selectOption(['pine','shrub','fernClump']);
  await page.getByRole('checkbox', { name: 'Random rotation' }).uncheck();
  await c.stroke([at(300,290)]); await c.stroke([at(300,650)]); await c.stroke([at(835,160)]);
  await c.saved();
  const baseline = await getMap();
  const paths = baseline.document.elements.filter(item => item.kind === 'PATH');
  expect(paths).toHaveLength(2);
  expect(paths.every(path => path.smooth && path.edge?.feather === 16)).toBe(true);
  expect(baseline.document.elements.some(item => item.kind === 'PROP' && ['pine','shrub','fernClump'].includes(item.asset) && item.rotation === 0)).toBe(true);
  const road = paths.find(item => item.layer === 'ROADS')!;
  await c.button('Select').click();
  await page.getByLabel('Map objects', { exact: true }).selectOption(road.id);
  await page.getByRole('spinbutton', { name: 'End width' }).fill('64');
  await page.getByRole('spinbutton', { name: 'End width' }).press('Tab');
  await c.saved();
  expect((await getMap()).document.elements.find(item => item.id === road.id)).toMatchObject({ edge: { widthEnd: 64 } });
  await c.button('2.5D').click(); await c.saved();
  if (evidence) {
    await page.getByRole('searchbox', { name: 'Find media' }).fill('Weeping willow');
    await expect.poll(() => c.button('Use Weeping willow').locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({path: info.outputPath('willow-crossing.png')});
    const pending = page.waitForEvent('download'); await c.button('Export project').click();
    await (await pending).saveAs(info.outputPath('willow-crossing.map.json'));
  }

  const dungeon = await c.newMap('The Blackstone Vault');
  await c.use('Weathered limestone pavers'); await c.button('Room').click();
  await c.stroke([at(144,144),at(480,624)]);
  await c.button('Room').click(); await c.stroke([at(528,240),at(864,528)]);
  await c.button('Door').click(); await c.stroke([at(480,384)]); await c.stroke([at(528,384)]);
  await c.use('Blackstone chamber arch'); await c.stroke([at(528,384)]);
  await c.use('Iron-bound chest'); await c.stroke([at(768,336)]); await c.stroke([at(768,432)]);
  await c.use('Chain lantern'); await c.stroke([at(288,288)]); await c.stroke([at(672,384)]);
  await c.button('Light').click(); await c.stroke([at(288,288)]); await c.stroke([at(672,384)]);
  await c.saved();
  const built = await dungeon();
  expect(built.document.elements.filter(item => item.kind === 'BARRIER' && item.obstacle.kind === 'DOOR')).toHaveLength(2);
  expect(built.document.lighting.lights).toHaveLength(2);
  await page.reload();
  await expect(page.getByRole('heading', {name:'The Blackstone Vault'})).toBeVisible();
  expect((await dungeon()).document.elements).toEqual(built.document.elements);
  await c.button('2.5D').click(); await c.saved();
  if (evidence) {
    await page.getByRole('searchbox', { name: 'Find media' }).fill('Blackstone chamber arch');
    await expect.poll(() => c.button('Use Blackstone chamber arch').locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({path: info.outputPath('blackstone-vault.png')});
    const pending = page.waitForEvent('download'); await c.button('Export project').click();
    await (await pending).saveAs(info.outputPath('blackstone-vault.map.json'));
  }
});
