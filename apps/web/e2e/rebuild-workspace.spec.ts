import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { revealTableControls, useAdvancedTable } from './helpers/tabletop';

test.use({ actionTimeout: 10_000 });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();
const canvas = (page: Page) => page.locator('.table-main .table-canvas canvas').first();
const image = fileURLToPath(new URL('../../../prototypes/rebuild-r1/art/greyhaven.webp', import.meta.url));

async function register(page: Page, name: string, url = '/') {
  await page.goto(url);
  await button(page, 'Create account').click();
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Email', { exact: true }).fill(randomUUID() + '@example.test');
  await page.getByLabel('Password', { exact: true }).fill(randomUUID());
  await button(page, 'Create account').click();
}

test('R2 layouts preserve the live workspace and keep GM visibility and initiative actions authorized', async ({ browser, baseURL }, info) => {
  const productionCadence = process.env.NRI_R2_PRODUCTION_CADENCE === '1';
  test.setTimeout(productionCadence ? 300_000 : 150_000);
  const options = { baseURL: baseURL!, locale: 'en-US', viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' as const };
  const sessions = await Promise.all([0, 1, 2].map(() => browser.newContext(options)));
  const [gm, first, second] = await Promise.all(sessions.map(session => session.newPage())) as [Page, Page, Page];
  const layout = (page: Page) => page.getByRole('combobox', { name: 'Layout' });
  let liveSockets = 0;
  gm.on('websocket', socket => { if (socket.url().includes('socket.io')) liveSockets++; });
  const capture = async (page: Page, id: string) => {
    if (process.env.NRI_REBUILD_R2_EVIDENCE === '1') await page.screenshot({ path: info.outputPath(id + '.png') });
  };
  try {
    await register(gm, 'R2 Guide');
    await button(gm, 'Create a new adventure').click();
    await gm.getByLabel('Campaign name').fill('R2 Greyhaven');
    await button(gm, 'Create').click();
    await gm.getByRole('heading', { name: 'R2 Greyhaven', exact: true }).waitFor();

    for (const [page, name] of [[first, 'Ari'], [second, 'Teo']] as const) {
      const request = gm.waitForResponse(response => response.url().endsWith('/api/invitations') && response.status() === 201);
      await button(gm, 'Invite players').click();
      const { invitation } = await (await request).json();
      await register(page, name, '/?invite=' + encodeURIComponent(invitation));
      await page.getByRole('heading', { name: 'R2 Greyhaven', exact: true }).waitFor();
      const manual = gm.locator('.manual-invitation');
      if (await manual.isVisible()) await manual.getByRole('button', { name: 'Cancel' }).click();
    }

    const table = async (page: Page) => {
      await page.getByRole('button', { name: /Open table/ }).click();
      await useAdvancedTable(page);
    };
    await table(gm);
    await gm.getByRole('button', { name: /Add scene/ }).first().click();
    await gm.getByLabel('Scene name').fill('Customs courtyard');
    await button(gm, 'Create').click();
    await canvas(gm).waitFor();
    await revealTableControls(gm, 'preparation-tools');
    const chooser = gm.waitForEvent('filechooser');
    const framing = gm.waitForResponse(response => response.url().endsWith('/background') && response.ok());
    await button(gm, 'Upload map').click();
    await (await chooser).setFiles(image);
    await expect(gm.getByRole('status').filter({ hasText: 'Map uploaded' })).toBeVisible();
    const { scene: framed } = await (await framing).json();
    expect(framed.width / framed.height).toBeCloseTo(1536 / 1024, 3);
    await button(gm, 'Add token').click();
    const firstToken = gm.locator('.token-property-card').first();
    await firstToken.locator('summary').click();
    const owner = gm.waitForResponse(response => response.url().endsWith('/owner') && response.ok());
    await firstToken.getByRole('combobox', { name: /Owner/ }).selectOption({ label: 'Ari' });
    await owner;
    if (!(await firstToken.evaluate(element => (element as HTMLDetailsElement).open))) await firstToken.locator('summary').click();
    const vision = gm.waitForResponse(response => /\/api\/tokens\/[^/]+$/.test(response.url()) && response.request().method() === 'PATCH');
    await firstToken.getByLabel('Vision range (cells)', { exact: true }).fill('6');
    await firstToken.getByLabel('Vision range (cells)', { exact: true }).blur();
    expect((await vision).status()).toBe(200);
    await Promise.all([table(first), table(second)]);
    await Promise.all([canvas(first).waitFor(), canvas(second).waitFor()]);
    const original = await canvas(gm).elementHandle();
    const socketsBefore = liveSockets;

    await expect(layout(gm)).toHaveValue('context');
    await layout(gm).selectOption('immersion');
    await expect(gm.locator('[data-layout="immersion"]')).toBeVisible();
    await expect(button(gm, 'Expand panel')).toBeVisible();
    await capture(gm, 'gm-immersion');
    await layout(gm).selectOption('console');
    await button(gm, 'Expand panel').click();
    await button(gm, 'Live Library').click();
    await expect(gm.getByRole('complementary', { name: 'Live session library' })).toBeVisible();
    await capture(gm, 'gm-console-library');
    await layout(gm).selectOption('context');
    await expect(gm.getByRole('complementary', { name: 'Live session library' })).toBeVisible();
    await button(gm, 'Pin panel').click();
    await expect(gm.locator('[data-layout="context"]')).toHaveAttribute('data-panel-pinned', 'true');
    expect(await gm.evaluate(node => node === document.querySelector('.table-main .table-canvas canvas'), original)).toBe(true);
    expect(liveSockets).toBe(socketsBefore);
    await button(gm, 'Live Library').click();
    await button(gm, 'Fit scene').click();
    const cameraSurface = gm.locator('.table-main .table-canvas').first();
    await expect(cameraSurface).toHaveAttribute('data-camera-mode', 'fit');
    const fittedMap = await canvas(gm).screenshot();
    const cameraMenu = gm.locator('.r21-camera-menu > summary');
    await cameraMenu.click();
    await button(gm, 'Fill with map').click();
    await expect(cameraSurface).toHaveAttribute('data-camera-mode', 'fill');
    await expect.poll(async () => (await canvas(gm).screenshot()).equals(fittedMap)).toBe(false);
    await cameraMenu.click();
    await button(gm, 'Restore scene view').click();
    await expect(cameraSurface).toHaveAttribute('data-camera-mode', 'fit');
    await capture(gm, 'gm-context');
    await button(gm, 'Live Library').click();
    const library = gm.getByRole('complementary', { name: 'Live session library' });
    await library.getByRole('button', { name: 'Create here', exact: true }).click();
    await library.getByRole('combobox', { name: 'New session entry' }).selectOption('sheet');
    await library.getByRole('combobox', { name: 'Existing scene token' }).selectOption({ label: 'Token 1' });
    await library.getByRole('button', { name: 'Attach manual sheet', exact: true }).click();
    await expect(library.getByText(/Manual sheet attached/)).toBeVisible();
    await button(gm, 'Live Library').click();
    await button(gm, 'Start initiative').click();
    await gm.getByText('Edit initiative', { exact: true }).click();
    await gm.getByLabel('Initiative name').fill('Dock signal');
    await gm.getByLabel('Initiative score', { exact: true }).fill('13');
    await gm.getByLabel('Hide from players', { exact: true }).check();
    await button(gm, 'Add participant').click();
    await expect(gm.locator('.initiative-list')).toContainText('Dock signal');
    await expect(first.locator('.initiative-list')).toContainText('Token 1');
    await expect(first.locator('.initiative-list')).not.toContainText('Dock signal');
    const edit = gm.locator('.r2-initiative-edit form').filter({ has: gm.getByLabel('Dock signal', { exact: true }) });
    await edit.getByLabel('Dock signal', { exact: true }).fill('17');
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(gm.locator('.initiative-list')).toContainText('17');
    await button(gm, 'Remove Dock signal').click();
    await expect(gm.locator('.initiative-list')).not.toContainText('Dock signal');

    // Three isolated browser contexts share the loopback IP in the production rehearsal.
    if (productionCadence) await new Promise(resolve => setTimeout(resolve, 61_000));
    await expect(button(gm, 'Day')).toHaveAttribute('aria-pressed', 'true');
    await button(gm, 'Twilight').click();
    await expect(button(gm, 'Twilight')).toHaveAttribute('aria-pressed', 'true');
    await button(gm, 'Night').click();
    await expect(button(gm, 'Night')).toHaveAttribute('aria-pressed', 'true');
    await button(gm, 'Fog of war').click();
    await expect(button(gm, 'Fog of war')).toHaveAttribute('aria-pressed', 'true');
    await button(gm, 'Player view').click();
    const playerView = gm.getByRole('dialog', { name: 'Player view' });
    await playerView.getByLabel('Player').selectOption({ label: 'Teo' });
    await expect(playerView.getByText('This player has no visible token with vision configured.')).toBeVisible();
    await expect(playerView.locator('canvas')).toBeVisible();
    await capture(gm, 'gm-fog-player-preview');
    await gm.keyboard.press('Escape');
    await capture(first, 'player-fog');
    await button(gm, 'Fog of war').click();
    await gm.getByText('Disable fog and reveal the map background to players?', { exact: true }).waitFor();
    await button(gm, 'Confirm').click();
    await expect(button(gm, 'Fog of war')).toHaveAttribute('aria-pressed', 'false');

    for (const page of [first, second]) {
      await expect(layout(page)).toHaveValue('compact');
      await expect(layout(page).getByRole('option', { name: 'B · GM Console' })).toHaveCount(0);
      await expect(button(page, 'Fog of war')).toHaveCount(0);
      await button(page, 'Quick d20 roll').click();
      await expect(page.locator('.roll-row').first()).toBeVisible();
      await layout(page).selectOption('expanded');
      await expect(page.locator('.tabletop-embedded-sheet')).toBeVisible();
      await layout(page).selectOption('compact');
      await expect(page.locator('.r2-hero-card')).toBeVisible();
    }
    await button(first, 'Show dice rolls').click();
    await first.getByRole('checkbox', { name: 'Personal roll', exact: true }).check();
    await button(first, 'Quick d20 roll').click();
    await expect(first.locator('.roll-row').first()).toContainText('Only me');
    await expect(gm.locator('.roll-row').filter({ hasText: 'Only me' })).toHaveCount(0);
    await expect(second.locator('.roll-row').filter({ hasText: 'Only me' })).toHaveCount(0);
    await button(first, 'Collapse panel').click();
    await capture(first, 'player-compact');
    await layout(first).selectOption('expanded');
    await first.getByRole('navigation', { name: 'Panel tabs' }).getByRole('button', { name: 'Hero', exact: true }).click();
    await expect(first.locator('.tabletop-embedded-sheet').getByRole('heading', { name: 'Token 1' })).toBeVisible();
    await capture(first, 'player-expanded');
    await gm.reload();
    await expect(layout(gm)).toHaveValue('context');
    await expect(gm.locator('[data-layout="context"]')).toHaveAttribute('data-panel-pinned', 'true');
    await expect(gm.locator('.scene-tab-wrap.selected')).toContainText('Customs courtyard');
    await expect(button(gm, 'Night')).toHaveAttribute('aria-pressed', 'true');
    await gm.route('**/geometry?history=1', route => route.fulfill({
      status: 429, json: { error: 'RATE_LIMITED' },
    }), { times: 1 });
    await gm.reload();
    await button(gm, 'Refresh scene controls').click();
    await expect(button(gm, 'Night')).toHaveAttribute('aria-pressed', 'true');
    if (process.env.NRI_REBUILD_R2_EVIDENCE === '1') {
      await writeFile(info.outputPath('private-review-session.json'), JSON.stringify({
        path: new URL(gm.url()).hash, gm: await gm.context().storageState(), player: await first.context().storageState(),
      }));
    }
  } finally {
    await Promise.all(sessions.map(session => session.close()));
  }
});
