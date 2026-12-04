import { test,expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

test.use({viewport:{width:1366,height:768},video:process.env.NRI_ADVENTURE_EVIDENCE_DIR?'on':'off'});

test('Adventure Builder edits an existing branch, keeps revisions and publishes a verified graph',async({page},info)=>{
  const signup=await page.request.post('/api/auth/register',{data:{email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID(),displayName:'Adventure author'}});
  expect(signup.status()).toBe(201);
  const evidence=async(name:string)=>{
    const dir=process.env.NRI_ADVENTURE_EVIDENCE_DIR??info.outputDir;await mkdir(dir,{recursive:true});
    await page.screenshot({path:join(dir,name+'.png')});
  };
  await page.goto('/#adventures');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const field=(name:string)=>page.getByLabel(name,{exact:true});
  await field('Adventure title').fill('Signals from the estuary');
  await button('New adventure').click();
  await button('＋ Add node').click();await field('Node title').fill('Beacon');
  await button('＋ Add node').click();await field('Node title').fill('Harbour');
  await button('＋ Add node').click();await field('Node title').fill('Salt marsh');
  await page.locator('.adv-structure').getByRole('button',{name:'Beacon',exact:true}).click();
  await field('Destination').selectOption({label:'Harbour'});await field('Transition label').fill('Follow the river');await button('Add transition').click();
  await field('Destination').selectOption({label:'Salt marsh'});await field('Transition label').fill('Cross the mud');await button('Add transition').click();
  await button('Save').click();await expect(page.locator('.adv-top [role=status]')).toContainText('Saved');
  await page.reload();await expect(field('Node title')).toHaveValue('Beacon');await expect(page.getByText('Cross the mud → Salt marsh')).toBeVisible();
  const harbour=page.locator('.adv-node').filter({hasText:'Harbour'});await harbour.scrollIntoViewIfNeeded();
  const starting=await harbour.boundingBox();if(!starting)throw Error('Missing graph node');
  await page.mouse.move(starting.x+50,starting.y+20);await page.mouse.down();await page.mouse.move(starting.x+82,starting.y+65,{steps:5});await page.mouse.up();
  await expect(field('Node title')).toHaveValue('Harbour');await field('Node title').fill('Silent harbour');
  await button('Copy node').click();await expect(field('Node title')).toHaveValue('Silent harbour (copy)');
  await button('Delete node').click();await button('Undo').click();await expect(page.locator('.adv-structure')).toContainText('Silent harbour (copy)');
  await button('Redo').click();
  await button('Save').click();await expect(page.locator('.adv-top [role=status]')).toContainText('Saved');await evidence('adventure-graph');
  await button('Outline').click();await expect(page.locator('.adv-outline li')).toHaveCount(3);await evidence('adventure-outline');
  await button('Validate').click();await expect(page.getByText(/Structure verified/)).toBeVisible();
  await button('Publish revision').click();await expect(field('Published version')).toBeVisible();await evidence('adventure-publication');
  await page.reload();await button('Versions').click();await expect(field('Published version')).toHaveValue('3');
});
import {blankAdventure,createAdventureNode} from '@nri/contracts/adventures';
import {newMap} from '@nri/contracts/map-studio';

test('Adventure publication enforces ownership, pin integrity and optimistic saves on PostgreSQL',async({playwright,baseURL})=>{
  const owner=await playwright.request.newContext({baseURL}),other=await playwright.request.newContext({baseURL});
  try {
    for(const user of [owner,other]){
      const registered=await user.post('/api/auth/register',{data:{email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID(),displayName:'Story author'}});
      expect(registered.status()).toBe(201);
    }
    const doc=blankAdventure('Three bells'),node=createAdventureNode('The pier',0);
    doc.nodes=[node];doc.startNodeId=node.id;
    const id=crypto.randomUUID(),url='/api/adventures/'+id;
    const create=()=>owner.post('/api/adventures',{data:{id,document:doc}});
    expect((await create()).ok()).toBe(true);
    expect((await create()).ok()).toBe(true);
    expect((await other.get(url)).status()).toBe(404);
    expect((await other.get(url+'/revisions/1')).status()).toBe(404);
    expect((await other.post(url+'/publish',{data:{expectedRevision:1}})).status()).toBe(404);
    const map=await owner.post('/api/map-studio/projects',{data:newMap('A private creek')});
    expect(map.status()).toBe(201);const mapPin={mapId:(await map.json()).project.id,revision:1};
    const ownMap=await owner.post(url+'/map-material',{data:mapPin});expect(ownMap.ok()).toBe(true);
    expect((await(await owner.post(url+'/map-material',{data:mapPin})).json()).pin).toEqual((await ownMap.json()).pin);
    expect((await other.post(url+'/map-material',{data:mapPin})).status()).toBe(404);
    const otherId=crypto.randomUUID();expect((await other.post('/api/adventures',{data:{id:otherId,document:blankAdventure('Another story')}})).ok()).toBe(true);
    expect((await other.post('/api/adventures/'+otherId+'/map-material',{data:mapPin})).status()).toBe(404);
    const invalid=structuredClone(doc);invalid.nodes[0]!.materials=[{id:crypto.randomUUID(),revision:1}];
    expect((await owner.put(url,{data:{expectedRevision:1,document:invalid}})).status()).toBe(422);
    const edits=await Promise.all(['A quiet pier','The upper pier'].map(title=>owner.put(url,{data:{expectedRevision:1,document:{...doc,title}}})));
    expect(edits.map(r=>r.status()).sort()).toEqual([200,409]);
    const current=(await (await owner.get(url)).json()).project;
    expect(current.revision).toBe(2);
    expect((await owner.put(url,{data:{expectedRevision:1,document:current.document}})).ok()).toBe(true);
    for(let i=0;i<2;i++)expect((await owner.post(url+'/publish',{data:{expectedRevision:2}})).ok()).toBe(true);
    expect((await owner.put(url,{data:{expectedRevision:2,document:{...current.document,title:'Morning tide'}}})).ok()).toBe(true);
    const after=(await(await owner.get(url)).json()).project;expect(after.releases).toEqual([2]);expect(after.revision).toBe(3);
    const replay=await owner.post(url+'/publish',{data:{expectedRevision:2}});
    expect(await replay.json()).toEqual({revision:2,warnings:[]});
    const historical=await(await owner.get(url+'/revisions/2')).json();expect(historical.document.title).toBe(current.document.title);
  } finally {await owner.dispose();await other.dispose();}
});
