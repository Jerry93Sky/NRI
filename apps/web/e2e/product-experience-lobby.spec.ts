import { expect, test, type BrowserContext } from '@playwright/test';

async function register(context: BrowserContext, displayName: string) {
  const response = await context.request.post('/api/auth/register', {
    data: { displayName, email: crypto.randomUUID() + '@example.test', password: crypto.randomUUID() },
  });
  expect(response.status()).toBe(201);
}

test('Lobby readiness and material order survive refresh and session boundaries', async ({ browser, baseURL }) => {
  const contexts = await Promise.all(['owner', 'player', 'visitor'].map(() => browser.newContext({ baseURL, locale: 'en-US' })));
  const [owner, player, visitor] = contexts as [BrowserContext, BrowserContext, BrowserContext];
  try {
    await Promise.all([register(owner, 'Sable'), register(player, 'Finch'), register(visitor, 'Aster')]);
    const title = 'The brass lighthouse ' + crypto.randomUUID().slice(-5);
    const created = await owner.request.post('/api/campaigns', { data: { title } });
    expect(created.status()).toBe(201);
    const { campaign } = await created.json();
    const grant = await owner.request.post('/api/invitations', { data: { campaignId: campaign.id, expiresInHours: 24 } });
    const { invitation } = await grant.json();
    expect((await player.request.post('/api/invitations/' + invitation + '/accept')).ok()).toBe(true);
    const path = '/api/campaigns/' + campaign.id + '/lobby';
    const state = await (await owner.request.get(path)).json();
    expect((await visitor.request.get(path)).status()).toBe(403);
    expect((await visitor.request.patch(path, { data: { action: 'ready', ready: true, expectedVersion: state.version } })).status()).toBe(403);
    for (const change of [{ action: 'session', playing: true }, { action: 'layout', sceneFirst: false }]) {
      expect((await player.request.patch(path, { data: { ...change, expectedVersion: state.version } })).status()).toBe(403);
    }
    const host = await owner.newPage();
    const guest = await player.newPage();
    for (const page of [host, guest]) {
      await page.goto('/');
      await page.getByRole('button', { name: title, exact: true }).click();
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
    }
    await guest.getByRole('button', { name: 'Mark ready' }).click();
    await expect(host.locator('.lobby-members li').filter({ hasText: 'Finch' })).toContainText('Ready');
    await host.getByRole('button', { name: 'Swap materials' }).click();
    await expect(guest.locator('.briefing-item').first()).toHaveClass(/dossier-item/);
    await guest.reload();
    await expect(guest.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Return to preparation' })).toBeVisible();
    await expect(guest.locator('.briefing-item').first()).toHaveClass(/dossier-item/);
    expect((await owner.request.patch(path, { data: { action: 'layout', expectedVersion: state.version, sceneFirst: true } })).status()).toBe(409);
    await host.getByRole('button', { name: 'Start session' }).click();
    await expect(guest.locator('.meeting-title')).toContainText('In session');
    await expect(host.locator('.gm-workspace')).toBeVisible();
    await host.locator('.table-heading .back-link').click();
    await host.getByRole('button', { name: 'End session' }).click();
    await expect(guest.getByRole('button', { name: 'Mark ready' })).toBeVisible();
    expect((await (await player.request.get(path)).json()).ready).toEqual([]);
    await guest.getByRole('button', { name: 'Applications' }).click();
    await expect(guest.getByRole('dialog').getByRole('button', { name: 'Applications' })).toHaveAttribute('aria-pressed', 'true');
  } finally { await Promise.all(contexts.map((context) => context.close())); }
});
