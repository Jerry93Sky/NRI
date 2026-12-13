import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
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

async function upload(page: Page, name: string, source: Color | URL, type: 'png' | 'jpeg' | 'webp', show = false, picture = false) {
  await select(page, 'Add image').click();
  const form = page.getByRole('dialog', { name: 'Add image' });
  const file = source instanceof URL
    ? { name: name + '.' + type, mimeType: 'image/' + type, buffer: await readFile(source) }
    : await fileFor(page, name, source, type);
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

type BoardSize = { width: number; height: number; gridSize: number };

test('Alpha GM and two players play an illustrated encounter and a published tavern floor', async ({ browser, baseURL }, info) => {
  const sharedProxy = process.env.NRI_FIRST_SESSION_SHARED_PROXY === '1';
  test.setTimeout(sharedProxy ? 360_000 : 180_000);
  const nextProxyWindow = async () => {
    // The local production review sees all three browser contexts as one IP.
    if (sharedProxy) await new Promise(resolve => setTimeout(resolve, 61_000));
  };
  const contexts = await Promise.all(['guide', 'first', 'second'].map(() => browser.newContext({
    baseURL: baseURL!, locale: 'en-US', reducedMotion: 'reduce', viewport: { width: 1366, height: 768 },
  })));
  const [gm, first, second] = await Promise.all(contexts.map(context => context.newPage())) as [Page, Page, Page];
  for (const page of [gm, first, second]) page.setDefaultTimeout(15_000);
  const campaign = 'Третий удар ' + crypto.randomUUID().slice(0, 7);
  const art = (name: string) => new URL('../../server/assets/caravan/' + name + '.webp', import.meta.url);
  const tableTitle = (page: Page) => page.locator('.first-table-header h2');
  const simpleTab = (name: string) => gm.getByRole('navigation', { name: 'Tabletop tools' }).getByText(name, { exact: true });
  const switchToAdvanced = async () => {
    await gm.locator('.first-table-header summary').getByText('Settings', { exact: true }).click();
    await select(gm, 'Advanced tabletop').click();
    const expand = select(gm, 'Expand panel');
    if (await expand.isVisible()) await expand.click();
  };
  const makeToken = async () => {
    const created = gm.waitForResponse(item => new URL(item.url()).pathname === '/api/tokens' && item.status() === 201);
    await simpleTab('Tokens').click();
    await select(gm, 'Add token').click();
    await created;
    await simpleTab('Tokens').click();
  };
  const giveControl = async (token: string, player: string) => {
    const objects = gm.getByRole('navigation', { name: 'Panel tabs' }).getByRole('button', { name: 'Objects', exact: true });
    if (await objects.isVisible()) await objects.click();
    await gm.locator('.token-owners summary').getByText(token, { exact: true }).click();
    const updated = gm.waitForResponse(item => item.url().endsWith('/owner') && item.ok());
    await gm.getByRole('combobox', { name: 'Owner ' + token, exact: true }).selectOption({ label: player });
    await updated;
  };
  const expectPlayerMap = async (page: Page, title: string) => {
    await expect(tableTitle(page)).toHaveText(title);
    await expect(page.getByText('Map rendered', { exact: true })).toBeVisible();
  };
  const share = () => select(gm, 'Show to players').click();

  try {
    await test.step('Create a fresh campaign and share the uploaded ford with two invited players', async () => {
      await signup(gm, 'Alpha Guide');
      await createCampaign(gm, campaign);
      await useExpandedDnd(gm);
      await enter(gm);
      const scene = gm.waitForResponse(item => item.url().endsWith('/api/scenes') && item.status() === 201);
      await upload(gm, 'Alder Ford', art('alder-ford'), 'webp');
      await expect(tableTitle(gm)).toHaveText('Alder Ford');
      const { scene: board } = await (await scene).json() as { scene: BoardSize & { id: string } };

      await gm.locator('.first-table-back').click();
      const join = await invite(gm);
      await Promise.all([signup(first, 'Player One', join), signup(second, 'Player Two', join)]);
      await Promise.all([gm, first, second].map(enter));
      await share();
      await Promise.all([first, second].map(page => expectPlayerMap(page, 'Alder Ford')));
      await gm.getByText(/^Player displays/).click();
      await expect(gm.getByText('Player One · Map rendered')).toBeVisible();
      await expect(gm.getByText('Player Two · Map rendered')).toBeVisible();
      await gm.getByText(/^Player displays/).click();
      await makeToken();
      await makeToken();
      await expect(select(gm, 'Shared with players')).toBeDisabled();
      await switchToAdvanced();
      await giveControl('Token 1', 'Player One');
      await giveControl('Token 2', 'Player Two');
      for (const [oldName, newName] of [['Token 1', 'Мира'], ['Token 2', 'Ян']] as const) {
        const card = gm.locator('.token-property-card').filter({ hasText: oldName });
        const field = card.getByLabel('Name', { exact: true });
        if (!(await field.isVisible())) await card.locator('summary').click();
        await field.fill(newName);
        await field.blur();
        await expect(gm.locator('.token-owners summary').getByText(newName)).toBeVisible();
      }
      await select(gm, 'Simple tabletop').click();
      await expect(select(first, 'Live Library')).toHaveCount(0);
      await select(gm, 'Live Library').click();
      const library = gm.getByRole('complementary', { name: 'Live session library' });
      await library.getByRole('button', { name: 'Create here', exact: true }).click();
      await library.getByRole('combobox', { name: 'New session entry' }).selectOption('sheet');
      for (const name of ['Мира', 'Ян']) {
        await library.getByRole('combobox', { name: 'Existing scene token' }).selectOption({ label: name });
        const attached = gm.waitForResponse(item => item.request().method() === 'POST' && item.url().endsWith('/place-live') && item.ok());
        await library.getByRole('button', { name: 'Attach manual sheet', exact: true }).click();
        await attached;
        await expect(library.getByText(/Manual sheet attached/)).toBeVisible();
      }
      await library.getByLabel('New session entry').selectOption('item');
      await library.getByLabel('Manual item name').fill('Ключ от соляного склада');
      await library.getByLabel('Manual item description').fill('На бородке два зубца и пустое место для третьего.');
      await library.getByLabel('Item destination').selectOption({ label: 'Мира' });
      await library.getByRole('button', { name: 'Create and give', exact: true }).click();
      await expect(library.getByRole('status')).toContainText('Added to inventory');
      await select(gm, 'Create NPC on map').click();
      const npc = gm.getByRole('dialog', { name: 'Quick NPC' });
      await npc.getByLabel('NPC name').fill('Сборщик');
      await npc.locator('input[type=file]').setInputFiles(fileURLToPath(art('il')));
      await npc.locator('summary').click();
      await npc.getByLabel('Resource 1', { exact: true }).fill('HP');
      await npc.getByLabel('Starting maximum 1').fill('4');
      await npc.getByLabel('GM note').fill('Боится звона. Отступает при двух ранениях.');
      await select(gm, 'Choose map position').click();
      await select(gm, 'Close library').click();
      const placed = gm.waitForResponse(r => r.url().endsWith('/api/tokens') && r.status() === 201);
      await canvas(gm).click();
      await placed;
      await expect(library).toBeHidden();
      await dragOnBoard(first, board, [3, 3], [3, 5]);
      await expect.poll(async () => {
        const response = await gm.request.get('/api/scenes/' + board.id + '/tokens');
        const tokens = await response.json() as { name: string; x: number; y: number }[];
        return tokens.find(token => token.name === 'Мира')?.y;
      }).toBe(5);
    });

    await test.step('Use the compact tabletop and run an encounter with live dice and turns', async () => {
      for (const page of [gm, first]) await page.setViewportSize({ width: 1024, height: 576 });
      await select(first, 'Dice').click();
      await expect(first.locator('.roll-button')).toBeInViewport();
      await first.locator('.roll-button').click();
      await expect(first.locator('.roll-row').first()).toContainText('Player One');
      await select(first, 'Table chat').click();
      await expect(first.locator('.chat-compose input')).toBeInViewport();
      await first.locator('.chat-compose input').fill('Scouts at the ford.');
      await select(first, 'Send').click();
      await simpleTab('Scenes').click();
      await expect(select(gm, 'Open · Alder Ford')).toBeInViewport();
      await simpleTab('Scenes').click();
      await gm.screenshot({ path: info.outputPath('guide-1280-at-125-percent.png') });
      await first.screenshot({ path: info.outputPath('player-1280-at-125-percent.png') });
      for (const page of [gm, first]) await page.setViewportSize({ width: 1366, height: 768 });

      await simpleTab('Table chat').click();
      await gm.locator('.chat-compose input').fill('Рута: Кто ударил в третий раз? У нас всего два колокола.');
      await select(gm, 'Send').click();
      await expect(first.getByText(/^Рута:/)).toBeVisible();
      await simpleTab('Table chat').click();
      await simpleTab('Board tools').click();
      for (const name of ['Night', 'Day']) {
        await select(gm, name).click();
        await expect(select(gm, name)).toHaveAttribute('aria-pressed', 'true');
      }
      await simpleTab('Board tools').click();
      await simpleTab('Initiative').click();
      const initiative = gm.locator('.initiative-section');
      await initiative.getByLabel('Мира', { exact: true }).fill('15');
      await initiative.getByLabel('Ян', { exact: true }).fill('9');
      await initiative.getByLabel('Сборщик', { exact: true }).fill('5');
      await select(gm, 'Start initiative').click();
      await expect(initiative.locator('.initiative-row.active')).toContainText('Мира');
      await gm.getByRole('button', { name: /Next turn/ }).click();
      await expect(initiative.locator('.initiative-row.active')).toContainText('Ян');
      await select(second, 'Dice').click();
      await second.locator('.roll-button').click();
      await expect(second.locator('.roll-row').first()).toContainText('Player Two');
      await gm.getByRole('button', { name: /Next turn/ }).click();
      await expect(initiative.locator('.initiative-row.active')).toContainText('Сборщик');
      await gm.getByRole('button', { name: /Next turn/ }).click();
      await expect(initiative.locator('.initiative-row.active')).toContainText('Мира');
      await second.getByText('Custom roll', { exact: true }).click();
      await second.getByLabel('Die type').selectOption('6');
      await select(second, 'Roll selected dice').click();
      await expect(second.locator('.roll-row').first()).toContainText('1d6');
      await gm.screenshot({ path: info.outputPath('encounter.png') });
      await initiative.getByRole('button', { name: 'Stop', exact: true }).click();
      await simpleTab('Initiative').click();
      await simpleTab('Tokens').click();
      await gm.locator('.first-table-tools details[open] button').last().click();
      await simpleTab('Tokens').click();
      const hp = gm.locator('.owned-token-resources').filter({ hasText: 'Сборщик' })
        .locator('.token-resource-quick').filter({ hasText: 'HP' });
      await hp.getByRole('button', { name: '−' }).click();
      await expect(hp.locator('output')).toHaveText('3 / 4');
    });

    await test.step('Share a story illustration and switch to the next uploaded scene', async () => {
      await nextProxyWindow();
      const image = await upload(gm, 'Copper Cup', art('copper-cup'), 'webp', false, true);
      expect(await status(first, '/api/assets/' + image)).toBe(404);
      const imageReceived = first.waitForResponse(item => new URL(item.url()).pathname === '/api/assets/' + image && item.ok());
      await select(gm, 'Show illustration').click();
      await imageReceived;
      await first.screenshot({ path: info.outputPath('story-illustration.png') });
      await upload(gm, 'Salt Vault', art('salt-vault'), 'webp', true);
      await Promise.all([first, second].map(page => expectPlayerMap(page, 'Salt Vault')));
    });

    await test.step('Import and publish an editable tavern in Map Studio, then play both levels', async () => {
      await nextProxyWindow();
      await gm.getByRole('link', { name: 'Campaigns', exact: true }).click();
      await select(gm, 'Map Studio').click();
      const chooser = gm.waitForEvent('filechooser');
      await select(gm, 'Import map').click();
      await (await chooser).setFiles({
        name: 'alder-lantern.map.json',
        mimeType: 'application/json',
        buffer: await readFile(new URL('../../../docs/releases/r62-building-evidence/alder-lantern.map.json', import.meta.url)),
      });
      await expect(gm.getByRole('heading', { name: 'The Alder Lantern', exact: true })).toBeVisible();
      await select(gm, '2D').click();
      await gm.getByText('Map settings', { exact: true }).click();
      await gm.getByRole('checkbox', { name: 'Scene collisions' }).uncheck();
      await select(gm, 'Save').click();
      await expect(gm.locator('.map-editor-footer [role=status]')).toContainText('Saved');
      await select(gm, 'Publish scene').click();
      const [campaignId] = await gm.getByRole('combobox', { name: 'Campaign', exact: true }).selectOption({ label: campaign });
      const receipt = gm.waitForResponse(item => item.url().endsWith('/publish') && item.request().method() === 'POST');
      await select(gm, 'Create scene').click();
      const response = await receipt;
      expect(response.status(), await response.text()).toBe(201);
      const { sceneId } = await response.json() as { sceneId: string };
      const stored = await gm.request.get('/api/campaigns/' + campaignId + '/scenes');
      expect(stored.ok()).toBe(true);
      const scenes = await stored.json() as Array<BoardSize & { id: string; interiorFloor?: unknown; title: string }>;
      const tavern = scenes.find(scene => scene.id === sceneId)!;
      const upper = scenes.find(scene => scene.interiorFloor)!;
      await select(gm, 'Open GM scene').click();
      await expect(tableTitle(gm)).toHaveText(tavern.title);
      await expect(gm.getByLabel('Building view')).toBeVisible();
      await gm.locator('.geometry-tools > button').first().click({ trial: true });
      await share();
      await expect(tableTitle(first)).toHaveText(tavern.title);
      await expect(tableTitle(second)).toHaveText(tavern.title);
      expect(await status(second, '/api/scenes/' + upper.id + '/objects')).toBe(404);
      await makeToken();
      await makeToken();
      const setup = gm.locator('form').filter({ has: gm.getByRole('heading', { name: 'Assign a sight source' }) });
      for (const [player, token] of [['Player One', 'Token 1'], ['Player Two', 'Token 2']]) {
        await simpleTab('Board tools').click();
        await select(gm, 'Assign a sight source').click();
        await setup.getByRole('combobox', { name: 'Player', exact: true }).selectOption({ label: player });
        await setup.getByRole('combobox', { name: 'Token', exact: true }).selectOption({ label: token });
        await setup.getByRole('button', { name: 'Assign', exact: true }).click();
        await expect(setup).toBeHidden();
      }
      await dragOnBoard(second, tavern, [4, 3], [2, 6]);
      await Promise.all([first, second].map(page => expectPlayerMap(page, tavern.title)));
      await dragOnBoard(first, tavern, [3, 3], [480 / tavern.gridSize, 432 / tavern.gridSize]);
      await select(first, 'Go upstairs · Token 1').click();
      await expectPlayerMap(first, upper.title);
      await expectPlayerMap(second, tavern.title);
      await expect(select(first, 'Go downstairs · Token 1')).toBeVisible();
      await first.screenshot({ path: info.outputPath('player-upstairs.png') });
      await second.screenshot({ path: info.outputPath('player-ground-floor.png') });
      await nextProxyWindow();
      await first.route('**/api/scenes/*/fog', route => route.fulfill({
        status: 429, headers: { 'Retry-After': '1' }, json: { error: 'RATE_LIMITED' },
      }), { times: 1 });
      await first.route('**/api/scenes/*/stairs', route => route.fulfill({
        status: 429, headers: { 'Retry-After': '2' }, json: { error: 'RATE_LIMITED' },
      }), { times: 1 });
      await first.reload();
      await expect(first.getByText('Checking stairs. Retrying automatically.')).toBeVisible();
      await expect(first.locator('.live-status')).toHaveText('Live');
      await expectPlayerMap(first, upper.title);
      await select(first, 'Go downstairs · Token 1').click();
      await expectPlayerMap(first, tavern.title);
      await select(second, 'Table chat').click();
      await expect(second.getByText('Scouts at the ford.')).toBeVisible();
    });
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

async function dragOnBoard(page: Page, board: BoardSize, from: [number, number], to: [number, number]) {
  await select(page, 'Fit scene').click();
  const bounds = (await canvas(page).boundingBox())!;
  const scale = Math.min(bounds.width / board.width, bounds.height / board.height) * 0.9;
  const point = ([x, y]: [number, number]) => ({
    x: bounds.x + (bounds.width - board.width * scale) / 2 + x * board.gridSize * scale,
    y: bounds.y + (bounds.height - board.height * scale) / 2 + y * board.gridSize * scale,
  });
  const a = point(from);
  const b = point(to);
  await waitForMovableToken(page, a);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}

async function checkViewports(gm: Page, player: Page, info: TestInfo) {
  for (const language of ['EN', 'RU']) {
    for (const page of [gm, player]) await select(page, language).click();
    for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440]] as const) {
      for (const scale of [1, 1.25]) {
        const viewport = { width: Math.floor(width / scale), height: Math.floor(height / scale) };
        for (const page of [gm, player]) await page.setViewportSize(viewport);
        const mapControl = select(gm, language === 'RU' ? 'Назначено игрокам' : 'Shared with players');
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
    // Hold the outage across cache-busting retry URLs until the GM sees it.
    const mapRoute = (url: URL) => url.pathname === '/api/assets/' + asset;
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
    await dragOnBoard(gm, map, [3, 3], [5, 3]);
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
    // A temporary texture failure on return must recover without a page reload.
    let limited = false;
    await two.route(mapRoute, route => {
      limited = true;
      return route.fulfill({ status: 429, headers: { 'Retry-After': '1' } });
    }, { times: 1 });
    await select(gm, 'Open · Harbour').click();
    await select(gm, 'Show to players').click();
    await Promise.all([assertMap(one, 'Harbour', harbour), assertMap(two, 'Harbour', harbour)]);
    expect(limited).toBe(true);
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
