import { expect, test } from '@playwright/test';

test('illustrated campaign doors cancel, recover and honor motion preferences', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const account = { email: crypto.randomUUID() + '@example.test', password: crypto.randomUUID(), displayName: 'Door Keeper' };
  expect((await page.request.post('/api/auth/register', { data: account })).status()).toBe(201);
  const title = 'The amber threshold';
  expect((await page.request.post('/api/campaigns', { data: { title, description: 'Follow the lanterns.' } })).status()).toBe(201);
  let releaseArt!: () => void;
  const delayedArt = new Promise<void>((resolve) => { releaseArt = resolve; });
  await page.route('**/everdoor/doors/*.webp', async (route) => { await delayedArt; await route.continue(); });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const door = page.getByRole('button', { name: title, exact: true });
  const card = page.locator('.door-card').filter({ has: door });
  await expect(door).toBeVisible();
  await door.hover();
  await expect(door.locator('.door-painting')).toHaveAttribute('data-ready', 'false');
  await expect(door.locator('.door-inside')).toHaveCSS('opacity', '0');
  releaseArt();
  await expect(door.locator('.door-painting')).toHaveAttribute('data-ready', 'true');
  const create = page.getByRole('button', { name: 'Create a new adventure', exact: true });
  await create.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByLabel('Campaign name')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(create).toBeFocused();
  await create.hover();
  await door.hover();
  await expect(card).toHaveAttribute('data-phase', 'HOVER');
  await expect.poll(() => door.locator('.door-leaf').evaluate((leaf) => getComputedStyle(leaf).transform)).not.toBe('none');

  let release!: () => void;
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/campaigns', async (route) => {
    await delayed;
    await route.fulfill({ json: [] }).catch(() => undefined);
  }, { times: 1 });
  await door.click();
  await expect(card).toHaveAttribute('data-phase', 'OPENING');
  await page.keyboard.press('Escape');
  await expect(card).toHaveAttribute('data-phase', 'CANCELLED');
  release();

  // A stale local card must not enter the lobby when the server omits its membership.
  await page.route('**/api/campaigns', (route) => route.fulfill({ json: [] }), { times: 1 });
  await door.click();
  await expect(card.getByRole('alert')).toBeVisible();
  await expect(card).toHaveAttribute('data-phase', 'ERROR');
  await expect(page.locator('.campaign-lobby')).toHaveCount(0);

  await page.getByRole('button', { name: 'Decorative motion' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.reload();
  await door.hover();
  await expect.poll(() => door.locator('.door-leaf').evaluate((leaf) => getComputedStyle(leaf).transform)).toBe('none');
  await door.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await expect(page.locator('.table-canvas')).toHaveCount(0);
  await page.getByRole('button', { name: 'EVERDOOR' }).click();
  await page.getByRole('button', { name: 'Decorative motion' }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByRole('button', { name: 'Motion reduced by your system' })).toBeDisabled();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
});
