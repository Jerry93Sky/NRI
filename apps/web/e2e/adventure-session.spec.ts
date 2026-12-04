import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const clue = 'The waybill seal';
const publicClue = 'The eastern arch bears the same seal.';
const privateClue = 'The witness secretly works for the ferryman.';
const entryTitle = 'The crossing is open';
const title = 'The Vanishing Caravan';

async function register(page: Page, name: string, url = '/') {
  await page.goto(url);
  await button(page, 'Create account').click();
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Email', {exact:true}).fill(crypto.randomUUID() + '@example.test');
  await page.getByLabel('Password', {exact:true}).fill(crypto.randomUUID());
  await button(page, 'Create account').first().click();
}

test('Adventure session publishes a prepared route and shares a clue with one of two players', async ({ browser, baseURL }, info) => {
  test.setTimeout(240_000);
  const record = process.env.NRI_ADVENTURE_EVIDENCE === '1';
  const options = { baseURL: baseURL!, locale:'en-US', reducedMotion:'reduce' as const, viewport:{ width:1366,height:768 } };
  const login = await browser.newContext(options);
  const signIn = await login.newPage();
  await register(signIn,'Caravan guide');
  await expect(signIn.getByRole('heading',{name:'Your campaigns'})).toBeVisible();
  const gmContext = await browser.newContext({ ...options, storageState:await login.storageState(),
    ...(record && {recordVideo:{dir:info.outputDir,size:options.viewport}}) });
  await login.close();
  const westContext = await browser.newContext(options);
  const eastContext = await browser.newContext(options);
  const started = Date.now();
  const gm = await gmContext.newPage();
  const west = await westContext.newPage(), east = await eastContext.newPage();
  const moments:Record<string,number> = {};
  const mark = (name:string) => { moments[name] = (Date.now() - started)/1000; };
  const shot = async (name:string) => {
    if(record) await gm.screenshot({path:info.outputPath(name+'.png'),animations:'disabled'});
  };
  const command = async (label:string) => {
    const response = gm.waitForResponse(r=>r.url().endsWith('/adventure/commands') && r.request().method()==='POST');
    await button(gm,label).click();
    expect((await response).ok()).toBe(true);
    await expect(gm.locator('.adv-content')).toBeEnabled();
  };
  let replacement:ChildProcess|undefined;
  try {
    await gm.goto('/');
    await button(gm,'Master Studio').click();
    await button(gm,'Create material').first().click();
    await gm.getByLabel('Material type',{exact:true}).selectOption('CLUE');
    await gm.getByLabel('Title',{exact:true}).fill(clue);
    await gm.getByLabel('Public description',{exact:true}).fill(publicClue);
    await gm.getByLabel('GM notes',{exact:true}).fill(privateClue);
    await button(gm,'Save material').click();
    await expect(button(gm,'History and usage')).toBeVisible();
    await button(gm,'Back to library').click();
    await gm.getByRole('button',{name:/Adventure Builder/}).first().click();
    await button(gm,title).click();
    await gm.getByLabel('Library material').selectOption({label:clue+' · r1'});
    await button(gm,'Attach material').click();
    await button(gm,'Save').click();
    await expect(gm.locator('.adv-top [role=status]')).toContainText('Saved');
    await gm.reload();
    await expect(gm.locator('.adv-pin').filter({hasText:clue})).toBeVisible();
    await button(gm,'Publish revision').click();
    await expect(button(gm,'Create campaign')).toBeEnabled();
    mark('deploy');
    const deployed = gm.waitForResponse(r=>r.url().endsWith('/deploy') && r.request().method()==='POST');
    await button(gm,'Create campaign').click();
    const deployment = await deployed;
    expect(deployment.status()).toBe(201);
    const {campaignId} = await deployment.json();
    await expect(gm.locator('.campaign-lobby h1')).toHaveText(title);
    mark('deployed');
    const invite = gm.waitForResponse(r=>r.url().endsWith('/api/invitations') && r.status()===201);
    await button(gm,'Invite players').click();
    const { invitation } = await (await invite).json();
    for (const [page,name] of [[west,'West Scout'],[east,'East Scribe']] as const) {
      await register(page,name,'/?invite='+encodeURIComponent(invitation));
      await expect(page.locator('.campaign-lobby h1')).toHaveText(title);
    }
    const manual=gm.locator('.manual-invitation');
    if(await manual.isVisible())await manual.getByRole('button',{name:'Cancel'}).click();
    const director=gm.getByRole('dialog',{name:'Adventure Director'});
    await button(gm,'Adventure Director').click();
    await button(gm,'Materials').click();
    await director.getByRole('button',{name:/Letter with a blue thread/}).click();
    await gm.getByLabel('Audience',{exact:true}).selectOption('PARTY');
    await command('Apply audience');
    await gm.getByText('Lobby card',{exact:true}).click();
    await command('Place on lobby board');
    await button(gm,'Close adventure panel').click();
    await expect(west.locator('.adv-board')).toContainText('Letter with a blue thread');
    await expect(east.locator('.adv-board')).toContainText('Letter with a blue thread');
    await shot('adventure-lobby');
    mark('session');
    await button(gm,'Start session').click();
    for(const page of [west,east])await page.getByRole('button',{name:/Open table/}).click();
    for(const page of [gm,west,east])await expect(page.locator('.table-canvas canvas')).toBeVisible();
    await shot('adventure-table');
    mark('table');
    await button(gm,'Adventure Director').click();
    await shot('adventure-director');
    await button(gm,'Materials').click();
    await director.getByRole('button',{name:/Wardens at the fork/}).click();
    await command('Launch encounter');
    await expect(button(gm,'Encounter launched')).toBeDisabled();
    await director.getByRole('button',{name:/Find the caravan/}).click();
    await gm.getByLabel('Quest status').selectOption('IN_PROGRESS');
    await command('Save quest');
    mark('reveal');
    await director.getByRole('button',{name:new RegExp(clue)}).click();
    await gm.getByLabel('Audience',{exact:true}).selectOption('SELECTED');
    await gm.getByLabel('West Scout',{exact:true}).check();
    await command('Apply audience');
    await button(west,'Adventure journal').click();
    await west.getByRole('dialog').getByRole('button',{name:new RegExp(clue)}).click();
    await expect(west.getByRole('dialog')).toContainText(publicClue);
    await expect(west.getByRole('dialog')).not.toContainText(privateClue);
    await button(east,'Adventure journal').click();
    await expect(east.getByRole('dialog')).toContainText('Letter with a blue thread');
    await expect(east.getByRole('dialog')).not.toContainText(clue);
    const projection = await east.request.get('/api/campaigns/'+campaignId+'/adventure');
    expect(projection.ok()).toBe(true);
    expect(await projection.text()).not.toContain(clue);
    await shot('adventure-reveal');
    mark('revealed');
    await button(gm,'Direction').click();
    await gm.getByLabel('Jump to scene').selectOption({label:'The Ringing Clearing'});
    await command('Activate scene');
    await expect(gm.getByTestId('adventure-director').getByRole('heading',{name:'The Ringing Clearing'})).toBeVisible();
    await button(gm,'Chronicle').click();
    await button(gm,'New entry').click();
    await gm.getByLabel('Entry title').fill(entryTitle);
    await gm.getByLabel('Account and consequences').fill('The scouts followed the copper seal.');
    await gm.getByLabel('Private notes').fill(privateClue);
    await gm.getByLabel('Audience',{exact:true}).selectOption('PARTY');
    await gm.getByLabel('Publish to audience').check();
    await command('Save entry');
    await expect(gm.getByTestId('adventure-chronicle')).toContainText(entryTitle);
    await shot('adventure-chronicle');

    // The restart hook is set only by the dedicated isolated CI job.
    if(process.env.NRI_ADVENTURE_API_PID) {
      const pid=Number(process.env.NRI_ADVENTURE_API_PID);
      expect(Number.isInteger(pid)&&pid>1).toBe(true);
      expect(new URL(process.env.DATABASE_URL!).pathname).toBe('/nri_adventure_foundation_test');
      process.kill(pid,'SIGTERM');
      await expect.poll(async()=>fetch(process.env.API_PROXY_TARGET+'/api/ready').then(r=>r.ok,()=>false)).toBe(false);
      replacement=spawn(process.execPath,['dist/index.js'],{cwd:fileURLToPath(new URL('../../server',import.meta.url)),env:process.env,stdio:'ignore'});
      await expect.poll(async()=>fetch(process.env.API_PROXY_TARGET+'/api/ready').then(r=>r.ok,()=>false),{timeout:30000}).toBe(true);
    }
    await west.reload();
    await button(west,title).click();
    await button(west,'Adventure journal').click();
    await west.getByRole('dialog').getByRole('button',{name:new RegExp(clue)}).click();
    await expect(west.getByRole('dialog')).toContainText(publicClue);
    await button(west,'Chronicle').click();
    await expect(west.getByTestId('adventure-chronicle')).toContainText(entryTitle);
    await expect(west.getByRole('dialog')).not.toContainText(privateClue);
    if(record)await writeFile(info.outputPath('adventure-moments.json'),JSON.stringify(moments));
  }finally{
    await Promise.all([gmContext.close(),westContext.close(),eastContext.close()]);
    replacement?.kill();
  }
});
