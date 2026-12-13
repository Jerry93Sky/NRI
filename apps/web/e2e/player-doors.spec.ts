import { expect, test, type APIResponse, type Page } from '@playwright/test';
import type { PublicToken } from '@nri/contracts';
import type { ObstacleFields, SceneGeometry, SceneObstacle } from '@nri/contracts/geometry';
import type { PlayerDoor, PlayerDoorCommand } from '@nri/contracts/player-doors';

const grid = 48;
const y = 12;
const mainDoor = { kind: 'DOOR', doorState: 'CLOSED', visibility: 'STANDARD', blocksMovement: true, blocksVision: true,
  start: { x: 15 * grid, y: 10 * grid }, end: { x: 15 * grid, y: 14 * grid } } satisfies ObstacleFields;

async function json<T>(response: Promise<APIResponse>, status = 200): Promise<T> {
  const resolved = await response;
  expect(resolved.status(), resolved.url() + ': ' + (await resolved.text())).toBe(status);
  return resolved.json() as Promise<T>;
}

async function register(page: Page, displayName: string) {
  return (await json<{ user: { id: string } }>(page.request.post('/api/auth/register', { data: {
    displayName, email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(),
  } }), 201)).user.id;
}

async function openCampaign(page: Page, campaignName: string) {
  await page.goto('/');
  await page.getByRole('button', { name: campaignName, exact: false }).click();
  await page.getByRole('button', { name: 'Open table', exact: false }).click();
  await expect(page.locator('.live-status')).toHaveText('Live');
  await expect(page.locator('.table-canvas canvas')).toBeVisible();
}

async function dragAcross(page: Page, scene: { width: number; height: number }) {
  await page.getByRole('button', { name: 'Fit scene', exact: true }).click();
  const canvas = (await page.locator('.table-canvas canvas').boundingBox())!;
  const scale = Math.max(0.1, Math.min(4, Math.min(canvas.width / scene.width, canvas.height / scene.height) * 0.9));
  const x = canvas.x + (canvas.width - scene.width * scale) / 2;
  const screenY = canvas.y + (canvas.height - scene.height * scale) / 2 + y * grid * scale;
  await page.mouse.move(x + 14 * grid * scale, screenY);
  await page.mouse.down();
  await page.mouse.move(x + 16 * grid * scale, screenY, { steps: 6 });
  await page.mouse.up();
}

test('Player operates only reachable public doors using a current owned token', async ({ browser, page: gm, baseURL }, testInfo) => {
  if (!baseURL) throw new Error('Playwright baseURL is required');
  const nearContext = await browser.newContext({ baseURL, locale: 'en-US' });
  const farContext = await browser.newContext({ baseURL, locale: 'en-US' });
  try {
    const near = await nearContext.newPage();
    const far = await farContext.newPage();
    await register(gm, 'Gate Guide');
    const campaignName = `Door Watch ${crypto.randomUUID().slice(0, 6)}`;
    const { campaign } = await json<{ campaign: { id: string } }>(gm.request.post('/api/campaigns', { data: {
      title: campaignName, description: '',
    } }), 201);
    const campaignPath = `/api/campaigns/${campaign.id}`;
    async function join(page: Page, label: string) {
      const id = await register(page, label);
      const { invitation } = await json<{ invitation: string }>(gm.request.post('/api/invitations', { data: {
        campaignId: campaign.id,
      } }), 201);
      await json(page.request.post(`/api/invitations/${encodeURIComponent(invitation)}/accept`));
      return id;
    }
    const nearUser = await join(near, 'Near Player');
    const farUser = await join(far, 'Far Player');
    const { scene } = await json<{ scene: { id: string; width: number; height: number } }>(gm.request.post('/api/scenes', { data: {
      campaignId: campaign.id, title: 'Door Watch Gatehouse', gridSize: grid,
    } }), 201);
    const scenePath = `/api/scenes/${scene.id}`;
    const geometryPath = scenePath + '/geometry';
    const doorsPath = scenePath + '/doors';
    const addObstacle = async (data: ObstacleFields) =>
      (await json<{ obstacle: SceneObstacle }>(gm.request.post(geometryPath, { data }), 201)).obstacle;
    const gate = await addObstacle(mainDoor);
    const locked = await addObstacle({ ...mainDoor, doorState: 'LOCKED', start: { x: 13 * grid, y: 11 * grid },
      end: { x: 13 * grid, y: 13 * grid } });
    const secret = await addObstacle({ ...mainDoor, visibility: 'SECRET', start: { x: 14 * grid, y: 11.4 * grid },
      end: { x: 14.8 * grid, y: 11.4 * grid } });
    const hiddenByWall = await addObstacle({ ...mainDoor, start: { x: 13.8 * grid, y: 13 * grid }, end: { x: 14.3 * grid, y: 13 * grid } });
    const wall = { ...mainDoor, kind: 'WALL', doorState: null } satisfies ObstacleFields;
    await addObstacle({ ...wall, start: { x: 13.7 * grid, y: 12.5 * grid }, end: { x: 14.5 * grid, y: 12.5 * grid } });
    await addObstacle({ ...wall, start: { x: mainDoor.start.x, y: 0 }, end: mainDoor.start });
    await addObstacle({ ...wall, start: mainDoor.end, end: { x: mainDoor.end.x, y: scene.height } });
    const setOwner = (tokenId: string, ownerUserId: string) =>
      json(gm.request.post(`/api/tokens/${tokenId}/owner`, { data: { ownerUserId } }));
    const addToken = async (name: string, x: number, y: number, owner?: string, hidden = false) => {
      const { token } = await json<{ token: PublicToken }>(gm.request.post('/api/tokens', { data: {
        sceneId: scene.id, name, x, y, visionRadius: 12, hidden,
      } }), 201);
      if (owner) await setOwner(token.id, owner);
      return token;
    };
    const scout = await addToken('Scout', 14, y, nearUser);
    const distantScout = await addToken('Distant Scout', 29, 21, farUser);
    const hiddenScout = await addToken('Hidden Scout', 14, y, nearUser, true);
    const sentry = await addToken('Gate Sentry', 19, y);
    const geometry = () => json<SceneGeometry>(gm.request.get(geometryPath));
    const visibleTokens = (page: Page) => json<PublicToken[]>(page.request.get(scenePath + '/tokens'));
    const visibility = (enabled: boolean, expectedRevision: number) => json<SceneGeometry>(
      gm.request.patch(geometryPath + '/visibility-policy', { data: { enabled, backgroundMapPublic: false, expectedRevision } }));
    const visibleDoors = (page: Page) => json<{ doors: PlayerDoor[] }>(page.request.get(doorsPath));
    expect(await visibleDoors(near)).toEqual({ doors: [] });
    const setting = await visibility(true, (await geometry()).revision);
    await json(gm.request.patch(geometryPath + '/movement-policy', { data: { enabled: true, expectedRevision: setting.revision } }));

    const data: PlayerDoorCommand = { tokenId: scout.id, state: 'OPEN', expectedVersion: gate.version };
    const change = (page: Page, door: string, input = data, idempotencyKey?: string) =>
      page.request.patch(`${doorsPath}/${door}`, {
        data: input, ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
      });
    const deny = async (page: Page, door: string, input = data) =>
      expect(await json(change(page, door, input), 404)).toEqual({ error: 'NOT_FOUND' });
    const nearDoorList = (await visibleDoors(near)).doors;
    expect(nearDoorList).toHaveLength(2);
    expect(nearDoorList).toEqual(expect.arrayContaining([
      { id: gate.id, tokenId: scout.id, state: 'CLOSED', version: 1, direction: 'EAST' },
      { id: locked.id, tokenId: scout.id, state: 'LOCKED', version: 1, direction: 'WEST' },
    ]));
    expect(await visibleDoors(far)).toEqual({ doors: [] });
    await deny(near, crypto.randomUUID());
    await deny(near, locked.id);
    await deny(near, secret.id);
    await deny(near, hiddenByWall.id);
    await deny(near, gate.id, { ...data, tokenId: hiddenScout.id });
    await deny(near, gate.id, { ...data, tokenId: distantScout.id });
    await deny(far, gate.id, { ...data, tokenId: distantScout.id });
    await deny(far, gate.id);
    await deny(gm, gate.id);
    await json(near.request.get(geometryPath), 403);

    const frames: string[] = [];
    for (const player of [near, far]) {
      player.on('websocket', (wire) => wire.on('framereceived', ({ payload }) => frames.push(String(payload))));
    }
    await near.route('**/api/scenes/*/doors', route => route.fulfill({
      status: 429, headers: { 'Retry-After': '1' }, json: { error: 'RATE_LIMITED' },
    }), { times: 1 });
    await Promise.all([openCampaign(near, campaignName), openCampaign(far, campaignName)]);
    const control = near.getByRole('button', { name: 'Nearby doors', exact: true });
    await expect(far.getByRole('button', { name: 'Nearby doors', exact: true })).toHaveCount(0);
    await control.click();
    await expect(near.getByRole('button', { name: 'Locked door · West of Scout', exact: true })).toBeDisabled();
    expect((await visibleTokens(near)).some(({ id }) => id === sentry.id)).toBe(false);
    await dragAcross(near, scene);
    await expect(near.getByRole('alert')).toContainText('Movement is blocked.');

    const commandKeys: string[] = [];
    await near.route((url) => url.pathname === `${doorsPath}/${gate.id}`, async (route) => {
      if (route.request().method() !== 'PATCH') { await route.continue(); return; }
      const key = route.request().headers()['idempotency-key']!;
      commandKeys.push(key);
      if (commandKeys.length === 1) {
        expect((await route.fetch()).status()).toBe(204);
        await route.abort('failed');
      } else await route.continue();
    });
    const open = near.getByRole('button', { name: 'Open door · East of Scout', exact: true });
    await open.click();
    await expect(near.getByRole('status')).toContainText('The door may have changed.');
    await near.getByRole('button', { name: 'Retry door action', exact: true }).click();
    const closeEast = near.getByRole('button', { name: 'Close door · East of Scout', exact: true });
    await expect(closeEast).toBeEnabled();
    expect(commandKeys).toEqual([commandKeys[0], commandKeys[0]]);
    expect(commandKeys[0]).toMatch(/^[a-f0-9-]{36}$/);
    expect((await geometry()).obstacles.find(({ id }) => id === gate.id)?.version).toBe(2);
    expect((await visibleTokens(near)).some(({ id }) => id === sentry.id)).toBe(true);
    expect((await visibleTokens(far)).some(({ id }) => id === sentry.id)).toBe(false);
    await json(change(near, gate.id, { ...data, state: 'CLOSED' }), 409);

    await dragAcross(near, scene);
    await expect.poll(async () => (await visibleTokens(near)).find(({ id }) => id === scout.id)?.x).toBe(16);
    const closeWest = near.getByRole('button', { name: 'Close door · West of Scout', exact: true });
    await expect(closeWest).toBeEnabled();
    await expect(near.getByText('Movement is blocked.', { exact: true })).toHaveCount(0);
    if (process.env.NRI_E2E_CAPTURE_LOS === 'true') {
      await near.screenshot({ path: testInfo.outputPath('player-doors-open.png') });
    }
    await closeWest.click();
    const openWest = near.getByRole('button', { name: 'Open door · West of Scout', exact: true });
    await expect(openWest).toBeEnabled();

    const [first, second] = await Promise.all([
      change(near, gate.id, { ...data, expectedVersion: 3 }, crypto.randomUUID()),
      change(near, gate.id, { ...data, expectedVersion: 3 }, crypto.randomUUID()),
    ]);
    expect([first.status(), second.status()].sort()).toEqual([204, 409]);
    expect((await geometry()).obstacles.find(({ id }) => id === gate.id)?.version).toBe(4);
    expect(frames.some((frame) => frame.includes('scene:visibility:invalidated'))).toBe(true);
    for (const frame of frames) {
      expect(frame).not.toContain('geometry:changed');
      expect(frame).not.toContain(gate.id);
      expect(frame).not.toContain(secret.id);
      expect(frame).not.toContain(hiddenByWall.id);
    }

    await setOwner(scout.id, farUser);
    await expect(control).toHaveCount(0);
    await expect(far.getByRole('button', { name: 'Nearby doors', exact: true })).toBeVisible();
    expect(await json(change(near, gate.id, data, commandKeys[0]!), 404)).toEqual({ error: 'NOT_FOUND' });
    await visibility(false, (await geometry()).revision);
    await expect(far.getByRole('button', { name: 'Nearby doors', exact: true })).toHaveCount(0);
    await deny(far, gate.id, { ...data, state: 'CLOSED', expectedVersion: 4 });
    expect((await geometry()).obstacles.find(({ id }) => id === gate.id)?.doorState).toBe('OPEN');
  } finally {
    await Promise.all([nearContext.close(), farContext.close()]);
  }
});
