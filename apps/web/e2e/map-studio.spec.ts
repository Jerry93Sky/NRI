import { expect, test, type Page } from '@playwright/test';
import type { MapProject } from '@nri/contracts/map-studio';
import type { PublicSceneObject, PublicToken } from '@nri/contracts';

const path = '/api/map-studio/projects';
const sceneKind = ['TOP_DOWN', 'DIMETRIC'] as const;
type Scene = { id: string; title: string; version: number; width: number; height: number; projection: typeof sceneKind[number]; backgroundAssetId: string };
const password = 'map-playwright-test-only';
test.use({ video: process.env.NRI_MAP_STUDIO_EVIDENCE === '1' ? 'on' : 'off' });

async function register(page: Page, displayName: string) {
  const response = await page.request.post('/api/auth/register', {
    data: { displayName, email: crypto.randomUUID() + '@example.test', password },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).user.id as string;
}

async function studioPoint(page: Page, x: number, y: number, isometric = false) {
  return page.getByTestId('map-studio-canvas').evaluate((node, at) => {
    const matrix = (node as SVGSVGElement).getScreenCTM()!;
    const point = new DOMPoint(at.isometric ? at.x - at.y : at.x, at.isometric ? (at.x + at.y) / 2 : at.y).matrixTransform(matrix);
    return { x: point.x, y: point.y };
  }, { x, y, isometric });
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

async function boardPoint(page: Page, scene: Scene, x: number, y: number) {
  await page.getByRole('button', { name: 'Fit scene', exact: true }).click();
  const box = (await page.locator('.table-canvas canvas').boundingBox())!;
  const iso = scene.projection === 'DIMETRIC';
  const width = iso ? scene.width + scene.height : scene.width;
  const height = iso ? width / 2 : scene.height;
  const scale = Math.max(.1, Math.min(4, Math.min(box.width / width, box.height / height) * .9));
  return { x: box.x + (box.width - width * scale) / 2 + (iso ? x - y + scene.height : x) * scale,
    y: box.y + (box.height - height * scale) / 2 + (iso ? (x + y) / 2 : y) * scale };
}

test('Map Studio creates, edits and publishes a board in both projections', async ({ page, browser }, testInfo) => {
  test.setTimeout(180_000);
  const recordPlayer = process.env.NRI_MAP_STUDIO_EVIDENCE === '1' ? { recordVideo: { dir: testInfo.outputPath('player-recording') } } : {};
  const extras = [await browser.newContext({ locale: 'en-US', ...recordPlayer }), await browser.newContext({ locale: 'en-US' })];
  const screenshot = (label: string, view = page) => view.screenshot({ path: testInfo.outputPath(label + '.png') });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await register(page, 'Map Guide');
    const campaignTitle = 'Map workbench ' + crypto.randomUUID().slice(0, 8);
    const created = await page.request.post('/api/campaigns', { data: { title: campaignTitle, description: '' } });
    expect(created.status()).toBe(201);
    const { campaign } = await created.json();
    await page.goto('/#maps');
    await expect(page.getByRole('heading', { name: 'Map Studio' })).toBeVisible();
    await screenshot('01-library');
    await page.getByRole('button', { name: 'New map', exact: true }).click();
    await page.getByLabel('Map name').fill('Ford at dusk');
    await screenshot('02-create');
    await page.getByRole('button', { name: 'Create map' }).click();
    await expect(page.getByRole('heading', { name: 'Ford at dusk' })).toBeVisible();
    const uuid = new URL(page.url()).hash.split('/')[1]!;
    const endpoint = path + '/' + uuid;
    const getDraft = async () => (await (await page.request.get(endpoint)).json()).project as MapProject;
    const action = (name: string) => page.getByRole('button', { name, exact: true }).first().click();
    const stroke = async (x: number, y: number, endX: number, endY: number) =>
      drag(page, await studioPoint(page, x, y), await studioPoint(page, endX, endY));
    const stamp = async (x: number, y: number, iso = false) => {
      const p = await studioPoint(page, x, y, iso);
      await page.mouse.click(p.x, p.y);
    };
    await action('Dry grass');
    await stroke(115, 150, 305, 230);
    await screenshot('03-terrain');
    await action('Road');
    await stroke(35, 475, 785, 458);
    await screenshot('04-road');
    await action('Water');
    await stroke(755, 130, 800, 660);
    await action('Bridge');
    await stamp(768, 480);
    await action('Oak');
    await stamp(96, 249);
    await screenshot('05-nature');
    await action('Room');
    await stroke(240, 240, 528, 432);
    await screenshot('06-room');
    await action('Door');
    await stamp(384, 432);
    await screenshot('07-door');
    await action('Light');
    await stamp(410, 311);
    await screenshot('08-light');
    await action('2.5D');
    await action('Barrel');
    await stamp(432, 336, true);
    await screenshot('09-editing-dimetric');
    await action('Undo');
    await action('Redo');
    await action('2D');
    await screenshot('10-editing-top-down');
    const save = page.getByRole('button', { name: 'Save', exact: true });
    if (await save.isEnabled()) await save.click();
    await expect(page.locator('.map-editor-footer [role=status]')).toContainText('Saved');
    const authored = await getDraft();
    expect(authored.document.elements.some(item => item.kind === 'PROP' && item.asset === 'barrel' && item.at.x === 432 && item.at.y === 336)).toBe(true);
    expect(authored.document.elements.some(item => item.kind === 'BARRIER' && item.obstacle.kind === 'DOOR')).toBe(true);
    expect(authored.document.lighting.lights).toHaveLength(1);
    await page.reload();
    await expect(page.getByRole('heading', { name: authored.title })).toBeVisible();
    await expect(page.locator('.map-editor-footer [role=status]')).toContainText('Saved');
    expect((await page.request.put(endpoint, { data: { revision: authored.revision - 1, document: authored.document } })).status()).toBe(409);
    const secrets = [{ id: crypto.randomUUID(), kind: 'PROP' as const, layer: 'HIDDEN' as const, at: { x: 300, y: 300 },
      asset: 'chest' as const, width: 42, depth: 30, elevation: 25, rotation: 0, order: 0 }];
    const saved = await page.request.put(endpoint, { data: { revision: authored.revision, document: { ...authored.document, fog: true, elements: [...authored.document.elements, ...secrets] } } });
    expect(saved.status()).toBe(200);
    await page.reload();
    await action('Publish scene');
    const dialogue = page.getByRole('dialog', { name: 'Publish map' });
    await dialogue.getByLabel('Campaign').selectOption(campaign.id);
    await screenshot('11-publish');
    await dialogue.getByRole('button', { name: 'Create scene' }).click();
    await expect(dialogue.getByRole('button', { name: 'Open GM scene' })).toBeVisible();
    const current = await getDraft();
    const request = { campaignId: campaign.id, revision: current.revision, projection: 'DIMETRIC', requestId: crypto.randomUUID() };
    const published = await page.request.post(endpoint + '/publish', { data: request });
    expect(published.status()).toBe(201);
    const dimetricId = (await published.json()).sceneId;
    const replay = await page.request.post(endpoint + '/publish', { data: request });
    expect(replay.status()).toBe(200);
    expect((await replay.json()).sceneId).toBe(dimetricId);
    const reachable = await page.request.get('/api/campaigns/' + campaign.id + '/scenes');
    const both = await reachable.json() as Scene[];
    expect(both.map(scene => scene.projection).sort()).toEqual([...sceneKind].sort());
    const invite = await page.request.post('/api/invitations', { data: { campaignId: campaign.id } });
    const { invitation } = await invite.json();
    const players = await Promise.all(extras.map(async (context, i) => {
      const view = await context.newPage();
      view.on('pageerror', error => errors.push(error.message));
      const id = await register(view, 'Map Player ' + (i + 1));
      expect((await view.request.post('/api/invitations/' + encodeURIComponent(invitation) + '/accept')).status()).toBe(200);
      expect((await view.request.get(endpoint)).status()).toBe(404);
      expect((await view.request.get(`/api/scenes/${dimetricId}/map-source`)).status()).toBe(403);
      expect((await view.request.get('/api/assets/' + both[0]!.backgroundAssetId)).status()).toBe(404);
      return { view, id };
    }));
    const open = async (view: Page) => {
      await view.goto('/');
      await view.getByRole('button', { name: new RegExp(campaignTitle) }).click();
      await view.getByRole('button', { name: 'Open table', exact: false }).click();
      await expect(view.locator('.live-status')).toHaveText('Live');
      await expect(view.locator('.table-canvas canvas')).toBeVisible();
    };
    for (const scene of both) {
      const source = await page.request.get(`/api/scenes/${scene.id}/map-source`);
      expect(source.status()).toBe(200);
      expect(await source.json()).toEqual({ published: true, editableProjectId: endpoint.split('/').at(-1) });
      expect((await page.request.put('/api/scenes/' + scene.id + '/activate', { data: { expectedVersion: scene.version } })).status()).toBe(200);
      const geometry = await (await page.request.get('/api/scenes/' + scene.id + '/geometry')).json();
      expect(geometry.obstacles.some((item: { kind: string }) => item.kind === 'DOOR')).toBe(true);
      const tokenResponse = await page.request.post('/api/tokens', { data: { sceneId: scene.id, name: 'Ford scout', x: 3, y: 6, visionRadius: 12 } });
      expect(tokenResponse.status()).toBe(201);
      const token = (await tokenResponse.json()).token as PublicToken;
      expect((await page.request.post('/api/tokens/' + token.id + '/owner', { data: { ownerUserId: players[0]!.id } })).status()).toBe(200);
      await open(page);
      await page.locator('.scene-tab').filter({ hasText: 'LIVE' }).click();
      await expect(page.locator('.scene-tab-wrap.selected')).toContainText('LIVE');
      for (const { view } of players) await open(view);
      const runner = players[0]!.view;
      const list = '/api/scenes/' + scene.id + '/objects';
      expect((await (await page.request.get(list)).json() as PublicSceneObject[]).some(item => item.mapAppearance?.asset === 'chest')).toBe(true);
      for (const { view } of players) {
        const objects = await (await view.request.get(list)).json() as PublicSceneObject[];
        expect(objects.some(item => item.mapAppearance?.asset === 'barrel')).toBe(false);
        expect(objects.some(item => item.mapAppearance?.asset === 'chest')).toBe(false);
      }
      await screenshot('12-gm-' + scene.projection);
      await players[1]!.view.getByRole('button', { name: /Campaign lobby/i }).first().click();
      await page.getByRole('button', { name: /Campaign lobby/i }).first().click();
      const where = async () => ((await (await runner.request.get('/api/scenes/' + scene.id + '/tokens')).json()) as PublicToken[]).find(item => item.id === token.id);
      const move = async (x: number, y: number, nextX: number, nextY: number) =>
        drag(runner, await boardPoint(runner, scene, x, y), await boardPoint(runner, scene, nextX, nextY));
      const at = (x: number, y: number) => expect.poll(where).toMatchObject({ x, y });
      await drag(runner, await boardPoint(runner, scene, 144, 288), await boardPoint(runner, scene, 292, 288));
      await expect(runner.getByRole('alert')).toContainText('Movement is blocked.');
      await at(3, 6);
      await move(144, 288, 192, 288);
      await at(4, 6);
      await move(192, 288, 192, 480);
      await at(4, 10);
      await move(192, 480, 384, 480);
      await at(8, 10);
      await expect(runner.getByRole('button', { name: 'Nearby doors', exact: true })).toBeVisible();
      await runner.getByRole('button', { name: 'Nearby doors', exact: true }).click();
      await runner.getByRole('button', { name: /^Open door ·/ }).click();
      await expect(runner.getByRole('button', { name: /^Close door ·/ })).toBeVisible();
      await move(384, 480, 384, 384);
      await at(8, 8);
      if (scene.projection === 'DIMETRIC') {
        expect((await runner.request.get('/api/assets/' + scene.backgroundAssetId)).status()).toBe(404);
        const fog = await runner.request.get('/api/scenes/' + scene.id + '/fog');
        expect(fog.status()).toBe(200);
        expect(fog.headers()['content-type']).toContain('image/webp');
        const items = await (await runner.request.get(list)).json() as PublicSceneObject[];
        expect(items.some(item => item.mapAppearance?.asset === 'barrel')).toBe(true);
        expect(items.some(item => item.mapAppearance?.asset === 'chest')).toBe(false);
      }
      await screenshot('13-player-' + scene.projection, runner);
      await open(runner);
      await at(8, 8);
    }
    expect(errors).toEqual([]);
  } finally { await Promise.all(extras.map(context => context.close())); }
});
