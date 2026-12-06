import { expect, test, type APIRequestContext } from '@playwright/test';
import { ruleRunResponseSchema, rulesetBuiltinsSchema } from '@nri/contracts/rule-http';
import { characterPersistenceResponses } from '@nri/contracts/character-persistence';
import { waitForMovableToken } from './helpers/tabletop';

test.use({ actionTimeout: 10_000 });

test('a linked player attacks a visible board target without receiving private Armor Class', async ({ browser, page, baseURL }, info) => {
  const context = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 1366, height: 768 } });
  const player = await context.newPage();
  async function write(request: APIRequestContext, method: 'PUT' | 'POST' | 'PATCH', path: string, data: unknown, status: number, key = crypto.randomUUID()) {
    const response = await request.fetch(path, { method, data, headers: { 'Idempotency-Key': key } });
    expect(response.status(), new URL(response.url()).pathname + ' ' + await response.text()).toBe(status);
    return response.json();
  }
  const account = (request: APIRequestContext, displayName: string) => write(request, 'POST', '/api/auth/register', {
    email: `${crypto.randomUUID()}@example.test`, password: crypto.randomUUID(), displayName,
  }, 201);
  try {
    await account(page.request, 'Training Guide');
    const { user } = await account(player.request, 'Training Player');
    const { campaign } = await write(page.request, 'POST', '/api/campaigns', { title: 'Board attack practice' }, 201);
    const path = `/api/campaigns/${campaign.id}`;
    const catalog = rulesetBuiltinsSchema.parse(await (await page.request.get('/api/rulesets/builtins')).json());
    const pin = catalog.items.find(item => item.pin.packageId === 'everdoor.dnd-2014' && item.pin.version === '0.2.0')!.pin;
    await write(page.request, 'PUT', path + '/rules-lock', { expectedRevision: null, pin }, 201);
    const { scene } = await write(page.request, 'POST', '/api/scenes', { title: 'Training hall', campaignId: campaign.id }, 201);
    const { invitation } = await write(page.request, 'POST', '/api/invitations', { campaignId: campaign.id }, 201);
    expect((await player.request.post(`/api/invitations/${invitation}/accept`)).status()).toBe(200);
    const drafts = '/api/character-creation-drafts';
    const draft = await write(player.request, 'POST', drafts, { name: 'Sparring Hero', edition: '2014', packageVersion: '0.2.0', step: 13,
      profile: { biography: '', portrait: null, columns: 1 }, choices: { classId: 'fighter', originId: 'human', backgroundId: 'acolyte',
        method: 'standard-array', strength: 15, dexterity: 13, constitution: 14, intelligence: 8, wisdom: 12, charisma: 10,
        classSkills: ['athletics', 'history'] },
    }, 201);
    const { template } = await write(player.request, 'POST', `${drafts}/${draft.id}/finish`, { expectedRevision: draft.revision }, 201);
    const { admission } = await write(player.request, 'POST', path + '/character-admissions', { templateId: template.id, expectedTemplateRevision: template.revision }, 201);
    const approved = await write(page.request, 'POST', `${path}/character-admissions/${admission.id}/decision`, {
      expectedRevision: admission.revision, decision: 'APPROVE',
    }, 200);
    const actorId = approved.admission.characterId;
    const actorPath = path + '/characters/' + actorId;
    const { character: actor } = characterPersistenceResponses.character.parse(await (await page.request.get(actorPath)).json());
    async function npc(name: string) {
      const { character } = await write(page.request, 'POST', path + '/characters', { formId: actor.formId, values: actor.values, name }, 201);
      return character.id as string;
    }
    async function place(name: string, x: number, characterId: string, ownerUserId?: string, hidden = false) {
      let { token } = await write(page.request, 'POST', '/api/tokens', { name, x, y: 21, sceneId: scene.id, hidden }, 201);
      if (ownerUserId) ({ token } = await write(page.request, 'POST', `/api/tokens/${token.id}/owner`, { ownerUserId }, 200));
      await write(page.request, 'PATCH', `${path}/tokens/${token.id}/character`, { expectedTokenVersion: token.version, characterId }, 200);
      return token.id as string;
    }
    const source = await place('Sparring Hero', 21, actor.id, user.id);
    const visible = await place('Training Guard', 22, await npc('Training Guard'));
    const distant = await place('Far Guard', 26, await npc('Far Guard'));
    const hidden = await place('Hidden Guard', 21, await npc('Hidden Guard'), undefined, true);
    await player.goto(`/#campaigns/${campaign.id}/table`);
    await expect(player.locator('.live-status')).toHaveText('Live');
    await player.getByRole('button', { name: 'Character Studio', exact: true }).click();
    const studio = player.getByRole('dialog', { name: 'Character Studio' });
    await expect(studio.getByRole('heading', { name: 'Sparring Hero', exact: true })).toBeVisible();
    const sheetActions = studio.getByRole('region', { name: 'Rule actions' });
    await sheetActions.getByRole('combobox', { name: 'Action', exact: true }).selectOption('weapon-attack-strength');
    await sheetActions.getByRole('button', { name: 'Add action to favorites' }).click();
    await expect(sheetActions.getByRole('group', { name: 'Favorite actions' })).toBeVisible();
    await player.keyboard.press('Escape');
    await expect(studio).toBeHidden();
    await player.getByRole('button', { name: 'Fit scene', exact: true }).click();
    const canvas = (await player.locator('.table-canvas canvas').first().boundingBox())!;
    const scale = Math.min(canvas.width / scene.width, canvas.height / scene.height) * 0.9;
    const center = 21 * scene.gridSize;
    const screen = { x: canvas.x + (canvas.width - scale * scene.width) / 2 + scale * center,
      y: canvas.y + (canvas.height - scale * scene.height) / 2 + scale * center };
    await waitForMovableToken(player, screen);
    await player.mouse.click(screen.x, screen.y, { button: 'right' });
    const hud = player.getByRole('region', { name: 'Token actions' });
    await hud.getByRole('button', { name: 'Game actions' }).click();
    const actions = hud.getByRole('region', { name: 'Rule actions' });
    await actions.getByRole('group', { name: 'Favorite actions' }).getByRole('button', { name: /attack.*strength/i }).click();
    await expect(actions.getByRole('combobox', { name: 'Action', exact: true })).toHaveValue('weapon-attack-strength');
    await actions.getByRole('button', { name: 'Pick a target on the map', exact: true }).click();
    await expect(player.locator('.token-target-hint')).toContainText('Click the target token');
    await player.mouse.click(screen.x + scale * scene.gridSize, screen.y);
    await expect(actions.getByLabel('Target on the map')).toHaveValue(visible);
    await expect(actions.getByLabel('Target’s Armor Class')).toHaveCount(0);
    await actions.getByLabel('Advantage', { exact: true }).check();
    const endpoint = actorPath + '/rule-actions';
    const sent = player.waitForResponse(response => response.url().endsWith(endpoint) && response.request().method() === 'POST');
    await actions.getByRole('button', { name: 'Run action', exact: true }).click();
    const response = await sent;
    expect(response.status()).toBe(201);
    const { run } = ruleRunResponseSchema.parse(await response.json());
    expect(run.rolls).toHaveLength(2);
    expect(run.summary).not.toMatch(/\bAC\s+\d/);
    await expect(actions.getByText(run.summary, { exact: true })).toBeVisible();
    const original = response.request().postDataJSON();
    expect(original.boardTarget.targetTokenId).toBe(visible);
    const key = await response.request().headerValue('Idempotency-Key');
    expect(key).toBeTruthy();
    const repeated = await player.request.post(endpoint, { data: original, headers: { 'Idempotency-Key': key! } });
    expect(repeated.ok()).toBe(true);
    expect(ruleRunResponseSchema.parse(await repeated.json()).run.id).toBe(run.id);
    expect(await write(player.request, 'POST', endpoint, { ...original, boardTarget: { sceneId: scene.id, sourceTokenId: source, targetTokenId: hidden } }, 404)).toMatchObject({ error: 'NOT_FOUND' });
    expect(await write(player.request, 'POST', endpoint, { ...original, boardTarget: { sceneId: scene.id, sourceTokenId: source, targetTokenId: distant } }, 422)).toMatchObject({ error: 'TARGET_OUT_OF_RANGE' });
    if (process.env.NRI_CLOSURE_VISUAL === '1') await player.screenshot({ path: info.outputPath('board-attack.png'), animations: 'disabled' });
  } finally { await context.close(); }
});
