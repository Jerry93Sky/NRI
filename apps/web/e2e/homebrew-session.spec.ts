import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { authorTutorial, publishTutorialSuccessor } from './support/homebrewAuthor';

async function capture(page: Page, name: string, info: TestInfo) {
  if (process.env.NRI_RULES_SCREENSHOTS !== '1') return;
  for (const [width, height] of [[1366, 768], [1920, 1080], [2560, 1440]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    const subjects: Record<string, Locator> = {
      '03-fields': page.getByLabel('Field name', { exact: true }),
      '04-resources': page.getByLabel('Maximum', { exact: true }),
      '05-formula': page.getByRole('group', { name: 'Calculated formula', exact: true }),
      '06-actions': page.getByRole('group', { name: 'Check formula', exact: true }),
      '08-layout': page.locator('.rules-layout-row').first(),
      '10-sandbox': page.locator('.rules-result'),
      '11-simulation': page.getByRole('region', { name: 'Simulation results' }),
      'table-action': page.getByRole('button', { name: 'Run action' }),
      'action-journal': page.getByRole('heading', { name: 'Action journal' }),
    };
    const subject = subjects[name];
    if (subject) await subject.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(name + '-' + width + '.png'), animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
}

async function register(page: Page, displayName: string) {
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByLabel('Display name').fill(displayName);
  await page.getByLabel('Email', { exact: true }).fill(crypto.randomUUID() + '@example.test');
  await page.getByLabel('Password', { exact: true }).fill(crypto.randomUUID());
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
}

async function campaignFromPublication(owner: Page, title: string, version: string, info?: TestInfo) {
  await owner.locator('.rules-version-entry').filter({ has: owner.getByText('v' + version, { exact: true }) })
    .getByRole('button', { name: 'Use in campaign', exact: true }).click();
  const create = owner.getByRole('dialog');
  await create.getByLabel('Campaign name').fill(title);
  if (info) await capture(owner, 'campaign-system', info);
  const created = owner.waitForResponse((response) =>
    new URL(response.url()).pathname === '/api/campaigns' && response.request().method() === 'POST');
  await create.getByRole('button', { name: 'Create', exact: true }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  await expect(owner.getByRole('heading', { name: title, exact: true })).toBeVisible();
  return (await response.json()).campaign.id as string;
}

test('Homebrew author publishes rules, plays with a Player and pins two independent editions', async ({ browser, baseURL }, info) => {
  test.setTimeout(420_000);
  const contexts = await Promise.all(['guide', 'player'].map(() => browser.newContext({
    baseURL: baseURL!, locale: 'en-US', reducedMotion: 'reduce', viewport: { width: 1366, height: 768 },
  })));
  const [owner, player] = await Promise.all(contexts.map((context) => context.newPage())) as [Page, Page];
  owner.setDefaultTimeout(20_000);
  player.setDefaultTimeout(20_000);
  const title = 'Harbor trial ' + crypto.randomUUID().slice(0, 6);
  const hero = 'Lamp tender';
  try {
    await owner.goto('/');
    await register(owner, 'Harbor Guide');
    const tutorial = await authorTutorial(owner, undefined, (page, name) => capture(page, name, info));
    const id = await campaignFromPublication(owner, title, tutorial.pin.version, info);
    const path = '/api/campaigns/' + id;
    const invitation = owner.waitForResponse((response) => response.url().endsWith('/api/invitations') && response.status() === 201);
    await owner.getByRole('button', { name: 'Invite players' }).click();
    await player.goto('/?invite=' + encodeURIComponent((await (await invitation).json()).invitation));
    await register(player, 'Harbor Player');
    await expect(player.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await player.getByRole('button', { name: 'Character Studio', exact: true }).click();
    const sheet = player.getByRole('dialog', { name: 'Character Studio' });
    await sheet.getByRole('button', { name: 'Personal templates' }).click();
    await sheet.getByRole('button', { name: 'New template' }).click();
    await sheet.getByLabel('Choose a rules package').selectOption({ value: tutorial.pin.digest });
    await sheet.getByLabel('Character name').fill(hero);
    await sheet.getByRole('button', { name: 'Create template' }).click();
    await sheet.getByRole('button', { name: 'Apply with this template' }).click();
    await expect(sheet.getByText('Application submitted.', { exact: true })).toBeVisible();
    await player.keyboard.press('Escape');
    await owner.getByRole('button', { name: 'Character Studio', exact: true }).click();
    const studio = owner.getByRole('dialog', { name: 'Character Studio' });
    await studio.getByRole('button', { name: 'Applications', exact: true }).click();
    await studio.getByRole('button', { name: new RegExp(hero + ' Pending') }).click();
    await studio.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Open approved character' })).toBeVisible();
    await owner.keyboard.press('Escape');

    const cards = await (await owner.request.get(path + '/characters')).json();
    const actor = cards.items.find((entry: { name: string }) => entry.name === hero);
    expect(actor).toBeTruthy();
    const scene = await owner.request.post('/api/scenes', { data: { campaignId: id, title: 'Tide gate', gridSize: 48 } });
    expect(scene.status()).toBe(201);
    const token = await owner.request.post('/api/tokens', { data: { sceneId: (await scene.json()).scene.id, name: hero, x: 4, y: 5 } });
    expect(token.status()).toBe(201);
    const tokenId = (await token.json()).token.id;
    const assigned = await owner.request.post('/api/tokens/' + tokenId + '/owner', { data: { ownerUserId: actor.ownerUserId } });
    expect(assigned.ok()).toBeTruthy();
    const binding = path + '/tokens/' + tokenId + '/character';
    expect((await owner.request.patch(binding, { headers: { 'idempotency-key': crypto.randomUUID() },
      data: { expectedTokenVersion: (await assigned.json()).token.version, characterId: actor.id } })).ok()).toBeTruthy();
    const before = (await (await player.request.get(binding)).json()).sheet.character.values[tutorial.resourceId];
    await player.getByRole('button', { name: /Open table/ }).click();
    await expect(player.locator('.live-status')).toHaveText('Live');
    await player.getByRole('button',{name:'Fit scene',exact:true}).click();
    const board=(await player.locator('.table-canvas canvas').boundingBox())!;
    const size=(await scene.json()).scene;
    const zoom=Math.max(.1,Math.min(4,Math.min(board.width/size.width,board.height/size.height)*.9));
    const start=Date.now();
    await player.mouse.click(board.x+(board.width-size.width*zoom)/2+4*48*zoom,board.y+(board.height-size.height*zoom)/2+5*48*zoom,{button:'right'});
    const hud=player.getByRole('region',{name:'Token actions'});
    await hud.getByRole('button',{name:'Game actions'}).click();
    const actions=hud.getByRole('region',{name:'Rule actions',exact:true});
    await actions.getByLabel('Action', { exact: true }).selectOption(tutorial.actionId);
    await actions.getByLabel('Apply effects').selectOption('apply');
    await capture(player, 'table-action', info);
    const confirmed = player.waitForResponse((response) => response.url().endsWith('/rule-actions') && response.request().method() === 'POST');
    await actions.getByRole('button', { name: 'Run action' }).click();
    const applied = await confirmed;
    expect(applied.ok()).toBeTruthy();
    const run = (await applied.json()).run;
    expect(run.status).toBe('applied');
    expect(run.pin).toEqual(tutorial.pin);
    await expect(actions.getByText(run.summary, { exact: true })).toBeVisible();
    await expect.poll(async () => (await (await player.request.get(binding)).json()).sheet.character.values[tutorial.resourceId]).toBe(before - 1);
    console.log('Table action from token, ms',Date.now()-start);
    const opened=Date.now();
    await hud.getByRole('button',{name:'Open character sheet',exact:true}).click();
    await expect(sheet.getByRole('heading',{name:'Action journal'})).toBeVisible();
    console.log('Open linked sheet from HUD, ms',Date.now()-opened);
    await sheet.getByRole('heading', { name: 'Action journal' }).scrollIntoViewIfNeeded();
    await capture(player, 'action-journal', info);

    await owner.getByRole('button', { name: 'Character Studio', exact: true }).click();
    await studio.getByRole('button', { name: new RegExp(hero) }).click();
    await expect(studio.getByText(run.summary, { exact: true })).toBeVisible();
    await studio.getByRole('button', { name: 'Verify recorded roll' }).click();
    await expect(studio.getByText('Verified against the published rules')).toBeVisible();
    await contexts[1]!.setOffline(true);
    await expect(player.locator('.live-status')).toHaveText('Reconnecting');
    await contexts[1]!.setOffline(false);
    await expect(player.locator('.live-status')).toHaveText('Live');
    const restored = await player.request.get(path + '/characters/' + actor.id + '/sheet');
    expect((await restored.json()).character.values[tutorial.resourceId]).toBe(before - 1);

    await owner.goto('/#rulesets/' + tutorial.rulesetId);
    const successor = await publishTutorialSuccessor(owner, tutorial);
    expect(successor.digest).not.toBe(tutorial.pin.digest);
    const next = await campaignFromPublication(owner, title + ' second edition', successor.version);
    for (const [campaignId, pin] of [[id, tutorial.pin], [next, successor]] as const) {
      const current = await owner.request.get('/api/campaigns/' + campaignId + '/rules-lock');
      expect((await current.json()).rulesLock.pin).toEqual(pin);
    }
    const original = (await (await player.request.get(binding)).json()).sheet.character;
    expect(original.pin).toEqual(tutorial.pin);
    expect(original.values[tutorial.resourceId]).toBe(before - 1);
  } finally { await Promise.allSettled(contexts.map((context) => context.close())); }
});
