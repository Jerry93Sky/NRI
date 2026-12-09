import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { waitForMovableToken } from './helpers/tabletop';

const select = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const canvas = (page: Page) => page.locator('.table-canvas canvas').first();
type Color = [number, number, number];
const harbour: Color = [184, 41, 131];
const bridge: Color = [37, 164, 101];
const illustration: Color = [25, 122, 240];

function status(page: Page, path: string) {
  return page.evaluate(async path => (await fetch(path)).status, path);
}

async function signup(page: Page, name: string, url = '/') {
  await page.goto(url);
  await select(page, 'EN').click();
  await select(page, 'Create account').click();
  await page.getByLabel('Display name', { exact: true }).fill(name);
  await page.getByLabel('Email', { exact: true }).fill(crypto.randomUUID() + '@example.test');
  await page.getByLabel('Password', { exact: true }).fill(crypto.randomUUID() + 'Aa');
  await select(page, 'Create account').click();
}

async function createCampaign(page: Page, title: string, dynamic = false) {
  await select(page, 'Create a new adventure').click();
  await page.getByLabel('Campaign name').fill(title);
  if (dynamic) await page.getByLabel('Game mode').selectOption({ label: 'Dynamic vision' });
  await select(page, 'Create').click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
}

async function useExpandedDnd(page: Page) {
  await select(page, 'Applications').click();
  await page.getByRole('combobox', { name: 'Campaign rules' }).selectOption({ label: 'D&D 2024 · Fighter advancement · 0.4.0' });
  const saved = page.waitForResponse(item => item.url().endsWith('/rules-lock') && item.request().method() === 'PUT');
  await select(page, 'Set campaign rules').click();
  expect((await saved).ok()).toBe(true);
  await page.keyboard.press('Escape');
}

async function invite(page: Page) {
  const response = page.waitForResponse(item => item.url().endsWith('/api/invitations') && item.status() === 201);
  await select(page, 'Invite players').click();
  const { invitation } = await (await response).json() as { invitation: string };
  const manual = page.locator('.manual-invitation');
  const manualLink = manual.locator('input');
  if (await manualLink.isVisible()) await manual.getByRole('button', { name: 'Cancel' }).click();
  return '/?invite=' + encodeURIComponent(invitation);
}

async function enter(page: Page) {
  await select(page, 'Open table').click();
  await expect(page.locator('.live-status')).toHaveText('Live');
}

async function fileFor(page: Page, name: string, color: Color, type: 'png' | 'jpeg' | 'webp') {
  const mimeType = 'image/' + type;
  const encoded = await page.evaluate(({ color, mimeType }) => {
    const sample = document.createElement('canvas');
    sample.width = 960;
    sample.height = 600;
    const context = sample.getContext('2d')!;
    context.fillStyle = 'rgb(' + color.join(',') + ')';
    context.fillRect(0, 0, sample.width, sample.height);
    return sample.toDataURL(mimeType).split(',')[1]!;
  }, { color, mimeType });
  return { name: name + '.' + type, mimeType, buffer: Buffer.from(encoded, 'base64') };
}

async function upload(page: Page, name: string, color: Color, type: 'png' | 'jpeg' | 'webp', show = false, picture = false) {
  await select(page, 'Add image').click();
  const form = page.getByRole('dialog', { name: 'Add image' });
  const file = await fileFor(page, name, color, type);
  if (picture) {
    await form.locator('.first-image-drop').evaluate((element, payload) => {
      const transfer = new DataTransfer();
      const bytes = Uint8Array.from(atob(payload.encoded), character => character.charCodeAt(0));
      transfer.items.add(new File([bytes], payload.name, { type: payload.mimeType }));
      element.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }, { name: file.name, mimeType: file.mimeType, encoded: file.buffer.toString('base64') });
  } else await form.locator('input[type=file]').setInputFiles(file);
  await expect(form.getByRole('img', { name: 'Image preview' })).toBeVisible();
  if (picture) await form.getByLabel('Use this image for').selectOption('illustration');
  if (show) await form.getByLabel('Show to players now').check();
  const createdAsset = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/assets') && response.status() === 201;
  });
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(form).toBeHidden();
  return ((await (await createdAsset).json()) as { asset: { id: string } }).asset.id;
}

async function visiblePixels(page: Page, color: Color) {
  const png = await canvas(page).screenshot({ timeout: 5000 });
  return page.evaluate(async ({ color, png }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + png;
    await image.decode();
    const sample = document.createElement('canvas');
    sample.width = image.width; sample.height = image.height;
    const context = sample.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    let matching = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (color.every((value, channel) => Math.abs(value - pixels[i + channel]!) < 12)) matching++;
    }
    return matching;
  }, { color, png: png.toString('base64') });
}

async function assertMap(page: Page, title: string, color: Color) {
  await expect(page.locator('.first-table-header h2')).toHaveText(title);
  await expect(canvas(page)).toBeVisible();
  await select(page, 'Fit scene').click();
  await expect.poll(() => visiblePixels(page, color)).toBeGreaterThan(2500);
}

async function checkViewports(gm: Page, player: Page, info: TestInfo) {
  for (const language of ['EN', 'RU']) {
    for (const page of [gm, player]) await select(page, language).click();
    for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440]] as const) {
      for (const scale of [1, 1.25]) {
        const viewport = { width: Math.floor(width / scale), height: Math.floor(height / scale) };
        for (const page of [gm, player]) await page.setViewportSize(viewport);
        const mapControl = select(gm, language === 'RU' ? 'Показать игрокам' : 'Show to players');
        const diceControl = select(player, language === 'RU' ? 'Кубики' : 'Dice');
        await expect(mapControl).toBeInViewport();
        await expect(diceControl).toBeInViewport();
        await expect(canvas(player)).toBeInViewport();
        const tag = [language.toLowerCase(), width, height, scale].join('-');
        await gm.screenshot({ path: info.outputPath('layout-guide-' + tag + '.png') });
        await player.screenshot({ path: info.outputPath('layout-player-' + tag + '.png') });
      }
    }
  }
  for (const page of [gm, player]) {
    await page.setViewportSize({ width: 1366, height: 768 });
    await select(page, 'EN').click();
  }
}

test('first-session GM shows an uploaded map to two new players, who receive, play and reconnect', async ({ browser, baseURL }, info) => {
  const sharedProxy = process.env.NRI_FIRST_SESSION_SHARED_PROXY === '1';
  if (sharedProxy) test.setTimeout(270_000);
  const contexts = await Promise.all(['guide', 'one', 'two'].map(() => browser.newContext({
    baseURL: baseURL!, locale: 'en-US', reducedMotion: 'reduce', viewport: { width: 1366, height: 768 },
  })));
  const [gm, one, two] = await Promise.all(contexts.map(context => context.newPage())) as [Page, Page, Page];
  for (const page of [gm, one, two]) page.setDefaultTimeout(15_000);
  const frames: string[][] = [[], []];
  for (const [index, player] of [one, two].entries()) player.on('websocket', wire =>
    wire.on('framereceived', ({ payload }) => frames[index]!.push(String(payload))));
  try {
    const campaign = 'First Session ' + crypto.randomUUID().slice(0, 7);
    await signup(gm, 'First Session GM');
    await createCampaign(gm, campaign);
    await useExpandedDnd(gm);
    const join = await invite(gm);
    await Promise.all([signup(one, 'Player One', join), signup(two, 'Player Two', join)]);
    await Promise.all([gm, one, two].map(enter));
    for (const player of [one, two]) {
      await expect(player.getByText('The GM has not opened a game map yet')).toBeVisible();
      await expect(select(player, 'Add image')).toHaveCount(0);
    }

    const sceneCreation = gm.waitForResponse(item => item.url().endsWith('/api/scenes') && item.status() === 201);
    const asset = await upload(gm, 'Harbour', harbour, 'png');
    const { scene: map } = await (await sceneCreation).json() as { scene: { width: number; height: number; gridSize: number } };
    await assertMap(gm, 'Harbour', harbour);
    await expect(one.getByText('The GM has not opened a game map yet')).toBeVisible();
    expect(await status(one, '/api/assets/' + asset)).toBe(404);
    const mapRoute = '**/api/assets/' + asset;
    await one.route(mapRoute, route => route.abort());
    const show = gm.waitForResponse(response => response.url().endsWith('/activate') && response.ok());
    await select(gm, 'Show to players').click();
    await show;
    await expect(one.getByText('Map failed to load', { exact: true })).toBeVisible();
    await gm.getByText(/^Player displays/).click();
    await expect(gm.getByText('Player One · Map failed to load')).toBeVisible();
    await gm.getByText(/^Player displays/).click();
    await one.unroute(mapRoute);
    await select(one, 'Retry loading').click();
    await Promise.all([assertMap(one, 'Harbour', harbour), assertMap(two, 'Harbour', harbour)]);
    for (const stream of frames) expect(stream.some(frame => frame.includes('scene:activated'))).toBe(true);
    await gm.getByText(/^Player displays/).click();
    await expect(gm.getByText('Player One · Map rendered')).toBeVisible();
    await expect(gm.getByText('Player Two · Map rendered')).toBeVisible();
    await gm.getByText(/^Player displays/).click();
    for (const [page, name] of [[gm, 'guide'], [one, 'player-one'], [two, 'player-two']] as const) {
      await page.screenshot({ path: info.outputPath('harbour-' + name + '.png') });
    }
    if (process.env.NRI_FIRST_SESSION_EVIDENCE === '1') await checkViewports(gm, one, info);

    await gm.getByText('Tokens', { exact: true }).click();
    await select(gm, 'Add token').click();
    await gm.getByText('Tokens', { exact: true }).click();
    await select(gm, 'Fit scene').click();
    const bounds = (await canvas(gm).boundingBox())!;
    const scale = Math.min(bounds.width / map.width, bounds.height / map.height) * 0.9;
    const x = bounds.x + (bounds.width - map.width * scale) / 2 + 3 * map.gridSize * scale;
    const y = bounds.y + (bounds.height - map.height * scale) / 2 + 3 * map.gridSize * scale;
    await waitForMovableToken(gm, { x, y });
    await gm.mouse.move(x, y);
    await gm.mouse.down();
    await gm.mouse.move(x + 2 * map.gridSize * scale, y, { steps: 6 });
    await gm.mouse.up();
    for (const stream of frames) await expect.poll(() => stream.some(frame => frame.includes('token:moved'))).toBe(true);

    const image = await upload(gm, 'Signal', illustration, 'webp', false, true);
    expect(await status(one, '/api/assets/' + image)).toBe(404);
    await select(gm, 'Show illustration').click();
    await expect.poll(() => visiblePixels(one, illustration)).toBeGreaterThan(200);
    await expect.poll(() => visiblePixels(two, illustration)).toBeGreaterThan(200);
    await select(one, 'Dice').click();
    await one.locator('.roll-button').click();
    await expect(one.locator('.roll-row').first()).toContainText('Player One');
    await Promise.all([select(one, 'Table chat').click(), select(two, 'Table chat').click()]);
    await one.locator('.chat-compose input').fill('Ready on the harbour.');
    await select(one, 'Send').click();
    await expect(two.getByText('Ready on the harbour.')).toBeVisible();

    await upload(gm, 'Bridge', bridge, 'jpeg', true);
    await Promise.all([assertMap(one, 'Bridge', bridge), assertMap(two, 'Bridge', bridge)]);
    await gm.getByText('Scenes', { exact: true }).click();
    await select(gm, 'Open · Harbour').click();
    await select(gm, 'Show to players').click();
    await Promise.all([assertMap(one, 'Harbour', harbour), assertMap(two, 'Harbour', harbour)]);
    // On the production loopback proxy all three browsers share one HTTP quota.
    if (sharedProxy) await new Promise(resolve => setTimeout(resolve, 61_000));
    await two.reload();
    await assertMap(two, 'Harbour', harbour);
    if (await select(two, 'Table chat').getAttribute('aria-pressed') !== 'true') await select(two, 'Table chat').click();
    await expect(two.getByText('Ready on the harbour.')).toBeVisible();
    await expect.poll(() => visiblePixels(two, illustration)).toBeGreaterThan(200);

    await gm.getByText('Board tools', { exact: true }).click();
    await select(gm, 'Fog of war').click();
    await expect(gm.getByRole('heading', { name: 'Assign a sight source' })).toBeVisible();
    const setup = gm.locator('form').filter({ has: gm.getByRole('heading', { name: 'Assign a sight source' }) });
    await setup.getByRole('combobox', { name: 'Player', exact: true }).selectOption({ label: 'Player One' });
    await setup.getByRole('combobox', { name: 'Token', exact: true }).selectOption({ label: 'Token 1' });
    await setup.getByRole('button', { name: 'Assign', exact: true }).click();
    await expect(setup).toBeHidden();

    if (sharedProxy) await new Promise(resolve => setTimeout(resolve, 61_000));
    await gm.getByRole('button', { name: /Campaign lobby/ }).click();
    await gm.getByRole('button', { name: /Campaigns/ }).last().click();
    await createCampaign(gm, campaign + ' · protected', true);
    const protectedJoin = await invite(gm);
    const protectedTitle = campaign + ' · protected';
    await one.goto(protectedJoin);
    await expect(one.getByRole('heading', { name: protectedTitle, exact: true })).toBeVisible();
    await Promise.all([gm, one].map(enter));
    const closedAsset = await upload(gm, 'Hidden crossing', bridge, 'png', true);
    await two.goto(protectedJoin);
    await expect(two.getByRole('heading', { name: protectedTitle, exact: true })).toBeVisible();
    await enter(two);
    for (const player of [one, two]) {
      await expect(player.getByText('No character or sight source is assigned to you')).toBeVisible();
      expect(await visiblePixels(player, bridge)).toBe(0);
      expect(await status(player, '/api/assets/' + closedAsset)).toBe(404);
      expect(await status(player, '/api/assets/' + closedAsset + '?variant=thumbnail')).toBe(404);
    }
    await gm.getByText(/^Player displays/).click();
    await expect(gm.getByText('Player One · Map loaded · no visible area')).toBeVisible();
    await gm.getByRole('button', { name: 'Assign a sight source' }).click();
    await gm.getByRole('combobox', { name: 'Player', exact: true }).selectOption({ label: 'Player One' });
    await gm.locator('form').filter({ has: gm.getByRole('heading', { name: 'Assign a sight source' }) })
      .getByRole('button', { name: 'Add token', exact: true }).click();
    await gm.getByRole('combobox', { name: 'Token', exact: true }).selectOption({ label: 'Token 1' });
    await select(gm, 'Assign').click();
    await expect.poll(() => visiblePixels(one, bridge)).toBeGreaterThan(250);
    await expect(two.getByText('No character or sight source is assigned to you')).toBeVisible();
    expect(await visiblePixels(two, bridge)).toBe(0);
    await two.screenshot({ path: info.outputPath('protected-player-no-sight.png') });

    await gm.getByText('Scenes', { exact: true }).click();
    const catalogue = gm.locator('.first-table-scenes');
    const sceneRow = (title: string) => catalogue.locator('article').filter({ has: gm.getByText(title, { exact: true }) });
    await sceneRow('Hidden crossing').getByText('Actions', { exact: true }).click();
    await sceneRow('Hidden crossing').getByRole('button', { name: 'Duplicate', exact: true }).click();
    const copy = sceneRow('Hidden crossing (copy)');
    await copy.getByText('Actions', { exact: true }).click();
    await copy.getByRole('button', { name: 'Archive', exact: true }).click();
    await select(gm, 'Confirm').click();
    await expect(copy).toHaveCount(0);
    if (await catalogue.getAttribute('open') === null) await catalogue.locator(':scope > summary').click();
    await select(gm, 'Archived').click();
    await select(gm, 'Restore').click();
    await expect(copy).toBeVisible();
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
