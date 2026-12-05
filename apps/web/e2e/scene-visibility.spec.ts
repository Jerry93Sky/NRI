import { expect, test, type APIResponse, type Page } from '@playwright/test';
import type { PublicSceneObject, PublicToken } from '@nri/contracts';
import type { ObstacleFields, SceneGeometry, SceneObstacle } from '@nri/contracts/geometry';

const grid = 48;
const actorY = 12;
const title = 'Vault of Two Scouts';
const sceneName = 'Gatehouse';
const leftScout = 'West Scout';
const rightScout = 'East Scout';
const leftGuard = 'West Sentry';
const rightGuard = 'East Sentry';
const gateGuard = 'Gatekeeper';
const hiddenName = 'Keeper of the Secret';
const hiddenNote = 'Secret GM-only phrase';
const gate = { kind: 'DOOR', doorState: 'CLOSED', visibility: 'STANDARD', blocksMovement: true, blocksVision: true,
  start: { x: 15 * grid, y: 10 * grid }, end: { x: 15 * grid, y: 14 * grid } } satisfies ObstacleFields;

async function json<T>(response: Promise<APIResponse>, status = 200): Promise<T> {
  const resolved = await response;
  expect(resolved.status(), resolved.url() + ': ' + (await resolved.text())).toBe(status);
  return resolved.json() as Promise<T>;
}

async function register(page: Page, displayName: string) {
  const details = await json<{ user: { id: string } }>(page.request.post('/api/auth/register', { data: {
    displayName, email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(),
  } }), 201);
  return details.user.id;
}

async function openCampaign(page: Page, campaignName: string) {
  await page.goto('/');
  await page.getByRole('button', { name: campaignName, exact: false }).click();
  await page.getByRole('button', { name: 'Open table', exact: false }).click();
  await expect(page.getByRole('heading', { name: campaignName, exact: true })).toBeVisible();
  await expect(page.locator('.live-status')).toHaveText('Live');
  await expect(page.locator('.table-canvas canvas')).toBeVisible();
}

function initiativeLabels(page: Page) {
  return page.locator('.initiative-list .initiative-row > span');
}

function recordFrames(page: Page, frames: string[]) {
  page.on('websocket', (wire) => wire.on('framereceived', ({ payload }) => frames.push(String(payload))));
}

function expectSafeFrames(frames: string[], forbidden: string[]) {
  expect(frames.some((frame) => frame.includes('scene:visibility:invalidated'))).toBe(true);
  for (const frame of frames) {
    expect(frame).not.toContain('geometry:changed');
    expect(frame).not.toContain('visionRadius');
    expect(frame).not.toMatch(/"(token|scene:object):(moved|created|updated|deleted)"/);
    for (const value of forbidden) expect(frame).not.toContain(value);
  }
}

function expectNoFields(value: unknown, forbidden: readonly string[]) {
  const serialized = JSON.stringify(value);
  for (const field of forbidden) expect(serialized).not.toContain(field);
}

async function assetStatus(page: Page, asset: string, thumbnail = false) {
  return page.evaluate(async (path) => {
    const response = await fetch(path);
    return { status: response.status, cache: response.headers.get('cache-control') };
  }, `/api/assets/${asset}${thumbnail ? '?variant=thumbnail' : ''}`);
}

async function fitScene(page: Page, scene: { width: number; height: number }) {
  const canvas = page.locator('.table-canvas canvas');
  await page.getByRole('button', { name: 'Fit scene', exact: true }).click();
  const bounds = await canvas.boundingBox();
  expect(bounds).toBeTruthy();
  const { x, y, width, height } = bounds!;
  const scale = Math.max(0.1, Math.min(4, Math.min(width / scene.width, height / scene.height) * 0.9));
  return (cellX: number, cellY: number) => ({
    x: x + (width - scene.width * scale) / 2 + cellX * grid * scale,
    y: y + (height - scene.height * scale) / 2 + cellY * grid * scale,
  });
}

async function dragScout(page: Page, scene: { width: number; height: number }) {
  const project = await fitScene(page, scene);
  const start = project(10, actorY);
  const end = project(17, actorY);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 6 });
  await page.mouse.up();
}

test('independent Players receive only their current server LOS projection', async ({ browser, page: gm, baseURL }, testInfo) => {
  if (!baseURL) throw new Error('Playwright baseURL is required');
  const westContext = await browser.newContext({ baseURL, locale: 'en-US' });
  const eastContext = await browser.newContext({ baseURL, locale: 'en-US' });
  try {
    const west = await westContext.newPage();
    const east = await eastContext.newPage();
    const campaignName = `${title} ${crypto.randomUUID().slice(0, 8)}`;
    await register(gm, 'Guide');
    const { campaign } = await json<{ campaign: { id: string } }>(gm.request.post('/api/campaigns', { data: {
      title: campaignName, description: '',
    } }), 201);
    const campaignPath = `/api/campaigns/${campaign.id}`;
    const join = async (player: Page, label: string) => {
      const id = await register(player, label);
      const { invitation } = await json<{ invitation: string }>(gm.request.post('/api/invitations', { data: {
        campaignId: campaign.id,
      } }), 201);
      await json(player.request.post(`/api/invitations/${encodeURIComponent(invitation)}/accept`));
      return id;
    };
    const westId = await join(west, 'West Player');
    const eastId = await join(east, 'East Player');
    const { scene } = await json<{ scene: { id: string; width: number; height: number } }>(gm.request.post('/api/scenes', { data: {
      campaignId: campaign.id, title: sceneName, gridSize: grid,
    } }), 201);
    const scenePath = `/api/scenes/${scene.id}`;
    const geometryPath = scenePath + '/geometry';
    const setOwner = (tokenId: string, ownerUserId: string) => json<{ token: PublicToken }>(
      gm.request.post(`/api/tokens/${tokenId}/owner`, { data: { ownerUserId } }));
    const createToken = async (name: string, x: number, options?: { visionRadius?: number; hidden?: boolean }) =>
      (await json<{ token: PublicToken }>(gm.request.post('/api/tokens', { data: {
        sceneId: scene.id, name, x, y: actorY, ...options,
      } }), 201)).token;
    const westSource = await createToken(leftScout, 10, { visionRadius: 13 });
    const eastSource = await createToken(rightScout, 32, { visionRadius: 5 });
    const westTarget = await createToken(leftGuard, 12);
    const eastTarget = await createToken(rightGuard, 34);
    const gateTarget = await createToken(gateGuard, 19);
    const hiddenTarget = await createToken(hiddenName, 11, { hidden: true });
    await json(gm.request.patch(`/api/tokens/${hiddenTarget.id}`, { data: { expectedVersion: hiddenTarget.version, gmNote: hiddenNote } }));
    await setOwner(westSource.id, westId);
    await setOwner(eastSource.id, eastId);

    const addObstacle = async (fields: ObstacleFields) =>
      (await json<{ obstacle: SceneObstacle }>(gm.request.post(geometryPath, { data: fields }), 201)).obstacle;
    const door = await addObstacle(gate);
    const wall = { ...gate, kind: 'WALL', doorState: null } satisfies ObstacleFields;
    await addObstacle({ ...wall, start: { x: gate.start.x, y: 0 }, end: gate.start });
    await addObstacle({ ...wall, start: gate.end, end: { x: gate.end.x, y: scene.height } });
    const secretDoor = await addObstacle({ ...gate, doorState: 'LOCKED', visibility: 'SECRET',
      start: { x: 21 * grid, y: 21 * grid }, end: { x: 23 * grid, y: 21 * grid },
    });

    const imageBase64 = await gm.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#d98e3e';
      context.fillRect(0, 0, 64, 64);
      return canvas.toDataURL('image/png').split(',')[1]!;
    });
    const uploaded = await json<{ assets: Array<{ id: string }> }>(gm.request.post(campaignPath + '/assets?category=DECORATION', {
      multipart: { file: { name: 'gatehouse-chest.png', mimeType: 'image/png', buffer: Buffer.from(imageBase64, 'base64') } },
    }), 201);
    const asset = uploaded.assets[0]!.id;
    const layers = await json<Array<{ id: string; kind: string }>>(gm.request.get(scenePath + '/layers'));
    const { object: chest } = await json<{ object: PublicSceneObject }>(gm.request.post(scenePath + '/objects', { data: {
      layerId: layers.find(({ kind }) => kind === 'OBJECTS')!.id, kind: 'IMAGE', assetId: asset,
      x: 18 * grid, y: actorY * grid + 10, width: 35, height: 35,
    } }), 201);
    const tokens = (page: Page) => json<PublicToken[]>(page.request.get(scenePath + '/tokens'));
    const objects = (page: Page) => json<PublicSceneObject[]>(page.request.get(scenePath + '/objects'));
    const snapshot = await json<SceneGeometry>(gm.request.get(geometryPath));
    const visibilityResponse = await json<SceneGeometry>(gm.request.patch(geometryPath + '/visibility-policy', { data: {
      enabled: true, backgroundMapPublic: false, expectedRevision: snapshot.revision,
    } }));
    expect(visibilityResponse.tacticalVisibilityEnabled).toBe(true);
    const participants = [{ token: westSource, score: 60 }, { token: westTarget, score: 50 }, { token: gateTarget, score: 40 },
      { token: eastSource, score: 30 }, { token: eastTarget, score: 20 }, { token: hiddenTarget, score: 10 }];
    await json(gm.request.post(campaignPath + '/initiative/start', { data: {
      sceneId: scene.id, entries: participants.map(({ token, score }) => ({ tokenId: token.id, label: token.name, score })),
    } }));

    const westFrames: string[] = [];
    const eastFrames: string[] = [];
    await west.addInitScript(() => {
      let transport: WebSocket | undefined;
      window.WebSocket = class extends window.WebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          if (new URL(url, location.href).pathname === '/socket.io/') transport = this;
        }
      };
      window.addEventListener('test:disconnect-tabletop', () => transport?.close(4000, 'Test network interruption'));
    });
    recordFrames(west, westFrames);
    recordFrames(east, eastFrames);
    await Promise.all([openCampaign(gm, campaignName), openCampaign(west, campaignName), openCampaign(east, campaignName)]);

    const privateFields = ['visionRadius', 'geometryRevision', 'obstacleMovementEnabled', hiddenTarget.id, hiddenName, hiddenNote, secretDoor.id];
    const tokenIds = (list: PublicToken[]) => list.map(({ id }) => id).sort();
    await expect(initiativeLabels(west)).toHaveText([leftScout, leftGuard]);
    await expect(initiativeLabels(east)).toHaveText([rightScout, rightGuard]);
    const [westInitial, eastInitial] = await Promise.all([tokens(west), tokens(east)]);
    expect(tokenIds(westInitial)).toEqual([westSource.id, westTarget.id].sort());
    expect(tokenIds(eastInitial)).toEqual([eastSource.id, eastTarget.id].sort());
    expectNoFields(westInitial, [...privateFields, chest.id, asset, gateTarget.id, eastSource.id, eastTarget.id]);
    expectNoFields(eastInitial, [...privateFields, chest.id, asset, gateTarget.id, westSource.id, westTarget.id]);
    const eastObjects = await objects(east);
    expectNoFields(eastObjects, [chest.id, asset]);
    expect(await objects(west)).toEqual([]);
    await json(west.request.get(geometryPath), 403);
    await json(east.request.get(geometryPath), 403);
    expect((await assetStatus(west, asset)).status).toBe(404);
    expect((await assetStatus(east, asset, true)).status).toBe(404);

    const editor = gm.getByRole('button', { name: 'Obstacles', exact: true });
    const visibility = gm.getByLabel('Enable tactical visibility', { exact: true });
    const doorState = gm.getByRole('combobox', { name: 'Door state', exact: true });
    await editor.click();
    await gm.getByText('Movement and vision', { exact: true }).click();
    await expect(visibility).toBeChecked();
    await gm.getByText('Movement and vision', { exact: true }).click();
    const gatePoint = (await fitScene(gm, scene))(15, actorY);
    await gm.mouse.click(gatePoint.x, gatePoint.y);
    await expect(doorState).toHaveValue('CLOSED');
    const setDoor = async (state: 'OPEN' | 'CLOSED') => {
      const saved = gm.waitForResponse((response) =>
        new URL(response.url()).pathname === `${geometryPath}/${door.id}` && response.request().method() === 'PATCH');
      await doorState.selectOption(state);
      expect((await saved).status()).toBe(200);
      await expect(doorState).toHaveValue(state);
      await expect(doorState).toBeEnabled();
    };
    await setDoor('OPEN');
    await expect(initiativeLabels(west)).toHaveText([leftScout, leftGuard, gateGuard]);
    await expect(initiativeLabels(east)).toHaveText([rightScout, rightGuard]);
    expect((await objects(west)).map(({ id }) => id)).toEqual([chest.id]);
    expect(await assetStatus(west, asset)).toEqual({ status: 200, cache: 'private, no-store' });
    expect(await assetStatus(west, asset, true)).toEqual({ status: 200, cache: 'private, no-store' });
    expect((await assetStatus(east, asset)).status).toBe(404);
    expect((await assetStatus(east, asset, true)).status).toBe(404);
    expectSafeFrames(westFrames, [...privateFields, chest.id, asset, gateTarget.id, eastSource.id]);
    expectSafeFrames(eastFrames, [...privateFields, chest.id, asset, gateTarget.id, westSource.id]);
    if (process.env.NRI_E2E_CAPTURE_LOS === 'true') {
      await west.screenshot({ path: testInfo.outputPath('los-west-open.png') });
      await east.screenshot({ path: testInfo.outputPath('los-east-independent.png') });
      await gm.screenshot({ path: testInfo.outputPath('los-gm-editor.png') });
    }

    await west.evaluate(() => window.dispatchEvent(new Event('test:disconnect-tabletop')));
    await westContext.setOffline(true);
    await expect(west.locator('.live-status')).toHaveText('Reconnecting');
    await setDoor('CLOSED');
    const snapshotAfterReconnect = (resource: 'tokens' | 'objects') => west.waitForResponse((response) =>
      new URL(response.url()).pathname === scenePath + '/' + resource && response.request().method() === 'GET');
    const reconciledSnapshots = Promise.all([snapshotAfterReconnect('tokens'), snapshotAfterReconnect('objects')]);
    await westContext.setOffline(false);
    const [reconnectedTokens, reconnectedObjects] = await reconciledSnapshots;
    expect(reconnectedTokens.status()).toBe(200);
    expect(tokenIds(await reconnectedTokens.json())).toEqual([westSource.id, westTarget.id].sort());
    expect(reconnectedObjects.status()).toBe(200);
    expect(await reconnectedObjects.json()).toEqual([]);
    await expect(west.locator('.live-status')).toHaveText('Live');
    await expect(initiativeLabels(west)).toHaveText([leftScout, leftGuard]);
    expect((await assetStatus(west, asset)).status).toBe(404);
    expect((await assetStatus(west, asset, true)).status).toBe(404);

    await setDoor('OPEN');
    await expect(initiativeLabels(west)).toHaveText([leftScout, leftGuard, gateGuard]);
    await dragScout(west, scene);
    await expect.poll(async () => (await tokens(west)).find(({ id }) => id === westSource.id)?.x).toBe(17);
    await setDoor('CLOSED');
    await expect(initiativeLabels(west)).toHaveText([leftScout, gateGuard]);
    await expect(initiativeLabels(east)).toHaveText([rightScout, rightGuard]);
    expect(await assetStatus(west, asset)).toEqual({ status: 200, cache: 'private, no-store' });
    expect((await assetStatus(east, asset)).status).toBe(404);

    await setOwner(westSource.id, eastId);
    await expect(initiativeLabels(west)).toHaveCount(0);
    await expect(initiativeLabels(east)).toHaveText([leftScout, gateGuard, rightScout, rightGuard]);
    expect(await tokens(west)).toEqual([]);
    expect((await assetStatus(west, asset)).status).toBe(404);
    expect(await assetStatus(east, asset)).toEqual({ status: 200, cache: 'private, no-store' });
    expectSafeFrames(eastFrames, [...privateFields, chest.id, asset, gateTarget.id, westSource.id]);

    const rolePath = `${campaignPath}/members/${westId}/role`;
    await json(gm.request.post(rolePath, { data: { role: 'GM' } }));
    await expect(west.getByRole('button', { name: 'Obstacles', exact: true })).toBeVisible();
    await expect(initiativeLabels(west)).toHaveText(participants.map(({ token }) => token.name));
    expect((await tokens(west)).find(({ id }) => id === hiddenTarget.id)?.gmNote).toBe(hiddenNote);
    await json(gm.request.post(rolePath, { data: { role: 'PLAYER' } }));
    await expect(west.getByRole('button', { name: 'Obstacles', exact: true })).toHaveCount(0);
    await expect(initiativeLabels(west)).toHaveCount(0);
    expect(await tokens(west)).toEqual([]);
    expect((await assetStatus(west, asset)).status).toBe(404);

    const revoked = await gm.request.delete(`${campaignPath}/members/${eastId}`);
    expect(revoked.status()).toBe(204);
    await expect(east.getByRole('heading', { name: 'Your campaigns' })).toBeVisible();
    await json(east.request.get(scenePath + '/tokens'), 404);
    await json(east.request.get(scenePath + '/objects'), 404);
    expect((await assetStatus(east, asset)).status).toBe(404);
    expect((await assetStatus(east, asset, true)).status).toBe(404);
    await openCampaign(west, campaignName);
    await expect(initiativeLabels(west)).toHaveCount(0);
    expect(await tokens(west)).toEqual([]);
  } finally {
    await Promise.all([westContext.close(), eastContext.close()]);
  }
});
