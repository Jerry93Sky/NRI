import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { characterPersistenceResponses } from '@nri/contracts/character-persistence';
import { dndConcentrationResponseSchema, ruleReplayResponseSchema, ruleRunResponseSchema } from '@nri/contracts/rule-http';
import { waitForMovableToken } from './helpers/tabletop';

const builder = (page: Page) => page.getByRole('region', { name: 'D&D character builder' });
const stage = (page: Page, name: string) => builder(page).getByRole('navigation', { name: 'Character creation steps' })
  .getByRole('button', { name, exact: true }).click();
test.use({ actionTimeout: 12_000 });

async function write<T>(request: APIRequestContext, url: string, method: 'POST' | 'PUT', status: number, data?: unknown) {
  const response = await request.fetch(url, { method, headers: { 'Idempotency-Key': crypto.randomUUID() }, data });
  expect(response.status(), url).toBe(status);
  return await response.json() as T;
}

async function signUpFixture(page: Page, displayName: string) {
  await write(page.request, '/api/auth/register', 'POST', 201, { email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(), displayName });
}

test('expanded builder saves a Dwarf Cleric and GM confirms damage with server resistance', async ({ browser, page, baseURL }, info) => {
  const managerContext = await browser.newContext({ baseURL, locale: 'en-US' });
  try {
    const manager = await managerContext.newPage();
    await signUpFixture(page, 'Synthetic cleric player');
    await signUpFixture(manager, 'Synthetic cleric GM');
    await page.goto('/#characters');
    await page.getByRole('button', { name: 'Create D&D character', exact: true }).click();
    await builder(page).getByRole('button', { name: 'D&D 2024', exact: true }).click();
    const packagePicker = builder(page).getByRole('combobox', { name: 'Campaign rules package', exact: true });
    await expect(packagePicker).toHaveValue('0.3.0');
    await packagePicker.selectOption('0.2.0');
    await stage(page, 'Class');
    const classPicker = builder(page).getByRole('combobox', { name: 'Class', exact: true });
    await expect(classPicker.locator('option')).toHaveCount(5);
    await stage(page, 'Edition');
    await packagePicker.selectOption('0.3.0');
    await stage(page, 'Name');
    await builder(page).getByRole('textbox', { name: 'Character name', exact: true }).fill('Juniper Stonehand');
    await stage(page, 'Class');
    await expect(classPicker.locator('option')).toHaveCount(13);
    await classPicker.selectOption('cleric');
    await stage(page, 'Origin');
    await builder(page).getByRole('combobox', { name: 'Origin', exact: true }).selectOption('dwarf');
    await stage(page, 'Background');
    await builder(page).getByRole('combobox', { name: 'Background', exact: true }).selectOption('soldier');
    await stage(page, 'Ability scores');
    const increases = builder(page).getByRole('combobox', { name: 'Increase', exact: true });
    await increases.nth(0).selectOption('2');
    await increases.nth(2).selectOption('1');
    await stage(page, 'Skills');
    for (const name of ['Medicine', 'History']) await builder(page).getByRole('checkbox', { name, exact: true }).check();
    await stage(page, 'Features');
    await builder(page).getByRole('combobox', { name: 'Class feature', exact: true }).selectOption('thaumaturge');
    await stage(page, 'Spells');
    for (const name of ['Guidance', 'Light', 'Sacred Flame', 'Thaumaturgy']) await builder(page).getByRole('checkbox', { name, exact: true }).check();
    for (const name of ['Bless', 'Cure Wounds', 'Guiding Bolt', 'Shield Of Faith']) await builder(page).getByRole('checkbox', { name, exact: true }).check();
    await stage(page, 'Equipment');
    await builder(page).getByRole('combobox', { name: 'Class kit', exact: true }).selectOption('wealth');
    await stage(page, 'Review');
    await builder(page).getByRole('button', { name: 'Finish character', exact: true }).click();
    await expect(page).toHaveURL(/#characters\/[a-f0-9-]+$/);
    await expect(page.getByRole('heading', { name: 'Juniper Stonehand', exact: true })).toBeVisible();
    const personalId = new URL(page.url()).hash.split('/')[1]!;
    const { template } = characterPersistenceResponses.template.parse(await (await page.request.get(`/api/character-templates/${personalId}`)).json());
    expect(template.pin.version).toBe('0.3.0');
    expect(template.values.gold).toBe(124);
    expect(template.values['hit-points']).toBe(11);

    const { campaign } = await write<{ campaign: { id: string } }>(manager.request, '/api/campaigns', 'POST', 201,
      { title: `Juniper's watch ${crypto.randomUUID().slice(-5)}`, rulesPin: template.pin });
    const campaignPath = `/api/campaigns/${campaign.id}`;
    const { scene } = await write<{ scene: { id: string; width: number; height: number; gridSize: number } }>(manager.request,
      '/api/scenes', 'POST', 201, { campaignId: campaign.id, title: 'Watch shelter' });
    const { invitation } = await write<{ invitation: string }>(manager.request, '/api/invitations', 'POST', 201, { campaignId: campaign.id });
    await write(page.request, `/api/invitations/${invitation}/accept`, 'POST', 200);
    const { admission } = await write<{ admission: { id: string; revision: number } }>(page.request, `${campaignPath}/character-admissions`, 'POST', 201,
      { templateId: personalId, expectedTemplateRevision: template.revision });
    const { admission: approved } = await write<{ admission: { characterId: string } }>(manager.request,
      `${campaignPath}/character-admissions/${admission.id}/decision`, 'POST', 200, { expectedRevision: admission.revision, decision: 'APPROVE' });
    const sheet = `${campaignPath}/characters/${approved.characterId}`;
    const initial = characterPersistenceResponses.character.parse(await (await page.request.get(sheet)).json()).character;
    expect(initial.values['damage-traits']).toBeUndefined();
    expect(initial.derived['armour-class']).toBe(12);

    await manager.goto(`/#campaigns/${campaign.id}/table`);
    await expect(manager.locator('.live-status')).toHaveText('Live');
    await manager.getByRole('button', { name: 'Character Studio', exact: true }).click();
    const dialog = manager.getByRole('dialog', { name: 'Character Studio' });
    await dialog.getByRole('button', { name: /Juniper Stonehand/ }).click();
    const rules = dialog.getByRole('region', { name: 'Rule actions', exact: true });
    await rules.getByRole('combobox', { name: 'Action', exact: true }).selectOption('adjust-health');
    await rules.getByRole('checkbox', { name: 'Apply damage by type', exact: true }).check();
    await rules.getByRole('combobox', { name: 'Damage type 1', exact: true }).selectOption('poison');
    await rules.getByRole('spinbutton', { name: 'Damage before resistance 1', exact: true }).fill('7');
    await rules.getByRole('button', { name: 'Add damage component', exact: true }).click();
    await rules.getByRole('combobox', { name: 'Damage type 2', exact: true }).selectOption('fire');
    await rules.getByRole('spinbutton', { name: 'Damage before resistance 2', exact: true }).fill('2');
    if (process.env.NRI_CLOSURE_VISUAL === '1') await manager.screenshot({ path: info.outputPath('expanded-typed-damage.png') });
    const request = manager.waitForResponse(response => response.url().endsWith(sheet + '/rule-actions') && response.status() === 201);
    await rules.getByRole('button', { name: 'Run action', exact: true }).click();
    const { run } = ruleRunResponseSchema.parse(await (await request).json());
    expect(run).toMatchObject({ status: 'pending', score: -5 });
    await rules.getByRole('button', { name: 'Confirm effects', exact: true }).click();
    await expect.poll(async () => {
      const { character } = characterPersistenceResponses.character.parse(await (await page.request.get(sheet)).json());
      return character.values['hit-points'];
    }).toBe(6);
    const replay = ruleReplayResponseSchema.parse(await (await manager.request.get(`${sheet}/rule-actions/${run.id}/replay`)).json());
    expect(replay.damage).toEqual({ total: 5, breakdown: [{ type: 'poison', original: 7, applied: 3 }, { type: 'fire', original: 2, applied: 2 }] });

    await page.goto('about:blank');
    await page.goto(`/#campaigns/${campaign.id}/table`);
    await expect(page.locator('.live-status')).toHaveText('Live');
    await page.getByRole('button', { name: 'Character Studio', exact: true }).click();
    const playerStudio = page.getByRole('dialog', { name: 'Character Studio', exact: true });
    const hero = playerStudio.getByRole('heading', { name: 'Juniper Stonehand', exact: true });
    const entry = playerStudio.getByRole('button', { name: /Juniper Stonehand/ });
    await expect.poll(async () => {
      if (await hero.isVisible()) return true;
      if (await entry.isVisible()) await entry.click({ timeout: 500 }).catch(() => undefined);
      return hero.isVisible();
    }).toBe(true);
    const playerActions = playerStudio.getByRole('region', { name: 'Rule actions', exact: true });
    const concentration = playerActions.getByRole('region', { name: 'Concentration', exact: true });
    const readConcentration = async () => dndConcentrationResponseSchema.parse(await (await page.request.get(sheet + '/concentration')).json());
    const cast = async (id: string, label: string, wardSelf = false) => {
      await playerActions.getByRole('combobox', { name: 'Action', exact: true }).selectOption('cast-level-one-slot');
      await playerActions.getByRole('combobox', { name: 'Spell', exact: true }).selectOption(id);
      if (wardSelf) await playerActions.getByRole('checkbox', { name: 'Apply +2 AC to this character' }).check();
      await playerActions.getByRole('button', { name: 'Run action', exact: true }).click();
      await expect(concentration.getByText(label, { exact: true })).toBeVisible();
    };
    await cast('bless', 'Bless');
    const activation = (await readConcentration()).active!;
    const smallDamage = async () => {
      const { character } = characterPersistenceResponses.character.parse(await (await manager.request.get(sheet)).json());
      const { run } = ruleRunResponseSchema.parse(await write(manager.request, `${sheet}/rule-actions`, 'POST', 201,
        { actionId: 'adjust-health', expectedRevision: character.revision, mode: 'confirm', damageComponents: [{ type: 'fire', amount: 1 }] }));
      await write(manager.request, `${sheet}/rule-actions/${run.id}/confirm`, 'POST', 200, { expectedRevision: character.revision });
      return run.id;
    };
    const one = await smallDamage();
    const two = await smallDamage();
    await expect(concentration.getByText('Damage source 2 · 1 · DC 10', { exact: true })).toBeVisible();
    expect((await readConcentration()).checks.filter(row => row.status === 'pending').map(row => row.damageRunId)).toEqual([one, two]);
    // Concentration and the character sheet refresh independently. Wait for
    // both confirmed hits (6 -> 4 HP) before submitting the sheet revision.
    await expect(playerStudio.locator('.sheet-health-meter')).toHaveAttribute('value', '4');
    await cast('shield-of-faith', 'Shield Of Faith', true);
    expect((await readConcentration()).active?.activationId).not.toBe(activation.activationId);
    expect((await readConcentration()).active?.armourBonus).toBe(2);
    await expect(concentration.getByText('AC +2', { exact: true })).toBeVisible();
    const characterAfter = async () => characterPersistenceResponses.character.parse(await (await page.request.get(sheet)).json()).character;
    expect((await characterAfter()).derived['armour-class']).toBe(14);
    expect((await characterAfter()).values['armour-bonus']).toBe(initial.values['armour-bonus']);
    expect((await readConcentration()).checks.filter(row => row.status === 'cancelled')).toHaveLength(2);
    await smallDamage();
    await concentration.getByRole('button', { name: 'Roll Constitution save', exact: true }).click();
    await expect.poll(async () => (await readConcentration()).checks.some(row => row.roll !== null)).toBe(true);
    if ((await readConcentration()).active) await concentration.getByRole('button', { name: 'End concentration', exact: true }).click();
    await expect.poll(async () => (await readConcentration()).active).toBeNull();
    expect((await characterAfter()).derived['armour-class']).toBe(12);

    await rules.getByRole('button', { name: 'Award inspiration', exact: true }).click();
    await playerActions.getByRole('combobox', { name: 'Action', exact: true }).selectOption('wisdom-save');
    await playerActions.getByRole('checkbox', { name: 'Advantage', exact: true }).check();
    const rollReply = page.waitForResponse(item => item.url().endsWith(sheet + '/rule-actions') && item.request().method() === 'POST');
    await playerActions.getByRole('button', { name: 'Run action', exact: true }).click();
    const result = ruleRunResponseSchema.parse(await (await rollReply).json()).run;
    const rerollReply = page.waitForResponse(item => item.url().endsWith('/heroic-reroll') && item.request().method() === 'POST');
    await playerActions.getByRole('button', { name: /Reroll die 1/ }).click();
    const rerolled = ruleRunResponseSchema.parse(await (await rerollReply).json()).run;
    expect(rerolled.id).toBe(result.id);
    expect(rerolled.rolls[1]).toEqual(result.rolls[1]);
    expect(rerolled.inspiration).toEqual({ edition: '2024', dieIndex: 0, original: result.rolls[0] });
    await expect(playerActions.getByRole('group', { name: 'Heroic Inspiration', exact: true })).toContainText('Unavailable');
    const checkedReroll = ruleReplayResponseSchema.parse(await (await manager.request.get(`${sheet}/rule-actions/${result.id}/replay`)).json());
    expect(checkedReroll.verified).toBe(true);

    async function setHealth(value: number) {
      const edit = dialog.getByRole('button', { name: 'Edit sheet', exact: true });
      if (await edit.isVisible()) await edit.click();
      // A save prompt on the player's screen can precede the GM's updated
      // sheet. Check the GM's displayed HP before starting a new edit.
      const health = dialog.locator('input[name="hit-points"]');
      await expect(health).toHaveValue(String((await characterAfter()).values['hit-points']));
      await health.fill(String(value));
      const save = dialog.getByRole('button', { name: 'Save sheet', exact: true });
      const response = manager.waitForResponse(item => item.url().endsWith(sheet) && item.request().method() === 'PATCH');
      await save.click();
      expect((await response).status()).toBe(200);
      await expect(save).toBeDisabled();
    }
    async function restAndCast() {
      await playerActions.getByRole('combobox', { name: 'Action', exact: true }).selectOption('long-rest');
      const response = page.waitForResponse(item => item.url().endsWith(sheet + '/rule-actions') && item.request().method() === 'POST');
      await playerActions.getByRole('button', { name: 'Run action', exact: true }).click();
      expect((await response).status()).toBe(201);
      await cast('bless', 'Bless');
    }
    await restAndCast();
    const sheetCheck = await smallDamage();
    await expect(concentration.getByRole('button', { name: 'Roll Constitution save', exact: true })).toBeVisible();
    await setHealth(0);
    await expect(concentration.getByText('No spell maintained', { exact: true })).toBeVisible();
    expect((await readConcentration()).checks.find(check => check.damageRunId === sheetCheck)?.status).toBe('cancelled');
    await setHealth(2);
    await expect(concentration.getByText('No spell maintained', { exact: true })).toBeVisible();
    await cast('bless', 'Bless');
    const tokenCheck = await smallDamage();
    const { token } = await write<{ token: { id: string; version: number } }>(manager.request, '/api/tokens', 'POST', 201,
      { sceneId: scene.id, name: 'Juniper on the map', x: 21, y: 21 });
    const tokenCharacter = `${campaignPath}/tokens/${token.id}/character`;
    const binding = await manager.request.patch(tokenCharacter, { headers: { 'Idempotency-Key': crypto.randomUUID() },
      data: { expectedTokenVersion: token.version, characterId: approved.characterId } });
    expect(binding.status()).toBe(200);
    await manager.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await manager.getByRole('button', { name: 'Fit scene', exact: true }).click();
    const point = await waitForMovableToken(manager, async () => {
      const { x, y, width, height } = (await manager.locator('.table-canvas canvas').first().boundingBox())!;
      const scale = Math.min(width / scene.width, height / scene.height) * 0.9;
      const position = 21 * scene.gridSize;
      return { x: x + (width - scale * scene.width) / 2 + scale * position,
        y: y + (height - scale * scene.height) / 2 + scale * position };
    });
    await manager.mouse.click(point.x, point.y, { button: 'right' });
    const hud = manager.getByRole('region', { name: 'Token actions' });
    const badge = hud.getByText('Concentration · Bless', { exact: true });
    await expect(badge).toBeVisible();
    if (process.env.NRI_CLOSURE_VISUAL === '1') {
      await badge.scrollIntoViewIfNeeded();
      await manager.screenshot({ path: info.outputPath('concentration-before-token-adjustment.png') });
    }
    const adjust = hud.getByRole('button', { name: 'Decrease Hit Points', exact: true });
    const adjustment = manager.waitForResponse(item => item.url().endsWith(tokenCharacter + '/resources/adjust') && item.request().method() === 'POST');
    await adjust.click();
    const updated = characterPersistenceResponses.tokenCharacter.parse(await (await adjustment).json());
    expect(updated.sheet?.character.values['hit-points']).toBe(0);
    await expect(adjust).toBeDisabled();
    await expect(badge).toBeHidden();
    await expect(concentration.getByText('No spell maintained', { exact: true })).toBeVisible();
    expect((await readConcentration()).checks.find(check => check.damageRunId === tokenCheck)?.status).toBe('cancelled');
    if (process.env.NRI_CLOSURE_VISUAL === '1') await manager.screenshot({ path: info.outputPath('concentration-after-token-adjustment.png') });

    await hud.getByRole('button', { name: 'Increase Hit Points', exact: true }).click();
    await expect(adjust).toBeEnabled();
    await expect(badge).toBeHidden();
    await restAndCast();
    const archiveCheck = await smallDamage();
    const setArchived = async (archived: boolean) => {
      const { character } = characterPersistenceResponses.character.parse(await (await manager.request.get(sheet)).json());
      const response = await manager.request.patch(sheet + '/archive', { headers: { 'Idempotency-Key': crypto.randomUUID() },
        data: { expectedRevision: character.revision, archived } });
      expect(response.status()).toBe(200);
    };
    await setArchived(true);
    expect((await manager.request.get(sheet + '/concentration')).status()).toBe(404);
    await setArchived(false);
    const reopened = dndConcentrationResponseSchema.parse(await (await manager.request.get(sheet + '/concentration')).json());
    expect(reopened.active).toBeNull();
    expect(reopened.checks.find(check => check.damageRunId === archiveCheck)?.status).toBe('cancelled');
  } finally { await managerContext.close(); }
});
