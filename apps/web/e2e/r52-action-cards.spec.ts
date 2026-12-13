import { admitFighter } from './helpers/admit-fighter';
import { dragOnBoard } from './helpers/tabletop';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { characterPersistenceResponses } from '@nri/contracts/character-persistence';
import { dndFighterProgressionVersion, dndFighterSubclassVersion } from '@nri/contracts/dnd';
import { dndConcentrationResponseSchema, ruleActionsResponseSchema, ruleRunResponseSchema, rulesetBuiltinsSchema } from '@nri/contracts/rule-http';

test.use({ locale: 'en-US', actionTimeout: 12_000 });

async function write<T>(request: APIRequestContext, path: string, method: 'PUT' | 'POST' | 'PATCH', status: number, data?: unknown) {
  const response = await request.fetch(path, { method, data, headers: { 'Idempotency-Key': crypto.randomUUID() } });
  expect(response.status(), path + ' ' + await response.text()).toBe(status);
  return await response.json() as T;
}

function register(page: Page, displayName: string) {
  return write<{ user: { id: string } }>(page.request, '/api/auth/register', 'POST', 201, {
    displayName, email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(),
  });
}

async function openSheet(page: Page, campaignId: string, name: string) {
  const route = `#campaigns/${campaignId}/table`;
  if (new URL(page.url()).hash === route) await page.reload();
  else await page.goto('/' + route);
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

for (const [edition, packageVersion] of [['2014', dndFighterProgressionVersion], ['2024', dndFighterSubclassVersion]] as const) {
  test(`D&D ${edition} ${packageVersion} cards recover targets, roll damage and persist spell slots`, async ({ page, browser, baseURL }, info) => {
    const gm = page;
    const battle = process.env.NRI_GAMEPLAY_ENCOUNTER === '1' && edition === '2024';
    const ally = battle ? await browser.newPage({ baseURL, locale: 'en-US' }) : null;
    const playerContext = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 1440, height: 900 } });
    try {
      const player = await playerContext.newPage();
      await register(gm, 'Cards GM');
      const { user } = await register(player, 'Cards player');
      const { items } = rulesetBuiltinsSchema.parse(await (await gm.request.get('/api/rulesets/builtins')).json());
      const pin = items.find(item => item.pin.packageId === `everdoor.dnd-${edition}` && item.pin.version === packageVersion)!.pin;
      const { campaign } = await write<{ campaign: { id: string } }>(gm.request, '/api/campaigns', 'POST', 201,
        { title: `Card rehearsal ${crypto.randomUUID().slice(-5)}`, rulesPin: pin });
      const campaignPath = `/api/campaigns/${campaign.id}`;
      const { scene } = await write<{ scene: { id: string; width: number; height: number; gridSize: number } }>(gm.request, '/api/scenes', 'POST', 201,
        { title: 'Moonlit training hall', campaignId: campaign.id, gridSize: 32 });
      const { invitation } = await write<{ invitation: string }>(gm.request, '/api/invitations', 'POST', 201, { campaignId: campaign.id });
      await write(player.request, `/api/invitations/${invitation}/accept`, 'POST', 200);

      const name = 'Juniper Stonehand';
      const revised = edition === '2024';
      const drafts = '/api/character-creation-drafts';
      const { id, revision } = await write<{ id: string; revision: number }>(player.request, drafts, 'POST', 201, {
        name, edition, packageVersion: pin.version, step: 13, profile: { biography: '', portrait: null, columns: 1 },
        choices: {
          classId: 'cleric', originId: 'dwarf', backgroundId: revised ? 'soldier' : 'acolyte',
          method: 'standard-array', strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10,
          classSkills: ['medicine', 'history'], equipment: 'kit',
          cantrips: ['guidance', 'light', 'sacred-flame'],
          preparedSpells: revised ? ['bless', 'cure-wounds', 'guiding-bolt', 'shield-of-faith'] : ['guiding-bolt', 'shield-of-faith'],
          ...(revised && { classFeature: 'protector', 'increase-strength': 2, 'increase-constitution': 1 }),
        },
      });
      const { template } = await write<{ template: { id: string; revision: number } }>(player.request, `${drafts}/${id}/finish`, 'POST', 201, { expectedRevision: revision });
      const { admission } = await write<{ admission: { id: string; revision: number } }>(player.request, campaignPath + '/character-admissions', 'POST', 201,
        { templateId: template.id, expectedTemplateRevision: template.revision });
      const { admission: { characterId } } = await write<{ admission: { characterId: string } }>(gm.request,
        `${campaignPath}/character-admissions/${admission.id}/decision`, 'POST', 200, { expectedRevision: admission.revision, decision: 'APPROVE' });
      const sheet = `${campaignPath}/characters/${characterId}`;
      const actionsPath = sheet + '/rule-actions';
      const readCharacter = async (viewer: Page, path: string) =>
        characterPersistenceResponses.character.parse(await (await viewer.request.get(path)).json()).character;
      const before = await readCharacter(player, sheet);

      async function place(label: string, x: number, linkedId: string, ownerUserId?: string, hidden = false, showName = true) {
        const { token } = await write<{ token: { id: string; version: number } }>(gm.request, '/api/tokens', 'POST', 201, { name: label, x, y: 21, sceneId: scene.id, hidden });
        const tokenPath = `/api/tokens/${token.id}`;
        const current = ownerUserId ? (await write<{ token: typeof token }>(gm.request, tokenPath + '/owner', 'POST', 200, { ownerUserId })).token : token;
        const { token: projected } = await write<{ token: typeof token }>(gm.request, tokenPath, 'PATCH', 200,
          { expectedVersion: current.version, showName });
        await write(gm.request, `${campaignPath}/tokens/${token.id}/character`, 'PATCH', 200, { expectedTokenVersion: projected.version, characterId: linkedId });
        return token.id;
      }
      async function npc(label: string) {
        const { character } = await write<{ character: { id: string } }>(gm.request, campaignPath + '/characters', 'POST', 201,
          { formId: before.formId, values: {}, name: label });
        return character.id;
      }
      const source = await place(name, 21, characterId, user.id);
      const nearCharacter = await npc('Sparring Guard');
      const near = await place('Sparring Guard', 22, nearCharacter);
      const distant = await place('Distant Guard', 52, await npc('Distant Guard'));
      const hidden = await place('Private encounter', 21, await npc('Private encounter'), undefined, true);
      const unnamed = await place('Private token title', 23, await npc('Unknown guard'), undefined, false, false);
      const targetPath = `${campaignPath}/characters/${nearCharacter}`;

      if (!revised) await write(gm.request, campaignPath + '/rule-policy', 'PUT', 200, {
        expectedRevision: 0, automatic: false, difficulty: 0,
      });
      let fighter: Awaited<ReturnType<typeof admitFighter>> | undefined;
      if (ally) {
        const { user: companion } = await register(ally, 'Fighter player');
        await write(ally.request, '/api/invitations/' + invitation + '/accept', 'POST', 200);
        fighter = await admitFighter(gm, ally, campaignPath, edition, packageVersion);
        await place(fighter.name, 18, fighter.characterId, companion.id);
        await gm.goto('/#campaigns/' + campaign.id + '/table');
        await expect(gm.locator('.live-status')).toHaveText('Live');
        const initiative = gm.locator('.initiative-section');
        for (const [i, label] of [name, fighter.name, 'Sparring Guard', 'Distant Guard'].entries()) {
          await initiative.getByLabel(label, { exact: true }).fill(String(20 - i));
        }
        await initiative.getByRole('button', { name: 'Start initiative' }).click();
        await expect(initiative.locator('.initiative-row.active')).toContainText(name);
        await ally.goto('/#campaigns/' + campaign.id + '/table');
        await expect(ally.locator('.live-status')).toHaveText('Live');
        await dragOnBoard(ally, scene, [18, 21], [19, 21]);
        await expect.poll(async () => {
          const tokens = await (await gm.request.get('/api/scenes/' + scene.id + '/tokens')).json() as {name:string; x:number}[];
          return tokens.find(t => t.name === fighter?.name)?.x;
        }).toBe(19);
      }
      const dialog = await openSheet(player, campaign.id, name);
      const rules = dialog.getByRole('region', { name: 'Rule actions', exact: true });
      const weapons = rules.getByRole('region', { name: 'Attack cards', exact: true });
      const spells = rules.getByRole('region', { name: 'Spell cards', exact: true });
      const mace = weapons.getByRole('button', { name: /Mace.*1d6.*5 ft/ });
      const guidingBolt = spells.getByRole('button', { name: /Guiding Bolt.*Level 1 slot.*120 ft/i });
      const ward = spells.getByRole('button', { name: /Shield Of Faith.*Level 1 slot/i });
      for (const layout of ['A · Classic', 'B · RPG panel', 'C · Hybrid']) {
        await dialog.getByRole('button', { name: layout, exact: true }).click();
        await expect(mace).toBeVisible();
        await expect(guidingBolt).toBeVisible();
      }
      const scoped = ruleActionsResponseSchema.parse(await (await player.request.get(actionsPath + '?sceneId=' + scene.id)).json());
      expect(scoped.boardSources).toEqual({ sceneId: scene.id, tokenIds: [source] });

      const target = rules.getByLabel('Target on the map', { exact: true });
      const roll = rules.getByRole('button', { name: 'Roll attack', exact: true });
      await mace.click();
      await expect(roll).toBeDisabled();
      await expect(target).not.toContainText('Private encounter');
      await expect(target).not.toContainText('Private token title');
      await expect(target.locator(`option[value="${unnamed}"]`)).toHaveText(/^Token \d+$/);
      await expect(rules.getByLabel('Target’s Armor Class')).toHaveCount(0);

      const rollResponse = async (status: number) => {
        const reply = player.waitForResponse(item => item.url().endsWith(actionsPath) && item.request().method() === 'POST');
        await roll.click();
        const response = await reply;
        expect(response.status()).toBe(status);
        return response;
      };
      await target.selectOption(distant);
      await rollResponse(422);
      await expect(rules.getByRole('alert')).toContainText('The target is out of range.');
      await target.selectOption(near);
      if (ally) {
        await rules.getByLabel('Disadvantage', { exact: true }).check();
        let missed = false;
        for (let i = 0; i < 20; i++) {
          const attempt = ruleRunResponseSchema.parse(await (await rollResponse(201)).json()).run;
          if (!attempt.hitDamage) {
            await expect(rules.getByText(attempt.summary, { exact: true }).first()).toBeVisible();
            expect(attempt.outcomeId).toMatch(/miss|fail/);
            missed = true;
            break;
          }
        }
        expect(missed).toBe(true);
        await rules.getByLabel('Disadvantage', { exact: true }).uncheck();
      }
      await rules.getByLabel('Advantage', { exact: true }).check();
      let weapon = ruleRunResponseSchema.parse(await (await rollResponse(201)).json()).run;
      for (let attempt = 0; !weapon.hitDamage && attempt < 12; attempt++) {
        weapon = ruleRunResponseSchema.parse(await (await rollResponse(201)).json()).run;
      }
      expect(weapon.hitDamage?.status).toBe('ready');
      expect(weapon.summary).not.toMatch(/\bAC\s+\d/);
      await expect(rules.getByText(weapon.summary, { exact: true }).first()).toBeVisible();
      if (process.env.NRI_CLOSURE_VISUAL === '1') {
        await weapons.scrollIntoViewIfNeeded();
        await player.screenshot({ path: info.outputPath('attack-card.png'), animations: 'disabled' });
      }
      const damagePath = `${actionsPath}/${weapon.id}/hit-damage`;
      const proposal = player.waitForResponse(item => item.url().endsWith(damagePath) && item.request().method() === 'POST');
      await rules.locator('article').filter({ hasText: weapon.summary }).first()
        .getByRole('button', { name: 'Roll and propose damage', exact: true }).click();
      expect(ruleRunResponseSchema.parse(await (await proposal).json()).run.hitDamage?.status).toBe('proposed');

      const beforeDamage = await readCharacter(gm, targetPath);
      const gmSheet = await openSheet(gm, campaign.id, 'Sparring Guard');
      await gmSheet.getByText('Damage from hits', { exact: true }).click();
      const queue = gmSheet.getByRole('group', { name: 'Damage from hits', exact: true });
      await queue.getByRole('spinbutton', { name: 'Damage before resistance 1', exact: true }).fill('2');
      const decision = gm.waitForResponse(item => item.url().endsWith(damagePath + '/decision') && item.request().method() === 'POST');
      await queue.getByRole('button', { name: 'Apply damage to target', exact: true }).click();
      expect((await decision).status()).toBe(200);
      expect((await readCharacter(gm, targetPath)).values['hit-points']).toBe(Number(beforeDamage.values['hit-points']) - 2);

      await dialog.getByRole('button', { name: 'Spells', exact: true }).click();
      await guidingBolt.click();
      await target.selectOption(distant);
      await rollResponse(422);
      await expect(rules.getByRole('alert')).toContainText('The target is out of range.');
      expect((await readCharacter(player, sheet)).values['spell-slots']).toBe(2);
      await target.selectOption(near);
      if (process.env.NRI_CLOSURE_VISUAL === '1') {
        await rules.locator('.tabletop-action-selection').scrollIntoViewIfNeeded();
        await player.screenshot({ path: info.outputPath('spell-card.png'), animations: 'disabled' });
      }
      const bolt = await rollResponse(201);
      const responseRun = ruleRunResponseSchema.parse(await bolt.json()).run;
      expect(responseRun.actionId).toBe('guiding-bolt-attack');
      let run = responseRun;
      if (!revised) {
        expect(run).toMatchObject({ status: 'pending', rolls: [], outcomeId: 'pending' });
        expect((await readCharacter(player, sheet)).values['spell-slots']).toBe(2);
        const confirmed = player.waitForResponse(item => item.url().endsWith(`${actionsPath}/${run.id}/confirm`) && item.status() === 200);
        await rules.getByRole('button', { name: 'Confirm effects', exact: true }).click();
        run = ruleRunResponseSchema.parse(await (await confirmed).json()).run;
      }
      expect(run.status).toBe('applied');
      expect(run.rolls).toHaveLength(1);
      expect(run.summary).not.toMatch(/\bAC\s+\d/);
      if (run.hitDamage?.status === 'ready') {
        const path = `${actionsPath}/${run.id}/hit-damage`;
        const proposed = player.waitForResponse(item => item.url().endsWith(path) && item.request().method() === 'POST');
        await rules.locator('article').filter({ hasText: run.summary }).first()
          .getByRole('button', { name: 'Roll and propose damage', exact: true }).click();
        const damage = ruleRunResponseSchema.parse(await (await proposed).json()).run.hitDamage!;
        expect(damage.rolls).toHaveLength(run.outcomeId === 'critical' ? 8 : 4);
        expect(damage.rolls.every(die => die.sides === 6)).toBe(true);
        expect(damage.components).toEqual([{ type: 'radiant', amount: damage.rolls.reduce((sum, die) => sum + die.value, 0) }]);
      }
      const request = bolt.request().postDataJSON();
      expect(request.boardTarget).toEqual({ sceneId: scene.id, sourceTokenId: source, targetTokenId: near });
      const key = await bolt.request().headerValue('Idempotency-Key');
      expect(key).toBeTruthy();
      const duplicate = await player.request.post(actionsPath, { data: request, headers: { 'Idempotency-Key': key! } });
      expect(ruleRunResponseSchema.parse(await duplicate.json()).run.id).toBe(run.id);
      expect((await readCharacter(player, sheet)).values['spell-slots']).toBe(1);

      const current = await readCharacter(player, sheet);
      const denied = await write(player.request, actionsPath, 'POST', 404, { ...request, expectedRevision: current.revision,
        boardTarget: { sceneId: scene.id, sourceTokenId: source, targetTokenId: hidden } });
      expect(denied).toMatchObject({ error: 'NOT_FOUND' });
      expect((await readCharacter(player, sheet)).values['spell-slots']).toBe(1);

      await ward.click();
      await expect(rules.locator('.tabletop-action-selection')).toContainText('Self');
      await expect(target).toHaveCount(0);
      await rules.getByRole('button', { name: 'Cast spell', exact: true }).click();
      if (!revised) await rules.getByRole('button', { name: 'Confirm effects', exact: true }).click();
      await expect.poll(async () => (await readCharacter(player, sheet)).values['spell-slots']).toBe(0);
      const reopened = await openSheet(player, campaign.id, name);
      const reopenedActions = reopened.getByRole('region', { name: 'Rule actions', exact: true });
      await expect(reopenedActions.getByText('Shield Of Faith', { exact: false }).first()).toBeVisible();
      await expect(reopenedActions.getByRole('region', { name: 'Spell cards' }).getByRole('button', { name: /Guiding Bolt/ }))
        .toHaveCount(0);
      const after = await readCharacter(player, sheet);
      expect(after.derived['armour-class']).toBe(before.derived['armour-class']! + 2);
      const concentration = dndConcentrationResponseSchema.parse(await (await player.request.get(sheet + '/concentration')).json());
      expect(concentration.active?.spellId).toBe('shield-of-faith');
      if (ally && fighter) {
        const hand = await openSheet(gm, campaign.id, fighter.name);
        const actions = (panel: typeof hand) => panel.getByRole('region', { name: 'Rule actions', exact: true });
        const fighterPath = fighter.sheet;
        const resource = async (key: string) => Number((await readCharacter(ally, fighterPath)).values[key]);
        const health = () => resource('hit-points');
        const uses = await resource('second-wind');
        const initial = await health();
        const adjust = actions(hand);
        await adjust.getByRole('combobox', { name: 'Action', exact: true }).selectOption('adjust-health');
        await adjust.getByLabel('Health adjustment · negative for damage', {exact:true}).fill('-4');
        const execute = async (actor: Page, panel: typeof hand) => {
          const answer = actor.waitForResponse(r => r.url().endsWith('/rule-actions') && r.request().method() === 'POST');
          await panel.getByRole('button', { name: 'Run action', exact: true }).click();
          const result = ruleRunResponseSchema.parse(await (await answer).json()).run;
          if (result.status === 'pending') await panel.getByRole('button', { name: 'Confirm effects', exact: true }).first().click();
        };
        await execute(gm, adjust);
        await expect.poll(health).toBe(initial - 4);
        await gm.reload();
        await gm.getByRole('button', { name: /Next turn/ }).click();
        await expect(gm.locator('.initiative-row.active')).toContainText(fighter.name);
        const recovery = actions(await openSheet(ally, campaign.id, fighter.name));
        const picker = recovery.getByRole('combobox', { name: 'Action', exact: true });
        await picker.selectOption('second-wind');
        await execute(ally, recovery);
        await expect.poll(health).toBeGreaterThan(initial - 4);
        await expect.poll(() => resource('second-wind')).toBe(uses - 1);
        await gm.getByRole('button', { name: 'Stop', exact: true }).click();
        await expect(gm.locator('.initiative-row.active')).toHaveCount(0);
        await picker.selectOption('long-rest');
        await execute(ally, recovery);
        await expect.poll(health).toBe(initial);
        await expect.poll(() => resource('second-wind')).toBe(uses);
      }
    } finally { await ally?.close(); await playerContext.close(); }
  });
}
