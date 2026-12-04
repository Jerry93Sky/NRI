import {test,expect,type Page,type TestInfo,type Locator} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {AdventureProject} from '@nri/contracts/adventures';
import {newMap} from '@nri/contracts/map-studio';

const recording=!!process.env.NRI_ADVENTURE_MATURITY_DIR;
test.use({viewport:{width:1366,height:768},actionTimeout:12_000,launchOptions:recording?{slowMo:95}:{},video:recording?{mode:'on',size:{width:1366,height:768}}:'off'});
const b=(p:Page,n:string)=>p.getByRole('button',{name:n,exact:true});
const field=(p:Page,n:string)=>p.getByLabel(n,{exact:true});
const canvas=(p:Page)=>p.getByRole('group',{name:'Graph canvas',exact:true});
const n=(p:Page,title:string)=>p.locator('.adv-node').filter({hasText:title}).first();
async function capture(p:Page,info:TestInfo,name:string){const dir=process.env.NRI_ADVENTURE_MATURITY_DIR??info.outputDir;await mkdir(dir,{recursive:true});await p.screenshot({path:join(dir,name+'.png'),animations:'disabled'});}
async function clip(info:TestInfo,start:number,from:number){if(recording)await writeFile(info.outputPath('clip.json'),JSON.stringify({from:(from-start)/1000,to:(Date.now()-start)/1000}));}
async function register(p:Page){const user=await p.request.post('/api/auth/register',{data:{email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID(),displayName:'Adventure author'}});expect(user.status()).toBe(201);}
async function save(p:Page){await b(p,'Save').click();await expect(p.locator('.adv-top [role=status]')).toHaveText(/^Saved · r/);}
async function empty(p:Page,title:string){await p.goto('/#adventures');await field(p,'Adventure title').fill(title);await b(p,'New adventure').click();await b(p,'＋ Add node').click();}
async function project(p:Page):Promise<AdventureProject>{const id=p.url().split('/').at(-1);const response=await p.request.get('/api/adventures/'+id);expect(response.ok()).toBe(true);return (await response.json()).project;}
async function selectedOutboundPath(p:Page){
  await register(p);
  await empty(p,'The signal station');
  await field(p,'Node title').fill('Observatory');
  await b(p,'＋ Add node').click();
  await field(p,'Node title').fill('Harbour');
  await p.locator('.adv-structure').getByRole('button',{name:'Observatory',exact:true}).click();
  await field(p,'Destination').selectOption({label:'Harbour'});
  await field(p,'Transition label').fill('Descend');
  await b(p,'Add transition').click();
  await b(p,'Descend · Observatory → Harbour').press('Enter');
  await field(p,'Condition').fill('Signal received');
  await field(p,'GM notes').fill('Ring the bell once');
  await save(p);
  return (await project(p)).document.edges[0]!;
}

test('return path through node properties',async({page:p})=>{
  const original=await selectedOutboundPath(p);
  const start=Date.now();
  await p.locator('.adv-structure').getByRole('button',{name:'Harbour',exact:true}).click();
  await field(p,'Destination').selectOption({label:'Observatory'});
  await field(p,'Transition label').fill('Return');
  await b(p,'Add transition').click();
  await save(p);
  console.log('Node properties, milliseconds to Saved',Date.now()-start);
  expect((await project(p)).document.edges).toEqual([original,expect.objectContaining({from:original.to,to:original.from,title:'Return'})]);
});

test('return path through transition properties survives undo, deletion and reopening',async({page:p},info)=>{
  const original=await selectedOutboundPath(p);
  const start=Date.now();
  await b(p,'Add return path').click();
  await save(p);
  console.log('Transition properties, milliseconds to Saved',Date.now()-start);
  const reverse=(await project(p)).document.edges[1]!;
  expect(reverse).toEqual({id:expect.any(String),from:original.to,to:original.from,title:'Return',condition:'',description:'',gmNotes:''});
  expect(reverse.id).not.toBe(original.id);
  await expect(b(p,'Return path exists')).toBeDisabled();
  await b(p,'Fit graph').click();
  await b(p,'Descend · Observatory → Harbour').press('Enter');
  const returnLine=b(p,'Return · Harbour → Observatory');
  const middle=await returnLine.evaluate(el=>{
    const path=el as unknown as SVGPathElement;
    const point=path.getPointAtLength(path.getTotalLength()/2).matrixTransform(path.getScreenCTM()!);
    return {x:point.x,y:point.y};
  });
  await p.mouse.click(middle.x,middle.y);
  await expect(field(p,'Transition label')).toHaveValue('Return');
  await capture(p,info,'return-path');
  await b(p,'Delete transition').click();
  await expect(b(p,'Return · Harbour → Observatory')).toHaveCount(0);
  await b(p,'Undo').click();
  await expect(b(p,'Return · Harbour → Observatory')).toHaveCount(1);
  await b(p,'Redo').click();
  await expect(b(p,'Return · Harbour → Observatory')).toHaveCount(0);
  await b(p,'Undo').click();
  await b(p,'Return · Harbour → Observatory').press('Enter');
  await field(p,'Condition').fill('The tide is low');
  await save(p);
  await p.reload();
  await b(p,'Return · Harbour → Observatory').press('Enter');
  await expect(p.getByRole('textbox',{name:'Condition',exact:true})).toHaveValue('The tide is low');
  expect((await project(p)).document.edges).toEqual([original,{...reverse,condition:'The tide is low'}]);
});
async function center(l:Locator){await l.scrollIntoViewIfNeeded();const r=await l.boundingBox();if(!r)throw Error('Control has no layout');return{x:r.x+r.width/2,y:r.y+r.height/2};}
async function drag(p:Page,from:Locator,to:Locator){const a=await center(from),z=await center(to);await p.mouse.move(a.x,a.y);await p.mouse.down();await p.mouse.move(z.x,z.y,{steps:10});await p.mouse.up();}
async function deploy(p:Page){await b(p,'Publish revision').click();const ready=p.waitForResponse(r=>r.url().endsWith('/deploy')&&r.request().method()==='POST');await b(p,'Create campaign').click();
  const response=await ready;expect(response.status()).toBe(201);const result=await response.json();await expect(p.locator('.campaign-lobby')).toBeVisible();return result.campaignId as string;}

test('A · a first-time author creates a location, NPC and a short adventure through the workspace',async({page:p},info)=>{
  const started=Date.now();
  await p.goto('/');await b(p,'Create account').click();await field(p,'Display name').fill('Story author');
  await field(p,'Email').fill(crypto.randomUUID()+'@example.test');await field(p,'Password').fill(crypto.randomUUID());await b(p,'Create account').first().click();
  await b(p,'Master Studio').click();
  for(const [kind,title] of [['LOCATION','The willow crossing'],['NPC','Ferryman Vey']]){
    await b(p,'Create material').first().click();await field(p,'Material type').selectOption(kind!);await field(p,'Title').fill(title!);
    const saved=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/master-studio/materials'));
    await b(p,'Save material').click();expect((await saved).ok()).toBe(true);await b(p,'Back to library').click();
  }
  await p.getByRole('button',{name:/Adventure Builder/}).first().click();
  await expect(field(p,'Adventure title')).toBeVisible();const from=Date.now();
  await field(p,'Adventure title').fill('The Ferryman’s Lantern');await b(p,'New adventure').click();await b(p,'Library').click();
  await p.getByRole('button',{name:'Location · The willow crossing',exact:true}).click();
  await p.getByRole('button',{name:'NPC · Ferryman Vey',exact:true}).dragTo(n(p,'The willow crossing'));
  await expect(p.locator('.adv-pin')).toHaveCount(2);await save(p);await p.reload();
  await expect(field(p,'Node title')).toHaveValue('The willow crossing');await expect(p.locator('.adv-pin').filter({hasText:'Ferryman Vey'})).toBeVisible();
  await capture(p,info,'first-adventure');await clip(info,started,from);
});

test('B · graph authoring attaches library materials, moves chapters, edits transitions and restores the graph',async({page:p},info)=>{
  const started=Date.now();
  await register(p);await p.goto('/#adventures');await b(p,'The Vanishing Caravan').click();await expect(n(p,'Alder Ford')).toBeVisible();
  await b(p,'Fit graph').click();await expect.poll(()=>p.locator('.adv-node img').evaluateAll(imgs=>imgs.filter(img=>(img as HTMLImageElement).naturalWidth>0).length)).toBeGreaterThanOrEqual(6);
  for(const [width,height] of [[1366,768],[1920,1080],[2560,1440]] as const){await p.setViewportSize({width,height});await b(p,'Fit graph').click();await capture(p,info,'after-'+width);}
  await p.setViewportSize({width:1366,height:768});await b(p,'Fit graph').click();
  await b(p,'Library').click();await field(p,'Filter by type').selectOption('MAP');
  const from=Date.now();if(recording)await p.waitForTimeout(500);
  const map=b(p,'Map · The Salt Vault');const start=await center(map),bounds=(await canvas(p).boundingBox())!;
  const dropPoint={x:bounds.x+bounds.width*.36,y:bounds.y+bounds.height*.81};
  await p.mouse.move(start.x,start.y);await p.mouse.down();await p.mouse.move(start.x+8,start.y+3,{steps:3});await p.mouse.move(dropPoint.x,dropPoint.y,{steps:12});
  await p.mouse.move(dropPoint.x+1,dropPoint.y+1);await expect(p.locator('.adv-drophint')).toContainText('Create node');await capture(p,info,'map-drag');
  if(recording)await p.waitForTimeout(700);await p.mouse.up();await expect(field(p,'Node type')).toHaveValue('MAP');await expect(p.locator('.adv-pin')).toContainText('The Salt Vault');
  if(recording)await p.waitForTimeout(650);await clip(info,started,from);
  await field(p,'Node title').fill('Vault floor plan');await field(p,'Filter by type').selectOption('NPC_GROUP');
  await b(p,'NPC group · Caravan hands').dragTo(n(p,'Vault floor plan'));await expect(p.locator('.adv-pin')).toHaveCount(2);
  await field(p,'Filter by type').selectOption('QUEST');await b(p,'Quest · Find the caravan').dragTo(n(p,'Vault floor plan'));
  await field(p,'Filter by type').selectOption('ENCOUNTER');await b(p,'Encounter · Lift the grate').dragTo(n(p,'Vault floor plan'));await expect(p.locator('.adv-pin')).toHaveCount(4);
  await field(p,'Scene visibility').selectOption('GM_ONLY');
  await b(p,'Fit graph').click();await drag(p,b(p,'Connect from Vault floor plan'),n(p,'The Salt Vault'));
  await expect(p.getByRole('heading',{name:'Transition properties'})).toBeVisible();await field(p,'Transition label').fill('Enter through the grate');await field(p,'Condition').fill('The salt key is held');
  await b(p,'Reverse direction').click();await expect(field(p,'Destination').locator('option:checked')).toHaveText('Vault floor plan');
  await b(p,'Box selection').click();
  const first=(await n(p,'Alder Ford').boundingBox())!,second=(await n(p,'Seven-Marker Road').boundingBox())!;
  await p.mouse.move(first.x-3,first.y-2);await p.mouse.down();await p.mouse.move(second.x+second.width-2,second.y+second.height-2,{steps:10});await p.mouse.up();
  await expect(p.getByRole('heading',{name:/Selected nodes · 2/})).toBeVisible();await field(p,'Chapter or group').fill('The crossing');await b(p,'Assign chapter').click();
  const head=b(p,'The crossing 2'),origin=await center(head);await p.mouse.move(origin.x,origin.y);await p.mouse.down();await p.mouse.move(origin.x+25,origin.y+26,{steps:8});await p.mouse.up();
  await n(p,'Alder Ford').click({button:'right'});await p.getByRole('menuitem',{name:'Copy',exact:true}).click();
  await canvas(p).focus();await p.keyboard.press('Control+v');await expect(p.locator('.adv-node')).toHaveCount(11);
  await b(p,'Undo').click();await expect(p.locator('.adv-node')).toHaveCount(9);await b(p,'Redo').click();
  await b(p,'Fit graph').click();await save(p);const saved=await project(p);expect(saved.document.nodes).toHaveLength(11);
  expect(saved.document.nodes.filter(v=>v.chapter==='The crossing')).toHaveLength(4);expect(saved.document.edges.find(e=>e.title==='Enter through the grate')?.condition).toBe('The salt key is held');
  await p.reload();await expect(p.locator('.adv-node')).toHaveCount(11);await b(p,'Outline').click();await expect(p.locator('.adv-outline li')).toHaveCount(11);
  await b(p,'Versions').click();await field(p,'Revision to inspect').selectOption('1');await b(p,'Compare with draft').click();
  await expect(p.getByRole('region',{name:'Revision differences'})).toContainText('Vault floor plan');await capture(p,info,'chapter-comparison');
});

test('D · duplicating and deploying a revised adventure keeps the original campaign independent',async({page:p},info)=>{
  await register(p);
  const contents=[{kind:'DOCUMENT',title:'Copper charter'},{kind:'QUEST',title:'Find the archivist'}];
  for(const material of contents){
    const response=await p.request.post('/api/master-studio/materials',{data:{id:crypto.randomUUID(),document:{...material,publicText:'First edition'}}});
    expect(response.ok()).toBe(true);
  }
  await empty(p,'The bronze archive');await field(p,'Node title').fill('The library');await field(p,'Public description').fill('The first ledger.');
  for(const material of contents){await field(p,'Library material').selectOption({label:material.title+' · r1'});await b(p,'Attach material').click();}
  await save(p);const source=p.url();const original=await deploy(p);await p.goto(source);await b(p,'Versions').click();await b(p,'Make independent copy').click();
  await expect(p.locator('.adv-top h1')).toHaveText('The bronze archive (copy)');const copyUrl=p.url();expect(copyUrl).not.toBe(source);
  for(const material of contents){
    await p.locator('.adv-pin').getByRole('link',{name:material.title+' · r1'}).click();await expect(field(p,'Title')).toHaveValue(material.title);
    await field(p,'Public description').fill('Second edition of '+material.title);
    const saved=p.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/master-studio/materials/'));
    await b(p,'Save material').click();expect((await saved).ok()).toBe(true);await p.goto(copyUrl);
    await p.locator('.adv-pin').filter({hasText:material.title}).getByRole('button',{name:'Pin r2',exact:true}).click();
    await save(p);
  }
  await field(p,'Node title').fill('The northern library');await field(p,'Public description').fill('Follow the second ledger.');
  await b(p,'＋ Add node').click();await field(p,'Node title').fill('A sealed record');await b(p,'Structure').click();await p.locator('.adv-structure').getByRole('button',{name:'The northern library',exact:true}).click();
  await field(p,'Destination').selectOption({label:'A sealed record'});await field(p,'Transition label').fill('Read the next page');await b(p,'Add transition').click();await save(p);
  const next=await deploy(p);expect(next).not.toBe(original);
  for(const [id,title] of [[original,'The library'],[next,'The northern library']]){
    const response=await p.request.get('/api/campaigns/'+id+'/adventure');expect(response.ok()).toBe(true);const {nodes,materials}=(await response.json()).adventure;expect(nodes[0].title).toBe(title);
    for(const entry of contents)expect(materials.find((m:{title:string})=>m.title===entry.title)?.publicText).toBe(id===original?'First edition':'Second edition of '+entry.title);
  }
  await p.goto(source);await b(p,'Node').click();await expect(field(p,'Node title')).toHaveValue('The library');await expect(p.locator('.adv-node')).toHaveCount(1);
  await p.goto(source+'?revision=2');await expect(p.getByText('Published revision · r2')).toBeVisible();await expect(field(p,'Node title')).toHaveCount(0);
  await b(p,'Compare with current revision').click();await expect(p.getByRole('region',{name:'Revision differences'})).toContainText('No differences.');
  await capture(p,info,'pinned-history');
});

test('E · connection loss, stale map and competing revisions preserve a recoverable draft',async({page:p,context},info)=>{
  await register(p);const map=await p.request.post('/api/map-studio/projects',{data:newMap('Flood map')});expect(map.status()).toBe(201);const mapId=(await map.json()).project.id;
  await empty(p,'Tide log');await field(p,'Node title').fill('River');await save(p);
  const url=p.url(),path='/api/adventures/'+url.split('/').at(-1);
  await field(p,'Node title').fill('Offline tide');await p.route('**'+path,r=>r.request().method()==='PUT'?r.abort('internetdisconnected'):r.continue());
  await b(p,'Save').click();await expect(p.getByRole('alert')).toBeVisible();await expect(field(p,'Node title')).toHaveValue('Offline tide');
  await p.unroute('**'+path);p.once('dialog',d=>d.accept());await p.reload();await b(p,'Restore draft').click();await expect(field(p,'Node title')).toHaveValue('Offline tide');
  await save(p);const other=await context.newPage();await other.goto(url);await expect(field(other,'Node title')).toHaveValue('Offline tide');
  await b(p,'Library').click();await field(p,'Filter by type').selectOption('MAP');const archived=await p.request.put('/api/map-studio/projects/'+mapId+'/archive',{data:{revision:1,archived:true}});expect(archived.ok()).toBe(true);
  await b(p,'Map · Flood map').click();await expect(p.getByRole('alert')).toContainText('map is unavailable');await expect(field(p,'Node title')).toHaveValue('Offline tide');
  await field(p,'Node title').fill('My tidal chart');await field(other,'Node title').fill('Revised by coauthor');await save(other);
  await b(p,'Save').click();await expect(b(p,'Save draft as a copy')).toBeVisible();await expect(p.getByRole('region',{name:'Revision differences'})).toContainText('Revised by coauthor');
  await capture(p,info,'conflict');await b(p,'Save draft as a copy').click();await expect(p.locator('.adv-top h1')).toHaveText('Tide log (copy)');
  await expect(field(p,'Node title')).toHaveValue('My tidal chart');await expect(field(other,'Node title')).toHaveValue('Revised by coauthor');await other.close();
  await field(p,'Node title').fill('Saved by the editor');await expect(p.locator('.adv-top [role=status]')).toHaveText(/^Saved · r/,{timeout:25000});
  expect((await project(p)).document.nodes[0]?.title).toBe('Saved by the editor');
  const copy=p.url();await field(p,'Node title').fill('');await p.close();
  const reopened=await context.newPage();await reopened.goto(copy);await b(reopened,'Restore draft').click();
  await expect(field(reopened,'Node title')).toHaveValue('');await field(reopened,'Node title').fill('Recovered after closing');await save(reopened);
  await reopened.close();
});
