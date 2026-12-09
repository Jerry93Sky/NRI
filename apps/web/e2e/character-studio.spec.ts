import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { CharacterPackagePin, CharacterState } from '@nri/contracts/characters';
import type { CharacterView } from '@nri/contracts/character-persistence';
import { ruleRunResponseSchema, rulesetBuiltinsSchema } from '@nri/contracts/rule-http';

const emberPin: CharacterPackagePin = {
  packageId: 'everdoor.ember-guild', version: '1.0.0', formatVersion: 1, semanticsVersion: 1,
  digest: '9cca33646b4c38c9c55d0e3ed505bef4e707fdeca2046af84e866d365e07ffcc',
};
async function write<T>(request: APIRequestContext, url: string, method: 'PATCH' | 'POST' | 'PUT', status: number, data?: unknown) {
  const result = await request.fetch(url, { method, headers: { 'Idempotency-Key': crypto.randomUUID() }, data });
  expect(result.status(), url).toBe(status);
  return await result.json() as T;
}

function register(page: Page, displayName: string) {
  return write<{ user: { id: string } }>(page.request, '/api/auth/register', 'POST', 201, {
    displayName, email: `${crypto.randomUUID()}@example.test`, password: 'character-fixture-password-24',
  });
}

async function createCampaign(manager: Page, player: Page, title: string) {
  const { campaign } = await write<{ campaign: { id: string } }>(manager.request, '/api/campaigns', 'POST', 201, { title, description: '' });
  const path = '/api/campaigns/' + campaign.id;
  await write(manager.request, '/api/scenes', 'POST', 201, { campaignId: campaign.id, title: 'Camp' });
  const { invitation } = await write<{ invitation: string }>(manager.request, '/api/invitations', 'POST', 201, { campaignId: campaign.id });
  await write(player.request, '/api/invitations/' + encodeURIComponent(invitation) + '/accept', 'POST', 200);
  return path;
}

async function createCharacter(manager: Page, player: Page, path: string, pin: CharacterPackagePin, name: string, state: CharacterState) {
  await write(manager.request, path + '/rules-lock', 'PUT', 201, { pin, expectedRevision: null });
  const { template } = await write<{ template: { id: string } }>(
    player.request, '/api/character-templates', 'POST', 201, { pin, name, ...state },
  );
  const { admission } = await write<{ admission: { id: string } }>(
    player.request, path + '/character-admissions', 'POST', 201, { templateId: template.id, expectedTemplateRevision: 1 },
  );
  const approved = await write<{ admission: { characterId: string } }>(
    manager.request, path + '/character-admissions/' + admission.id + '/decision', 'POST', 200,
    { expectedRevision: 1, decision: 'APPROVE' },
  );
  return path + '/characters/' + approved.admission.characterId;
}

async function openStudio(page: Page, title: string) {
  await page.goto('/');
  await page.getByRole('button', { name: new RegExp(title) }).click();
  await expect(page.locator('.live-status')).toHaveText('Live');
  await page.getByRole('button', { name: 'Character Studio', exact: true }).click();
  return page.getByRole('dialog', { name: 'Character Studio' });
}

async function openSheet(page: Page, title: string, character: string) {
  const dialog = await openStudio(page, title);
  await dialog.getByRole('button', { name: new RegExp(character) }).click();
  await expect(dialog.getByRole('heading', { name: character })).toBeVisible();
  return dialog;
}

test('Character Studio edits two pinned sheets using current server permissions', async ({ browser, page }, testInfo) => {
  const playerContext = await browser.newContext({ locale: 'en-US' });
  try {
    const player = await playerContext.newPage();
    const { user } = await register(player, 'Sheet Player');
    await register(page, 'Sheet Guide');
    const suffix = crypto.randomUUID().slice(0, 6);
    const harbor = 'Harbor Guild ' + suffix;
    const survey = 'Tide Survey ' + suffix;
    const harborPath = await createCampaign(page, player, harbor);
    const ember = await createCharacter(page, player, harborPath, emberPin, 'Warden', {
      formId: 'guild-member', values: { calling: 'warden', resolve: 4, wardcraft: 3, embers: 9 },
    });
    const surveyPath = await createCampaign(page, player, survey);
    const warden = await openSheet(player, harbor, 'Warden');
    await expect(warden.getByRole('combobox', { name: 'Calling' })).toHaveCount(0);
    await expect(warden.locator('output').filter({ hasText: /^7$/ })).toBeVisible();
    await warden.getByRole('spinbutton', { name: 'Resolve' }).fill('6');
    await warden.getByRole('button', { name: 'Save sheet' }).click();
    await expect(warden.getByText('Character sheet saved.', { exact: true })).toBeVisible();
    await expect(warden.locator('output').filter({ hasText: /^9$/ })).toBeVisible();

    await warden.getByRole('spinbutton', { name: 'Resolve' }).fill('8');
    await write(page.request, ember, 'PATCH', 200, { expectedRevision: 2, values: { calling: 'scribe', wardcraft: 4 } });
    await warden.getByRole('button', { name: 'Save sheet' }).click();
    await expect(warden.getByRole('alert')).toContainText('A newer revision was saved.');
    await expect(warden.getByRole('spinbutton', { name: 'Resolve' })).toHaveValue('6');
    await expect(warden.locator('output').filter({ hasText: /^10$/ })).toBeVisible();
    await expect(warden.locator('output').filter({ hasText: /^Scribe$/ })).toBeVisible();

    const manager = await openSheet(page, harbor, 'Warden');
    await expect(manager.getByRole('combobox', { name: 'Calling' })).toHaveValue('scribe');
    if (process.env.NRI_SAVE_CHARACTER_SCREENSHOTS === '1') await page.screenshot({ path: testInfo.outputPath('ember-guild-sheet.png') });

    const intake = await openStudio(page, survey);
    await intake.getByRole('button', { name: 'Applications', exact: true }).click();
    await intake.getByRole('combobox', { name: 'Campaign rules' }).selectOption({ label: 'Tide Survey · 1.0.0' });
    await intake.getByRole('button', { name: 'Set campaign rules' }).click();
    await expect.poll(async () => (await (await page.request.get(surveyPath + '/rules-lock')).json()).rulesLock?.pin.packageId)
      .toBe('everdoor.tide-survey');
    const applicant = await openStudio(player, survey);
    await applicant.getByRole('button', { name: 'Personal templates' }).click();
    await applicant.getByRole('button', { name: 'New template' }).click();
    await applicant.getByRole('combobox', { name: 'Choose a rules package' }).selectOption({ label: 'Tide Survey · 1.0.0' });
    await applicant.getByRole('textbox', { name: 'Character name' }).fill('Surveyor');
    await applicant.getByRole('button', { name: 'Create template' }).click();
    await applicant.getByRole('button', { name: 'Apply with this template' }).click();
    await expect(applicant.getByText('Application submitted.', { exact: true })).toBeVisible();
    await intake.getByRole('button', { name: 'Campaign characters' }).click();
    await intake.getByRole('button', { name: 'Applications', exact: true }).click();
    await intake.getByRole('button', { name: /Surveyor Pending/ }).click();
    await intake.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(intake.getByRole('button', { name: 'Open approved character' })).toBeVisible();
    if (process.env.NRI_SAVE_CHARACTER_SCREENSHOTS === '1') await page.screenshot({ path: testInfo.outputPath('tide-survey-approval.png') });

    const observer = await openSheet(player, survey, 'Surveyor');
    await observer.getByRole('textbox', { name: 'Station' }).fill('Shallow ridge');
    await observer.getByRole('checkbox', { name: 'Anchored' }).uncheck();
    await observer.getByRole('spinbutton', { name: 'Signal' }).fill('-2');
    await observer.getByRole('spinbutton', { name: 'Charge' }).fill('8');
    await observer.getByRole('button', { name: 'Save sheet' }).click();
    await expect(observer.getByText('Character sheet saved.', { exact: true })).toBeVisible();
    await expect(observer.locator('output').filter({ hasText: /^5$/ })).toBeVisible();
    await expect(observer.locator('output').filter({ hasText: /^-2$/ })).toBeVisible();
    if (process.env.NRI_SAVE_CHARACTER_SCREENSHOTS === '1') await player.screenshot({ path: testInfo.outputPath('tide-survey-sheet.png') });
    const reloaded = await openSheet(player, survey, 'Surveyor');
    await expect(reloaded.getByRole('textbox', { name: 'Station' })).toHaveValue('Shallow ridge');
    await expect(reloaded.getByRole('checkbox', { name: 'Anchored' })).not.toBeChecked();
    const { items } = await (await player.request.get(surveyPath + '/characters')).json() as { items: CharacterView[] };
    const tide = surveyPath + '/characters/' + items.find(({ name }) => name === 'Surveyor')!.id;
    const result = await player.request.get(tide);
    expect(result.status()).toBe(200);
    const { character } = await result.json() as { character: CharacterView };
    expect(character.derived).toEqual({ balance: 5, margin: -2 });
    const [active] = await (await page.request.get(surveyPath + '/scenes')).json() as Array<{ id: string }>;
    const names = ['Survey marker', 'Ship marker'];
    const tokenIds: string[] = [];
    for (const [index, name] of names.entries()) {
      const { token } = await write<{ token: { id: string } }>(page.request, '/api/tokens', 'POST', 201,
        { sceneId: active!.id, name, x: 8 + index * 3, y: 8 });
      await write(page.request, '/api/tokens/' + token.id + '/owner', 'POST', 200, { ownerUserId: user.id });
      tokenIds.push(token.id);
    }
    await page.keyboard.press('Escape');
    await player.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Open table' }).click();
    await player.getByRole('button', { name: 'Open table' }).click();
    const tokenPanel = (viewer: Page) => viewer.locator('.token-character-panel');
    const charge = (viewer: Page) => tokenPanel(viewer).locator('.token-character-resource').filter({ hasText: /^Charge/ }).locator('output');
    const expandPanel = async (viewer: Page) => {
      await tokenPanel(viewer).getByText('Character resources', { exact: true }).click();
      await expect(tokenPanel(viewer).getByRole('combobox', { name: 'Token', exact: true })).toBeVisible();
    };
    const pickToken = (viewer: Page, id: string) => tokenPanel(viewer).getByRole('combobox', { name: 'Token', exact: true }).selectOption(id);
    await expandPanel(page);
    for (const tokenId of tokenIds) {
      await pickToken(page, tokenId);
      await tokenPanel(page).getByRole('combobox', { name: 'Campaign character', exact: true }).selectOption({ label: 'Surveyor' });
      await expect(charge(page)).toHaveText('8 / 8');
    }
    await page.getByRole('button', { name: 'Character Studio', exact: true }).click();
    const watching = page.getByRole('dialog', { name: 'Character Studio' });
    await watching.getByRole('button', { name: /Surveyor/ }).click();
    await expect(watching.getByRole('spinbutton', { name: 'Charge' })).toHaveValue('8');

    await expandPanel(player);
    await pickToken(player, tokenIds[0]!);
    await expect(charge(player)).toHaveText('8 / 8');
    await tokenPanel(player).getByRole('button', { name: 'Decrease Charge', exact: true }).click();
    await expect(charge(player)).toHaveText('7 / 8');
    await expect(watching.getByRole('spinbutton', { name: 'Charge' })).toHaveValue('7');
    await pickToken(player, tokenIds[1]!);
    await expect(charge(player)).toHaveText('7 / 8');
    await tokenPanel(player).getByRole('button', { name: 'Open character sheet' }).click();
    await expect(player.getByRole('dialog', { name: 'Character Studio' }).getByRole('heading', { name: 'Surveyor' })).toBeVisible();
    await player.keyboard.press('Escape');
    if (process.env.NRI_SAVE_CHARACTER_SCREENSHOTS === '1') await player.screenshot({ path: testInfo.outputPath('token-character-resource.png') });

    const latest = await openSheet(player, survey, 'Surveyor');
    await expect(latest.getByRole('spinbutton', { name: 'Charge' })).toHaveValue('7');
    const removed = await page.request.delete(surveyPath + '/members/' + user.id);
    expect(removed.status()).toBe(204);
    await expect(latest).not.toBeVisible();
    expect((await player.request.get(tide + '/sheet')).status()).toBe(404);
  } finally {
    await playerContext.close();
  }
});

test('D0 foundation rolls on sheets pinned to either edition', async ({ browser, page }, testInfo) => {
  const playerContext = await browser.newContext({ locale: 'en-US' });
  try {
    const player = await playerContext.newPage();
    await register(page, 'D0 Guide');
    await register(player, 'D0 Player');
    const library = await page.request.get('/api/rulesets/builtins');
    expect(library.status()).toBe(200);
    const editions = rulesetBuiltinsSchema.parse(await library.json()).items;
    for (const edition of ['2014', '2024']) {
      const { pin } = editions.find((item) => item.pin.packageId === 'everdoor.dnd-' + edition)!;
      const title = 'D0 Table ' + edition + ' ' + crypto.randomUUID().slice(0, 6);
      const path = await createCampaign(page, player, title);
      const name = 'D0 Scout ' + edition;
      const character = await createCharacter(page, player, path, pin, name, {
        formId: 'foundation-character', values: { level: 5, dexterity: 16, 'stealth-rank': 2 },
      });
      const sheet = await openSheet(player, title, name);
      const actions = sheet.getByRole('region', { name: 'Rule actions', exact: true });
      await actions.getByRole('combobox', { name: 'Action', exact: true }).selectOption('stealth-check');
      await actions.getByLabel('Advantage', { exact: true }).check();
      const roll = player.waitForResponse((response) =>
        response.url().endsWith(character + '/rule-actions') && response.request().method() === 'POST');
      await actions.getByRole('button', { name: 'Run action' }).click();
      const response = await roll;
      expect(response.status()).toBe(201);
      const { run } = ruleRunResponseSchema.parse(await response.json());
      expect(run).toMatchObject({ pin, d20: { advantage: true, disadvantage: false } });
      expect(run.rolls).toHaveLength(2);
      expect(run.score).toBe(Math.max(...run.rolls.map(({ value }) => value)) + 9);
      await expect(actions.getByText(run.summary, { exact: true })).toBeVisible();
      await actions.getByLabel('Disadvantage', { exact: true }).check();
      await expect(actions.getByRole('status').filter({ hasText: 'Both apply. Roll one D20.' })).toBeVisible();
      const cancellation = player.waitForResponse((response) =>
        response.url().endsWith(character + '/rule-actions') && response.request().method() === 'POST');
      await actions.getByRole('button', { name: 'Run action' }).click();
      const responseWithCancellation = await cancellation;
      expect(responseWithCancellation.status()).toBe(201);
      const cancelled = ruleRunResponseSchema.parse(await responseWithCancellation.json()).run;
      expect(cancelled.rolls).toHaveLength(1);
      expect(cancelled.score).toBe(cancelled.rolls[0]!.value + 9);
      await expect(actions.getByText(cancelled.summary, { exact: true })).toBeVisible();
      if (process.env.NRI_SAVE_CHARACTER_SCREENSHOTS === '1') {
        await player.screenshot({ path: testInfo.outputPath('dnd-foundation-' + edition + '.png') });
      }
    }
  } finally {
    await playerContext.close();
  }
});

test('R5.1 plays an approved level-one character in each edition', async ({ browser, page }, testInfo) => {
  const playerContext = await browser.newContext({ locale: 'en-US' });
  try {
    const player = await playerContext.newPage();
    await register(page, 'Level one Guide');
    await register(player, 'Level one Player');
    const editions = rulesetBuiltinsSchema.parse(await (await page.request.get('/api/rulesets/builtins')).json()).items;
    for (const edition of ['2014', '2024']) {
      const { pin } = editions.find(item => item.pin.packageId === 'everdoor.dnd-' + edition && item.pin.version === '0.2.0')!;
      const revised = edition === '2024';
      const title = 'Level one ' + edition + ' ' + crypto.randomUUID().slice(0, 6);
      const name = revised ? 'Seren the Oathbound' : 'Alder the Wayfarer';
      const path = await createCampaign(page, player, title);
      await write(page.request, path + '/rules-lock', 'PUT', 201, { pin, expectedRevision: null });
      const drafts = '/api/character-creation-drafts';
      const draft = await write<{ id: string; revision: number }>(player.request, drafts, 'POST', 201, {
        name, edition, step: 13,
        profile: { biography: 'A new traveller at the lighthouse.', portrait: null, columns: 1 },
        choices: {
          classId: revised ? 'paladin' : 'fighter', originId: 'human', backgroundId: revised ? 'soldier' : 'acolyte',
          method: 'standard-array', strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10,
          classSkills: revised ? ['medicine', 'persuasion'] : ['athletics', 'history'],
          ...(revised && { speciesSkill: 'arcana', 'increase-strength': 2, 'increase-constitution': 1,
            preparedSpells: ['bless', 'cure-wounds'] }),
        },
      });
      const { template } = await write<{ template: { id: string; revision: number } }>(
        player.request, drafts + '/' + draft.id + '/finish', 'POST', 201, { expectedRevision: draft.revision },
      );
      const { admission } = await write<{ admission: { id: string; revision: number } }>(
        player.request, path + '/character-admissions', 'POST', 201, { templateId: template.id, expectedTemplateRevision: template.revision },
      );
      const approval = await write<{ admission: { characterId: string } }>(
        page.request, path + '/character-admissions/' + admission.id + '/decision', 'POST', 200,
        { expectedRevision: admission.revision, decision: 'APPROVE' },
      );
      const character = path + '/characters/' + approval.admission.characterId;
      const snapshot = async () => (await (await player.request.get(character)).json() as { character: CharacterView }).character;
      const initial = await snapshot();
      expect(initial.values['hit-points']).toBe(revised ? 14 : 12);
      expect(initial.derived['armour-class']).toBe(revised ? 18 : 17);
      const [gmSheet, playerSheet] = await Promise.all([openSheet(page, title, name), openSheet(player, title, name)]);
      const currentTrack = (label: string) => playerSheet.locator('.sheet-identity-tracks > div')
        .filter({ has: player.getByText(label, { exact: true }) }).locator('dd');
      const currentSpellSlots = playerSheet.getByRole('region', { name: 'Spellbook', exact: true })
        .locator('dl > div').filter({ has: player.getByText('Level 1 slots', { exact: true }) }).locator('dd');
      const maxHealth = initial.derived['hit-points-max'];
      const gmActions = gmSheet.getByRole('region', { name: 'Rule actions', exact: true });
      const actions = playerSheet.getByRole('region', { name: 'Rule actions', exact: true });
      const actionPath = character + '/rule-actions';
      const select = (section: typeof actions, id: string) => section.getByRole('combobox', { name: 'Action', exact: true }).selectOption(id);
      async function execute(actor: Page, section: typeof actions, code = 201, confirm = false) {
        const request = actor.waitForResponse(response => response.url().includes(actionPath) && response.request().method() === 'POST');
        await section.getByRole('button', { name: confirm ? 'Confirm effects' : 'Run action', exact: true }).first().click();
        const response = await request;
        expect(response.status()).toBe(code);
        const run = ruleRunResponseSchema.parse(await response.json()).run;
        await expect(section.getByText(run.summary, { exact: true })).toBeVisible();
        return run;
      }

      await select(actions, 'weapon-attack-strength');
      await actions.getByLabel('Target’s Armor Class', { exact: true }).fill('13');
      await actions.getByLabel('Advantage', { exact: true }).check();
      const attack = await execute(player, actions);
      expect(attack.rolls).toHaveLength(2);
      const attackDie = Math.max(...attack.rolls.map(roll => roll.value));
      expect(attack.score).toBe(attackDie + 5);
      expect(attack.outcomeId).toBe(attackDie === 20 ? 'critical' : attackDie === 1 || attack.score < 13 ? 'miss' : 'hit');
      if (process.env.NRI_SAVE_CHARACTER_SCREENSHOTS === '1') {
        await actions.getByText(attack.summary, { exact: true }).scrollIntoViewIfNeeded();
        await player.screenshot({ path: testInfo.outputPath('dnd-level-one-' + edition + '-attack.png') });
      }
      await select(actions, 'weapon-damage-strength');
      const weaponDamage = await execute(player, actions);
      expect(weaponDamage.rolls.map(roll => roll.sides)).toEqual(revised ? [8] : [6, 6]);
      expect(weaponDamage.score).toBe(weaponDamage.rolls.reduce((sum, roll) => sum + roll.value, 3));

      await select(gmActions, 'adjust-health');
      await gmActions.getByLabel('Health adjustment · negative for damage', { exact: true }).fill('-3');
      const proposed = await execute(page, gmActions);
      expect(proposed.status).toBe('pending');
      expect((await snapshot()).values['hit-points']).toBe(initial.values['hit-points']);
      expect((await execute(page, gmActions, 200, true)).status).toBe('applied');
      const injuredHealth = Number(initial.values['hit-points']) - 3;
      expect((await snapshot()).values['hit-points']).toBe(injuredHealth);
      await expect(currentTrack('Health')).toHaveText(`${injuredHealth} / ${maxHealth}`);

      await select(actions, revised ? 'cast-level-one-slot' : 'second-wind');
      if (revised) await actions.getByLabel('Spell', { exact: true }).selectOption('bless');
      const spent = await execute(player, actions);
      expect(spent.status).toBe('applied');
      const resource = revised ? 'spell-slots' : 'second-wind';
      const afterSpend = (await snapshot()).values;
      expect(afterSpend[resource]).toBe(Number(initial.values[resource]) - 1);
      if (revised) await expect(currentSpellSlots).toHaveText(`${afterSpend[resource]} / ${afterSpend['spell-slots-max']}`);
      else await expect(currentTrack('Health')).toHaveText(`${afterSpend['hit-points']} / ${maxHealth}`);
      if (process.env.NRI_SAVE_CHARACTER_SCREENSHOTS === '1') {
        await actions.getByText(spent.summary, { exact: true }).scrollIntoViewIfNeeded();
        await player.screenshot({ path: testInfo.outputPath('dnd-level-one-' + edition + '-resource.png') });
      }
      await select(actions, 'long-rest');
      expect((await execute(player, actions)).status).toBe('applied');
      const restored = await snapshot();
      expect(restored.values[resource]).toBe(initial.values[resource]);
      expect(restored.values['hit-points']).toBe(initial.values['hit-points']);
      if (revised) await expect(currentSpellSlots).toHaveText(`${restored.values[resource]} / ${restored.values['spell-slots-max']}`);
    }
  } finally {
    await playerContext.close();
  }
});
