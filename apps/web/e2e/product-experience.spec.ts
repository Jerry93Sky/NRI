import { finishVisualJourney, playVisualJourney } from './support/visualJourney';
import { useAdvancedTable } from './helpers/tabletop';
import { expect, test, type APIResponse, type Page, type TestInfo } from '@playwright/test';

const viewports = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];

async function capture(page: Page, name: string, info: TestInfo) {
  if (process.env.NRI_ALPHA_SCREENSHOTS !== '1') return;
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: info.outputPath(`${name}-${viewport.width}x${viewport.height}.png`), animations: 'disabled' });
  }
  await page.setViewportSize(viewports[0]!);
}

async function json<T>(pending: Promise<APIResponse>, status: number): Promise<T> {
  const response = await pending;
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

async function signUp(page: Page, name: string) {
  const account = { email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID() };
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  return account;
}

async function enterTable(page: Page) {
  await page.getByRole('button', { name: /Open table/ }).click();
  await useAdvancedTable(page);
  await expect(page.locator('.live-status')).toHaveText('Live');
}

test('Owner and two Players travel through EVERDOOR and share a session', async ({ browser, baseURL }, info) => {
  const fullJourney = process.env.NRI_VISUAL_JOURNEY === '1';
  if (fullJourney) {
    expect(baseURL).toBe('https://127.0.0.1:35445');
    test.setTimeout(600_000);
  }
  const contexts = await Promise.all(['owner', 'west', 'east'].map(() => browser.newContext({
    baseURL: baseURL!, locale: 'en-US', viewport: viewports[0], reducedMotion: 'reduce',
  })));
  try {
    const [, westContext] = contexts;
    const [owner, west, east] = await Promise.all(contexts.map((context) => context.newPage())) as [Page, Page, Page];
    await owner.goto('/');
    await expect(owner.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await owner.keyboard.press('Tab');
    await expect(owner.getByRole('button', { name: 'RU', exact: true })).toBeFocused();
    await owner.keyboard.press('Enter');
    await expect(owner.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(owner.getByRole('heading', { name: 'С возвращением' })).toBeVisible();
    await owner.getByRole('button', { name: 'EN', exact: true }).click();
    await capture(owner, 'landing', info);
    await owner.getByRole('button', { name: 'Create account' }).click();
    await capture(owner, 'registration', info);
    const account = await signUp(owner, 'Alpha Guide');
    await expect(owner.getByRole('heading', { name: 'Your campaigns' })).toBeVisible();
    await owner.getByRole('button', { name: 'Sign out' }).click();
    await owner.getByLabel('Email', { exact: true }).fill(account.email);
    await owner.getByLabel('Password', { exact: true }).fill(account.password);
    await owner.getByRole('button', { name: 'Sign in', exact: true }).click();

    const title = 'The Tide at Glass Station ' + crypto.randomUUID().slice(0, 6);
    await owner.getByRole('button', { name: 'Create a new adventure', exact: true }).click();
    await owner.getByLabel('Campaign name').fill(title);
    await owner.getByLabel('A short description').fill('Restore the coastal beacon before the tide returns.');
    const created = owner.waitForResponse((response) => response.url().endsWith('/api/campaigns') && response.status() === 201);
    await owner.getByRole('button', { name: 'Create', exact: true }).click();
    const { campaign } = await (await created).json() as { campaign: { id: string } };
    const path = '/api/campaigns/' + campaign.id;
    await expect(owner.getByRole('heading', { name: title })).toBeVisible();
    await expect(owner.locator('.table-canvas')).toHaveCount(0);
    await owner.getByRole('button', { name: '← Campaigns' }).click();
    await expect(owner.getByRole('button', { name: title, exact: true })).toBeVisible();
    await capture(owner, 'campaign-doors', info);
    await owner.getByRole('button', { name: title, exact: true }).click();
    const inviteResponse = owner.waitForResponse((response) => response.url().endsWith('/api/invitations') && response.status() === 201);
    await owner.getByRole('button', { name: 'Invite players' }).click();
    const { invitation } = await (await inviteResponse).json() as { invitation: string };
    const manualInvite = owner.locator('.manual-invitation');
    const join = '/?invite=' + encodeURIComponent(invitation);
    for (const [page, name] of [[west, 'Alpha West'], [east, 'Alpha East']] as const) {
      await page.goto(join);
      await page.getByRole('button', { name: 'Create account' }).click();
      await signUp(page, name);
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Invite players' })).toHaveCount(0);
      await expect(page.locator('.table-canvas')).toHaveCount(0);
    }
    await expect(owner.locator('.lobby-members')).toContainText('Alpha East');
    if (await manualInvite.isVisible()) await manualInvite.getByRole('button', { name: 'Cancel' }).click();
    await capture(owner, 'gm-lobby', info);
    await capture(west, 'player-lobby', info);

    await owner.getByRole('button', { name: 'Character Studio', exact: true }).click();
    const studio = owner.getByRole('dialog', { name: 'Character Studio' });
    await studio.getByRole('button', { name: 'Applications', exact: true }).click();
    await studio.getByRole('combobox', { name: 'Campaign rules' }).selectOption({ label: 'Ember Guild · 1.0.0' });
    const lock = owner.waitForResponse((response) => response.url().endsWith('/rules-lock') && response.status() === 201);
    await studio.getByRole('button', { name: 'Set campaign rules' }).click();
    await lock;
    for (const [page, hero] of [[west, 'Keeper of the Steps'], [east, 'Keeper of the Gate']] as const) {
      await page.getByRole('button', { name: 'Character Studio', exact: true }).click();
      const personal = page.getByRole('dialog', { name: 'Character Studio' });
      await personal.getByRole('button', { name: 'Personal templates' }).click();
      await personal.getByRole('button', { name: 'New template' }).click();
      await personal.getByRole('combobox', { name: 'Choose a rules package' }).selectOption({ label: 'Ember Guild · 1.0.0' });
      await personal.getByRole('textbox', { name: 'Character name' }).fill(hero);
      await personal.getByRole('button', { name: 'Create template' }).click();
      await personal.getByRole('button', { name: 'Apply with this template' }).click();
      await expect(personal.getByText('Application submitted.', { exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
    }
    await studio.getByRole('button', { name: 'Campaign characters' }).click();
    await studio.getByRole('button', { name: 'Applications', exact: true }).click();
    for (const hero of ['Keeper of the Steps', 'Keeper of the Gate']) {
      await studio.getByRole('button', { name: new RegExp(hero + ' Pending') }).click();
      await studio.getByRole('button', { name: 'Approve', exact: true }).click();
      await expect(studio.getByRole('button', { name: 'Open approved character' })).toBeVisible();
      await studio.getByRole('button', { name: 'Back to applications' }).click();
    }
    await studio.getByRole('button', { name: 'Campaign characters' }).click();
    await studio.getByRole('button', { name: /Keeper of the Steps/ }).click();
    await expect(studio.getByRole('heading', { name: 'Keeper of the Steps' })).toBeVisible();
    await capture(owner, 'character-studio', info);
    await owner.keyboard.press('Escape');
    await json(owner.request.post(path + '/characters', {
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      data: { name: 'Beacon keeper', formId: 'guild-member', values: { calling: 'scribe', resolve: 4, wardcraft: 3, embers: 6 } },
    }), 201);

    const { scene } = await json<{ scene: { id: string; version: number } }>(owner.request.post('/api/scenes', {
      data: { campaignId: campaign.id, title: 'Glass Station', gridSize: 48 },
    }), 201);
    const scenePath = '/api/scenes/' + scene.id;
    const byName = await json<{ items: { id: string; name: string; ownerUserId: string }[] }>(owner.request.get(path + '/characters'), 200);
    for (const [index, sheet] of byName.items.filter((item) => item.ownerUserId).entries()) {
      const { token } = await json<{ token: { id: string } }>(owner.request.post('/api/tokens', {
        data: { name: sheet.name, sceneId: scene.id, x: index === 0 ? 10 : 30, y: 12, visionRadius: 4 },
      }), 201);
      const assigned = await json<{ token: { version: number } }>(owner.request.post('/api/tokens/' + token.id + '/owner', {
        data: { ownerUserId: sheet.ownerUserId },
      }), 200);
      await json(owner.request.patch(path + '/tokens/' + token.id + '/character', {
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        data: { expectedTokenVersion: assigned.token.version, characterId: sheet.id },
      }), 200);
    }
    // All three HTTPS test browsers share the review proxy's client IP.
    if (fullJourney) await new Promise(resolve => setTimeout(resolve, 61_000));
    await Promise.all([enterTable(owner), enterTable(west), enterTable(east)]);
    for (const page of [owner, west, east]) await expect(page.locator('.table-canvas canvas')).toBeVisible();
    await expect(west.getByRole('button', { name: 'Asset library' })).toHaveCount(0);
    await expect(east.getByRole('button', { name: 'Obstacles' })).toHaveCount(0);
    await capture(owner, 'gm-screen', info);
    await capture(west, 'player-tabletop', info);
    if (fullJourney) await playVisualJourney(owner, west, east, campaign.id, scene.id);
    const publicText = 'Light the beacon.';
    await owner.getByPlaceholder('Write a message…').fill(publicText);
    await owner.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(west.locator('.chat-messages')).toContainText(publicText);
    await expect(east.locator('.chat-messages')).toContainText(publicText);
    await owner.getByLabel('Message recipient').selectOption({ label: 'Private · Alpha West' });
    await owner.getByPlaceholder('Write a message…').fill('Look behind the station.');
    await owner.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(west.locator('.chat-messages')).toContainText('Look behind the station.');
    await expect(east.locator('.chat-messages')).not.toContainText('Look behind the station.');
    await westContext!.setOffline(true);
    await expect(west.locator('.live-status')).toHaveText('Reconnecting');
    await westContext!.setOffline(false);
    await expect(west.locator('.live-status')).toHaveText('Live');
    await expect(west.locator('.chat-messages')).toContainText('Look behind the station.');
    if (fullJourney) {
      await finishVisualJourney(owner, west, east, campaign.id, scene.id);
      return;
    }

    await owner.getByRole('button', { name: 'Character Studio', exact: true }).click();
    await studio.getByRole('button', { name: /Keeper of the Steps/ }).click();
    const westSheet = byName.items.find((item) => item.name === 'Keeper of the Steps')!;
    const westSheetPath = path + '/characters/' + westSheet.id;
    const transfer = owner.waitForResponse((response) => response.url().endsWith(westSheetPath + '/owner') && response.status() === 200);
    await studio.getByLabel('Sheet owner').selectOption({ label: 'Alpha East' });
    await studio.getByRole('button', { name: 'Change owner' }).click();
    await transfer;
    expect((await west.request.get(westSheetPath + '/sheet')).status()).toBe(404);
    expect((await east.request.get(westSheetPath + '/sheet')).status()).toBe(200);
    const archived = owner.waitForResponse((response) => response.url().endsWith(westSheetPath + '/archive') && response.status() === 200);
    await studio.getByRole('button', { name: 'Archive sheet' }).click();
    await archived;
    expect((await east.request.get(westSheetPath + '/sheet')).status()).toBe(404);
    await studio.getByRole('button', { name: 'Restore sheet' }).click();
    await expect(studio.getByRole('button', { name: 'Archive sheet' })).toBeVisible();
    expect((await east.request.get(westSheetPath + '/sheet')).status()).toBe(200);
    await owner.keyboard.press('Escape');

    await owner.getByRole('button', { name: 'EVERDOOR' }).click();
    await owner.locator('.door-card').filter({ hasText: title }).getByRole('button', { name: 'Campaign details' }).click();
    await owner.getByRole('button', { name: 'Archive campaign', exact: true }).click();
    await owner.getByRole('button', { name: 'Archive campaign', exact: true }).click();
    await expect(west.getByRole('heading', { name: 'Your campaigns' })).toBeVisible();
    await expect(east.getByRole('heading', { name: 'Your campaigns' })).toBeVisible();
    await owner.getByRole('button', { name: 'Archive', exact: true }).click();
    await owner.locator('.door-card').filter({ hasText: title }).getByRole('button', { name: 'Restore', exact: true }).click();
    await owner.getByRole('button', { name: 'All campaigns', exact: true }).click();
    await expect(owner.getByRole('button', { name: title, exact: true })).toBeVisible();
  } finally {
    await Promise.allSettled(contexts.map((context) => context.close()));
  }
});
