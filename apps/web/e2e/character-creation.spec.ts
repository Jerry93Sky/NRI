import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { characterAbilityRollTotals, characterDraftResponses, characterPersistenceResponses } from '@nri/contracts/character-persistence';
import { dndAbilities, dndAbilitySchema } from '@nri/contracts/dnd';
import { ruleRunResponseSchema } from '@nri/contracts/rule-http';
import { sheetProfileSchema } from '@nri/contracts/sheet-profile';

const collection = '/api/character-templates';
const drafts = '/api/character-creation-drafts';
const builder = (page: Page) => page.getByRole('region', { name: 'D&D character builder' });
const stage = async (page: Page, name: string) => {
  await builder(page).getByRole('navigation', { name: 'Character creation steps' }).getByRole('button', { name, exact: true }).click();
};

async function write<T>(request: APIRequestContext, url: string, method: 'POST' | 'PUT' | 'PATCH', status: number, data?: unknown) {
  const response = await request.fetch(url, { method, headers: { 'Idempotency-Key': crypto.randomUUID() }, data });
  expect(response.status(), url).toBe(status);
  return await response.json() as T;
}

async function initialize(page: Page, displayName: string) {
  const credentials = { email: `${crypto.randomUUID()}@example.test`, password: 'r4-browser-fixture-password-24' };
  await write(page.request, '/api/auth/register', 'POST', 201, { displayName, ...credentials });
  return credentials;
}

async function upload(page: Page) {
  const portrait = fileURLToPath(new URL('../../../prototypes/rebuild-r1/art/mira.webp', import.meta.url));
  await builder(page).getByLabel('Character portrait', { exact: true }).setInputFiles(portrait);
  const zoom = builder(page).getByRole('slider', { name: 'Zoom', exact: true });
  for (let step = 0; step < 8; step++) await zoom.press('ArrowRight');
  await builder(page).getByRole('slider', { name: 'Vertical position', exact: true }).press('Home');
  await builder(page).getByRole('button', { name: 'Apply crop', exact: true }).click();
  await builder(page).getByRole('button', { name: 'Use portrait for token', exact: true }).click();
}

for (const edition of ['2014', '2024'] as const) test(`R4 creates a ${edition} character, resumes its private draft and plays the approved sheet`, async ({ page, browser, baseURL }, info) => {
  const freshContext = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 1366, height: 768 } });
  const managerContext = await browser.newContext({ baseURL, locale: 'en-US' });
  const strangerContext = await browser.newContext({ baseURL, locale: 'en-US' });
  try {
    const credentials = await initialize(page, 'R4 author');
    const name = edition === '2014' ? 'R4 Iron Lantern' : 'R4 Lantern Mage';
    await page.goto('/#characters');
    await page.getByRole('button', { name: 'Create D&D character', exact: true }).click();
    await builder(page).getByRole('button', { name: 'D&D ' + edition, exact: true }).click();
    await stage(page, 'Name');
    await builder(page).getByRole('textbox', { name: 'Character name', exact: true }).fill(name);
    await stage(page, 'Portrait');
    await upload(page);
    await builder(page).getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(builder(page).getByRole('status')).toHaveText('Draft saved');
    const owned = characterDraftResponses.list.parse(await (await page.request.get(drafts)).json());
    const draftId = owned.items.find(item => item.name === name)!.id;
    const stranger = await strangerContext.newPage();
    await initialize(stranger, 'Unrelated person');
    expect((await stranger.request.get(`${drafts}/${draftId}`)).status()).toBe(404);

    const player = await freshContext.newPage();
    await write(player.request, '/api/auth/login', 'POST', 200, credentials);
    await player.goto('/#characters');
    await player.getByRole('button', { name: new RegExp(name + '.*Resume creation') }).click();
    await expect(builder(player).getByRole('img', { name: 'Token image', exact: true })).toBeVisible();
    await stage(player, 'Class');
    await builder(player).getByRole('combobox', { name: 'Class', exact: true }).selectOption(edition === '2014' ? 'fighter' : 'wizard');
    await stage(player, 'Origin');
    await builder(player).getByRole('combobox', { name: 'Origin', exact: true }).selectOption(edition === '2014' ? 'human' : 'high-elf');
    await stage(player, 'Background');
    await builder(player).getByRole('combobox', { name: 'Background', exact: true }).selectOption(edition === '2014' ? 'acolyte' : 'soldier');
    if (edition === '2014') {
      await stage(player, 'Ability scores');
      await builder(player).getByRole('combobox', { name: 'Allocation method', exact: true }).selectOption('rolled');
      await builder(player).getByRole('button', { name: 'Roll ability scores', exact: true }).click();
      const visiblePacket = builder(player).getByRole('list', { name: 'Saved ability rolls', exact: true });
      await expect(visiblePacket.getByRole('listitem')).toHaveCount(6);
      const stored = characterDraftResponses.draft.parse(await (await player.request.get(`${drafts}/${draftId}`)).json());
      const packet = stored.abilityRoll!;
      const race = characterDraftResponses.draft.parse(await write(player.request, drafts, 'POST', 201,
        { ...stored.content, name: 'R4 race probe' }));
      const racePath = `${drafts}/${race.id}/ability-roll`;
      const replayKey = crypto.randomUUID();
      const races = await Promise.all([replayKey, crypto.randomUUID(), replayKey].map(key => player.request.post(racePath,
        { headers: { 'Idempotency-Key': key }, data: { expectedRevision: race.revision } })));
      const results = await Promise.all(races.map(async response => {
        expect(response.status()).toBe(200);
        return characterDraftResponses.draft.parse(await response.json());
      }));
      for (const result of results) {
        expect(result.abilityRoll).toEqual(results[0]!.abilityRoll);
        expect(result.revision).toBe(race.revision + 1);
      }
      await write(stranger.request, `${drafts}/${draftId}/ability-roll`, 'POST', 404, { expectedRevision: stored.revision });
      const totals = characterAbilityRollTotals(packet);
      for (const [index, ability] of dndAbilitySchema.options.entries()) {
        await builder(player).getByRole('combobox', { name: dndAbilities[ability], exact: true }).selectOption(String(totals[index]!));
      }
      if (process.env.NRI_R4_EVIDENCE === '1') await player.screenshot({ path: info.outputPath('2014-ability-rolls.png') });
    } else {
      await stage(player, 'Ability scores');
      const increases = builder(player).getByRole('combobox', { name: 'Increase', exact: true });
      await increases.nth(0).selectOption('2');
      await increases.nth(2).selectOption('1');
    }
    await stage(player, 'Skills');
    if (edition === '2024') await builder(player).getByRole('combobox', { name: 'Origin skill' }).selectOption('perception');
    for (const name of edition === '2014' ? ['Athletics', 'Survival'] : ['Arcana', 'Investigation']) {
      await builder(player).getByRole('checkbox', { name, exact: true }).check();
    }
    await stage(player, 'Spells');
    if (edition === '2014') await expect(builder(player)).toContainText('no class spells');
    else {
      for (const name of ['Fire Bolt', 'Mage Hand', 'Light']) await builder(player).getByRole('checkbox', { name, exact: true }).check();
      const spellbook = builder(player).getByRole('group', { name: /Spellbook/ });
      const prepared = builder(player).getByRole('group', { name: /Prepared spells/ });
      const book = ['Magic Missile', 'Burning Hands', 'Shield', 'Mage Armor', 'Feather Fall', 'Detect Magic'];
      for (const name of book) await spellbook.getByRole('checkbox', { name, exact: true }).check();
      for (const name of book.slice(0, 4)) await prepared.getByRole('checkbox', { name, exact: true }).check();
    }
    await stage(player, 'Biography');
    await builder(player).getByRole('textbox', { name: 'Biography', exact: true }).fill('An original recruit for the synthetic review table.');
    await stage(player, 'Review');
    const finish = player.getByRole('button', { name: 'Finish character', exact: true });
    await expect(finish).toBeEnabled();
    if (edition === '2014') {
      await builder(player).getByRole('button', { name: 'Save draft', exact: true }).click();
      await expect(builder(player).getByRole('status')).toHaveText('Draft saved');
      const current = characterDraftResponses.draft.parse(await (await player.request.get(`${drafts}/${draftId}`)).json());
      await write(player.request, `${drafts}/${draftId}`, 'PATCH', 400,
        { expectedRevision: current.revision, content: { ...current.content, abilityRoll: Array(6).fill([6, 6, 6, 6]) } });
      const forged = characterDraftResponses.draft.parse(await write(player.request, `${drafts}/${draftId}`, 'PATCH', 200,
        { expectedRevision: current.revision, content: { ...current.content, choices: { ...current.content.choices,
          'rolled-strength': current.content.choices['rolled-strength'] === 3 ? 4 : 3 } } }));
      expect(forged.abilityRoll).toEqual(current.abilityRoll);
      await write(player.request, `${drafts}/${draftId}/finish`, 'POST', 422, { expectedRevision: forged.revision });
      await write(player.request, `${drafts}/${draftId}`, 'PATCH', 200, { expectedRevision: forged.revision, content: current.content });
      await player.reload();
      await player.getByRole('button', { name: new RegExp(name + '.*Resume creation') }).click();
      await expect(finish).toBeEnabled();
    }
    if (process.env.NRI_R4_EVIDENCE === '1') await player.screenshot({ path: info.outputPath(`${edition}-builder-review.png`) });
    await finish.click();
    await expect(player.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(player).toHaveURL(/#characters\/[a-f0-9-]+$/);
    const personalId = new URL(player.url()).hash.split('/')[1]!;
    const template = characterPersistenceResponses.template.parse(await (await player.request.get(`${collection}/${personalId}`)).json()).template;
    expect(template.pin).toMatchObject({ packageId: `everdoor.dnd-${edition}`, version: '0.3.0' });
    expect(template.values['hit-points']).toBeGreaterThan(0);
    if (edition === '2014') expect(JSON.parse(String(template.values['creation-profile'])).abilityMethod).toBe('rolled');
    await write(player.request, collection, 'POST', 422, { name, pin: template.pin, values: template.values, formId: template.formId });
    expect((await player.request.get(`${drafts}/${draftId}`)).status()).toBe(404);
    expect((await stranger.request.get(`${collection}/${personalId}/profile`)).status()).toBe(404);

    const manager = await managerContext.newPage();
    await initialize(manager, 'R4 game master');
    const title = `R4 ${edition} table ${crypto.randomUUID().slice(-5)}`;
    const { campaign } = await write<{ campaign: { id: string } }>(manager.request, '/api/campaigns', 'POST', 201, { title });
    const campaignPath = `/api/campaigns/${campaign.id}`;
    const { scene } = await write<{ scene: { id: string; width: number; height: number; gridSize: number } }>(manager.request,
      '/api/scenes', 'POST', 201, { campaignId: campaign.id, title: 'Lantern keeper courtyard' });
    await write(manager.request, campaignPath + '/rules-lock', 'PUT', 201, { expectedRevision: null, pin: template.pin });
    const { invitation } = await write<{ invitation: string }>(manager.request, '/api/invitations', 'POST', 201, { campaignId: campaign.id });
    await write(player.request, `/api/invitations/${encodeURIComponent(invitation)}/accept`, 'POST', 200);
    const { admission } = await write<{ admission: { id: string } }>(player.request, campaignPath + '/character-admissions', 'POST', 201,
      { templateId: personalId, expectedTemplateRevision: template.revision });
    const { admission: approved } = await write<{ admission: { characterId: string } }>(manager.request,
      `${campaignPath}/character-admissions/${admission.id}/decision`, 'POST', 200, { expectedRevision: 1, decision: 'APPROVE' });
    const profilePath = `${campaignPath}/characters/${approved.characterId}/profile`;
    const profile = sheetProfileSchema.parse(await (await manager.request.get(profilePath)).json());
    expect(profile.portrait).toMatch(/^data:image\/webp/);
    expect(profile.tokenImage).toBe(profile.portrait);
    expect(profile.biography).toContain('synthetic review table');
    expect((await stranger.request.get(profilePath)).status()).toBe(404);

    const table = await freshContext.newPage();
    await table.goto(`/#campaigns/${campaign.id}/table`);
    await expect(table.locator('.live-status')).toHaveText('Live');
    await table.getByRole('button', { name: 'Character Studio', exact: true }).click();
    const dialog = table.getByRole('dialog', { name: 'Character Studio' });
    await dialog.getByRole('button', { name: new RegExp(name) }).click();
    await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible();
    const playSheet = dialog.locator('.dnd-play-sheet');
    await expect(playSheet).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Character name', exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Edit sheet', exact: true }).click();
    const edit = dialog.getByRole('textbox', { name: 'Character name', exact: true });
    await edit.fill(name + ' updated');
    for (const [layout, mode] of [['A · Classic', 'classic'], ['B · RPG panel', 'portrait'], ['C · Hybrid', 'hybrid']] as const) {
      await dialog.getByRole('button', { name: layout, exact: true }).click();
      await expect(edit).toHaveValue(name + ' updated');
      await dialog.getByRole('button', { name: 'Back to play sheet', exact: true }).click();
      await expect(playSheet).toHaveAttribute('data-play-layout', mode);
      await expect(dialog.locator('.sheet-identity img')).toHaveAttribute('src', profile.portrait!);
      await expect(playSheet.getByRole('region', { name: 'Skills', exact: true })).toBeVisible();
      await expect(playSheet.getByRole('region', { name: 'Saving throws', exact: true })).toBeVisible();
      await expect(playSheet.getByRole('combobox', { name: 'Action', exact: true })).toBeVisible();
      if (mode === 'classic') {
        await expect(playSheet).toHaveCSS('background-color', 'rgb(236, 229, 209)');
        await expect(playSheet.locator('.dnd-play-attributes-column .dnd-play-saves')).toBeVisible();
      } else {
        const portrait = (await playSheet.locator('.sheet-identity-portrait').boundingBox())!;
        const actions = (await playSheet.locator('.dnd-play-actions').boundingBox())!;
        expect(portrait.x + portrait.width).toBeLessThan(actions.x);
        if (mode === 'hybrid') {
          const attributes = (await playSheet.locator('.dnd-play-attributes').boundingBox())!;
          expect(attributes.y).toBeLessThan(portrait.y);
          await expect(playSheet.locator('.dnd-play-resources .dnd-play-saves')).toBeVisible();
        }
      }
      await dialog.getByRole('button', { name: 'Edit sheet', exact: true }).click();
    }
    await dialog.getByRole('button', { name: 'Save sheet', exact: true }).click();
    await expect(dialog.getByText('Character sheet saved.', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Back to play sheet', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: name + ' updated', exact: true })).toBeVisible();
    const skill = edition === '2014' ? 'athletics' : 'arcana';
    const actions = dialog.getByRole('region', { name: 'Rule actions', exact: true });
    const quickRequest = () => table.waitForResponse(response => response.url().endsWith(`/characters/${approved.characterId}/rule-actions`) && response.request().method() === 'POST');
    const quick = quickRequest();
    await playSheet.getByRole('button', { name: edition === '2014' ? 'Athletics' : 'Arcana', exact: true }).click();
    const quickResponse = await quick;
    expect(quickResponse.status()).toBe(201);
    const { run: quickRun } = ruleRunResponseSchema.parse(await quickResponse.json());
    expect(quickRun).toMatchObject({ actionId: skill + '-check', status: 'calculated' });
    expect(quickRun.rolls).toHaveLength(1);
    await expect(actions.getByText(quickRun.summary, { exact: true })).toBeVisible();
    await expect(actions.getByRole('combobox', { name: 'Action', exact: true })).toHaveValue(skill + '-check');
    await actions.getByLabel('Advantage', { exact: true }).check();
    const rolled = quickRequest();
    await actions.getByRole('button', { name: 'Run action', exact: true }).first().click();
    const response = await rolled;
    expect(response.status()).toBe(201);
    const { run } = ruleRunResponseSchema.parse(await response.json());
    expect(run.rolls).toHaveLength(2);
    await expect(actions.getByText(run.summary, { exact: true })).toBeVisible();
    const journal = actions.getByText('Action journal', { exact: true });
    await journal.click();
    await expect(actions.getByText(run.summary, { exact: true })).toBeHidden();
    if (edition === '2014') {
      for (const [region, group, attribute, id] of [
        ['group', 'Ability scores and checks', 'Strength', 'strength-check'],
        ['region', 'Saving throws', 'Wisdom', 'wisdom-save'],
      ] as const) {
        const request = quickRequest();
        await playSheet.getByRole(region, { name: group, exact: true }).getByRole('button', { name: attribute, exact: true }).click();
        const result = ruleRunResponseSchema.parse(await (await request).json()).run;
        expect(result).toMatchObject({ actionId: id, status: 'calculated' });
        await expect(actions.getByText(result.summary, { exact: true })).toBeVisible();
      }
    } else await journal.click();
    await expect(playSheet.getByText(/Spellcasting ability \(|Hit Point maximum adjustment|Unarmoured defense method/)).toHaveCount(0);
    if (process.env.NRI_R4_EVIDENCE === '1') {
      for (const layout of ['A · Classic', 'B · RPG panel', 'C · Hybrid']) {
        await dialog.getByRole('button', { name: layout, exact: true }).click();
        await dialog.evaluate(element => { element.scrollTop = 0; });
        await table.screenshot({ path: info.outputPath(`${edition}-${layout[0]}.png`) });
      }
    }
    if (edition === '2024') {
      await dialog.getByRole('button', { name: 'Spells', exact: true }).click();
      await expect(playSheet.locator('.dnd-play-skills')).toBeHidden();
      await expect(actions.getByRole('combobox', { name: 'Spell', exact: true })).toBeVisible();
      await expect(actions.getByRole('combobox', { name: 'Action', exact: true }).locator('option[value="arcana-check"]')).toHaveCount(0);
      if (process.env.NRI_R4_EVIDENCE === '1') await table.screenshot({ path: info.outputPath('2024-SPELLS.png') });
      await dialog.getByRole('button', { name: 'Sheet', exact: true }).click();
      await expect(playSheet.locator('.dnd-play-skills')).toBeVisible();
    }
    const personal = characterPersistenceResponses.template.parse(await (await player.request.get(`${collection}/${personalId}`)).json());
    expect(personal.template.name).toBe(name);
    if (edition === '2014') {
      const { token } = await write<{ token: { id: string; version: number } }>(manager.request, '/api/tokens', 'POST', 201, {
        name: 'Lantern token', sceneId: scene.id, x: scene.width / scene.gridSize / 2, y: scene.height / scene.gridSize / 2,
      });
      await write(manager.request, `${campaignPath}/tokens/${token.id}/character`, 'PATCH', 200, {
        expectedTokenVersion: token.version, characterId: approved.characterId,
      });
      await manager.goto(`/#campaigns/${campaign.id}/table`);
      await expect(manager.locator('.live-status')).toHaveText('Live');
      await manager.getByRole('button', { name: 'Fit scene', exact: true }).click();
      const canvas = manager.locator('.table-canvas canvas').first();
      const area = (await canvas.boundingBox())!;
      await manager.mouse.click(area.x + area.width / 2, area.y + area.height / 2, { button: 'right' });
      const artwork = manager.getByRole('region', { name: 'Token actions' }).getByRole('button', { name: 'Apply token artwork', exact: true });
      manager.once('dialog', dialog => dialog.accept());
      await artwork.click();
      await expect.poll(async () => {
        const result = await (await table.request.get(`/api/scenes/${scene.id}/tokens`)).json() as Array<{ id: string; imageAssetId?: string }>;
        return result.find(item => item.id === token.id)?.imageAssetId;
      }).toBeTruthy();

      await player.getByRole('button', { name: 'Copy character', exact: true }).click();
      await expect(player).not.toHaveURL(new RegExp(personalId + '$'));
      await player.getByRole('button', { name: 'Archive character', exact: true }).click();
      await expect(player.getByRole('button', { name: 'Restore character', exact: true })).toBeVisible();
      await player.getByRole('button', { name: 'Restore character', exact: true }).click();
      await expect(player.getByRole('button', { name: 'Archive character', exact: true })).toBeVisible();
    }
  } finally {
    await Promise.all([freshContext.close(), managerContext.close(), strangerContext.close()]);
  }
});
