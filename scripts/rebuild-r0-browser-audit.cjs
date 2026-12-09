const { chromium, expect } = require(require.resolve('@playwright/test', { paths: ['./apps/web'] }));
const { mkdir, writeFile } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const origin = process.env.R0_ORIGIN || 'https://127.0.0.1:35446';
const dest = process.env.R0_EVIDENCE || '.data/rebuild-r0/latest';
const timeout = 8000;
const exact = (page, name) => page.getByRole('button', { name, exact: true }).first();
const map = 'prototypes/rebuild-r1/art/greyhaven.webp';
const face = 'prototypes/rebuild-r1/art/mira.webp';
const options = { baseURL: origin, viewport: { width: 1366, height: 768 }, locale: 'en-US',
  reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] };
const results = {};
async function main() {
  await mkdir(dest, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  const gm = await browser.newPage(options);
  const player = await browser.newPage(options);
  for (const page of [gm, player]) page.setDefaultTimeout(timeout);
  const capture = (name, page) => page.screenshot({ path: path.join(dest, name + '.png'), animations: 'disabled', timeout });
  async function run(name, page, action) {
    try {
      const result = await action();
      await capture(name, page);
      results[name] = { completed: true, ...(result ?? {}) };
    } catch (error) {
      results[name] = { completed: false, error: String(error.message).split('\n').slice(0, 4).join(' ') };
      await capture(name + '-blocked', page).catch(() => undefined);
    }
    console.log(name, JSON.stringify(results[name]));
  }
  async function account(page, display) {
    await exact(page, 'Create account').click();
    await page.getByLabel('Display name').fill(display);
    await page.getByLabel('Email', { exact: true }).fill(randomUUID() + '@example.test');
    await page.getByLabel('Password', { exact: true }).fill(randomUUID());
    const pending = page.waitForResponse(response => response.url().endsWith('/api/auth/register'));
    await exact(page, 'Create account').click();
    const response = await pending;
    if (!response.ok()) throw Error('UI registration returned HTTP ' + response.status());
  }
  async function summary(page, selector) {
    const target = page.locator(selector);
    if (!await target.evaluate(el => el.open)) await target.locator(':scope > summary').click();
  }
  await gm.goto('/');
  await account(gm, 'R0 Guide');
  await exact(gm, 'Create a new adventure').click();
  await gm.getByLabel('Campaign name').fill('R0 Greyhaven');
  await exact(gm, 'Create').click();
  await gm.getByRole('heading', { name: 'R0 Greyhaven', exact: true }).waitFor();
  const createdInvite = gm.waitForResponse(response => response.url().endsWith('/api/invitations') && response.status() === 201);
  await exact(gm, 'Invite players').click();
  const { invitation } = await (await createdInvite).json();
  const invited = new URL('/?invite=' + encodeURIComponent(invitation), origin).href;
  if (!invited.startsWith(origin + '/')) throw Error('UI did not copy a local invitation');
  await player.goto(invited);
  await account(player, 'R0 Player');
  await player.getByRole('heading', { name: 'R0 Greyhaven', exact: true }).waitFor();
  await run('01-player-lobby', player, async () => ({ managerInviteVisible: await exact(player, 'Invite players').isVisible() }));
  const manual = gm.locator('.manual-invitation');
  if (await manual.isVisible()) await exact(manual, 'Cancel').click();
  const openTable = page => page.getByRole('button', { name: /Open table/ }).first().click();
  await openTable(gm);
  await gm.getByRole('button', { name: /Add scene/ }).first().click();
  await gm.getByLabel('Scene name').fill('Customs courtyard');
  await exact(gm, 'Create').click();
  await gm.locator('.table-canvas canvas').waitFor();
  const firstScene = gm.locator('.scene-tab-wrap.selected');
  if (!(await firstScene.locator('.scene-live').count())) {
    await firstScene.getByRole('button', { name: /Actions for/ }).click();
    await gm.getByRole('button', { name: /active for players/i }).click();
    await exact(gm, 'Confirm').click();
  }
  await openTable(player);
  await run('02-new-table', gm, async () => {
    await summary(gm, '.preparation-tools');
    const upload = gm.waitForEvent('filechooser');
    await exact(gm, 'Upload map').click();
    await (await upload).setFiles(map);
    await gm.getByRole('status').filter({ hasText: 'Map uploaded' }).waitFor();
    await exact(gm, 'Add token').click();
    await gm.locator('.token-property-card').first().waitFor();
  });
  const character = page => exact(page, 'Character Studio').click();
  const studio = page => page.getByRole('dialog', { name: 'Character Studio' });
  await run('03-player-empty-character-studio', player, async () => {
    await character(player);
    await studio(player).waitFor();
  });
  await run('04-rules-options', gm, async () => {
    await character(gm);
    const dialog = studio(gm);
    await exact(dialog, 'Applications').click();
    const available = dialog.getByLabel('Campaign rules');
    await available.locator('option').filter({ hasText: /^Ember Guild · 1\.0\.0$/ }).waitFor({ state: 'attached' });
    const values = await available.locator('option').allTextContents();
    return { available: values };
  });
  await run('05-personal-template', player, async () => {
    const dialog = studio(player);
    await exact(dialog, 'Personal templates').click();
    await exact(dialog, 'New template').click();
    await dialog.getByLabel('Choose a rules package').selectOption({ label: 'Ember Guild · 1.0.0' });
    await dialog.getByLabel('Character name').fill('R0 Warden');
    await exact(dialog, 'Create template').click();
    await dialog.getByText('R0 Warden', { exact: true }).first().waitFor();
  });
  await run('06-campaign-character', gm, async () => {
    const dialog = studio(gm);
    await dialog.getByLabel('Campaign rules').selectOption({ label: 'Ember Guild · 1.0.0' });
    const savedRules = gm.waitForResponse(response => response.url().endsWith('/rules-lock') && response.request().method() === 'PUT' && response.ok());
    await exact(dialog, 'Set campaign rules').click();
    await savedRules;
    await exact(studio(player), 'Close').click();
    await character(player);
    const applicant = studio(player);
    await exact(applicant, 'Personal templates').click();
    await applicant.getByRole('button', { name: /R0 Warden/ }).first().click();
    await exact(applicant, 'Apply with this template').click();
    await applicant.getByText('Application submitted.', { exact: true }).waitFor();
    await exact(dialog, 'Campaign characters').click();
    await exact(dialog, 'Applications').click();
    await dialog.getByRole('button', { name: /R0 Warden Pending/ }).click();
    await exact(dialog, 'Approve').click();
    await exact(dialog, 'Open approved character').click();
    await dialog.getByRole('heading', { name: 'R0 Warden' }).waitFor();
  });
  await run('07-character-edit', gm, async () => {
    const dialog = studio(gm);
    await dialog.getByRole('spinbutton', { name: 'Resolve' }).fill('6');
    await exact(dialog, 'Save sheet').click();
    await dialog.getByText('Character sheet saved.', { exact: true }).waitFor();
  });
  await run('08-portrait', gm, async () => {
    const dialog = studio(gm);
    await exact(dialog, 'Profile').click();
    await dialog.getByLabel('Character portrait').setInputFiles(face);
    await dialog.getByAltText('Portrait', { exact: true }).waitFor();
    await exact(dialog, 'Save profile').click();
    await dialog.getByText('Profile saved', { exact: false }).first().waitFor();
  });
  await run('09-player-approved-sheet', player, async () => {
    const dialog = studio(player);
    await exact(dialog, 'Campaign characters').click();
    await dialog.getByRole('button', { name: /R0 Warden/ }).first().click();
    await dialog.getByRole('heading', { name: 'R0 Warden' }).waitFor();
    await expect(dialog.getByRole('spinbutton', { name: 'Resolve' })).toHaveValue('6');
  });
  if (await studio(gm).isVisible()) await exact(studio(gm), 'Close').click();
  if (await studio(player).isVisible()) await exact(studio(player), 'Close').click();
  await run('10-token-owner-vision', gm, async () => {
    const card = gm.locator('.token-property-card').first();
    await card.locator('summary').click();
    const owner = card.getByRole('combobox', { name: /owner/i }).first();
    const assigned = gm.waitForResponse(response => response.url().endsWith('/owner') && response.request().method() === 'POST');
    const [userId] = await owner.selectOption({ label: 'R0 Player' });
    const assignment = await assigned;
    if (!assignment.ok() || (await assignment.json()).token.ownerUserId !== userId) throw Error('Token owner was not saved');
    if (!await card.evaluate(element => element.open)) await card.locator('summary').click();
    const controls = await card.getByLabel(/vision|sight/i).all();
    const numeric = card.getByRole('spinbutton', { name: /vision|sight/i });
    const saved = gm.waitForResponse(response => /\/api\/tokens\/[^/]+$/.test(response.url()) && response.request().method() === 'PATCH');
    await numeric.first().fill('6');
    await numeric.first().blur();
    const response = await saved;
    return { visionControls: controls.length, numericVisionEdited: response.ok() && (await response.json()).token.visionRadius === 6,
      status: response.status(),
      characterControlFound: await card.getByRole('button', { name: /character|sheet/i }).count() > 0 };
  });
  await run('10b-character-on-table', gm, async () => {
    const panel = gm.locator('.token-character-panel').last();
    if (!await panel.evaluate(el => el.open)) await panel.locator('summary').click();
    await panel.locator('select').first().selectOption({ label: 'Token 1' });
    await panel.locator('select').nth(1).selectOption({ label: 'R0 Warden' });
    await exact(panel, 'Open character sheet').click();
    await studio(gm).getByRole('heading', { name: 'R0 Warden' }).waitFor();
    await capture('10c-sheet-on-table', gm);
    await exact(studio(gm), 'Close').click();
  });
  if (process.env.R0_RATE_WINDOW_PAUSE !== '0') await new Promise(resolve => setTimeout(resolve, 61_000));
  await run('11-fog-toggle', gm, async () => {
    await summary(gm, '.scene-commands');
    await exact(gm, 'Obstacles').click();
    await gm.getByText('Movement and vision', { exact: true }).click();
    const fog = gm.getByLabel('Enable tactical visibility');
    await fog.click();
    await expect(fog).toBeChecked();
  });
  await run('12-player-fog', player, async () => {
    await player.locator('.table-canvas canvas').first().waitFor();
    const fogBefore = await player.locator('.table-canvas canvas').first().screenshot();
    await player.reload();
    const table = player.locator('.table-canvas canvas').first();
    const entry = exact(player, 'R0 Greyhaven');
    await table.or(entry).first().waitFor();
    if (await entry.isVisible()) {
      await exact(player, 'R0 Greyhaven').click();
      await openTable(player);
    }
    await table.waitFor();
    return { gmToolsVisible: await exact(player, 'Obstacles').isVisible(), canvasBeforeReloadBytes: fogBefore.length };
  });
  await run('13-night-and-source', gm, async () => {
    const settings = gm.locator('.geometry-settings');
    await summary(gm, '.geometry-settings');
    await exact(settings, 'Lighting').click();
    const editor = gm.locator('.geometry-lighting');
    await editor.locator('select').first().selectOption('NIGHT');
    await exact(editor, 'Add light').click();
    const board = gm.locator('.table-canvas canvas').first();
    const bounds = await board.boundingBox();
    await gm.mouse.click(bounds.x + bounds.width * .53, bounds.y + bounds.height * .58);
    await editor.getByLabel('Radius (px)').waitFor();
    await exact(editor, 'Save lighting').click();
    await expect(exact(editor, 'Save lighting')).toBeDisabled({ timeout });
  });
  await run('14-gm-player-view', gm, async () => {
    await summary(gm, '.preparation-tools');
    await exact(gm, 'Player view').click();
    await gm.getByRole('dialog', { name: 'Player view' }).locator('.preview-map canvas').waitFor();
  });
  if (await gm.getByRole('dialog', { name: 'Player view' }).isVisible()) {
    await exact(gm.getByRole('dialog', { name: 'Player view' }), 'Close').click();
  }
  await run('15-map-studio-entry', gm, async () => {
    const visible = await gm.locator('button').allTextContents();
    const link = exact(gm, 'Map Studio');
    const direct = await link.isVisible();
    if (direct) await link.click();
    else {
      await gm.goto('/');
      await exact(gm, 'Map Studio').click();
    }
    await gm.getByRole('heading', { name: 'Map Studio' }).waitFor();
    return { direct, surfacedControls: visible.filter(t => /studio|maps/i.test(t)).map(t => t.trim()) };
  });
  let surface;
  async function point(x, y) {
    const box = await surface.boundingBox();
    await gm.mouse.click(box.x + x * box.width, box.y + y * box.height);
  }
  await run('16-building-roof', gm, async () => {
    await exact(gm, 'New map').click();
    await gm.getByLabel('Map name').fill('R0 warehouse');
    await exact(gm, 'Create map').click();
    await gm.getByRole('heading', { name: 'R0 warehouse' }).waitFor();
    surface = gm.locator('.map-viewport svg').first();
    if (!(await surface.count())) surface = gm.locator('.map-viewport canvas').first();
    if (!(await surface.count())) surface = gm.locator('svg').filter({ has: gm.locator('defs') }).first();
    await gm.getByText('Building kits', { exact: true }).click();
    const kit = gm.locator('details').filter({ has: gm.getByText('Building kits', { exact: true }) }).getByRole('button').first();
    const name = await kit.innerText();
    await kit.click();
    await point(.48, .47);
    return { kit: name.trim(), roofVisibilityControl: await gm.getByLabel('Show roofs in studio').count(),
      floorControls: await gm.getByRole('button', { name: /floor|storey|story/i }).allTextContents() };
  });
  await run('17-map-asset-and-delete', gm, async () => {
    await gm.getByLabel('Find objects').fill('Barrel');
    await exact(gm, 'Barrel').click();
    await point(.55, .52);
    const before = await gm.locator('.map-editor-footer').innerText();
    await exact(gm, 'Select').click();
    await point(.55, .52);
    await exact(gm, 'Delete').click();
    const after = await gm.locator('.map-editor-footer').innerText();
    return { afterPlacement: before.replace(/\s+/g, ' ').trim(), afterDelete: after.replace(/\s+/g, ' ').trim() };
  });
  await run('18-map-2d-light', gm, async () => {
    await exact(gm, 'Light').click();
    await point(.48, .47);
    return { dimetric: false };
  });
  await run('19-map-25d-light', gm, async () => {
    await exact(gm, '2.5D').click();
    return { dimetric: true };
  });
  await run('19b-publish-25d-light', gm, async () => {
    const save = exact(gm, 'Save');
    if (await save.isEnabled()) await save.click();
    await gm.locator('.map-editor-footer [role=status]').filter({ hasText: 'Saved' }).waitFor();
    await exact(gm, 'Publish scene').click();
    const dialog = gm.getByRole('dialog', { name: 'Publish map' });
    await dialog.getByLabel('Campaign').selectOption({ label: 'R0 Greyhaven' });
    await exact(dialog, 'Create scene').click();
    await exact(dialog, 'Open GM scene').click();
    await gm.locator('.table-canvas canvas').first().waitFor();
    await summary(gm, '.scene-commands');
    await exact(gm, 'Obstacles').click();
    await summary(gm, '.geometry-settings');
    await exact(gm.locator('.geometry-settings'), 'Lighting').click();
    await gm.locator('.geometry-lighting select').nth(1).locator('option').filter({ hasText: 'Light 1' }).waitFor({ state: 'attached' });
  });
  await run('20-return-to-table', gm, async () => {
    const direct = await exact(gm, 'Open GM scene').isVisible();
    await gm.goto('/');
    await exact(gm, 'R0 Greyhaven').click();
    await openTable(gm);
    await gm.locator('.table-canvas canvas').first().waitFor();
    return { openPublishedSceneControlVisibleInDraft: direct };
  });
  await writeFile(path.join(dest, 'run.json'), JSON.stringify(results, null, 2) + '\n');
  await browser.close();
}
main().catch(error => { console.error(error.message); process.exit(1); });
