import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { buildTavern } from './helpers/build-tavern';
import { dragOnBoard } from './helpers/tabletop';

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
  const sustain = process.env.NRI_GAMEPLAY_SOAK === '1';
  const extraSeats = process.env.NRI_GAMEPLAY_FOUR === '1';
  test.setTimeout(sustain ? 2_400_000 : 180_000);
  const contexts = await Promise.all(['guide', 'first', 'second', ...(extraSeats ? ['third','fourth'] : [])].map(() => browser.newContext({
    baseURL: baseURL!, locale: 'en-US', reducedMotion: 'reduce', viewport: { width: 1366, height: 768 },
  })));
  const [gm, first, second] = await Promise.all(contexts.map(context => context.newPage())) as [Page, Page, Page];
  for (const page of [gm, first, second]) page.setDefaultTimeout(15_000);
  const extra = await Promise.all(contexts.slice(3).map(context => context.newPage()));
  const party = [first, second, ...extra];
  // Collect identifiers in memory only. Names alone cannot distinguish
  // a fresh roll from an idempotent retry of the previous turn.
  const sent = new Set<string>();
  const receipts = new Map<string, string>();
  const seen = party.map(() => new Set<string>());
  let unexpected = 0;
  if (sustain) party.forEach((viewer, index) => {
    const own = new Set<string>();
    viewer.on('websocket', socket => {
      socket.on('framesent', ({ payload }) => {
        if (typeof payload !== 'string') return;
        const frame = /^42\d+(\["dice:roll",.*)$/s.exec(payload);
        if (!frame) return;
        const { requestId } = JSON.parse(frame[1]!)[1];
        if (!requestId || sent.has(requestId)) unexpected++;
        own.add(requestId);
        sent.add(requestId);
      });
      socket.on('framereceived', ({ payload }) => {
        if (typeof payload !== 'string' || !payload.startsWith('42["dice:result",')) return;
        const { id, requestId } = JSON.parse(payload.slice(2))[1];
        if (!id || seen[index]!.has(id)) unexpected++;
        seen[index]!.add(id);
        if (requestId) {
          if (!own.has(requestId) || receipts.has(requestId)) unexpected++;
          receipts.set(requestId, id);
        }
      });
    });
  });
  const limited: string[] = [];
  const profiling = process.env.NRI_GAMEPLAY_PROFILE === '1';
  const reads = new Map<string, {count:number; identical:number}>();
  const last = new Map<string, string>();
  const samples: Promise<void>[] = [];
  if (profiling) [gm, ...party].forEach((page, seat) => page.on('response', response => {
    const url = new URL(response.url());
    if (response.request().method() !== 'GET' || !response.ok() || !url.pathname.startsWith('/api/')) return;
    if (!response.headers()['content-type']?.includes('application/json')) return;
    const route = url.pathname.replace(/[a-f0-9-]{36}/gi, ':id');
    const key = seat + ':' + url.pathname + url.search;
    samples.push(response.body().then(body => {
      const digest = createHash('sha256').update(body).digest('hex');
      const stats = reads.get(route) ?? {count:0, identical:0};
      stats.count++;
      if (last.get(key) === digest) stats.identical++;
      last.set(key, digest);
      reads.set(route, stats);
    }).catch(() => { /* An interrupted navigation has no readable body. */ }));
  }));
  for (const page of [gm, ...party]) page.on('response', r => {
    if (r.status() === 429 && !r.headers()['x-test-outage']) limited.push(r.request().resourceType());
  });
  const campaign = 'Третий удар ' + crypto.randomUUID().slice(0, 7);
  const art = (name: string) => new URL('../../server/assets/caravan/' + name + '.webp', import.meta.url);
  const tableTitle = (page: Page) => page.locator('.first-table-header h2');
  const simpleTab = (name: string) => gm.getByRole('navigation', { name: 'Tabletop tools' }).getByText(name, { exact: true });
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
    const board = await test.step('Create a fresh campaign and share the uploaded ford with two invited players', async () => {
      await signup(gm, 'Ведущий');
      await createCampaign(gm, campaign);
      await useExpandedDnd(gm);
      await enter(gm);
      const scene = gm.waitForResponse(item => item.url().endsWith('/api/scenes') && item.status() === 201);
      await upload(gm, 'Ольховый брод', art('alder-ford'), 'webp');
      await expect(tableTitle(gm)).toHaveText('Ольховый брод');
      const { scene: board } = await (await scene).json() as { scene: BoardSize & { id: string } };

      await gm.locator('.first-table-back').click();
      const join = await invite(gm);
      await Promise.all([signup(first, 'Лада', join), signup(second, 'Илья', join)]);
      await Promise.all(extra.map((page,i) => signup(page, ['Ева','Лев'][i]!, join)));
      await select(gm,'Start session').click();
      await expect(gm.locator('.live-status')).toHaveText('Live');
      await Promise.all(party.map(enter));
      await share();
      await Promise.all(party.map(page => expectPlayerMap(page, 'Ольховый брод')));
      await gm.getByText(/^Player displays/).click();
      await expect(gm.getByText('Лада · Map rendered')).toBeVisible();
      await expect(gm.getByText('Илья · Map rendered')).toBeVisible();
      await gm.getByText(/^Player displays/).click();
      await makeToken();
      await makeToken();
      await expect(select(gm, 'Shared with players')).toBeDisabled();
      await simpleTab('Tokens').click();
      await simpleTab('Token properties').click();
      await simpleTab('Tokens').click();
      await giveControl('Token 1', 'Лада');
      await giveControl('Token 2', 'Илья');
      for (const [oldName, newName] of [['Token 1', 'Мира'], ['Token 2', 'Ян']] as const) {
        const card = gm.locator('.token-property-card').filter({ hasText: oldName });
        if (!(await card.locator('input[maxlength="48"]').first().isVisible())) await card.locator('summary').click();
        const field = card.getByLabel('Name', { exact: true });
        await field.fill(newName);
        await field.blur();
        await expect(gm.locator('.token-owners summary').getByText(newName)).toBeVisible();
      }
      await select(gm,'Collapse panel').click();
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
      await simpleTab('Tokens').click();
      await select(gm, 'Quick NPC').click();
      await npc.getByLabel('NPC name').fill('Тень');
      await npc.locator('summary').click();
      await npc.getByLabel('GM note').fill('Подражает Сборщику');
      await select(gm, 'Choose map position').click();
      const shadow = gm.waitForResponse(r => r.url().endsWith('/api/tokens') && r.status() === 201);
      const bounds = (await canvas(gm).boundingBox())!;
      await canvas(gm).click({ position: {x: bounds.width / 2 + 65, y: bounds.height / 2} });
      await shadow;
      if (process.env.NRI_GAMEPLAY_LAYOUT === '1') await checkViewports(gm, first, info);
      await gm.getByText(/^Player displays/).click();
      await expect(select(gm,'Sheet · Мира')).toBeVisible();
      await gm.screenshot({path:info.outputPath('delivery.png')});
      await select(gm,'Select · Мира').click();
      await expect(gm.getByLabel('Owner Мира')).toBeVisible();
      await select(gm,'Collapse panel').click();
      await dragOnBoard(first, board, [3, 3], [3, 5]);
      await expect.poll(async () => {
        const response = await gm.request.get('/api/scenes/' + board.id + '/tokens');
        const tokens = await response.json() as { name: string; x: number; y: number }[];
        return tokens.find(token => token.name === 'Мира')?.y;
      }).toBe(5);
      return board;
    });

    await test.step('Use the compact tabletop and run an encounter with live dice and turns', async () => {
      for (const page of [gm, first]) await page.setViewportSize({ width: 1024, height: 576 });
      await select(first, 'Dice').click();
      await expect(first.locator('.roll-button')).toBeInViewport();
      await first.getByText('Custom roll',{exact:true}).click();
      await first.getByLabel('Die type').selectOption('20');
      await first.getByLabel('Modifier').fill('3');
      await select(first,'Roll selected dice').click();
      await expect(first.locator('.roll-row').first()).toContainText('1d20+3');
      await first.getByText('Custom roll',{exact:true}).click();
      await first.locator('.roll-button').click();
      await expect(first.locator('.roll-row').first()).toContainText('Лада');
      await select(first, 'Table chat').click();
      await expect(first.locator('.chat-compose input')).toBeInViewport();
      await first.locator('.chat-compose input').fill('Мира: Проверяю следы на отмели.');
      await select(first, 'Send').click();
      await simpleTab('Scenes').click();
      await expect(select(gm, 'Open · Ольховый брод')).toBeInViewport();
      await simpleTab('Scenes').click();
      await gm.screenshot({ path: info.outputPath('guide-1280-at-125-percent.png') });
      await first.screenshot({ path: info.outputPath('player-1280-at-125-percent.png') });
      for (const page of [gm, first]) await page.setViewportSize({ width: 1366, height: 768 });

      await simpleTab('Table chat').click();
      await gm.locator('.chat-compose input').fill('Рута: Кто ударил в третий раз? У нас всего два колокола.');
      await select(gm, 'Send').click();
      await expect(first.getByText(/^Рута:/)).toBeVisible();
      await simpleTab('Table chat').click();
      if (sustain) {
        const start = Date.now();
        const actors = ['Лада','Илья','Ева','Лев'];
        await select(first,'Table chat').click();
        for (const page of party) await select(page,'Dice').click();
        let round = 0;
        while (Date.now() - start < 1_800_000) {
          const seat = round % party.length;
          const actor = party[seat]!;
          await expect(actor.locator('.roll-button')).toHaveText(/d20 Roll/);
          const before = sent.size;
          await actor.locator('.roll-button').click();
          await expect.poll(() => sent.size).toBe(before + 1);
          await expect.poll(() => receipts.size).toBe(sent.size);
          const latest = receipts.get([...sent].at(-1)!);
          expect(latest).toBeTruthy();
          await expect.poll(() => seen.every(ids => ids.has(latest!))).toBe(true);
          expect(unexpected).toBe(0);
          await Promise.all(party.map(page=>expect(page.locator('.roll-row').first()).toContainText(actors[seat]!)));
          if (round % 4 === 0) {
            const message = 'След на отмели · ' + (round+1);
            await simpleTab('Table chat').click();
            await gm.locator('.chat-compose input').fill(message);
            await select(gm,'Send').click();
            await expect(gm.getByText(message,{exact:true})).toBeVisible();
            await simpleTab('Table chat').click();
          }
          if (round % 4 === 2) {
            await simpleTab('Board tools').click();
            const name = round%8===2?'Night':'Day';
            await select(gm,name).click();
            await expect(select(gm,name)).toHaveAttribute('aria-pressed','true');
            await simpleTab('Board tools').click();
          }
          if (round % 4 === 1) {
            await select(first, 'Dice').click();
            const [from, to] = round % 8 === 1 ? [5, 6] : [6, 5];
            await dragOnBoard(first, board, [3, from!], [3, to!]);
            await expect.poll(async () => {
              const response = await gm.request.get('/api/scenes/' + board.id + '/tokens');
              return (await response.json() as {name:string; y:number}[]).find(t => t.name === 'Мира')?.y;
            }).toBe(to);
            await select(first, 'Dice').click();
          }
          console.log('Round',++round,'elapsed',Date.now()-start);
          await new Promise(resolve=>setTimeout(resolve,12500));
        }
        console.log('Dice verification', JSON.stringify({
          rounds: round, durationMs: Date.now() - start, sent: sent.size, receipts: receipts.size,
          delivered: seen.map(ids => ids.size), unexpected,
        }));
        for (const page of party) await select(page,'Dice').click();
        await select(first,'Table chat').click();
      }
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
      await initiative.getByLabel('Тень', { exact: true }).fill('2');
      await select(gm, 'Start initiative').click();
      await expect(initiative.locator('.initiative-row.active')).toContainText('Мира');
      await expect(first.locator('.first-turn')).toContainText('Мира');
      await gm.getByRole('button', { name: /Next turn/ }).click();
      await expect(initiative.locator('.initiative-row.active')).toContainText('Ян');
      await initiative.getByText('Edit initiative', {exact:true}).click();
      const shadowEntry = initiative.locator('form').filter({ hasText: 'Тень' }).first();
      await shadowEntry.getByRole('spinbutton').fill('4');
      await shadowEntry.getByRole('button',{name:'Save',exact:true}).click();
      await expect(initiative.locator('.initiative-row').filter({hasText:'Тень'})).toContainText('4');
      await initiative.getByText('Edit initiative', {exact:true}).click();
      await select(second, 'Dice').click();
      await second.locator('.roll-button').click();
      await expect(second.locator('.roll-row').first()).toContainText('Илья');
      await gm.getByRole('button', { name: /Next turn/ }).click();
      await expect(initiative.locator('.initiative-row.active')).toContainText('Сборщик');
      await gm.getByRole('button', { name: /Next turn/ }).click();
      await expect(initiative.locator('.initiative-row.active')).toContainText('Тень');
      await gm.getByRole('button', { name: /Next turn/ }).click();
      await expect(initiative.locator('.initiative-row.active')).toContainText('Мира');
      await second.getByText('Custom roll', { exact: true }).click();
      await second.getByLabel('Die type').selectOption('6');
      await select(second, 'Roll selected dice').click();
      await expect(second.locator('.roll-row').first()).toContainText('1d6');
      await gm.screenshot({ path: info.outputPath('encounter.png') });
      await simpleTab('Tokens').click();
      await simpleTab('Token properties').click();
      await simpleTab('Tokens').click();
      const hp = gm.locator('.owned-token-resources').filter({ hasText: 'Сборщик' })
        .locator('.token-resource-quick').filter({ hasText: 'HP' });
      await hp.getByRole('button', { name: '−' }).click();
      await expect(hp.locator('output')).toHaveText('3 / 4');
      await hp.getByRole('button', { name: '＋' }).click();
      await expect(hp.locator('output')).toHaveText('4 / 4');
      await simpleTab('Initiative').click();
      await initiative.getByRole('button', { name: 'Stop', exact: true }).click();
      await simpleTab('Initiative').click();
    });

    await test.step('Share a story illustration and switch to the next uploaded scene', async () => {
      const image = await upload(gm, 'Медная чаша', art('copper-cup'), 'webp', false, true);
      expect(await status(first, '/api/assets/' + image)).toBe(404);
      const imageReceived = first.waitForResponse(item => new URL(item.url()).pathname === '/api/assets/' + image && item.ok());
      await select(gm, 'Show illustration').click();
      await imageReceived;
      await first.screenshot({ path: info.outputPath('story-illustration.png') });
      await upload(gm, 'Соляной склад', art('salt-vault'), 'webp', true);
      await Promise.all(party.map(page => expectPlayerMap(page, 'Соляной склад')));
    });

    await test.step('Prepare and publish an editable tavern in Map Studio, then play both levels', async () => {
      await gm.getByRole('link', { name: 'Campaigns', exact: true }).click();
      await select(gm, 'Map Studio').click();
      if (process.env.NRI_GAMEPLAY_BUILD_TAVERN === '1') {
        await buildTavern(gm, info);
      } else {
        const chooser = gm.waitForEvent('filechooser');
        await select(gm, 'Import map').click();
        await (await chooser).setFiles({
          name: 'alder-lantern.map.json',
          mimeType: 'application/json',
          buffer: await readFile(new URL('../../../docs/releases/r62-building-evidence/alder-lantern.map.json', import.meta.url)),
        });
        await expect(gm.getByRole('heading', { name: 'The Alder Lantern', exact: true })).toBeVisible();
      }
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
      await share();
      await expect(tableTitle(first)).toHaveText(tavern.title);
      await expect(tableTitle(second)).toHaveText(tavern.title);
      expect(await status(second, '/api/scenes/' + upper.id + '/objects')).toBe(404);
      await makeToken();
      await makeToken();
      const setup = gm.locator('form').filter({ has: gm.getByRole('heading', { name: 'Assign a sight source' }) });
      for (const player of extra) {
        await expect(player.getByText('No character or sight source is assigned to you')).toBeVisible();
        await makeToken();
      }
      for (const [index, player] of ['Лада','Илья','Ева','Лев'].slice(0,party.length).entries()) {
        const token = 'Token ' + (index + 1);
        await simpleTab('Board tools').click();
        await select(gm, 'Assign a sight source').click();
        await setup.getByRole('combobox', { name: 'Player', exact: true }).selectOption({ label: player });
        await setup.getByRole('combobox', { name: 'Token', exact: true }).selectOption({ label: token });
        await setup.getByRole('button', { name: 'Assign', exact: true }).click();
        await expect(setup).toBeHidden();
      }
      // Everyone must see the ground floor without a corrective GM drag.
      await Promise.all(party.map(page => expectPlayerMap(page, tavern.title)));
      await dragOnBoard(second, tavern, [6, 1], [2, 6]);
      await dragOnBoard(first, tavern, [3, 1], [480 / tavern.gridSize, 432 / tavern.gridSize]);
      await select(first, 'Go upstairs · Token 1').click();
      await expectPlayerMap(first, upper.title);
      await expectPlayerMap(second, tavern.title);
      await expect(gm.getByLabel('Building view')).toBeVisible();
      await gm.locator('.geometry-tools > button').first().click({ trial: true });
      await expect(select(first, 'Go downstairs · Token 1')).toBeVisible();
      await first.screenshot({ path: info.outputPath('player-upstairs.png') });
      await second.screenshot({ path: info.outputPath('player-ground-floor.png') });
      // Keep fault recovery separate from the unmodified shared-IP profile.
      if (!sustain && !extraSeats) {
        expect(limited).toEqual([]);
        for (const [resource, delay] of [['fog', '1'], ['stairs', '2']] as const) {
          await first.route('**/api/scenes/*/' + resource, route => route.fulfill({
            status: 429, headers: { 'Retry-After': delay, 'X-Test-Outage': 'injected' }, json: { error: 'RATE_LIMITED' },
          }), { times: 1 });
        }
      }
      await first.reload();
      if (!sustain && !extraSeats) await expect(first.getByText('Checking stairs. Retrying automatically.')).toBeVisible();
      await expect(first.locator('.live-status')).toHaveText('Live');
      await expectPlayerMap(first, upper.title);
      await select(first, 'Go downstairs · Token 1').click();
      await expectPlayerMap(first, tavern.title);
      await select(second, 'Table chat').click();
      await expect(second.getByText('Мира: Проверяю следы на отмели.')).toBeVisible();
      const end='Ян: Отдыхаем у огня. Записываю три имени на вывеске. Третий удар — тишина.';
      await second.locator('.chat-compose input').fill(end);
      await select(second,'Send').click();
      await expect(second.getByText(end)).toBeVisible();
      await gm.locator('.first-table-back').click();
      await select(gm,'End session').click();
      await expect(select(gm,'Start session')).toBeVisible();
      await gm.reload();
      await enter(gm);
      await simpleTab('Table chat').click();
      await expect(gm.getByText(end)).toBeVisible();
      await gm.screenshot({path:info.outputPath('ending.png')});
      expect(limited).toEqual([]);
      if (profiling) {
        await Promise.all(samples);
        // Emit aggregate counters only, never URL parameters, response bodies or hashes.
        console.log('Gameplay reads', JSON.stringify(Object.fromEntries(reads)));
      }
    });
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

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

test('GM replaces a square background, keeps the grid and adds transparent artwork', async ({page: gm, browser, baseURL}, info) => {
  const player = await browser.newPage({baseURL: baseURL!});
  try {
    await signup(gm, 'Keeper');
    await createCampaign(gm, 'Marsh ' + crypto.randomUUID().slice(0,7));
    await signup(player, 'Poet', await invite(gm));
    await Promise.all([gm,player].map(enter));
    const art = (path: string) => new URL('../../../' + path + '.webp', import.meta.url);
    await upload(gm, 'Ford', art('apps/server/assets/caravan/alder-ford'), 'webp', true);
    await expect(player.getByText('Map rendered',{exact:true})).toBeVisible();
    const form = gm.getByRole('dialog',{name:'Add image'});
    async function add(path: string, kind: string) {
      await select(gm, 'Add image').click();
      const input = form.locator('input[type=file]');
      if (kind === 'replace') {
        await input.setInputFiles({name:'invalid.txt',mimeType:'text/plain',buffer:Buffer.from('test')});
        await expect(form.getByRole('alert')).toContainText('PNG');
      }
      await input.setInputFiles(fileURLToPath(art(path)));
      await expect(form.getByRole('img')).toBeVisible();
      if (kind === 'replace') {
        await form.getByLabel('Add map to').selectOption('replace');
        await expect(form.locator('.first-image-warning')).toContainText('stretch');
        await expect(form.getByRole('status')).toContainText('48 px/cell');
        await gm.screenshot({path:info.outputPath('ratio.png')});
      } else await form.getByLabel('Use this image for').selectOption(kind);
      await select(gm,'Add').click();
      await expect(form).toBeHidden();
    }
    await add('prototypes/map-studio-rebuild/art/village','replace');
    await add('apps/server/assets/map-media/brass-lantern.top','token');
    await add('apps/server/assets/map-media/broad-oak.top','decoration');
    await add('apps/server/assets/caravan/ada','library');
    await player.reload();
    await expect(player.getByText('Map rendered',{exact:true})).toBeVisible();
    await player.screenshot({path:info.outputPath('media-player.png')});
  } finally { await player.close(); }
});
