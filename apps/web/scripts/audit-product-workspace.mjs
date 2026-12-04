import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const origin = process.env.MATURITY_AUDIT_ORIGIN;
if (!origin || new URL(origin).hostname !== '127.0.0.1' || process.env.MATURITY_ISOLATED !== '1') throw Error('A disposable loopback installation is required.');
const output = resolve(process.env.MATURITY_AUDIT_OUTPUT);
await mkdir(output, { recursive:true });
const browser = await chromium.launch();
const context = await browser.newContext({baseURL:origin,viewport:{width:1366,height:768},locale:'en-US',reducedMotion:'reduce'});
const player = await browser.newContext({baseURL:origin,viewport:{width:1366,height:768},locale:'en-US'});
const page = await context.newPage();
const btn = (label,p=page) => p.getByRole('button',{name:label,exact:true});
const shot = async (label,p=page) => {
  await p.evaluate(()=>document.fonts.ready);
  await p.screenshot({path:join(output,label+'.png'),animations:'disabled'});
  console.log(label);
};
async function ok(response,allowed=[200,201]) {
  if(!allowed.includes(response.status()))throw Error(response.request().method()+' '+new URL(response.url()).pathname+' returned '+response.status());
  return response.json();
}
try {
  await page.goto('/');await btn('Create account').click();await page.getByLabel('Display name').fill('Story guide');await shot('landing');
  await page.getByLabel('Email',{exact:true}).fill(randomUUID()+'@example.test');await page.getByLabel('Password',{exact:true}).fill(randomUUID());
  await btn('Create account').first().click();await expect(page.getByRole('heading',{name:'Your campaigns'})).toBeVisible();
  const {project}=await ok(await page.request.post('/api/adventures/caravan',{data:{id:randomUUID(),language:'en'}}));
  await ok(await page.request.post('/api/adventures/'+project.id+'/publish',{data:{expectedRevision:1}}));
  const {campaignId}=await ok(await page.request.post('/api/adventures/'+project.id+'/releases/1/deploy',{data:{requestId:randomUUID()}}));
  await page.reload();await expect(btn('The Vanishing Caravan')).toBeVisible();await shot('doors');await btn('The Vanishing Caravan').click();await expect(page.locator('.campaign-lobby h1')).toBeVisible();await shot('lobby');
  await page.locator('.campaign-lobby').getByRole('button',{name:/Character Studio|Characters/i}).first().click();
  await expect(page.getByRole('dialog',{name:'Character Studio'})).toBeVisible();await btn('Personal templates').click();
  await btn('New template').click();await page.getByLabel('Choose a rules package').selectOption({index:1});
  await page.getByLabel('Character name').fill('Nera of the Lock');await btn('Create template').click();
  await expect(page.getByLabel('Character name')).toHaveValue('Nera of the Lock');await shot('characters');
  await page.goto('/#rulesets');await btn('New system').click();
  await page.getByRole('dialog').getByLabel('System name',{exact:true}).fill('The Ferryman');await page.getByLabel('Author',{exact:true}).fill('The Ferrymen');await shot('rulesets');
  await page.getByRole('dialog').getByRole('button',{name:'Create system'}).click();await expect(page.locator('#rules-studio-title')).toBeVisible();await shot('homebrew');
  const maps=await ok(await page.request.get('/api/map-studio/projects'));
  await page.goto('/#maps/'+maps.projects[0].id);await expect(page.getByTestId('map-studio-canvas')).toBeVisible();await btn('2D').click();await shot('map');
  await page.goto('/');await btn('The Vanishing Caravan').click();await btn('Start session').click();
  await expect(page.locator('.table-canvas canvas')).toBeVisible();await btn('Fit scene').click();await shot('gm');
  const {invitation}=await ok(await page.request.post('/api/invitations',{data:{campaignId}}));
  const p=await player.newPage();
  await ok(await p.request.post('/api/auth/register',{data:{displayName:'Scout',email:randomUUID()+'@example.test',password:randomUUID()}}));
  await ok(await p.request.post('/api/invitations/'+encodeURIComponent(invitation)+'/accept',{data:{}}));
  await p.goto('/');await btn('The Vanishing Caravan',p).click();await p.getByRole('button',{name:/Open table/}).click();
  await expect(p.locator('.table-canvas canvas')).toBeVisible();await btn('Fit scene',p).click();await shot('player',p);
} finally { await browser.close(); }
