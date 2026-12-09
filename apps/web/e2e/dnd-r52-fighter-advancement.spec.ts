import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { characterPersistenceResponses } from '@nri/contracts/character-persistence';
import { dndExecutionVersion, dndFighterProgressionVersion, dndFighterSubclassVersion } from '@nri/contracts/dnd';
import { dndAdvancementViewSchema } from '@nri/contracts/dnd-progression';
import { rulesMigrationPreviewSchema, rulesMigrationReceiptSchema } from '@nri/contracts/rules-migration';
import type { InventoryView } from '@nri/contracts/inventory';
import { ruleRunResponseSchema, rulesetBuiltinsSchema } from '@nri/contracts/rule-http';

test.use({ locale: 'en-US', actionTimeout: 12000 });

async function write<T>(request: APIRequestContext, url: string, method: 'POST' | 'PUT', status: number, data?: unknown) {
  const response = await request.fetch(url, { method, headers: { 'Idempotency-Key': crypto.randomUUID() }, data });
  expect(response.status(), url).toBe(status);
  return await response.json() as T;
}

function register(page: Page, displayName: string) {
  return write(page.request, '/api/auth/register', 'POST', 201, {
    displayName, email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(),
  });
}

async function openSheet(page: Page, campaignId: string, name: string) {
  await page.goto(`/#campaigns/${campaignId}/table`);
  await expect(page.locator('.live-status')).toHaveText('Live');
  await page.getByRole('button', { name: 'Character Studio', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Character Studio' });
  const hero = dialog.getByRole('heading', { name, exact: true });
  const entry = dialog.getByRole('button', { name: new RegExp(name) });
  await expect.poll(async () => {
    if (await hero.isVisible()) return true;
    if (await entry.isVisible()) await entry.click({ timeout: 500 }).catch(() => undefined);
    return hero.isVisible();
  }).toBe(true);
  return dialog;
}

async function seedFighter(page: Page, player: Page, edition: '2014' | '2024', packageVersion: string) {
  await register(page, 'Synthetic progression GM');
  await register(player, 'Synthetic progression player');
  const { items } = rulesetBuiltinsSchema.parse(await (await page.request.get('/api/rulesets/builtins')).json());
  const pin = items.find(item => item.pin.packageId === `everdoor.dnd-${edition}` && item.pin.version === packageVersion)!.pin;
  const { campaign } = await write<{ campaign: { id: string } }>(page.request, '/api/campaigns', 'POST', 201,
    { title: `Fighter training ${crypto.randomUUID().slice(-5)}`, rulesPin: pin });
  const campaignPath = `/api/campaigns/${campaign.id}`;
  const { scene } = await write<{ scene: { id: string } }>(page.request, '/api/scenes', 'POST', 201,
    { campaignId: campaign.id, title: 'Training hall' });
  const { invitation } = await write<{ invitation: string }>(page.request, '/api/invitations', 'POST', 201, { campaignId: campaign.id });
  await write(player.request, `/api/invitations/${invitation}/accept`, 'POST', 200);

  const name = 'Rowan Flint';
  const revised = edition === '2024';
  const drafts = '/api/character-creation-drafts';
  const draft = await write<{ id: string; revision: number }>(player.request, drafts, 'POST', 201, {
    name, edition, packageVersion: packageVersion, step: 13,
    profile: { biography: '', portrait: null, columns: 1 },
    choices: {
      classId: 'fighter', originId: 'human', backgroundId: revised ? 'soldier' : 'acolyte',
      method: 'standard-array', strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10,
      classSkills: revised ? ['insight', 'history'] : ['athletics', 'history'], equipment: 'kit',
      ...(revised && { speciesSkill: 'arcana', 'increase-strength': 2, 'increase-constitution': 1 }),
    },
  });
  const { template } = await write<{ template: { id: string; revision: number } }>(
    player.request, `${drafts}/${draft.id}/finish`, 'POST', 201, { expectedRevision: draft.revision },
  );
  const { admission } = await write<{ admission: { id: string; revision: number } }>(
    player.request, campaignPath + '/character-admissions', 'POST', 201,
    { templateId: template.id, expectedTemplateRevision: template.revision },
  );
  const { admission: approved } = await write<{ admission: { characterId: string } }>(
    page.request, campaignPath + '/character-admissions/' + admission.id + '/decision', 'POST', 200,
    { expectedRevision: admission.revision, decision: 'APPROVE' },
  );
  const sheet = campaignPath + '/characters/' + approved.characterId;
  const advancement = sheet + '/advancement';
  const status = async () => dndAdvancementViewSchema.parse(await (await player.request.get(advancement)).json());
  const character = async () => characterPersistenceResponses.character.parse(await (await player.request.get(sheet)).json()).character;
  return { campaign, scene, name, advancement, status, character, pin, revised, template, admission, sheet };
}

for (const edition of ['2014', '2024'] as const) {
  test(`R5.2 advances, plays and corrects a Fighter in D&D ${edition}`, async ({ browser, page, baseURL }, info) => {
    const playerContext = await browser.newContext({ baseURL, locale: 'en-US' });
    try {
      const player = await playerContext.newPage();
      const { campaign, name, advancement, status, character, pin, revised } = await seedFighter(page, player, edition, dndFighterProgressionVersion);
      const before = await character();
      expect(before.pin).toEqual(pin);
      expect(before.values).toMatchObject({ level: 1, 'hit-dice': 1, 'action-surge': 0 });
      const unauthorised = await player.request.post(advancement, { headers: { 'Idempotency-Key': crypto.randomUUID() },
        data: { command: 'advance', expectedRevision: before.revision, method: { type: 'milestone' }, hitPointsMethod: 'fixed' } });
      expect(unauthorised.status()).toBe(403);

      const [gmSheet, playerSheet] = await Promise.all([openSheet(page, campaign.id, name), openSheet(player, campaign.id, name)]);
      const gmPanel = gmSheet.getByRole('region', { name: 'Fighter advancement', exact: true });
      const playerPanel = playerSheet.getByRole('region', { name: 'Fighter advancement', exact: true });
      await gmPanel.locator('summary').first().click();
      await playerPanel.locator('summary').first().click();
      await expect(playerPanel.getByText('Next level 2', { exact: false })).toBeVisible();
      await expect(playerPanel.getByRole('button', { name: 'Advance to level 2' })).toHaveCount(0);

      await gmPanel.getByLabel('Advancement method').selectOption('experience');
      await gmPanel.getByRole('spinbutton', { name: 'Experience points' }).fill('299');
      await gmPanel.getByRole('button', { name: 'Advance to level 2' }).click();
      await expect(gmPanel.getByRole('alert')).toContainText('300 experience points');
      expect((await status()).level).toBe(1);
      if (revised) {
        await gmPanel.getByRole('spinbutton', { name: 'Experience points' }).fill('300');
        await gmPanel.getByLabel('Hit Point gain').selectOption('roll');
      } else {
        await gmPanel.getByLabel('Advancement method').selectOption('milestone');
      }
      const accepted = page.waitForResponse(item => item.url().endsWith(advancement) && item.request().method() === 'POST');
      await gmPanel.getByRole('button', { name: 'Advance to level 2' }).click();
      const response = await accepted;
      expect(response.status()).toBe(200);
      await expect(gmPanel.getByText('Advanced to level 2', { exact: true })).toBeVisible();
      await expect(playerPanel.getByText('Advanced to level 2', { exact: true })).toBeVisible();
      const committed = await status();
      expect(committed.actionSurge).toBe(1);
      expect(committed.history).toHaveLength(1);
      const event = committed.history[0]!.record;
      expect(event.command).toBe('advance');
      if (event.command !== 'advance') throw Error('Expected advance in history');
      if (revised) expect(event.die).toBeGreaterThanOrEqual(1);
      else expect(event.die).toBe(6);
      expect(event.die).toBeLessThanOrEqual(10);
      expect(event.hitPointsMethod).toBe(revised ? 'roll' : 'fixed');
      expect(event.method).toEqual(revised ? { type: 'experience', total: 300 } : { type: 'milestone' });
      const after = await character();
      expect(after.pin).toEqual(pin);
      expect(after.derived['proficiency-bonus']).toBe(2);
      expect(after.derived['hit-points-max']).toBe(before.derived['hit-points-max']! + event.hitPointsAdded);
      expect(after.values).toMatchObject({ level: 2, 'hit-dice': 2, 'action-surge': 1, 'hit-points': after.derived['hit-points-max'] });
      const retry = await page.request.post(advancement, { data: response.request().postDataJSON(),
        headers: { 'Idempotency-Key': (await response.request().headerValue('idempotency-key'))! } });
      expect(retry.status()).toBe(200);
      expect((await status()).history).toHaveLength(1);
      if (process.env.NRI_CLOSURE_VISUAL === '1') await player.screenshot({ path: info.outputPath(`fighter-${edition}-level-two.png`) });

      const actions = playerSheet.getByRole('region', { name: 'Rule actions', exact: true });
      const picker = actions.getByRole('combobox', { name: 'Action', exact: true });
      async function run(id: string) {
        const reply = player.waitForResponse(item => item.url().endsWith('/rule-actions') && item.request().method() === 'POST');
        await actions.getByRole('button', { name: 'Run action', exact: true }).click();
        const result = await reply;
        expect(result.status()).toBe(201);
        const { run } = ruleRunResponseSchema.parse(await result.json());
        expect(run).toMatchObject({ actionId: id, status: 'applied' });
      }
      await playerPanel.getByRole('button', { name: 'Open Action Surge' }).click();
      await expect(picker).toHaveValue('action-surge');
      await run('action-surge');
      await expect(playerPanel.getByRole('button', { name: 'Open Action Surge' })).toBeDisabled();
      await picker.selectOption('short-rest');
      await run('short-rest');
      await expect(playerPanel.getByRole('button', { name: 'Open Action Surge' })).toBeEnabled();

      await player.goto('about:blank');
      const reopened = await openSheet(player, campaign.id, name);
      const reopenedPanel = reopened.getByRole('region', { name: 'Fighter advancement', exact: true });
      await reopenedPanel.locator('summary').first().click();
      await expect(reopenedPanel.getByText('Advanced to level 2', { exact: true })).toBeVisible();
      page.once('dialog', prompt => prompt.accept());
      await gmPanel.getByRole('button', { name: 'Correct by returning to level 1' }).click();
      await expect(reopenedPanel.getByText('Returned to level 1', { exact: true })).toBeVisible();
      const restored = await character();
      expect(restored.values).toMatchObject({ level: 1, 'hit-dice': 1, 'action-surge': 0 });
      expect(restored.derived['hit-points-max']).toBe(before.derived['hit-points-max']);
      expect((await status()).history.map(entry => entry.record.command)).toEqual(['revert', 'advance']);
    } finally { await playerContext.close(); }
  });
}

for (const edition of ['2014', '2024'] as const) {
  test('R5.2 chooses, plays and corrects a D&D ' + edition + ' Champion', async ({ browser, page, baseURL }, info) => {
    const playerContext = await browser.newContext({ baseURL, locale: 'en-US' });
    try {
      const player = await playerContext.newPage();
      const { campaign, name, advancement, status, character, pin } = await seedFighter(page, player, edition, dndFighterSubclassVersion);
      const revised = edition === '2024';
      const [gmSheet, playerSheet] = await Promise.all([openSheet(page, campaign.id, name), openSheet(player, campaign.id, name)]);
      const gmPanel = gmSheet.getByRole('region', { name: 'Fighter advancement', exact: true });
      const playerPanel = playerSheet.getByRole('region', { name: 'Fighter advancement', exact: true });
      await gmPanel.locator('summary').first().click();
      await playerPanel.locator('summary').first().click();
      await gmPanel.getByRole('button', { name: 'Advance to level 2', exact: true }).click();
      await expect(playerPanel.getByText('Advanced to level 2', { exact: true })).toBeVisible();
      const before = await character();
      expect(before.pin).toEqual(pin);
      const advance = { command: 'advance', expectedRevision: before.revision, method: { type: 'milestone' }, hitPointsMethod: 'fixed' };
      await write(page.request, advancement, 'POST', 422, advance);
      await write(player.request, advancement, 'POST', 403, { ...advance, subclass: 'champion' });
      await expect(gmPanel.getByLabel('Fighter subclass')).toHaveValue('');
      await gmPanel.getByLabel('Fighter subclass').selectOption('champion');
      await gmPanel.getByLabel('Advancement method').selectOption('experience');
      const experience = gmPanel.getByRole('spinbutton', { name: 'Experience points' });
      await experience.fill('899');
      await gmPanel.getByRole('button', { name: 'Advance to level 3', exact: true }).click();
      await expect(gmPanel.getByRole('alert')).toContainText('900 experience points');
      expect((await status()).level).toBe(2);

      await experience.fill('900');
      const accepted = page.waitForResponse(item => item.url().endsWith(advancement) && item.request().method() === 'POST');
      await gmPanel.getByRole('button', { name: 'Advance to level 3', exact: true }).click();
      const response = await accepted;
      expect(response.status()).toBe(200);
      await expect(playerPanel.getByRole('heading', { name: 'Champion', exact: true })).toBeVisible();
      await expect(playerPanel.getByText('Advanced to level 3', { exact: true })).toBeVisible();
      await expect(playerPanel.getByText(/Remarkable Athlete gives Advantage/)).toHaveCount(revised ? 1 : 0);
      expect(await status()).toMatchObject({ level: 3, maximumLevel: 3, subclass: 'champion', history: [
        { record: { level: 3, subclass: 'champion', command: 'advance', method: { type: 'experience', total: 900 }, die: 6,
          hitPointsAdded: revised ? 10 : 8 } },
        { record: { command: 'advance' } },
      ] });
      const after = await character();
      expect(after.pin).toEqual(pin);
      expect(after.values).toMatchObject({ level: 3, 'hit-dice': 3, 'fighter-champion': 1, 'action-surge': 1,
        'hit-points': after.derived['hit-points-max'] });
      expect(after.derived).toMatchObject({ 'hit-points-max': revised ? 34 : 28, 'proficiency-bonus': 2 });
      const retry = await page.request.post(advancement, { data: response.request().postDataJSON(),
        headers: { 'Idempotency-Key': (await response.request().headerValue('idempotency-key'))! } });
      expect(retry.status()).toBe(200);
      expect((await status()).history).toHaveLength(2);
      await player.goto('about:blank');
      const reopened = await openSheet(player, campaign.id, name);
      const reopenedPanel = reopened.getByRole('region', { name: 'Fighter advancement', exact: true });
      await reopenedPanel.locator('summary').first().click();
      await expect(reopenedPanel.getByRole('heading', { name: 'Champion', exact: true })).toBeVisible();
      if (process.env.NRI_CLOSURE_VISUAL === '1') {
        await reopenedPanel.locator('summary').first().evaluate(element => element.scrollIntoView({ block: 'start' }));
        await player.screenshot({ path: info.outputPath('champion-' + edition + '.png') });
      }

      const actions = reopened.getByRole('region', { name: 'Rule actions', exact: true });
      async function rollAthletics() {
        const chosen = actions.getByRole('combobox', { name: 'Action', exact: true });
        await chosen.selectOption('athletics-check');
        const reply = player.waitForResponse(item => item.url().endsWith('/rule-actions') && item.request().method() === 'POST');
        await actions.getByRole('button', { name: 'Run action', exact: true }).click();
        const result = await reply;
        expect(result.status()).toBe(201);
        const { run } = ruleRunResponseSchema.parse(await result.json());
        expect(run).toMatchObject({ actionId: 'athletics-check', status: 'calculated' });
        return run.rolls.length;
      }
      expect(await rollAthletics()).toBe(revised ? 2 : 1);

      page.once('dialog', prompt => prompt.accept());
      await gmPanel.getByRole('button', { name: 'Correct by returning to level 2', exact: true }).click();
      await expect(reopenedPanel.getByText('Returned to level 2', { exact: true })).toBeVisible();
      await expect(reopenedPanel.getByRole('heading', { name: 'Champion', exact: true })).toHaveCount(0);
      const corrected = await character();
      expect(corrected.values).toMatchObject({ level: 2, 'fighter-level-three-hit-die': 0, 'hit-dice': 2, 'fighter-champion': 0 });
      expect(corrected.derived['hit-points-max']).toBe(before.derived['hit-points-max']);
      expect((await status()).history.map(entry => entry.record.command)).toEqual(['revert', 'advance', 'advance']);
      expect(await rollAthletics()).toBe(1);
    } finally { await playerContext.close(); }
  });
}

for (const edition of ['2014', '2024'] as const) {
  test(`D&D ${edition} migrates an existing campaign without altering the current game`, async ({ page, browser, baseURL }, info) => {
    const playerContext = await browser.newContext({ baseURL, locale: 'en-US' });
    try {
      const player = await playerContext.newPage();
      const { campaign, scene, name, advancement, status, character, pin, template, admission, sheet } =
        await seedFighter(page, player, edition, dndFighterProgressionVersion);
      const path = '/api/campaigns/' + campaign.id;
      const endpoint = path + '/rules-migration';
      const preview = async () => {
        const response = await page.request.get(endpoint);
        expect(response.status()).toBe(200);
        return rulesMigrationPreviewSchema.parse(await response.json()).plan!;
      };
      await write(page.request, advancement, 'POST', 200, {
        command: 'advance', expectedRevision: (await status()).revision,
        method: { type: 'experience', total: 300 }, hitPointsMethod: 'fixed',
      });
      const { token } = await write<{ token: { id: string; version: number } }>(
        page.request, '/api/tokens', 'POST', 201, { name, sceneId: scene.id, x: 4, y: 4 });
      const placementPath = path + '/tokens/' + token.id + '/character';
      const linked = await page.request.patch(placementPath, { data: {
        expectedTokenVersion: token.version, characterId: (await character()).id,
      }, headers: { 'Idempotency-Key': crypto.randomUUID() } });
      expect(linked.status()).toBe(200);
      const placement = characterPersistenceResponses.tokenCharacter.parse(await linked.json());
      const readInventory = async () => {
        const response = await player.request.get(sheet + '/inventory');
        expect(response.status()).toBe(200);
        return await response.json() as InventoryView;
      };
      const gmSheet = await openSheet(page, campaign.id, name);
      const panel = gmSheet.getByRole('region', { name: 'Fighter advancement', exact: true });
      await panel.locator('summary').first().click();
      const stale = await preview();
      await panel.getByRole('button', { name: 'Open Action Surge' }).click();
      const appliedSurge = page.waitForResponse(item => item.url().endsWith('/rule-actions') && item.request().method() === 'POST');
      await gmSheet.getByRole('button', { name: 'Run action', exact: true }).click();
      expect((await appliedSurge).status()).toBe(201);
      await expect.poll(async () => (await status()).actionSurge).toBe(0);
      const sheetBefore = await character();
      const itemsBefore = await readInventory();
      expect(itemsBefore.items.filter(item => item.equippedSlot).length).toBeGreaterThan(0);
      const statusBefore = await status();
      expect((await player.request.get(endpoint)).status()).toBe(403);
      await write(player.request, endpoint, 'POST', 403, { target: stale.target, fingerprint: stale.fingerprint, confirmed: true });
      const rejected = await write<{ error: string }>(page.request, endpoint, 'POST', 409, {
        target: stale.target, fingerprint: stale.fingerprint, confirmed: true,
      });
      expect(rejected.error).toBe('RULESET_MIGRATION_STALE');
      const pending = await write<{ admission: { id: string; revision: number } }>(
        player.request, path + '/character-admissions', 'POST', 201,
        { templateId: template.id, expectedTemplateRevision: template.revision },
      );
      const blocked = await preview();
      expect(blocked.blockers).toContainEqual({ code: 'PENDING_ADMISSIONS', count: 1 });
      expect((await write<{ error: string }>(page.request, endpoint, 'POST', 409, {
        target: blocked.target, fingerprint: blocked.fingerprint, confirmed: true,
      })).error).toBe('RULESET_MIGRATION_BLOCKED');
      await write(player.request, path + '/character-admissions/' + pending.admission.id + '/decision', 'POST', 200, {
        expectedRevision: pending.admission.revision, decision: 'CANCEL',
      });
      const current = await preview();
      const { items } = rulesetBuiltinsSchema.parse(await (await page.request.get('/api/rulesets/builtins')).json());
      const otherEdition = items.find(item => item.pin.packageId === 'everdoor.dnd-' + (edition === '2014' ? '2024' : '2014') &&
        item.pin.version === dndFighterSubclassVersion)!;
      await write(page.request, endpoint, 'POST', 409, {
        target: otherEdition.pin, fingerprint: current.fingerprint, confirmed: true,
      });
      expect((await character()).pin).toEqual(pin);

      await gmSheet.getByRole('button', { name: 'Applications', exact: true }).click();
      const update = gmSheet.getByRole('region', { name: 'Campaign rules update' });
      await update.getByRole('button', { name: 'Preview rules update' }).click();
      await expect(update.getByText('0.4.0 → 0.5.0', { exact: true })).toBeVisible();
      await expect(update.getByRole('button', { name: 'Apply rules update' })).toBeDisabled();
      await update.getByText('Affected characters', { exact: false }).click();
      await expect(update.getByText(name, { exact: false })).toBeVisible();
      await expect(update.getByRole('checkbox')).toBeInViewport();
      if (process.env.NRI_CLOSURE_VISUAL === '1') await page.screenshot({ path: info.outputPath(`rules-migration-${edition}.png`) });
      await update.getByRole('checkbox').check();
      const committed = page.waitForResponse(r => r.url().endsWith(endpoint) && r.request().method() === 'POST');
      await update.getByRole('button', { name: 'Apply rules update' }).click();
      const response = await committed;
      expect(response.status()).toBe(200);
      const receipt = rulesMigrationReceiptSchema.parse(await response.json());
      const retry = await page.request.post(endpoint, { data: response.request().postDataJSON(),
        headers: { 'Idempotency-Key': (await response.request().headerValue('idempotency-key'))! } });
      expect(retry.status()).toBe(200);
      expect(await retry.json()).toEqual(receipt);

      const after = await character();
      expect(after).toMatchObject({ id: sheetBefore.id, ownerUserId: sheetBefore.ownerUserId, pin: receipt.plan.target,
        values: sheetBefore.values, derived: sheetBefore.derived, revision: sheetBefore.revision + 1 });
      expect((await readInventory()).items).toEqual(itemsBefore.items);
      expect((await readInventory()).effectiveValues).toMatchObject(itemsBefore.effectiveValues);
      expect(characterPersistenceResponses.tokenCharacter.parse(await (await page.request.get(placementPath)).json()))
        .toMatchObject({ tokenVersion: placement.tokenVersion, linked: true, sheet: { character: { id: after.id, pin: after.pin } } });
      expect((await status()).history).toEqual(statusBefore.history);
      const priorTemplate = characterPersistenceResponses.template.parse(await (
        await player.request.get('/api/character-templates/' + template.id)).json());
      expect(priorTemplate.template.pin).toEqual(pin);
      const priorAdmission = characterPersistenceResponses.admission.parse(await (
        await page.request.get(path + '/character-admissions/' + admission.id)).json());
      expect(priorAdmission.admission.pin).toEqual(pin);

      await player.goto('about:blank');
      const reopened = await openSheet(player, campaign.id, name);
      await reopened.getByRole('region', { name: 'Fighter advancement' }).locator('summary').first().click();
      await expect(reopened.getByText('Next level 3', { exact: false })).toBeVisible();
      await write(page.request, advancement, 'POST', 200, {
        command: 'advance', expectedRevision: after.revision,
        method: { type: 'experience', total: 900 }, hitPointsMethod: 'fixed', subclass: 'champion',
      });
      expect(await status()).toMatchObject({ level: 3, subclass: 'champion', actionSurge: 0 });
    } finally { await playerContext.close(); }
  });
}

test('Hearth exposes the edition-specific class reference ahead of package details', async ({ page }, info) => {
  await register(page, 'Synthetic rules reader');
  await page.goto('/#rulesets');
  await page.getByRole('button', { name: 'D&D 2024 · Fighter subclasses', exact: true }).click();
  const book = page.getByRole('dialog', { name: 'D&D 2024 · Fighter subclasses' });
  await book.getByText('Class progression · levels 1–20', { exact: true }).click();
  await book.getByRole('combobox', { name: 'Class', exact: true }).selectOption('warlock');
  await book.getByRole('combobox', { name: 'Class level', exact: true }).selectOption('20');
  await expect(book.getByText('4 × level 5', { exact: true })).toBeVisible();
  await expect(book.getByText('Eldritch Master', { exact: true })).toBeVisible();
  if (process.env.NRI_CLOSURE_VISUAL === '1') await book.screenshot({ path: info.outputPath('dnd-hearth-progression.png') });
  await book.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'D&D 2014 · Fighter subclasses', exact: true }).click();
  const classic = page.getByRole('dialog', { name: 'D&D 2014 · Fighter subclasses' });
  await classic.getByText('Class progression · levels 1–20', { exact: true }).click();
  await classic.getByRole('combobox', { name: 'Class', exact: true }).selectOption('paladin');
  await expect(classic.getByText('Spell slots by level', { exact: true })).toHaveCount(0);
  await classic.getByRole('combobox', { name: 'Class level', exact: true }).selectOption('2');
  await expect(classic.getByText('1 → 2', { exact: true })).toBeVisible();
});

for (const edition of ['2014', '2024'] as const) {
  test('Fighter execution ' + edition + ' preserves a player draft, applies levels through five and corrects an ability', async ({ browser, page, baseURL }, info) => {
    const playerContext = await browser.newContext({ baseURL, locale: 'en-US' });
    try {
      const player = await playerContext.newPage();
      const { campaign, name, advancement, status, character } = await seedFighter(page, player, edition,
        edition === '2014' ? dndFighterProgressionVersion : dndFighterSubclassVersion);
      const endpoint = '/api/campaigns/' + campaign.id + '/rules-migration';
      await page.goto('/#campaigns/' + campaign.id);
      await page.getByText('Campaign rules settings', { exact: true }).click();
      const rules = page.getByRole('region', { name: 'Campaign rules update' });
      await rules.getByRole('button', { name: 'Preview rules update' }).click();
      if (edition === '2014') {
        await rules.getByRole('combobox', { name: 'Target version' }).selectOption(dndExecutionVersion);
        await expect(rules.getByText('Migration path · 0.4.0 → 0.5.0 → 0.6.0', { exact: true })).toBeVisible();
      }
      await expect(rules.getByText('Fighter level 5 and proficiency bonus')).toBeVisible();
      await rules.getByRole('checkbox').check();
      const migration = page.waitForResponse(item => item.url().endsWith(endpoint) && item.request().method() === 'POST');
      await rules.getByRole('button', { name: 'Apply rules update' }).click();
      expect((await migration).status()).toBe(200);
      expect((await character()).pin.version).toBe(dndExecutionVersion);

      const gmSheet = await openSheet(page, campaign.id, name);
      let playerSheet = await openSheet(player, campaign.id, name);
      const gm = gmSheet.getByRole('region', { name: 'Fighter advancement', exact: true });
      let draftPanel = playerSheet.getByRole('region', { name: 'Fighter advancement', exact: true });
      await gm.locator('summary').first().click();
      await draftPanel.locator('summary').first().click();
      await draftPanel.getByLabel('Advancement method').selectOption('experience');
      await draftPanel.getByRole('spinbutton', { name: 'Experience points' }).fill('300');
      const saved = player.waitForResponse(result => result.url().endsWith('/advancement/draft') && result.request().method() === 'PUT');
      await draftPanel.getByRole('button', { name: 'Save draft and preview' }).click();
      expect((await saved).status()).toBe(200);
      await expect(draftPanel.getByText('Saved advancement plan')).toBeVisible();
      await player.goto('about:blank');
      playerSheet = await openSheet(player, campaign.id, name);
      draftPanel = playerSheet.getByRole('region', { name: 'Fighter advancement', exact: true });
      await draftPanel.locator('summary').first().click();
      await expect(draftPanel.getByRole('spinbutton', { name: 'Experience points' })).toHaveValue('300');
      await expect(draftPanel.getByRole('button', { name: 'Advance to level 2' })).toHaveCount(0);
      await write(player.request, advancement, 'POST', 403, {
        command: 'advance', expectedRevision: (await status()).revision,
        method: { type: 'experience', total: 300 }, hitPointsMethod: 'fixed', expectedDraftRevision: 1,
      });

      // The leading GM tab opened before the player’s save. Reopening loads the shared draft.
      await gm.locator('summary').first().click();
      await gm.locator('summary').first().click();
      await expect(gm.getByRole('button', { name: 'Advance to level 2' })).toBeEnabled();
      await gm.getByRole('button', { name: 'Advance to level 2' }).click();
      await expect(gm.getByText('Advanced to level 2', { exact: true })).toBeVisible();
      await gm.getByLabel('Advancement method').selectOption('milestone');
      await gm.getByLabel('Fighter subclass').selectOption('champion');
      await gm.getByRole('button', { name: 'Save draft and preview' }).click();
      await gm.getByRole('button', { name: 'Advance to level 3' }).click();
      await expect(gm.getByText('Advanced to level 3', { exact: true })).toBeVisible();
      const before = await character();

      await gm.getByRole('combobox', { name: 'Ability increase', exact: true }).selectOption('constitution');
      await gm.getByRole('button', { name: 'Save draft and preview' }).click();
      await expect(gm.getByRole('button', { name: 'Advance to level 4' })).toBeEnabled();
      if (process.env.NRI_CLOSURE_VISUAL === '1') await gm.screenshot({ path: info.outputPath('execution-level-four-' + edition + '.png') });
      await gm.getByRole('button', { name: 'Advance to level 4' }).click();
      await expect(gm.getByText('Advanced to level 4', { exact: true })).toBeVisible();
      expect((await character()).values.constitution).toBe(Number(before.values.constitution) + 2);

      await gm.getByRole('button', { name: 'Save draft and preview' }).click();
      await expect(gm.getByText('Proficiency bonus +2 → +3')).toBeVisible();
      await gm.getByRole('button', { name: 'Advance to level 5' }).click();
      await expect(gm.getByText('Advanced to level 5', { exact: true })).toBeVisible();
      await expect(gm.getByRole('heading', { name: 'Extra Attack' })).toBeVisible();
      expect((await character()).derived).toMatchObject({
        'proficiency-bonus': 3, 'hit-points-max': edition === '2014' ? 49 : 59,
      });
      expect((await character()).values).toMatchObject({ 'hit-dice': 5, 'second-wind-max': edition === '2014' ? 1 : 3 });
      for (const to of [4, 3]) {
        page.once('dialog', prompt => prompt.accept());
        await gm.getByRole('button', { name: 'Correct by returning to level ' + to }).click();
        await expect(gm.getByText('Returned to level ' + to, { exact: true })).toBeVisible();
      }
      expect((await character()).values.constitution).toBe(before.values.constitution);
      expect((await status()).history).toHaveLength(6);
    } finally { await playerContext.close(); }
  });
}
