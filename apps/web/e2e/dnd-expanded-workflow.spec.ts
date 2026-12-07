import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { characterPersistenceResponses } from '@nri/contracts/character-persistence';
import { dndConcentrationResponseSchema, ruleReplayResponseSchema, ruleRunResponseSchema } from '@nri/contracts/rule-http';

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
    await write(manager.request, '/api/scenes', 'POST', 201, { campaignId: campaign.id, title: 'Watch shelter' });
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
    const cast = async (id: string, label: string) => {
      await playerActions.getByRole('combobox', { name: 'Action', exact: true }).selectOption('cast-level-one-slot');
      await playerActions.getByRole('combobox', { name: 'Spell', exact: true }).selectOption(id);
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
    await cast('shield-of-faith', 'Shield Of Faith');
    expect((await readConcentration()).active?.activationId).not.toBe(activation.activationId);
    expect((await readConcentration()).checks.filter(row => row.status === 'cancelled')).toHaveLength(2);
    await smallDamage();
    await concentration.getByRole('button', { name: 'Roll Constitution save', exact: true }).click();
    await expect.poll(async () => (await readConcentration()).checks.some(row => row.roll !== null)).toBe(true);
    if ((await readConcentration()).active) await concentration.getByRole('button', { name: 'End concentration', exact: true }).click();
    await expect.poll(async () => (await readConcentration()).active).toBeNull();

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
  } finally { await managerContext.close(); }
});
