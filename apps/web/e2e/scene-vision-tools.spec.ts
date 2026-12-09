import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mapDocumentSchema, mapProjectPoint, projectedMapBounds, type MapProjection } from '@nri/contracts/map-studio';
import type { SceneLighting, ScenePoint } from '@nri/contracts/geometry';
import { rulesetBuiltinsSchema } from '@nri/contracts/rule-http';

const boardWidth = 896;
const boardHeight = 672;
const fixture = new URL('../../../docs/releases/rebuild-r3-evidence/lantern-observatory.json', import.meta.url);
test.use({ actionTimeout: 10_000 });

async function exerciseVisionTools(page: Page, projection: MapProjection, info: TestInfo) {
  const command = async (path: string, method: 'PUT' | 'POST', data: unknown, status: number) => {
    const response = await page.request.fetch(path, { method, data, headers: { 'Idempotency-Key': crypto.randomUUID() } });
    expect(response.status(), new URL(response.url()).pathname + ' ' + await response.text()).toBe(status);
    return response.json();
  };
  await command('/api/auth/register', 'POST', { displayName: 'Map Guide', email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID() }, 201);
  const { campaign } = await command('/api/campaigns', 'POST', { title: `Fog Painter ${projection}` }, 201);
  const chapter = `/api/campaigns/${campaign.id}`;
  const { scene: existing } = await command('/api/scenes', 'POST', { campaignId: campaign.id, title: 'Unmodified older scene' }, 201);
  const builtins = rulesetBuiltinsSchema.parse(await (await page.request.get('/api/rulesets/builtins')).json()).items;
  const pin = builtins.find(item => item.pin.packageId === 'everdoor.dnd-2024' && item.pin.version === '0.3.0')?.pin;
  expect(pin).toBeTruthy();
  await command(chapter + '/rules-lock', 'PUT', { expectedRevision: null, pin }, 201);
  const { scene: newScene } = await command('/api/scenes', 'POST', { campaignId: campaign.id, title: 'New dynamic scene' }, 201);
  const lighting = async (id: string): Promise<{ lighting: SceneLighting; revision: number }> => {
    const response = await page.request.get(`/api/scenes/${id}/lighting`);
    expect(response.ok()).toBe(true);
    return response.json();
  };
  expect((await lighting(newScene.id)).lighting.vision?.enabled).toBe(true);
  expect((await lighting(existing.id)).lighting.vision?.enabled).toBeUndefined();
  const document = mapDocumentSchema.parse(JSON.parse(await readFile(fixture, 'utf8')));
  const { project } = await command('/api/map-studio/projects', 'POST', document, 201);
  const { sceneId } = await command(`/api/map-studio/projects/${project.id}/publish`, 'POST', {
    campaignId: campaign.id, revision: project.revision, requestId: crypto.randomUUID(), projection,
  }, 201);
  const initial = await lighting(sceneId);
  await page.goto(`/#campaigns/${campaign.id}/table`);
  await expect(page.locator('.live-status')).toHaveText('Live');
  await page.getByRole('button', { name: /Lantern Observatory/ }).filter({ hasNotText: 'Actions for' }).first().click();
  const canvas = page.locator('.table-canvas canvas').first();
  await expect(canvas).toBeVisible();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Fit scene').click();
  await button('Edit lighting').click();
  const tools = page.getByRole('group', { name: 'Draw light and fog on the map' });
  await expect(tools).toBeVisible();
  const point = async (world: ScenePoint) => {
    const area = (await canvas.boundingBox())!;
    const bounds = projectedMapBounds(boardWidth, boardHeight, projection);
    const position = mapProjectPoint(world, projection);
    const zoom = Math.max(.1, Math.min(4, Math.min(area.width / bounds.width, area.height / bounds.height) * .9));
    await page.mouse.click(area.x + (area.width - bounds.width * zoom) / 2 + (position.x - bounds.x) * zoom,
      area.y + (area.height - bounds.height * zoom) / 2 + (position.y - bounds.y) * zoom);
  };
  const draw = async (effect: string, from: ScenePoint, to: ScenePoint) => {
    await tools.getByLabel('Area type').selectOption(effect);
    await button('Draw on map').click();
    await point(from);
    await expect(tools.getByRole('status')).toContainText(/opposite corner|boundary/);
    await point(to);
    await expect(button('Save lighting')).toBeEnabled();
  };
  await button('Draw on map').click();
  await point({ x: 128, y: 128 });
  await page.keyboard.press('Escape');
  await expect(button('Draw on map')).toBeVisible();
  await expect(button('Save lighting')).toBeDisabled();
  await draw('REVEAL_EXPLORED', { x: 128, y: 128 }, { x: 224, y: 224 });
  await button('Resize area on map').click();
  await point({ x: 256, y: 224 });
  await button('Move area on map').click();
  await point({ x: 208, y: 200 });
  await draw('MAGICAL_DARKNESS', { x: 320, y: 224 }, { x: 400, y: 224 });
  await draw('DIM_LIGHT', { x: 448, y: 256 }, { x: 528, y: 256 });
  await button('Save lighting').click();
  await expect(page.getByText('Lighting saved.', { exact: true })).toBeVisible();
  const saved = await lighting(sceneId);
  const area = saved.lighting.vision?.fogAreas?.[0];
  expect(area?.effect).toBe('REVEAL_EXPLORED');
  expect(Math.abs((area?.width ?? 0) - 128)).toBeLessThan(5);
  expect(Math.abs((area?.position.x ?? 0) - 144)).toBeLessThan(5);
  expect(saved.lighting.vision?.zones?.some(zone => zone.effect === 'MAGICAL_DARKNESS')).toBe(true);
  expect(saved.lighting.lights.some(light => light.brightRadius === 0)).toBe(true);
  await button('Undo').click();
  await expect.poll(async () => (await lighting(sceneId)).lighting).toEqual(initial.lighting);
  await button('Redo').click();
  await expect.poll(async () => (await lighting(sceneId)).lighting).toEqual(saved.lighting);
  await page.reload();
  await expect(canvas).toBeVisible();
  await button('Edit lighting').click();
  await expect(tools.getByLabel('Edit an area').locator('option')).toHaveCount(4);
  if (process.env.NRI_CLOSURE_VISUAL === '1') await page.screenshot({ path: info.outputPath(`${projection}-draw-light-fog.png`), animations: 'disabled' });
}

test('GM draws, moves, resizes and restores fog and light areas in 2D', async ({ page }, info) => exerciseVisionTools(page, 'TOP_DOWN', info));
test('GM draws, moves, resizes and restores fog and light areas in dimetric view', async ({ page }, info) => exerciseVisionTools(page, 'DIMETRIC', info));
