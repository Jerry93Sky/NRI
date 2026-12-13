import { expect, test, type APIResponse, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { type PublicToken } from '@nri/contracts';
import { mapDocumentSchema, mapProjectPoint, projectedMapBounds, type MapPoint, type MapProjection } from '@nri/contracts/map-studio';
import type { SceneLightingView, SceneObstacle } from '@nri/contracts/geometry';
import { buildTavern } from './helpers/build-tavern';
import { waitForMovableToken } from './helpers/tabletop';

test.use({ actionTimeout: 10_000 });
const evidence = process.env.NRI_R62_EVIDENCE === '1';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tableCanvas = (page: Page) => page.locator('.table-canvas canvas').first();
type Scene = { id: string; title: string; gridSize: number; width: number; height: number; version: number; isActive: boolean;
  backgroundAssetId: string | null; projection: MapProjection; interiorFloor?: boolean; };
async function json<T>(pending: Promise<APIResponse>, status: number): Promise<T> {
  const response = await pending;
  expect(response.status(), new URL(response.url()).pathname + ' ' + await response.text()).toBe(status);
  return response.json();
}
async function signUp(page: Page, displayName: string) {
  return (await json<{user: {id: string}}>(page.request.post('/api/auth/register', {
    data: { displayName, email: crypto.randomUUID() + '@example.test', password: crypto.randomUUID() },
  }), 201)).user.id;
}

for (const projection of ['DIMETRIC', 'TOP_DOWN'] as const) {
  test('authors and plays a two-floor tavern in ' + projection, async ({ browser, baseURL }, info) => {
    test.setTimeout(180_000);
    const contexts = await Promise.all(['author', 'player', 'player'].map(async (role) => browser.newContext({
      baseURL: baseURL!, locale: 'en-US', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce',
      ...(evidence && role === 'author' && projection === 'DIMETRIC' && { recordVideo: { dir: info.outputPath('authoring-video'), size: { width: 1240, height: 818 } } }),
    })));
    const [gm, first, second] = await Promise.all(contexts.map(context => context.newPage())) as [Page, Page, Page];
    try {
      const [, firstId, secondId] = await Promise.all([signUp(gm, 'Tavern Host'), signUp(first, 'Linden'), signUp(second, 'Ash')]);
      const { campaign } = await json<{ campaign: { id: string; title: string } }>(gm.request.post('/api/campaigns', { data: {
        title: 'R6.2 floor trial ' + projection,
      } }), 201);
      const { invitation } = await json<{ invitation: string }>(gm.request.post('/api/invitations', { data: { campaignId: campaign.id } }), 201);
      await Promise.all([first, second].map(page => json(page.request.post('/api/invitations/' + invitation + '/accept'), 200)));

      await gm.goto('/#maps');
      const { edit, project, projectURL, mapId } = await buildTavern(gm, info, evidence);
      if (projection === 'DIMETRIC') { await edit.action('2.5D'); await edit.save(); }
      if (evidence) {
        await gm.getByRole('searchbox', { name: 'Find media' }).fill('Weeping willow');
        await expect.poll(() => button(gm, 'Use Weeping willow').locator('img').evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
        await gm.screenshot({path: info.outputPath('tavern-roof.png')});
      }
      const download = gm.waitForEvent('download'); await edit.action('Export project');
      const exported = await download;
      expect(mapDocumentSchema.parse(JSON.parse(await readFile((await exported.path())!, 'utf8')).document)).toEqual((await project()).document);
      if (evidence && projection === 'DIMETRIC') await exported.saveAs(info.outputPath('alder-lantern.map.json'));
      const png = gm.waitForEvent('download'); await edit.action('Export GM PNG'); expect((await png).suggestedFilename()).toMatch(/\.png$/i);

      await edit.action('Publish scene');
      await gm.getByRole('combobox', { name: 'Campaign', exact: true }).selectOption(campaign.id);
      const receipt = gm.waitForResponse(response => response.url().endsWith(projectURL + '/publish') && response.request().method() === 'POST');
      await edit.action('Create scene');
      const published = await receipt;
      expect(published.status(), await published.text()).toBe(201);
      const { sceneId } = await published.json();
      const sceneList = (page: Page) => json<Scene[]>(page.request.get('/api/campaigns/' + campaign.id + '/scenes'), 200);
      const publishedScenes = await sceneList(gm);
      const root = publishedScenes.find(scene => scene.id === sceneId)!;
      const upper = publishedScenes.find(scene => scene.interiorFloor)!;
      expect(root.projection).toBe(projection);
      expect(upper.projection).toBe(projection);
      const rootAPI = '/api/scenes/' + root.id, upperAPI = '/api/scenes/' + upper.id;
      if (!root.isActive) await json(gm.request.put(rootAPI + '/activate', { data: { expectedVersion: root.version } }), 200);
      const active = async (viewer: Page) => (await sceneList(viewer)).find(item => item.isActive)?.id;
      const tokens = (viewer: Page, id: string) => json<PublicToken[]>(viewer.request.get('/api/scenes/' + id + '/tokens'), 200);
      async function placeToken(name: string, x: number, y: number, userId: string) {
        const { token } = await json<{ token: PublicToken }>(gm.request.post('/api/tokens', {data: { name, x, y, sceneId: root.id, visionRadius: 16 }}), 201);
        return (await json<{ token: PublicToken }>(gm.request.post('/api/tokens/' + token.id + '/owner', { data: { ownerUserId: userId } }), 200)).token;
      }
      const linden = await placeToken('Linden', 10, 14, firstId);
      const ash = await placeToken('Ash', 11, 14, secondId);
      const table = '/#campaigns/' + campaign.id + '/table';
      const open = async (page: Page) => {
        await page.goto(table); await expect(page.locator('.live-status')).toHaveText('Live'); await expect(tableCanvas(page)).toBeVisible();
      };
      await Promise.all([gm, first, second].map(open));
      await expect(first.locator('.table-canvas')).toHaveAttribute('data-visible-roofs', '1');
      await expect(second.locator('.table-canvas')).toHaveAttribute('data-visible-roofs', '1');
      if (evidence) await first.screenshot({path: info.outputPath('player-outside.png')});
      expect(await active(first)).toBe(root.id);
      expect(await active(second)).toBe(root.id);
      for (const route of ['/tokens', '/objects', '/layers', '/fog', '/stairs']) expect((await second.request.get(upperAPI + route)).status()).toBe(404);
      if (upper.backgroundAssetId) expect((await second.request.get('/api/assets/' + upper.backgroundAssetId)).status()).toBe(404);

      const lightingOf = (api: string) => json<SceneLightingView>(gm.request.get(api + '/lighting'), 200);
      const changeLight = async (api: string, patch: (lighting: SceneLightingView['lighting']) => SceneLightingView['lighting']) => {
        const previous = await lightingOf(api);
        return json<SceneLightingView>(gm.request.put(api + '/lighting', { data: { expectedRevision: previous.revision, lighting: patch(previous.lighting) } }), 200);
      };
      await changeLight(rootAPI, lighting => ({ ...lighting, lights: [...lighting.lights, {
        id: crypto.randomUUID(), position: { x: 480, y: 672 }, radius: 170, tint: '#ffc080', intensity: .82, tokenId: linden.id,
      }] }));
      const viewport = async (page: Page, scene: Scene) => {
        await button(page, 'Fit scene').click();
        const canvas = (await tableCanvas(page).boundingBox())!;
        const bounds = projectedMapBounds(scene.width, scene.height, projection);
        const scale = Math.max(.1, Math.min(4, Math.min(canvas.width / bounds.width, canvas.height / bounds.height) * .9));
        return (point: MapPoint) => {
          const p = mapProjectPoint(point, projection);
          return { x: canvas.x + (canvas.width - bounds.width * scale) / 2 + (p.x - bounds.x) * scale,
            y: canvas.y + (canvas.height - bounds.height * scale) / 2 + (p.y - bounds.y) * scale };
        };
      };
      async function move(page: Page, scene: Scene, tokenId: string, x: number, y: number) {
        const toScreen = await viewport(page, scene);
        const current = (await tokens(page, scene.id)).find(token => token.id === tokenId)!;
        const a = toScreen({x: current.x * scene.gridSize, y: current.y * scene.gridSize});
        const b = toScreen({x: x * scene.gridSize, y: y * scene.gridSize});
        await waitForMovableToken(page, a);
        await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
        await expect.poll(async () => (await tokens(page, scene.id)).find(token => token.id === tokenId)).toMatchObject({x,y});
      }
      const obstacles = await json<{ obstacles: SceneObstacle[]; revision: number }>(gm.request.get(rootAPI + '/geometry'), 200);
      const entrance = obstacles.obstacles.find(item => item.kind === 'DOOR' && item.start.y === 624 && item.end.y === 624)!;
      const stateDoor = async (state: 'OPEN' | 'CLOSED') => {
        const current = await json<typeof obstacles>(gm.request.get(rootAPI + '/geometry'), 200);
        const { version, start, end, kind, visibility, blocksMovement, blocksVision } = current.obstacles.find(item => item.id === entrance.id)!;
        return json(gm.request.patch(rootAPI + '/geometry/' + entrance.id, {
          data: { expectedVersion: version, expectedRevision: current.revision, start, end, kind, visibility, blocksMovement, blocksVision, doorState: state },
        }), 200);
      };
      await stateDoor('OPEN');
      await move(first, root, linden.id, 10, 9);
      await expect(first.locator('.table-canvas')).toHaveAttribute('data-visible-roofs', '0');
      await expect(second.locator('.table-canvas')).toHaveAttribute('data-visible-roofs', '1');
      if (evidence) await first.screenshot({path: info.outputPath('player-cutaway.png')});
      await button(first, 'Go upstairs · Linden').click();
      await expect.poll(() => active(first)).toBe(upper.id);
      await expect.poll(() => active(second)).toBe(root.id);
      await expect(button(first, 'Go downstairs · Linden')).toBeVisible();
      expect((await tokens(first, upper.id)).some(token => token.id === linden.id)).toBe(true);
      expect((await tokens(second, root.id)).some(token => token.id === linden.id)).toBe(false);
      for (const route of ['/objects', '/layers', '/fog']) {
        expect((await first.request.get(rootAPI + route)).status()).toBe(404);
        expect((await first.request.get(upperAPI + route)).status()).toBe(200);
        expect((await second.request.get(upperAPI + route)).status()).toBe(404);
      }
      const upperObjects = await json<Array<{ mapAppearance?: { image?: string } }>>(first.request.get(upperAPI + '/objects'), 200);
      expect(upperObjects.some(item => item.mapAppearance?.image)).toBe(true);
      const upperLighting = await json<SceneLightingView>(gm.request.get(upperAPI + '/lighting'), 200);
      expect(upperLighting.lighting.lights.some(light => light.tokenId === linden.id)).toBe(true);
      await move(second, root, ash.id, 10, 14);
      await move(second, root, ash.id, 10, 11);
      await stateDoor('CLOSED');
      await changeLight(rootAPI, lighting => ({ ...lighting, ambient: 'NIGHT' }));
      expect((await lightingOf(rootAPI)).lighting.ambient).toBe('NIGHT');
      expect((await lightingOf(upperAPI)).lighting.ambient).toBe('DAY');
      if (evidence) await first.screenshot({path: info.outputPath('player-upper.png')});
      await Promise.all([first, second].map(page => page.reload()));
      await expect(button(first, 'Go downstairs · Linden')).toBeVisible();
      expect(await active(first)).toBe(upper.id);
      expect(await active(second)).toBe(root.id);
      await button(first, 'Go downstairs · Linden').click();
      await expect.poll(() => active(first)).toBe(root.id);
      await expect.poll(async () => (await tokens(first, root.id)).some(token => token.id === linden.id)).toBe(true);
      if (evidence && projection === 'DIMETRIC') {
        await button(first, 'Go upstairs · Linden').click();
        await expect.poll(() => active(first)).toBe(upper.id);
        await first.context().storageState({path: info.outputPath('private-player.session.json')});
        await second.context().storageState({path: info.outputPath('private-other.session.json')});
        await gm.context().storageState({path: info.outputPath('private-host.session.json')});
        await writeFile(info.outputPath('private-scene-check.json'), JSON.stringify({ campaignId: campaign.id, root: root.id, upper: upper.id, tokenId: linden.id, mapId }));
      }
    } finally { await Promise.all(contexts.map(context => context.close())); }
  });
}
