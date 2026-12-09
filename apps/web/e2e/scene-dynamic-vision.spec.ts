import { errors, expect, test, type APIResponse, type Page, type Response } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { mapDocumentSchema, mapProjectPoint, projectedMapBounds, type MapProjection } from '@nri/contracts/map-studio';
import type { SceneLighting, ScenePoint } from '@nri/contracts/geometry';
import { waitForMovableToken } from './helpers/tabletop';

test.use({ actionTimeout: 12_000 });

const fogColor = [22, 24, 26];
const profileMovements = process.env.NRI_FOG_MOVEMENTS === '100';
const canvas = (page: Page) => page.locator('.table-canvas canvas').first();
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const normalName = 'Hearth Warden';
const nightName = 'Night Scout';
const mapSize = { width: 896, height: 672 };

async function json<T>(pending: Promise<APIResponse>, status: number): Promise<T> {
  const response = await pending;
  expect(response.status(), new URL(response.url()).pathname + ' ' + await response.text()).toBe(status);
  return response.json();
}

const mapFixture = new URL('../../../docs/releases/rebuild-r3-evidence/lantern-observatory.json', import.meta.url);

async function sample(page: Page, endpoint: string, point: ScenePoint) {
  return page.evaluate(async ({ endpoint, point, mapSize }) => {
    const response = await fetch(endpoint);
    if (!response.ok) return null;
    const image = await createImageBitmap(await response.blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    image.close();
    return [...context.getImageData(Math.floor(point.x / mapSize.width * canvas.width),
      Math.floor(point.y / mapSize.height * canvas.height), 1, 1).data.slice(0, 3)];
  }, { endpoint, point, mapSize });
}

for (const projection of ['TOP_DOWN', 'DIMETRIC'] as const satisfies readonly MapProjection[]) {
  test(`dynamic light and separate player vision in ${projection}`, async ({ browser, baseURL }, info) => {
    if (profileMovements) test.setTimeout(420_000);
    const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext({ baseURL: baseURL!, locale: 'en-US',
      viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })));
    const [gm, normal, scout] = await Promise.all(contexts.map((context) => context.newPage())) as [Page, Page, Page];
    try {
      async function register(page: Page, displayName: string) {
        const { user } = await json<{ user: { id: string } }>(page.request.post('/api/auth/register', { data: {
          email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(), displayName,
        } }), 201);
        return user.id;
      }
      const [, normalId, scoutId] = await Promise.all([register(gm, 'Observatory Keeper'), register(normal, normalName), register(scout, nightName)]);
      const { campaign } = await json<{ campaign: { id: string } }>(gm.request.post('/api/campaigns', { data: {
        title: `The Lantern Observatory ${projection} ${crypto.randomUUID().slice(0, 4)}`,
      } }), 201);
      const { invitation } = await json<{ invitation: string }>(gm.request.post('/api/invitations', { data: { campaignId: campaign.id } }), 201);
      await Promise.all([normal, scout].map((page) => json(page.request.post(`/api/invitations/${invitation}/accept`), 200)));
      const document = mapDocumentSchema.parse(JSON.parse(await readFile(mapFixture, 'utf8')));
      const map = await json<{ project: { id: string; revision: number } }>(gm.request.post('/api/map-studio/projects', { data: document }), 201);
      const { sceneId } = await json<{ sceneId: string }>(gm.request.post(`/api/map-studio/projects/${map.project.id}/publish`, { data: {
        campaignId: campaign.id, revision: map.project.revision, requestId: crypto.randomUUID(), projection,
      } }), 201);
      const endpoint = `/api/scenes/${sceneId}`;
      const scene = (await json<{ id: string; version: number; isActive: boolean; backgroundAssetId: string; projection: MapProjection }[]>(
        gm.request.get(`/api/campaigns/${campaign.id}/scenes`), 200)).find(({ id }) => id === sceneId)!;
      expect(scene.projection).toBe(projection);
      if (!scene.isActive) await json(gm.request.put(endpoint + '/activate', { data: { expectedVersion: scene.version } }), 200);
      async function add(name: string, x: number, y: number, owner?: string, hidden = false) {
        const { token } = await json<{ token: { id: string; version: number } }>(gm.request.post('/api/tokens', { data: {
          sceneId, name, x, y, visionRadius: owner ? 14 : 0, hidden,
        } }), 201);
        if (!owner) return token;
        return (await json<{ token: typeof token }>(gm.request.post(`/api/tokens/${token.id}/owner`, { data: { ownerUserId: owner } }), 200)).token;
      }
      const warden = await add(normalName, 6.5, 5.5, normalId);
      await add(nightName, 7.5, 5.5, scoutId);
      const marker = await add('Brass Gauge', 8.5, 5.5);
      const behindDoor = await add('Hall Guard', 14.5, 5.5);
      const behindWindow = await add('Glass Gauge', 14.5, 8.25);
      const secret = await add('Veiled Keeper', 8.5, 5.5, undefined, true);
      const fogPath = endpoint + '/fog';
      const tokenIds = async (viewer: Page) => (await json<{ id: string }[]>(viewer.request.get(endpoint + '/tokens'), 200)).map(({ id }) => id);
      const visits = [normal, scout];
      const revealPoint = { x: 270, y: 176 };
      const table = `/#campaigns/${campaign.id}/table`;
      const enter = async (page: Page) => {
        await page.goto(table);
        await expect(page.locator('.live-status')).toHaveText('Live');
        await expect(canvas(page)).toBeVisible();
        await button(page, 'Fit scene').click();
      };
      await enter(gm);
      await button(gm, 'Night').click();
      await expect(button(gm, 'Night')).toHaveAttribute('aria-pressed', 'true');
      if (await button(gm, 'Fog of war').getAttribute('aria-pressed') !== 'true') await button(gm, 'Fog of war').click();
      await expect(button(gm, 'Fog of war')).toHaveAttribute('aria-pressed', 'true');
      await button(gm, 'Obstacles').click();
      await gm.getByText('Movement and vision', { exact: true }).click();
      await button(gm, 'Lighting').click();
      await gm.getByText('Vision and fog', { exact: true }).click();
      await gm.getByRole('checkbox', { name: 'Light affects vision' }).check();
      await gm.getByLabel('Token vision', { exact: true }).selectOption({ label: nightName });
      await gm.getByLabel('Darkvision (ft)', { exact: true }).fill('60');
      await button(gm, 'Save lighting').click();
      await expect(gm.getByText('Lighting saved.', { exact: true })).toBeVisible();
      await Promise.all(visits.map(enter));
      await expect.poll(() => sample(normal, fogPath, revealPoint)).toEqual(fogColor);
      await expect.poll(async () => {
        const pixel = await sample(scout, fogPath, revealPoint);
        return pixel && pixel[0] === pixel[1] && pixel[1] === pixel[2] && pixel[0]! > 26;
      }).toBe(true);
      expect(await tokenIds(normal)).not.toContain(marker.id);
      expect(await tokenIds(scout)).toContain(marker.id);
      expect(await tokenIds(scout)).not.toContain(behindDoor.id);
      expect(await tokenIds(scout)).toContain(behindWindow.id);
      expect(await tokenIds(scout)).not.toContain(secret.id);
      const objectIds = async (viewer: Page) => (await json<{ id: string; mapAppearance?: { asset: string } }[]>(
        viewer.request.get(endpoint + '/objects'), 200));
      const privateCrate = (await objectIds(gm)).find(({ mapAppearance }) => mapAppearance?.asset === 'crate');
      expect(privateCrate).toBeDefined();
      for (const player of visits) expect((await objectIds(player)).map(({ id }) => id)).not.toContain(privateCrate!.id);
      if (scene.backgroundAssetId) expect((await normal.request.get(`/api/assets/${scene.backgroundAssetId}`)).status()).toBe(404);
      await normal.screenshot({ path: info.outputPath('normal-night.png'), animations: 'disabled' });
      await scout.screenshot({ path: info.outputPath('darkvision-night.png'), animations: 'disabled' });

      // The torch was authored off until its bearer brings it across the observatory.
      await button(gm, 'Add light').click();
      const box = (await canvas(gm).boundingBox())!;
      await gm.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await gm.getByLabel('Attach to token', { exact: true }).selectOption(warden.id);
      await gm.getByLabel('Radius (px)', { exact: true }).fill('128');
      await gm.getByLabel('Bright radius', { exact: true }).fill('96');
      await gm.getByRole('checkbox', { name: 'Light enabled' }).uncheck();
      await button(gm, 'Save lighting').click();
      await expect(gm.getByText('Lighting saved.', { exact: true })).toBeVisible();
      expect(await tokenIds(normal)).not.toContain(marker.id);
      await gm.getByRole('checkbox', { name: 'Light enabled' }).check();
      await button(gm, 'Save lighting').click();
      await expect(gm.getByText('Lighting saved.', { exact: true })).toBeVisible();
      await expect.poll(() => tokenIds(normal)).toContain(marker.id);
      expect(await sample(normal, fogPath, revealPoint)).not.toEqual(fogColor);
      await normal.screenshot({ path: info.outputPath('normal-torch.png'), animations: 'disabled' });

      await button(normal, 'Fit scene').click();
      const board = (await canvas(normal).boundingBox())!;
      const bounds = projectedMapBounds(mapSize.width, mapSize.height, projection);
      const scale = Math.max(.1, Math.min(4, Math.min(board.width / bounds.width, board.height / bounds.height) * .9));
      const screen = (point: ScenePoint) => {
        const projected = mapProjectPoint(point, projection);
        return { x: board.x + (board.width - bounds.width * scale) / 2 + (projected.x - bounds.x) * scale,
          y: board.y + (board.height - bounds.height * scale) / 2 + (projected.y - bounds.y) * scale };
      };
      const from = screen({ x: 6.5 * 32, y: 5.5 * 32 });
      const to = screen({ x: 12 * 32, y: 5 * 32 });
      await waitForMovableToken(normal, from);
      await normal.evaluate(() => {
        const trace: { phase: string; timestamp: number }[] = [];
        Object.assign(window, { __everdoorFogTrace: trace });
        window.__everdoorFogTiming = (phase, timestamp) => {
          if (phase === 'move-dispatch' || trace.length > 0) trace.push({ phase, timestamp });
        };
      });
      await normal.mouse.move(from.x, from.y);
      await normal.mouse.down();
      await normal.mouse.move(to.x, to.y, { steps: 8 });
      await normal.mouse.up();
      await expect.poll(async () => (await json<{ id: string; x: number; y: number }[]>(normal.request.get(endpoint + '/tokens'), 200))
        .find(({ id }) => id === warden.id)).toMatchObject({ x: 12, y: 5 });
      type PhaseSample = { phase: string; timestamp: number };
      const readTrace = () => normal.evaluate(() => (
        window as Window & { __everdoorFogTrace: PhaseSample[] }
      ).__everdoorFogTrace);
      await expect.poll(async () => (await readTrace()).map(({ phase }) => phase)).toContain('next-frame');
      const trace = await readTrace();
      const orderedPhases = ['move-dispatch', 'invalidated', 'fetch-started', 'response-received', 'image-received',
        'texture-ready', 'pixi-rendered', 'next-frame'];
      let completed = -1;
      const sequence = orderedPhases.map(phase => {
        completed = trace.findIndex((sample, index) => index > completed && sample.phase === phase);
        expect(completed, phase).toBeGreaterThanOrEqual(0);
        return trace[completed]!;
      });
      expect(trace.some(({ phase }) => phase === 'move-acknowledged')).toBe(true);
      const timingPath = info.outputPath('private-fog-pixi-movement.json');
      await writeFile(timingPath, JSON.stringify({ projection, phases: sequence.map(({ phase, timestamp }) => ({
          phase, elapsedMs: timestamp - sequence[0]!.timestamp,
        })), ackMs: trace.find(({ phase }) => phase === 'move-acknowledged')!.timestamp - sequence[0]!.timestamp }, null, 2));
      await info.attach('private-fog-pixi-movement.json', { path: timingPath, contentType: 'application/json' });
      if (profileMovements) {
        const samples: Array<{ ackMs: number; pixiMs: number | null; frameMs: number | null; fogStatuses: number[] }> = [];
        const left = screen({ x: 11 * 32, y: 5 * 32 });
        const started = performance.now();
        let fogStatuses: number[] = [];
        const recordFogStatus = (response: Response) => {
          if (new URL(response.url()).pathname === fogPath) fogStatuses.push(response.status());
        };
        normal.on('response', recordFogStatus);
        try {
          for (let index = 0; index < 100; index++) {
            const began = performance.now();
            const [current, destination] = index % 2 === 0 ? [to, left] : [left, to];
            await waitForMovableToken(normal, current);
            await normal.evaluate(() => (window as Window & { __everdoorFogTrace: PhaseSample[] }).__everdoorFogTrace.length = 0);
            fogStatuses = [];
            await normal.mouse.move(current.x, current.y);
            await normal.mouse.down();
            await normal.mouse.move(destination.x, destination.y, { steps: 3 });
            await normal.mouse.up();
            try {
              await normal.waitForFunction(() => (window as Window & { __everdoorFogTrace: PhaseSample[] })
                .__everdoorFogTrace.some(({ phase }) => phase === 'next-frame'), undefined, { timeout: 8000 });
            } catch (error) {
              if (!(error instanceof errors.TimeoutError)) throw error;
            }
            const movement = await readTrace();
            expect(movement.filter(({ phase }) => phase === 'move-dispatch')).toHaveLength(1);
            const dispatched = movement.find(({ phase }) => phase === 'move-dispatch')!.timestamp;
            const elapsed = (phase: string) => {
              const event = movement.find(entry => entry.phase === phase);
              return event ? event.timestamp - dispatched : null;
            };
            const ackMs = elapsed('move-acknowledged');
            if (ackMs === null) throw new Error('Movement was not acknowledged');
            const pixiMs = elapsed('pixi-rendered');
            const frameMs = elapsed('next-frame');
            if (pixiMs !== null && frameMs !== null) expect(pixiMs).toBeLessThanOrEqual(frameMs);
            samples.push({ ackMs, pixiMs, frameMs, fogStatuses });
            // Both player sessions share the isolated server's loopback request budget.
            await new Promise(resolve => setTimeout(resolve, Math.max(0, 2400 - (performance.now() - began))));
          }
        } finally {
          normal.off('response', recordFogStatus);
          await writeFile(info.outputPath('serial-movement.json'), JSON.stringify({ projection, samples, wallMs: performance.now() - started }, null, 2));
          await normal.evaluate(() => { delete window.__everdoorFogTiming; });
        }
        return;
      }
      await normal.evaluate(() => { delete window.__everdoorFogTiming; });
      const lightSnapshot = await json<{ lighting: SceneLighting }>(gm.request.get(endpoint + '/lighting'), 200);
      expect(lightSnapshot.lighting.lights.find(({ tokenId }) => tokenId === warden.id)?.enabled).toBe(true);
      expect(await tokenIds(normal)).not.toContain(behindDoor.id);
      await button(normal, 'Nearby doors').click();
      await normal.getByRole('button', { name: /^Open door ·/ }).click();
      await expect.poll(() => tokenIds(normal)).toContain(behindDoor.id);
      await expect.poll(() => tokenIds(scout)).toContain(behindDoor.id);
      await normal.screenshot({ path: info.outputPath('opened-hall.png'), animations: 'disabled' });

      await button(gm, 'Add darkness zone').click();
      await gm.getByRole('spinbutton', { name: 'Zone centre X', exact: true }).fill('464');
      await gm.getByRole('spinbutton', { name: 'Zone centre Y', exact: true }).fill('176');
      await button(gm, 'Save lighting').click();
      await expect(gm.getByText('Lighting saved.', { exact: true })).toBeVisible();
      await expect.poll(() => tokenIds(scout)).not.toContain(behindDoor.id);
      expect(await tokenIds(normal)).not.toContain(behindDoor.id);
      expect(await tokenIds(scout)).toContain(behindWindow.id);
      await scout.screenshot({ path: info.outputPath('magical-darkness.png'), animations: 'disabled' });
      await button(gm, 'Remove darkness zone').click();
      await button(gm, 'Save lighting').click();
      await expect(gm.getByText('Lighting saved.', { exact: true })).toBeVisible();
      await expect.poll(() => tokenIds(scout)).toContain(behindDoor.id);

      await gm.getByRole('checkbox', { name: 'Light enabled' }).uncheck();
      await button(gm, 'Save lighting').click();
      await expect(gm.getByText('Lighting saved.', { exact: true })).toBeVisible();
      await expect.poll(() => tokenIds(normal)).not.toContain(behindDoor.id);
      expect(await sample(normal, fogPath, revealPoint)).not.toEqual(fogColor);
      await button(gm, 'Obstacles').click();
      await button(gm, 'Twilight').click();
      await expect(button(gm, 'Twilight')).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => tokenIds(normal)).toContain(behindDoor.id);
      await button(gm, 'Day').click();
      await expect(button(gm, 'Day')).toHaveAttribute('aria-pressed', 'true');
      await button(gm, 'Night').click();
      await expect(button(gm, 'Night')).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => tokenIds(normal)).not.toContain(behindDoor.id);
      await normal.reload();
      await expect(canvas(normal)).toBeVisible();
      const selected = gm.getByRole('dialog', { name: 'Player view' });
      await button(gm, 'Player view').click();
      await selected.getByLabel('Player', { exact: true }).selectOption({ label: normalName });
      await expect(selected.locator('canvas')).toBeVisible();
      await gm.screenshot({ path: info.outputPath('gm-player-view.png'), animations: 'disabled' });
      const preview = `${endpoint}/player-view/${normalId}/fog`;
      const currentFog = await normal.request.get(fogPath);
      const previewFog = await gm.request.get(preview);
      expect(previewFog.status()).toBe(200);
      expect((await previewFog.body()).equals(await currentFog.body())).toBe(true);
      expect((await normal.request.get(preview)).status()).toBe(404);
    } finally { await Promise.all(contexts.map((context) => context.close())); }
  });
}
