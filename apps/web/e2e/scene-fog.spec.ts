import { expect, test, type APIResponse, type Page } from '@playwright/test';

async function json<T>(pending: Promise<APIResponse>, status: number): Promise<T> {
  const response = await pending;
  expect(response.status(), response.url() + ': ' + await response.text()).toBe(status);
  return response.json();
}

test('private fog keeps explored pixels and applies night lighting only to current sight', async ({ browser, page: gm, baseURL }, testInfo) => {
  if (!baseURL) throw new Error('Playwright baseURL is required');
  const playerContext = await browser.newContext({ baseURL, locale: 'en-US' });
  try {
    const player = await playerContext.newPage();
    const suffix = crypto.randomUUID().slice(0, 8);
    async function register(page: Page, displayName: string) {
      return (await json<{ user: { id: string } }>(page.request.post('/api/auth/register', { data: {
        email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(), displayName,
      } }), 201)).user.id;
    }
    await register(gm, 'Fog Guide');
    const playerId = await register(player, 'Fog Player');
    const title = 'The Lantern Map ' + suffix;
    const { campaign } = await json<{ campaign: { id: string } }>(gm.request.post('/api/campaigns', { data: { title, description: '' } }), 201);
    const campaignPath = '/api/campaigns/' + campaign.id;
    const { invitation } = await json<{ invitation: string }>(gm.request.post('/api/invitations', { data: { campaignId: campaign.id } }), 201);
    await json(player.request.post(`/api/invitations/${encodeURIComponent(invitation)}/accept`), 200);
    const { scene } = await json<{ scene: { id: string; version: number } }>(gm.request.post('/api/scenes', {
      data: { campaignId: campaign.id, title: 'The Lantern Hall', gridSize: 48 },
    }), 201);
    const scenePath = '/api/scenes/' + scene.id;
    const imageBase64 = await gm.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#b88e56';
      context.fillRect(0, 0, 128, 256);
      context.fillStyle = '#50a070';
      context.fillRect(128, 0, 128, 256);
      context.strokeStyle = '#314330';
      context.lineWidth = 3;
      for (let index = 16; index <= 240; index += 24) {
        context.strokeRect(index, 20, 12, 216);
        context.strokeRect(12, index, 232, 10);
      }
      return canvas.toDataURL('image/png').split(',')[1]!;
    });
    const upload = await json<{ assets: { id: string }[] }>(gm.request.post(campaignPath + '/assets?category=MAP', {
      multipart: { file: { name: 'lantern-hall.png', mimeType: 'image/png', buffer: Buffer.from(imageBase64, 'base64') } },
    }), 201);
    const backgroundAssetId = upload.assets[0]!.id;
    await json(gm.request.put(scenePath + '/background', { data: { assetId: backgroundAssetId, expectedVersion: scene.version } }), 200);
    const { token } = await json<{ token: { id: string; version: number } }>(gm.request.post('/api/tokens', {
      data: { name: 'Lantern Bearer', sceneId: scene.id, x: 10, y: 12, visionRadius: 4 },
    }), 201);
    const { token: marker } = await json<{ token: { id: string; version: number } }>(gm.request.post('/api/tokens', {
      data: { name: 'Stone Marker', sceneId: scene.id, x: 4, y: 4 },
    }), 201);
    const assigned = await json<{ token: { version: number } }>(gm.request.post(`/api/tokens/${token.id}/owner`, { data: { ownerUserId: playerId } }), 200);
    await json(gm.request.patch(scenePath + '/geometry/visibility-policy', {
      data: { enabled: true, backgroundMapPublic: false, expectedRevision: 0 },
    }), 200);

    async function open(page: Page) {
      await page.goto('/');
      await page.getByRole('button', { name: title, exact: false }).click();
      await expect(page.locator('.live-status')).toHaveText('Live');
      await page.getByRole('button', { name: 'Fit scene', exact: true }).click();
    }
    const fogPath = scenePath + '/fog';
    const first = player.waitForResponse((response) => new URL(response.url()).pathname === fogPath && response.ok());
    await open(player);
    await (await first).finished();
    await open(gm);
    const metadata = await json<Array<{ id: string; backgroundAssetId: string | null; fogEnabled: boolean }>>(
      player.request.get(campaignPath + '/scenes'), 200);
    expect(metadata.find(({ id }) => id === scene.id)).toMatchObject({ backgroundAssetId: null, fogEnabled: true });
    for (const suffix of ['', '?variant=thumbnail']) {
      expect((await player.request.get('/api/assets/' + backgroundAssetId + suffix)).status()).toBe(404);
    }
    expect((await player.request.get(scenePath + '/lighting')).status()).toBe(403);
    const colors = async () => player.evaluate(async (url) => {
      const response = await fetch(url);
      if (!response.ok) return null;
      const image = await createImageBitmap(await response.blob());
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      image.close();
      const sample = (x: number) => [...context.getImageData(Math.floor(x * canvas.width / 2048),
        Math.floor(570 * canvas.height / 2048), 1, 1).data].slice(0, 3);
      return [sample(482), sample(1442), sample(1000)];
    }, fogPath);
    const unseen = [22, 24, 26];
    const day = await colors();
    expect(day?.[0]).not.toEqual(unseen);
    expect(day?.[1]).toEqual(unseen);
    expect(day?.[2]).toEqual(unseen);

    await json(gm.request.patch(`${scenePath}/tokens/group`, { data: { updates: [
      { tokenId: token.id, expectedVersion: assigned.token.version, patch: { x: 30 } },
      { tokenId: marker.id, expectedVersion: marker.version, patch: { x: 4 } },
    ] } }), 200);
    const moved = await colors();
    expect(moved?.[0]).not.toEqual(unseen);
    expect(moved?.[0]).not.toEqual(day?.[0]);
    expect(moved?.[1]).not.toEqual(unseen);
    expect(moved?.[2]).toEqual(unseen);
    await open(player);
    expect(await colors()).toEqual(moved);

    await gm.getByRole('button', { name: 'Obstacles', exact: true }).click();
    await gm.getByText('Lighting', { exact: true }).click();
    await gm.getByRole('combobox', { name: 'Ambient light' }).selectOption('NIGHT');
    await gm.getByRole('button', { name: 'Save lighting' }).click();
    await expect(gm.getByText('Lighting saved.', { exact: true })).toBeVisible();
    const night = await colors();
    expect(night?.[0]).toEqual(moved?.[0]);
    expect(night?.[1]?.[1]).toBeLessThan(moved![1]![1]!);
    expect(night?.[2]).toEqual(unseen);
    await gm.getByRole('button', { name: 'Add light' }).click();
    await gm.getByRole('spinbutton', { name: 'X', exact: true }).fill('1440');
    await gm.getByRole('spinbutton', { name: 'Y', exact: true }).fill('576');
    await gm.getByRole('button', { name: 'Save lighting' }).click();
    await expect(gm.getByText('Lighting saved.', { exact: true })).toBeVisible();
    const lantern = await colors();
    expect(lantern?.[1]?.[0]).toBeGreaterThan(night![1]![0]!);
    expect(lantern?.[0]).toEqual(night?.[0]);
    expect(lantern?.[2]).toEqual(unseen);
    await player.screenshot({ path: testInfo.outputPath('player-fog-lantern.png') });
    await gm.screenshot({ path: testInfo.outputPath('gm-lighting.png') });

    await gm.getByRole('button', { name: 'Reset explored map' }).click();
    await gm.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect.poll(async () => (await colors())?.[0]).toEqual(unseen);
    const fog = await player.request.get(fogPath, { headers: { Range: 'bytes=0-5' } });
    expect(fog.status()).toBe(200);
    expect(fog.headers()['cache-control']).toBe('private, no-store');
    expect(fog.headers()['accept-ranges']).toBe('none');
  } finally { await playerContext.close(); }
});
