import { expect, test, type APIResponse, type Page } from '@playwright/test';
import { type PublicSceneObject, type PublicToken } from '@nri/contracts';
import { mapProjectPoint, newMap, projectedMapBounds, type MapProjection } from '@nri/contracts/map-studio';
import { waitForMovableToken } from './helpers/tabletop';

type Scene = { id: string; version: number; width: number; height: number; gridSize: number; projection: MapProjection };
type Point = { x: number; y: number };
const control = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function data<T>(response: APIResponse, status: number): Promise<T> {
  expect(response.status(), new URL(response.url()).pathname + '\n' + await response.text()).toBe(status);
  return response.json();
}

async function register(page: Page, displayName: string) {
  const { user } = await data<{ user: { id: string } }>(await page.request.post('/api/auth/register', {
    data: { displayName, email: crypto.randomUUID() + '@example.test', password: crypto.randomUUID() },
  }), 201);
  return user.id;
}

async function board(page: Page, title: string) {
  await page.goto('/');
  await control(page, title).click();
  await page.getByRole('button', { name: /Open table/ }).click();
  await expect(page.locator('.live-status')).toHaveText('Live');
  await expect(page.locator('.table-canvas canvas')).toBeVisible();
  await control(page, 'Fit scene').click();
}

async function fitCoordinates(page: Page, scene: Scene) {
  const canvas = page.locator('.table-canvas canvas');
  const b = (await canvas.boundingBox())!;
  const p = projectedMapBounds(scene.width, scene.height, scene.projection);
  const scale = Math.max(.1, Math.min(4, Math.min(b.width / p.width, b.height / p.height) * .9));
  return (point: Point) => {
    const w = mapProjectPoint(point, scene.projection);
    return { x: b.x + (b.width - p.width * scale) / 2 + (w.x - p.x) * scale,
      y: b.y + (b.height - p.height * scale) / 2 + (w.y - p.y) * scale };
  };
}

async function drag(page: Page, from: Point, to: Point) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 10_000 });

test('ordinary canvas lifecycle in both projections preserves artwork and enforces token permissions', async ({ page, browser, baseURL }, info) => {
  const guest = await browser.newContext({ baseURL });
  const player = await guest.newPage();
  try {
    await register(page, 'Recovery host');
    const playerId = await register(player, 'Recovery guest');
    const title = 'Roadside session ' + crypto.randomUUID().slice(0, 6);
    const { campaign } = await data<{ campaign: { id: string } }>(await page.request.post('/api/campaigns', { data: { title } }), 201);
    const { invitation } = await data<{ invitation: string }>(await page.request.post('/api/invitations', { data: { campaignId: campaign.id } }), 201);
    expect((await player.request.post('/api/invitations/' + invitation + '/accept')).status()).toBe(200);
    const map = newMap('Roadside store', 1024, 768);
    const sourceElementId = crypto.randomUUID();
    map.elements = [{ id: sourceElementId, kind: 'PROP', layer: 'FURNITURE', at: { x: 620, y: 380 },
      asset: 'chest', width: 152, depth: 104, elevation: 52, rotation: 0, order: 0 }];
    const { project } = await data<{ project: { id: string; revision: number } }>(
      await page.request.post('/api/map-studio/projects', { data: map }), 201);
    const mapPath = '/api/map-studio/projects/' + project.id;
    for (const projection of ['TOP_DOWN', 'DIMETRIC'] as const) {
      const { sceneId } = await data<{ sceneId: string }>(await page.request.post(mapPath + '/publish', {
        data: { campaignId: campaign.id, revision: project.revision, projection, requestId: crypto.randomUUID() },
      }), 201);
      const campaignScenes = await data<Scene[]>(await page.request.get('/api/campaigns/' + campaign.id + '/scenes'), 200);
      const scene = campaignScenes.find(({ id }) => id === sceneId)!;
      const path = '/api/scenes/' + sceneId;
      expect((await page.request.put(path + '/activate', { data: { expectedVersion: scene.version } })).status()).toBe(200);
      const objects = () => page.request.get(path + '/objects').then(response => data<PublicSceneObject[]>(response, 200));
      const tokens = (viewer: Page) => viewer.request.get(path + '/tokens').then(response => data<PublicToken[]>(response, 200));
      const source = (await objects()).find(o => o.mapAppearance?.asset === 'chest')!;
      expect(source).toBeDefined();
      async function actor(name: string, x: number, y = 5) {
        const { token } = await data<{ token: PublicToken }>(await page.request.post('/api/tokens', {
          data: { name, x, y, sceneId: scene.id },
        }), 201);
        return token;
      }
      const first = await actor('Roadside courier', 4);
      const second = await actor('Roadside watch', 7);
      expect((await page.request.post('/api/tokens/' + first.id + '/owner', { data: { ownerUserId: playerId } })).ok()).toBe(true);
      await Promise.all([board(page, title), board(player, title)]);
      const coordinate = await fitCoordinates(page, scene);
      const playerCoordinate = await fitCoordinates(player, scene);
      const center = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
      const p = coordinate(center);
      const objectMenu = page.getByRole('region', { name: 'Object actions' });
      await page.mouse.click(p.x, p.y, { button: 'right' });
      await expect(objectMenu).toBeVisible();
      await expect(objectMenu.getByRole('button', { name: 'Delete object', exact: true })).toHaveCount(0);
      await objectMenu.getByRole('button', { name: 'Unlock', exact: true }).click();
      await expect.poll(async () => (await objects()).find(o => o.id === source.id)?.locked).toBe(false);
      await drag(page, p, coordinate({ x: center.x + 45, y: center.y + 38 }));
      await expect.poll(async () => (await objects()).find(o => o.id === source.id)?.x).toBeGreaterThan(source.x + 30);
      let updated = (await objects()).find(o => o.id === source.id)!;
      const corner = coordinate({ x: updated.x + updated.width, y: updated.y + updated.height });
      await drag(page, corner, coordinate({ x: updated.x + updated.width + 22, y: updated.y + updated.height + 16 }));
      await expect.poll(async () => (await objects()).find(o => o.id === source.id)?.width).toBeGreaterThan(source.width + 18);
      updated = (await objects()).find(o => o.id === source.id)!;
      const middle = coordinate({ x: updated.x + updated.width / 2, y: updated.y + updated.height / 2 });
      await page.mouse.click(middle.x, middle.y, { button: 'right' });
      await expect(objectMenu.getByRole('button', { name: 'Delete object', exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath(projection.toLowerCase() + '-object.png') });
      await objectMenu.getByRole('button', { name: 'Duplicate object', exact: true }).click();
      await expect.poll(async () => (await objects()).length).toBe(2);
      const copied = (await objects()).find(o => o.id !== source.id)!;
      expect(copied.mapAppearance?.asset).toBe('chest');
      await control(page, 'Undo').click();
      await expect.poll(async () => (await objects()).map(o => o.id)).toEqual([source.id]);

      const deleteObject = objectMenu.getByRole('button', { name: 'Delete object', exact: true });
      await expect(async () => {
        // The API can acknowledge Undo before Pixi replaces the selectable objects.
        await page.mouse.click(middle.x, middle.y, { button: 'right' });
        await expect(deleteObject).toBeVisible({ timeout: 350 });
      }).toPass({ timeout: 5000, intervals: [100, 250, 500] });
      await deleteObject.click();
      await expect.poll(async () => (await objects()).length).toBe(0);
      await control(page, 'Undo').click();
      await expect.poll(async () => (await objects()).map(o => o.id)).toEqual([source.id]);
      await control(page, 'Redo').click();
      await expect.poll(async () => (await objects()).length).toBe(0);
      await control(page, 'Undo').click();

      const overlap = await actor('Courier at the chest', Math.round((updated.x + updated.width / 2) / scene.gridSize),
        Math.round((updated.y + updated.height / 2) / scene.gridSize));
      const overlapPoint = coordinate({ x: overlap.x * scene.gridSize, y: overlap.y * scene.gridSize });
      await expect(page.getByRole('checkbox', { name: 'Select Courier at the chest' })).toBeVisible();
      if (await objectMenu.isVisible()) await objectMenu.getByRole('button', { name: 'Close', exact: true }).click();
      await waitForMovableToken(page, overlapPoint);
      await page.mouse.click(overlapPoint.x, overlapPoint.y, { button: 'right' });
      const stacked = page.getByRole('region', { name: 'Token actions' });
      await stacked.getByRole('button', { name: 'Objects at this point', exact: true }).click();
      await expect(objectMenu.getByRole('button', { name: 'Delete object', exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath(projection.toLowerCase() + '-overlap.png') });
      await objectMenu.getByRole('button', { name: 'Close', exact: true }).click();
      await drag(page, overlapPoint, coordinate({ x: overlap.x * scene.gridSize + 64, y: overlap.y * scene.gridSize - 48 }));
      await expect.poll(async () => (await objects()).find(o => o.id === source.id)?.x).toBeGreaterThan(updated.x + 45);
      expect((await tokens(page)).find(t => t.id === overlap.id)).toMatchObject({ x: overlap.x, y: overlap.y });
      await page.keyboard.press('Escape');
      await page.mouse.click(overlapPoint.x, overlapPoint.y, { button: 'right' });
      await stacked.getByRole('button', { name: 'Remove token from scene' }).click();
      await expect.poll(async () => (await tokens(page)).map(t => t.id).sort()).toEqual([first.id, second.id].sort());

      const t1 = coordinate({ x: first.x * scene.gridSize, y: first.y * scene.gridSize });
      const t2 = coordinate({ x: second.x * scene.gridSize, y: second.y * scene.gridSize });
      const playerPoint = playerCoordinate({ x: first.x * scene.gridSize, y: first.y * scene.gridSize });
      await player.mouse.click(playerPoint.x, playerPoint.y, { button: 'right' });
      const playerMenu = player.getByRole('region', { name: 'Token actions' });
      await expect(playerMenu).toBeVisible();
      await expect(playerMenu.getByRole('button', { name: 'Remove token from scene' })).toHaveCount(0);
      const actualToken = (await tokens(page)).find(t => t.id === first.id)!;
      expect((await player.request.patch(path + '/token-lifecycle', { data: { action: 'delete',
        tokens: [{ tokenId: actualToken.id, expectedVersion: actualToken.version }] } })).status()).toBe(403);
      expect((await page.request.patch(path + '/token-lifecycle', { data: { action: 'delete', tokens: [
        { tokenId: actualToken.id, expectedVersion: actualToken.version },
        { tokenId: second.id, expectedVersion: second.version + 1 },
      ] } })).status()).toBe(409);
      expect((await tokens(page)).map(t => t.id).sort()).toEqual([first.id, second.id].sort());
      await page.mouse.click(t1.x, t1.y);
      await page.keyboard.down('Shift');
      await page.mouse.click(t2.x, t2.y);
      await page.keyboard.up('Shift');
      await page.keyboard.press('Delete');
      await expect.poll(async () => (await tokens(player)).length).toBe(0);
      await control(page, 'Undo').click();
      await expect.poll(async () => (await tokens(player)).map(t => t.id).sort()).toEqual([first.id, second.id].sort());
      await waitForMovableToken(page, t1);
      await page.mouse.click(t1.x, t1.y, { button: 'right' });
      const tokenMenu = page.getByRole('region', { name: 'Token actions' });
      await expect(tokenMenu.getByRole('button', { name: 'Remove token from scene', exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath(projection.toLowerCase() + '-token.png') });
      await tokenMenu.getByRole('button', { name: 'Remove token from scene', exact: true }).click();
      await expect.poll(async () => (await tokens(player)).map(t => t.id)).toEqual([second.id]);
    }
    const original = await data<{ project: { document: typeof map; revision: number } }>(await page.request.get(mapPath), 200);
    expect(original.project.revision).toBe(project.revision);
    expect(original.project.document.elements).toEqual(map.elements);
  } finally { await guest.close(); }
});
