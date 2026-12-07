const { chromium, expect } = require(require.resolve('@playwright/test', { paths: ['./apps/web'] }));
const { mkdir, writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const edition = process.argv[2];
const baseURL = 'http://127.0.0.1:4194';
if (!process.send || !['2014', '2024'].includes(edition)) throw Error('Run using the isolated session supervisor');
const output = resolve(process.argv[3]);
const button = (root, name) => root.getByRole('button', { name, exact: true });
const dialog = page => page.getByRole('dialog', { name: 'Character Studio', exact: true });
const builder = page => page.getByRole('region', { name: 'D&D character builder' });
const canvas = page => page.locator('.table-canvas canvas').first();
const stage = (page, name) => button(builder(page).getByRole('navigation', { name: 'Character creation steps' }), name).click();
const steps = [];

async function pass(number, page, label) {
  steps.push({ number, label });
  console.log(number, label);
  if ([3, 7, 11, 12, 17, 18, 19, 22, 23, 25, 27, 28, 29, 32].includes(number)) {
    await page.screenshot({path: resolve(output, `${number}.png`)});
  }
}
async function account(page, name, url = '/') {
  await page.goto(url);
  await button(page, 'Create account').click();
  await page.getByLabel('Display name', { exact: true }).fill(name);
  await page.getByLabel('Email', { exact: true }).fill(`${crypto.randomUUID()}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill(crypto.randomUUID());
  await button(page, 'Create account').click();
}
async function table(page) {
  await page.getByRole('button', { name: /Open table/ }).click();
  await expect(page.locator('.live-status')).toHaveText('Live');
}
async function studio(page) {
  await button(page, 'Character Studio').click();
  await expect(dialog(page)).toBeVisible();
  return dialog(page);
}
async function openHero(panel, name) {
  const heading = panel.getByRole('heading', {name,exact:true});
  const entry = panel.getByRole('button',{name:new RegExp(name)});
  await expect.poll(async () => {
    if (await heading.isVisible()) return true;
    if (await entry.isVisible()) await entry.click({timeout:400}).catch(() => {});
    return heading.isVisible();
  }, {timeout: 9500}).toBe(true);
}
async function layoutPoint(page, scene, x, y) {
  const bounds = await canvas(page).boundingBox();
  const scale = Math.max(.1, Math.min(4, Math.min(bounds.width / scene.width, bounds.height / scene.height) * .9));
  return {x: bounds.x + bounds.width/2 + (x-scene.width/2)*scale, y: bounds.y + bounds.height/2 + (y-scene.height/2)*scale};
}
async function clickMap(page, scene, x, y, options) {
  const point = await layoutPoint(page, scene, x, y);
  await page.mouse.click(point.x, point.y, options);
}
async function created(page, suffix, method, status) {
  const response = await page.waitForResponse(item => item.url().endsWith(suffix) && item.request().method() === method && (status ? item.status() === status : item.ok()));
  return response.status() === 204 ? null : await response.json();
}

async function main() {
  await mkdir(output, {recursive:true});
  const browser = await chromium.launch();
  const contexts = await Promise.all(['guide', 'first', 'second'].map(part => browser.newContext({baseURL, locale:'en-US', viewport:{width:1366,height:768}, permissions:['clipboard-read','clipboard-write'], recordVideo: {dir: resolve(output, part), size:{width:1092,height:614}}})));
  const [gm, first, second] = await Promise.all(contexts.map(context => context.newPage()));
  for (const page of [gm, first, second]) page.setDefaultTimeout(7500);
  const playerNames = ['Edda', 'Rian'];
  const heroes = ['Edda the Lantern', 'Rian the Scout'];
  const players = [first, second];
  const title = `Lantern vault ${edition} ${crypto.randomUUID().slice(-5)}`;
  try {
    await account(gm, 'Guide of the vault');
    await button(gm, 'Create a new adventure').click();
    await gm.getByLabel('Campaign name').fill(title);
    await gm.getByText('Genre and door appearance', {exact:true}).click();
    await gm.getByLabel('Genre', {exact:true}).selectOption('science-fiction');
    await button(gm, 'Use genre suggestion').click();
    const campaignReply = created(gm, '/api/campaigns', 'POST', 201);
    await button(gm, 'Create').click();
    const campaign = (await campaignReply).campaign;
    const campaignPath = `/api/campaigns/${campaign.id}`;
    await expect(gm.getByRole('heading', {name:title,exact:true})).toBeVisible();
    await pass(1, gm, 'Campaign created through the catalog');
    const invitationReply = created(gm, '/api/invitations', 'POST', 201);
    await button(gm, 'Invite players').click();
    const { invitation } = await invitationReply;
    const manual = gm.locator('.manual-invitation');
    if (await manual.isVisible()) await button(manual, 'Cancel').click();
    await table(gm);
    const applications = await studio(gm);
    await button(applications, 'Applications').click();
    const packages = applications.getByRole('combobox', {name:'Campaign rules',exact:true});
    const editionOption = packages.locator('option').filter({ hasText: new RegExp(`${edition}.*0\\.3\\.0`) });
    await expect(editionOption).toHaveCount(1);
    await packages.selectOption(await editionOption.getAttribute('value'));
    const pinReply = created(gm, '/rules-lock','PUT',201);
    await button(applications, 'Set campaign rules').click();
    await pinReply;
    await gm.keyboard.press('Escape');
    await pass(2, gm, `D&D ${edition} 0.3.0 pinned through Campaign rules`);
    await gm.getByRole('button', {name:/Add scene/}).first().click();
    await gm.getByLabel('Scene name', {exact:true}).fill('Vault threshold');
    const sceneReply = created(gm, '/api/scenes', 'POST', 201);
    await button(gm, 'Create').click();
    const {scene} = await sceneReply;
    await expect(canvas(gm)).toBeVisible();
    await button(gm, 'Fit scene').click();
    const x = scene.width / 2;
    const y = scene.height / 2 - 200;
    await button(gm, 'Obstacles').click();
    await button(gm, 'Draw wall').click();
    await clickMap(gm, scene, x - 270, y);
    await clickMap(gm, scene, x + 250, y);
    await expect(gm.getByRole('group',{name:'Selected obstacle'}).locator('strong')).toHaveText('Wall');
    await button(gm, 'Draw door').click();
    const doorReply = created(gm, '/opening', 'POST', 201);
    await clickMap(gm, scene, x, y);
    const {obstacle:door} = await doorReply;
    await expect(gm.getByLabel('Door state')).toHaveValue('CLOSED');
    await pass(3, gm, 'Closed door cut into an existing wall with the mouse');
    await button(gm, 'Obstacles').click();
    for (const [index, player] of players.entries()) {
      await account(player, playerNames[index], '/?invite=' + encodeURIComponent(invitation));
      await expect(player.getByRole('heading', { name:title, exact:true })).toBeVisible();
    }
    await pass(4, first, 'Two independent accounts accepted the invitation');
    for (const [index, player] of players.entries()) {
      await player.goto('/#characters');
      await button(player, 'Create D&D character').click();
      await button(builder(player), `D&D ${edition}`).click();
      await stage(player, 'Name');
      await builder(player).getByRole('textbox',{name:'Character name',exact:true}).fill(heroes[index]);
    }
    await pass(5, first, 'Two independent character drafts started');
    for (const player of players) {
      await stage(player, 'Portrait');
      await builder(player).getByLabel('Character portrait', {exact:true}).setInputFiles('prototypes/rebuild-r1/art/mira.webp');
      await button(builder(player), 'Apply crop').click();
      await button(builder(player), 'Use portrait for token').click();
      await expect(builder(player).getByRole('img',{name:'Token image',exact:true})).toBeVisible();
    }
    await pass(6, first, 'Both players uploaded and applied the original review portrait');
    for (const [index, player] of players.entries()) {
      const build = builder(player);
      await stage(player, 'Class');
      await build.getByRole('combobox',{name:'Class',exact:true}).selectOption('wizard');
      await stage(player, 'Origin');
      await build.getByRole('combobox',{name:'Origin',exact:true}).selectOption(index === 0 ? 'high-elf' : 'dwarf');
      await stage(player, 'Background');
      await build.getByRole('combobox',{name:'Background',exact:true}).selectOption(edition === '2014' ? 'acolyte' : 'soldier');
      if (edition === '2024') {
        await stage(player, 'Ability scores');
        const increases = build.getByRole('combobox', { name:'Increase',exact:true });
        await increases.nth(0).selectOption('2');
        await increases.nth(2).selectOption('1');
      }
      await stage(player, 'Skills');
      if (edition === '2024' && index === 0) await build.getByRole('combobox', {name:'Origin skill'}).selectOption('perception');
      for (const name of ['Arcana','Investigation']) await build.getByRole('checkbox',{name,exact:true}).check();
      await stage(player, 'Spells');
      if (edition === '2014' && index === 0) {
        const ancestrySpell = build.getByRole('combobox', {name:/origin cantrip/i});
        if (await ancestrySpell.count()) await ancestrySpell.selectOption('ray-of-frost');
      }
      for (const name of ['Fire Bolt','Mage Hand','Light']) await build.getByRole('checkbox',{name,exact:true}).check();
      const spellbook = build.getByRole('group',{name:/Spellbook/});
      const prepared = build.getByRole('group',{name:/Prepared spells/});
      const book = ['Magic Missile','Burning Hands','Shield','Mage Armor','Feather Fall','Detect Magic'];
      for (const name of book) await spellbook.getByRole('checkbox',{name,exact:true}).check();
      const preparedNames = edition === '2014' ? [book[0],book[5]] : [book[0],book[1],book[2],book[5]];
      for (const name of preparedNames) await prepared.getByRole('checkbox',{name,exact:true}).check();
      await stage(player, 'Review');
      const finish = button(build, 'Finish character');
      if (!await finish.isEnabled()) console.log('Missing', await build.locator('[role=status],.character-builder-errors').allTextContents());
      await expect(finish).toBeEnabled();
      await finish.click();
      await expect(player.getByRole('heading',{name:heroes[index],exact:true})).toBeVisible();
    }
    await pass(7, first, 'Both characters finished through the builder');
    for (const [index, player] of players.entries()) {
      await player.goto(`/#campaigns/${campaign.id}/table`);
      await expect(player.locator('.live-status')).toHaveText('Live');
      const panel = await studio(player);
      await button(panel, 'Personal templates').click();
      await panel.getByRole('button',{name:new RegExp(heroes[index])}).click();
      await button(panel, 'Apply with this template').click();
      await expect(panel.getByText('Application submitted.',{exact:true})).toBeVisible();
      await player.keyboard.press('Escape');
    }
    await pass(8, first, 'Both players submitted their own templates');
    const gmStudio = await studio(gm);
    await button(gmStudio, 'Applications').click();
    for (const hero of heroes) {
      await gmStudio.getByRole('button',{name:new RegExp(hero)}).click();
      await button(gmStudio, 'Approve').click();
      await expect(button(gmStudio, 'Open approved character')).toBeVisible();
      await gmStudio.getByRole('button',{name:/Back to applications/}).click();
    }
    await gm.keyboard.press('Escape');
    await pass(9, gm, 'GM approved both saved characters');
    await button(gm, 'Fit scene').click();
    const placements = [];
    for (const [index, hero] of heroes.entries()) {
      const addToken = created(gm, '/api/tokens','POST',201);
      await button(gm, 'Add token').click();
      const { token } = await addToken;
      const card = gm.locator('.token-property-card').filter({hasText:token.name});
      await card.locator('summary').click();
      await card.getByRole('combobox',{name:/owner/i}).selectOption({label:playerNames[index]});
      const readToken = async () => (await (await gm.request.get(`/api/scenes/${scene.id}/tokens`)).json()).find(row=>row.id===token.id);
      await expect.poll(async () => Boolean((await readToken()).ownerUserId)).toBe(true);
      const point = await layoutPoint(gm, scene, token.x*scene.gridSize, token.y*scene.gridSize);
      const next = await layoutPoint(gm, scene, x + (index === 0 ? -36 : 36), y - 100);
      await expect.poll(async () => { await gm.mouse.move(point.x-12,point.y); await gm.mouse.move(point.x,point.y); return canvas(gm).evaluate(surface=>getComputedStyle(surface).cursor); }).toBe('grab');
      await gm.mouse.move(point.x,point.y); await gm.mouse.down(); await gm.mouse.move(next.x,next.y,{steps:5}); await gm.mouse.up();
      await expect.poll(async () => {
        const found = await readToken();
        return found.x !== token.x || found.y !== token.y;
      }).toBe(true);
      const current = await readToken();
      await clickMap(gm, scene, current.x*scene.gridSize, current.y*scene.gridSize,{button:'right'});
      const hud = gm.getByRole('region',{name:'Token actions'});
      await hud.getByRole('combobox',{name:'Campaign character',exact:true}).selectOption({label:hero});
      await expect(hud.locator('.token-character-panel strong').filter({hasText:hero})).toBeVisible();
      await gm.keyboard.press('Escape');
      placements.push(current);
    }
    await pass(10, gm, 'GM placed and linked two player-owned tokens through the map');
    await button(gm, 'Edit lighting').click();
    await gm.getByText('Vision and fog',{exact:true}).click();
    await gm.getByLabel('Token vision',{exact:true}).selectOption(placements[0].id);
    await expect(gm.getByText('Vision from character sheet',{exact:true})).toBeVisible();
    await expect(gm.getByLabel('Darkvision (ft)',{exact:true})).toHaveValue('60');
    await pass(11, gm, 'Linked elf inherits 60 feet of darkvision in the UI');
    await gm.keyboard.press('Escape');
    const playing = await studio(first);
    const sheet = playing.locator('.dnd-play-sheet');
    await openHero(playing,heroes[0]);
    const actions = playing.getByRole('region',{name:'Rule actions',exact:true});
    for (const [name, mode] of [['A · Classic','classic'],['B · RPG panel','portrait'],['C · Hybrid','hybrid']]) {
      await button(playing, name).click();
      await expect(sheet).toHaveAttribute('data-play-layout',mode);
    }
    await pass(12, first, 'A, B and C presentations switched on the approved sheet');
    const rule = async () => {
      const result = created(first,'/rule-actions','POST',201);
      await button(actions,'Run action').first().click();
      const {run} = await result;
      await expect(actions.getByText(run.summary,{exact:true})).toBeVisible();
      return run;
    };
    const actionPicker = actions.getByRole('combobox',{name:'Action',exact:true});
    await actionPicker.selectOption('arcana-check');
    await rule();
    await pass(13, first, 'Arcana skill check resolved by the server');
    await actionPicker.selectOption('wisdom-save');
    await rule();
    await pass(14, first, 'Wisdom save resolved by the server');
    const awardPanel = await studio(gm);
    await openHero(awardPanel,heroes[0]);
    await button(awardPanel,'Award inspiration').click();
    await gm.keyboard.press('Escape');
    await actionPicker.selectOption('arcana-check');
    if (edition === '2014') await actions.getByLabel('Spend Inspiration for Advantage',{exact:true}).check();
    else await actions.getByLabel('Advantage',{exact:true}).check();
    const advantage = await rule();
    expect(advantage.rolls).toHaveLength(2);
    if (edition === '2014') expect(advantage.inspiration.edition).toBe('2014');
    else {
      const rerollReply = first.waitForResponse(item=>item.url().endsWith('/heroic-reroll')&&item.ok());
      await actions.getByRole('button',{name:/Reroll die 1/}).click();
      const {run: heroic}=await (await rerollReply).json();
      expect(heroic.inspiration.edition).toBe('2024');
      expect(heroic.rolls[1]).toEqual(advantage.rolls[1]);
    }
    await pass(15, first, edition === '2014' ? 'Inspiration granted advantage and was spent' : 'Heroic Inspiration rerolled one die and preserved the other');
    await first.keyboard.press('Escape');
    await button(first, 'Fit scene').click();
    await expect.poll(async () => {
      const at = await layoutPoint(first, scene, placements[0].x*scene.gridSize, placements[0].y*scene.gridSize);
      await first.mouse.move(at.x-12,at.y); await first.mouse.move(at.x,at.y);
      return canvas(first).evaluate(surface=>getComputedStyle(surface).cursor);
    }).toBe('grab');
    await clickMap(first, scene, placements[0].x*scene.gridSize, placements[0].y*scene.gridSize,{button:'right'});
    const hud = first.getByRole('region',{name:'Token actions'});
    await button(hud,'Game actions').click();
    const attack = hud.getByRole('region',{name:'Rule actions',exact:true});
    await attack.getByRole('combobox',{name:'Action',exact:true}).selectOption('spell-attack');
    await attack.getByRole('combobox',{name:'Spell',exact:true}).selectOption('fire-bolt');
    await button(attack,'Pick a target on the map').click();
    await expect(first.locator('.token-target-hint')).toContainText('Click the target token');
    await clickMap(first, scene, placements[1].x*scene.gridSize, placements[1].y*scene.gridSize);
    await expect(attack.getByLabel('Target on the map')).toHaveValue(placements[1].id);
    await pass(16, first, 'Player picked the opposing token on the map');
    let attackRun;
    for (let attempt=0; attempt<12 && !attackRun?.hitDamage; attempt++) {
      const attackReply = created(first,'/rule-actions','POST',201);
      await button(attack,'Run action').click();
      attackRun = (await attackReply).run;
    }
    expect(attackRun.summary).not.toMatch(/\bAC\s+\d/);
    await expect(attack.getByText(attackRun.summary,{exact:true})).toBeVisible();
    expect(attackRun.hitDamage.status).toBe('ready');
    await pass(17, first, 'Server resolved a Fire Bolt attack without disclosing the target AC');
    const propose = created(first,`/${attackRun.id}/hit-damage`,'POST',201);
    await button(attack.locator('article').filter({hasText:attackRun.summary}).first(),'Roll and propose damage').click();
    expect((await propose).run.hitDamage.status).toBe('proposed');
    await first.keyboard.press('Escape');
    const adjudication = await studio(gm);
    await openHero(adjudication,heroes[1]);
    const roster = (await (await gm.request.get(`${campaignPath}/characters`)).json()).items;
    const secondCharacter = roster.find(row=>row.name===heroes[1]);
    const firstCharacter = roster.find(row=>row.name===heroes[0]);
    const sheetData = async (viewer, character) => (await (await viewer.request.get(`${campaignPath}/characters/${character.id}`)).json()).character;
    const hpBefore = (await sheetData(gm,secondCharacter)).values['hit-points'];
    await adjudication.getByText('Damage from hits',{exact:true}).click();
    const queue=adjudication.getByRole('group',{name:'Damage from hits',exact:true});
    await expect(queue.getByText(`${heroes[0]} → ${heroes[1]}`,{exact:true})).toBeVisible();
    await queue.getByRole('spinbutton',{name:'Damage before resistance 1',exact:true}).fill(String(hpBefore));
    await button(queue,'Apply damage to target').click();
    await expect.poll(async()=> (await sheetData(gm,secondCharacter)).values['hit-points']).toBe(0);
    await expect(adjudication.getByLabel('Current health',{exact:true})).toHaveAttribute('value','0');
    await pass(18,gm,'GM corrected and applied linked fire damage from the recorded hit');
    // Let the test window reset because all three simulated participants share one IP.
    await delay(61000);
    await gm.keyboard.press('Escape');
    await openHero(await studio(first),heroes[0]);
    await expect(sheet).toBeVisible();
    await button(playing,'Spells').click();
    await actionPicker.selectOption('cast-level-one-slot');
    const spellSlots = async () => (await sheetData(first,firstCharacter)).values['spell-slots'];
    const slotsBefore = await spellSlots();
    await actions.getByRole('combobox',{name:'Spell',exact:true}).selectOption('magic-missile');
    await rule();
    await expect.poll(spellSlots).toBe(slotsBefore - 1);
    await pass(19, first, 'Player cast Magic Missile and spent a level-one slot');
    await button(playing,'Sheet').click();
    await actionPicker.selectOption('arcane-recovery');
    await rule();
    await expect.poll(spellSlots).toBe(slotsBefore);
    expect((await sheetData(first,firstCharacter)).values['arcane-recovery']).toBe(0);
    await pass(20, first, 'Arcane Recovery spent its use and restored the slot');
    const injured = await studio(second);
    await openHero(injured,heroes[1]);
    await expect(injured.getByText('Conditions · Unconscious',{exact:true})).toBeVisible();
    await pass(21,second,'Unconscious state shown on the second player’s sheet');
    await second.keyboard.press('Escape');
    await button(playing,'Equipment').click();
    const equipment = playing.getByRole('button',{name:/quarterstaff|dagger/i}).first();
    await equipment.click();
    const inventoryMutation = first.waitForResponse(item=>item.url().includes('/inventory') && item.request().method()==='POST' && item.ok());
    const unequip = button(playing,'Unequip');
    if (await unequip.isVisible()) await unequip.click();
    else await playing.getByRole('button',{name:/^Equip$|^Replace equipped item$/}).click();
    await inventoryMutation;
    await pass(22,first,'Player changed equipment through the character sheet');
    await first.keyboard.press('Escape');
    await button(gm,'Night').click();
    await expect(button(gm,'Night')).toHaveAttribute('aria-pressed','true');
    await button(gm,'Day').click();
    await expect(button(gm,'Day')).toHaveAttribute('aria-pressed','true');
    await pass(23,gm,'GM switched the board between night and day');
    await button(gm,'Edit lighting').click();
    const lighting = gm.locator('.geometry-lighting');
    await button(lighting,'Add light').click();
    await clickMap(gm,scene,x-100,y-140);
    await button(lighting,'Place light on map').click();
    await clickMap(gm,scene,x+100,y-120);
    await button(lighting,'Save lighting').click();
    await expect(gm.getByText('Lighting saved.',{exact:true})).toBeVisible();
    await pass(24,gm,'GM moved and saved a light source with the mouse');
    await gm.keyboard.press('Escape');
    await button(gm,'Player view').click();
    const preview = gm.getByRole('dialog',{name:'Player view',exact:true});
    const viewer = preview.getByRole('combobox',{name:'Player',exact:true});
    for (const name of playerNames) {
      await viewer.selectOption({label:name});
      await expect(preview.locator('canvas')).toBeVisible();
    }
    await pass(25,gm,'GM opened the authenticated projections for both players');
    await button(preview,'Close').click();
    await button(gm,'Obstacles').click();
    await button(gm,'Select obstacle').click();
    await clickMap(gm,scene,(door.start.x+door.end.x)/2,(door.start.y+door.end.y)/2);
    const fogReply = first.waitForResponse(item=>new URL(item.url()).pathname.endsWith('/fog')&&item.ok());
    const editedDoor = created(gm,`/geometry/${door.id}`,'PATCH',200);
    await gm.getByLabel('Door state').selectOption('OPEN');
    expect((await editedDoor).obstacle.doorState).toBe('OPEN');
    await pass(26,gm,'GM opened the door in the existing wall');
    await fogReply;
    await pass(27,first,'Opening the door refreshed the player’s private fog response');
    await button(gm,'Obstacles').click();
    await button(gm,'Create NPC').click();
    const npc = gm.getByRole('dialog',{name:'Quick NPC',exact:true});
    await npc.getByLabel('NPC name',{exact:true}).fill('Lost lantern attendant');
    await button(npc,'Choose map position').click();
    const npcReply = created(gm,'/api/tokens','POST',201);
    await clickMap(gm,scene,x+120,y+130);
    expect((await npcReply).token.name).toBe('Lost lantern attendant');
    await expect(gm.getByText('NPC placed on the map',{exact:true})).toBeVisible();
    await pass(28,gm,'GM created and placed an improvised NPC');
    await openHero(await studio(first),heroes[0]);
    await button(playing,'Sheet').click();
    await actionPicker.selectOption('long-rest');
    await rule();
    await expect.poll(async()=>(await sheetData(first,firstCharacter)).values['arcane-recovery']).toBe(1);
    await button(playing,'Spells').click();
    await actionPicker.selectOption('cast-level-one-slot');
    await actions.getByRole('combobox',{name:'Spell',exact:true}).selectOption('detect-magic');
    await rule();
    const concentration=actions.getByRole('region',{name:'Concentration',exact:true});
    await expect(concentration.getByText('Detect Magic',{exact:true})).toBeVisible();
    await button(concentration,'End concentration').click();
    await expect(concentration.getByText('No spell maintained',{exact:true})).toBeVisible();
    await actionPicker.selectOption('cast-level-one-slot');
    await actions.getByRole('combobox',{name:'Spell',exact:true}).selectOption('detect-magic');
    await rule();
    await expect(concentration.getByText('Detect Magic',{exact:true})).toBeVisible();
    await pass(29,first,'Long rest recovered Arcane Recovery; player ended and restarted concentration');
    await Promise.all(players.map(async player => { await player.reload(); await expect(player.locator('.live-status')).toHaveText('Live'); }));
    await pass(30,first,'Both independent player sessions reconnected after reloading');
    const restarted = new Promise((resolve,reject) => process.once('message', (message) => message.restarted ? resolve() : reject(Error(message.error))));
    process.send({restart:true});
    await expect(first.locator('.live-status')).toHaveText('Reconnecting');
    await restarted;
    await Promise.all([gm,...players].map(page => expect(page.locator('.live-status')).toHaveText('Live',{timeout:15000})));
    await pass(31,first,'Restarted the isolated API and observed all three sockets reconnect');
    const mapPath = `/api/scenes/${scene.id}`;
    const authoritative = await (await gm.request.get(mapPath+'/geometry')).json();
    expect(authoritative.obstacles.find(item=>item.id===door.id).doorState).toBe('OPEN');
    const persistedTokens = await (await gm.request.get(mapPath+'/tokens')).json();
    for (const token of placements) expect(persistedTokens.some(row=>row.id===token.id && row.ownerUserId===token.ownerUserId)).toBe(true);
    expect(persistedTokens.some(row=>row.name==='Lost lantern attendant')).toBe(true);
    expect((await sheetData(first,firstCharacter)).values['arcane-recovery']).toBe(1);
    expect((await sheetData(second,secondCharacter)).values['hit-points']).toBe(0);
    expect((await (await first.request.get(`${campaignPath}/characters/${firstCharacter.id}/profile`)).json()).portrait).toMatch(/^data:image\/webp/);
    expect((await (await first.request.get(`${campaignPath}/characters/${firstCharacter.id}/concentration`)).json()).active?.spellId).toBe('detect-magic');
    await pass(32,first,'Checked persistent door, token links, NPC, resources, HP, portrait and concentration after restart');
  } catch (error) {
    console.error(error.message);
    await Promise.all([gm,first,second].filter(page=>page.url()!=='about:blank').map((page,index)=>page.screenshot({path:resolve(output,`stopped-${index}.png`)}).catch(()=>{})));
    throw error;
  } finally {
    await writeFile(resolve(output,'steps.json'),JSON.stringify({edition,steps},null,2));
    await Promise.all(contexts.map(context=>context.close()));
    await browser.close();
  }
}
main().catch(() => {process.exitCode=1;});
