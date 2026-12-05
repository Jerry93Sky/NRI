import { expect, test, type Page } from '@playwright/test';
import type { ExchangeSite, ExchangeState } from '@nri/contracts/item-exchange';
import { makeItemAdventure } from '../scripts/item-review-data.mjs';

test.use({ actionTimeout: 10000 });

test('a filled map chest keeps current loot through delete, undo, redo and player reconnect', async ({ browser, baseURL }, info) => {
  const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext({
    baseURL: baseURL!, locale: 'en-US', reducedMotion: 'reduce', viewport: { width: 1440, height: 900 },
  })));
  try {
    const [gm, first, second] = await Promise.all(contexts.map(context => context.newPage())) as [Page, Page, Page];
    const game = await makeItemAdventure([gm, first, second]);
    const title = 'Parcel for the second boat';
    const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
    const view = (page: Page) => page.getByTestId('item-exchange');
    const cp = `/api/campaigns/${game.campaignId}`;
    const open = async (page: Page) => button(page, 'Loot and trade').click();
    const close = async (page: Page) => page.getByRole('dialog', { name: 'Loot and trade' }).getByRole('button', { name: 'Close', exact: true }).click();
    async function read(page: Page, characterId?: string): Promise<ExchangeState> {
      const search = new URLSearchParams({ sceneId: game.scene.id, ...(characterId && { characterId }) });
      const response = await page.request.get(cp + '/item-exchange?' + search);
      expect(response.ok()).toBe(true);
      return response.json();
    }
    const choose = (page: Page) => view(page).getByLabel('Map object', { exact: true }).selectOption({ label: title });
    const gmSite = async () => (await read(gm)).sites.find(site => site.name === title);
    async function access(value: 'PARTY' | 'CLOSED') {
      const preparation = view(gm).locator('details').filter({ hasText: 'Prepare placement' });
      if (await preparation.getAttribute('open') === null) await preparation.locator('summary').click();
      await preparation.getByLabel('Placement access', { exact: true }).selectOption(value);
      await preparation.getByLabel('Reach in cells', { exact: true }).fill('8');
      await preparation.getByRole('button', { name: 'Save access', exact: true }).click();
      await expect.poll(async () => (await gmSite())?.access).toBe(value);
    }
    async function openBoard(page: Page) {
      await page.goto('/#campaigns/' + game.campaignId + '/table');
      await expect(page.locator('.live-status')).toHaveText('Live');
      await expect(page.locator('.table-canvas canvas')).toBeVisible();
    }

    await Promise.all([gm, first, second].map(openBoard));
    await open(gm);
    await view(gm).getByLabel('Placement name', { exact: true }).fill(title);
    await view(gm).getByRole('button', { name: 'Place on map', exact: true }).click();
    await choose(gm);
    await view(gm).getByText('Prepare placement', { exact: true }).click();
    const picker = view(gm).getByLabel('Published item', { exact: true });
    await expect.poll(() => picker.locator('option[value]:not([value=""])').count()).toBeGreaterThan(2);
    for (const [label, quantity] of [['Signal lantern · r1', 1], ['Keeper’s cordial · r1', 4]] as const) {
      const previous = (await gmSite())!.contents.length;
      await picker.selectOption({ label });
      await view(gm).getByLabel('Stock quantity', { exact: true }).fill(String(quantity));
      await view(gm).getByRole('button', { name: 'Add stock', exact: true }).click();
      await expect.poll(async () => (await gmSite())?.contents.length).toBe(previous + 1);
    }
    await access('PARTY');
    await open(first);
    await choose(first);
    await open(second);
    await choose(second);
    const parcel = (await gmSite())!;
    const lot = parcel.contents.find(item => item.quantity === 4)!;
    const chest = view(first).getByRole('group', { name: 'Chest contents', exact: true });
    await chest.getByRole('checkbox', { name: new RegExp(lot.name) }).check();
    await chest.getByLabel('Quantity', { exact: true }).fill('2');
    await view(first).getByRole('button', { name: 'Take selected', exact: true }).click();
    await expect.poll(async () => (await gmSite())?.contents.find(item => item.id === lot.id)?.quantity).toBe(2);
    const bag = (await read(first, game.characters[0])).bag;
    expect(bag).toHaveLength(1);
    expect(bag[0]).toMatchObject({ name: lot.name, quantity: 2 });
    expect(bag[0]?.id).not.toBe(lot.id);
    await access('CLOSED');
    const stored = (await gmSite())!;
    await close(gm);
    const placed = (await (await gm.request.get(`/api/scenes/${game.scene.id}/objects`)).json()).find((object: { id: string }) => object.id === stored.objectId);
    await button(gm, 'Fit scene').click();
    const bound = (await gm.locator('.table-canvas canvas').boundingBox())!;
    const scale = Math.max(.1, Math.min(4, Math.min(bound.width / game.scene.width, bound.height / game.scene.height) * .9));
    const x = bound.x + bound.width / 2 + (placed.x + placed.width / 2 - game.scene.width / 2) * scale;
    const y = bound.y + bound.height / 2 + (placed.y + placed.height / 2 - game.scene.height / 2) * scale;
    await gm.mouse.click(x, y, { button: 'right' });
    const menu = gm.getByRole('region', { name: 'Object actions' });
    await menu.getByRole('button', { name: 'Delete object', exact: true }).click();
    const inaccessible = async (page: Page, characterId: string) => (await read(page, characterId)).sites.some(s => s.id === stored.id);
    await expect.poll(gmSite).toBeUndefined();
    await expect.poll(() => inaccessible(first, game.characters[0])).toBe(false);
    await expect(view(first).getByText('Selected placement is unavailable.', { exact: true })).toBeVisible();
    await expect(view(second).getByText('Selected placement is unavailable.', { exact: true })).toBeVisible();
    await button(gm, 'Undo').click();
    await expect.poll(gmSite).toEqual(stored);
    await button(gm, 'Redo').click();
    await expect.poll(gmSite).toBeUndefined();
    await button(gm, 'Undo').click();
    await expect.poll(gmSite).toEqual(stored);
    await Promise.all([gm, first, second].map(openBoard));
    const getSite = (state: ExchangeState): ExchangeSite | undefined => state.sites.find(s => s.id === stored.id);
    expect(getSite(await read(gm))).toEqual(stored);
    expect(getSite(await read(first, game.characters[0]))?.contents).toEqual([]);
    expect(getSite(await read(second, game.characters[1]))?.contents).toEqual([]);
    expect((await read(first, game.characters[0])).bag).toEqual(bag);
    expect((await read(second, game.characters[1])).bag).toEqual([]);
    await open(gm);
    await choose(gm);
    await expect(view(gm).getByRole('group', { name: 'Chest contents', exact: true })).toContainText('×2');
    await gm.screenshot({ path: info.outputPath('restored-filled-chest.png'), animations: 'disabled' });
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
