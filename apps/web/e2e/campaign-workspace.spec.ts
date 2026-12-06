import {waitForFordArtwork} from './support/rendered-ford';
import { test,expect,type Page,type BrowserContext } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { DirectorAction,DirectorView } from '@nri/contracts/campaign-adventures';
import type { AdventureProject } from '@nri/contracts/adventures';

const resolutions=[[1366,768],[1920,1080],[2560,1440]] as const;
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
test('A GM and two players use their own campaign handouts, board and journal',async({browser,baseURL},info)=>{
  test.setTimeout(180000);
  const baseline=process.env.NRI_CAMPAIGN_BEFORE==='1',evidence=process.env.NRI_CAMPAIGN_EVIDENCE;
  const target=evidence?join(evidence,baseline?'before':'after'):info.outputDir;
  await mkdir(target,{recursive:true});
  async function captures(page:Page,name:string){
    if(!evidence)return;
    for(const [width,height] of resolutions){
      await page.setViewportSize({width,height});
      await page.screenshot({path:join(target,name+'-'+width+'.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:1366,height:768});
  }
  async function actor(displayName:string,video=false){
    const context=await browser.newContext({baseURL:baseURL!,locale:'en-US',viewport:{width:1366,height:768},
      reducedMotion:'reduce',...(evidence&&!baseline&&video?{recordVideo:{dir:info.outputDir,size:{width:1366,height:768}}}:{})});
    const result=await context.request.post('/api/auth/register',{data:{displayName,email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID()}});
    expect(result.status()).toBe(201);
    return {context,page:await context.newPage(),id:(await result.json()).user.id as string};
  }
  async function post(c:BrowserContext,path:string,data:unknown){
    const r=await c.request.post(path,{data});expect(r.ok(),path+' '+r.status()).toBeTruthy();return r.json();
  }
  const gm=await actor('Caravan guide',true),scout=await actor('River scout',true),scribe=await actor('Archivist');
  try{
    const id=crypto.randomUUID();
    const {project}=await post(gm.context,'/api/adventures/caravan',{id,language:'en'}) as {project:AdventureProject};
    await post(gm.context,'/api/adventures/'+id+'/publish',{expectedRevision:1});
    const {campaignId}=await post(gm.context,'/api/adventures/'+id+'/releases/1/deploy',{requestId:crypto.randomUUID()});
    const path='/api/campaigns/'+campaignId+'/adventure';
    const {invitation}=await post(gm.context,'/api/invitations',{campaignId,expiresInHours:1});
    for(const player of [scout,scribe])await post(player.context,'/api/invitations/'+invitation+'/accept',{});
    const view=async()=>(await(await gm.context.request.get(path)).json()).adventure as DirectorView;
    const initial=await view();
    const material=(kind:string)=>initial.materials.find(m=>m.kind===kind)!;
    const letter=material('DOCUMENT'),clue=material('CLUE'),quest=material('QUEST'),portrait=material('NPC');
    const change=async(action:DirectorAction)=>post(gm.context,path+'/commands',{requestId:crypto.randomUUID(),expectedVersion:(await view()).version,action});
    for(const [index,m] of [letter,portrait,quest].entries()){
      await change({type:'REVEAL',materialId:m.id,audience:{scope:'PARTY'}});
      await change({type:'LAYOUT',materialId:m.id,layout:{x:3+31*index,y:index%2?14:7,width:30,height:74,order:index+1}});
    }
    await change({type:'QUEST',materialId:quest.id,stage:'IN_PROGRESS',goals:[]});
    await change({type:'CHRONICLE',entry:{id:crypto.randomUUID(),title:'Night at Alder Ford',body:'The party followed the wagon tracks to the river. The missing letter arrived just before dawn.',gmNotes:'Ferry keeper is waiting.',gameDate:'First light',session:1,nodeId:null,related:[],audience:{scope:'PARTY'},published:true}});
    for(const actor of [gm,scout,scribe]){
      await actor.page.goto('/');
      await button(actor.page,project.document.title).click();
      await expect(actor.page.locator('.adv-board')).toBeVisible();
    }
    if(!baseline){
      const importedTitle='Ferry dispatch';
      await post(gm.context,'/api/master-studio/materials',{id:crypto.randomUUID(),document:{kind:'DOCUMENT',title:importedTitle,
        publicText:'# Old crossing\n- Send a lantern\n- Keep watch',gmNotes:'Watch the sealed gate.',documentTemplate:'TECHNICAL'}});
      const doc2=structuredClone(project.document);
      doc2.nodes[0]!.title='The crossing after dark';
      expect((await gm.context.request.put('/api/adventures/'+id,{data:{expectedRevision:1,document:doc2}})).ok()).toBe(true);
      await post(gm.context,'/api/adventures/'+id+'/publish',{expectedRevision:2});
      await button(gm.page,'Add to table').click();
      const dock=gm.page.getByRole('dialog',{name:'Adventure Director'});
      await expect(dock).toContainText('The crossing after dark');
      await expect(dock).toContainText('Touches prepared or active campaign content');
      await dock.getByLabel('Search personal library').fill(importedTitle);
      await button(gm.page,'Import private copy').click();
      await expect.poll(async()=>(await view()).materials.some(m=>m.title===importedTitle)).toBe(true);
      await button(gm.page,'Close adventure panel').click();
      await expect(gm.page.locator('.adv-board')).toContainText(importedTitle);
      await expect(scribe.page.locator('.adv-board')).not.toContainText(importedTitle);
      const card=gm.page.locator('.adv-board-card').filter({hasText:importedTitle});
      // An existing card can leave the table and return with the same campaign identity.
      await card.hover();await card.getByRole('button',{name:'Remove from board · '+importedTitle}).click();
      await expect(card).toHaveCount(0);
      await button(gm.page,'Adventure Director').click();await button(gm.page,'Materials').click();
      await dock.getByLabel('Search materials').fill(importedTitle);
      await gm.page.getByTestId('director-material').locator('summary').filter({hasText:'Lobby card'}).click();
      await button(gm.page,'Place on lobby board').click();await expect(card).toHaveCount(1);
      await button(gm.page,'Close adventure panel').click();
      const grip=card.locator('.adv-resize');
      await grip.scrollIntoViewIfNeeded();
      const handle=await grip.boundingBox();expect(handle).toBeTruthy();
      await gm.page.mouse.move(handle!.x+handle!.width/2,handle!.y+handle!.height/2);await gm.page.mouse.down();await gm.page.mouse.move(handle!.x+handle!.width/2+34,handle!.y+handle!.height/2+15,{steps:5});await gm.page.mouse.up();
      await expect.poll(async()=>(await view()).materials.find(m=>m.title===importedTitle)?.layout?.width??0).toBeGreaterThan(32);
      await card.hover();await card.getByRole('button',{name:'Remove from board · '+importedTitle}).click();await expect(card).toHaveCount(0);
      await gm.page.evaluate(()=>scrollTo(0,0));
    }
    await captures(gm.page,'campaign-lobby');
    await button(gm.page,'Start session').click();
    for(const actor of [scout,scribe])await actor.page.getByRole('button',{name:/Open table/}).click();
    for(const actor of [gm,scout])await expect(actor.page.locator('.table-canvas canvas')).toBeVisible();
    await button(gm.page,'Fit scene').click();await waitForFordArtwork(gm.page);
    await button(scout.page,'Fit scene').click();await waitForFordArtwork(scout.page);
    await captures(gm.page,'gm-screen');
    await captures(scout.page,'player-tabletop');
    await button(gm.page,'Adventure Director').click();
    const director=gm.page.getByRole('dialog',{name:'Adventure Director'});
    await expect(director).toBeVisible();
    if(!baseline){
      const divider=director.getByRole('separator');
      const w=Number(await divider.getAttribute('aria-valuenow'));
      await divider.focus();await gm.page.keyboard.press('ArrowLeft');
      await expect(divider).toHaveAttribute('aria-valuenow',String(w+24));
      await gm.page.keyboard.press('ArrowRight');
      await expect(divider).toHaveAttribute('aria-valuenow',String(w));
      await button(gm.page,'Fit scene').click();await expect(director).toBeVisible();
    }
    await captures(gm.page,'director');
    await button(gm.page,'Materials').click();
    await director.getByRole('button',{name:new RegExp(clue.title)}).first().click();
    await gm.page.getByLabel('Audience',{exact:true}).selectOption('SELECTED');
    await gm.page.getByLabel('River scout',{exact:true}).check();
    await button(gm.page,'Apply audience').click();
    await expect.poll(async()=>(await(await scout.context.request.get(path)).json()).adventure.handouts.some((m:{id:string})=>m.id===clue.id)).toBe(true);
    if(!baseline){
      await button(gm.page,'Pin material').click();
      await expect(button(gm.page,'Unpin')).toBeVisible();
      await director.getByRole('button',{name:new RegExp(letter.title)}).first().click();
      await gm.page.getByTestId('director-material').locator('summary').filter({hasText:'Edit campaign copy'}).click();
      await gm.page.getByLabel('Text for recipients').fill('# At the seventh stone\nAda, the water is rising. Meet us at the old salt yard.\n\n- Bring the ledgers\n- Watch for a blue thread\n\n**Il, caravan captain**');
      await gm.page.getByLabel('Document style').selectOption('LETTER');
      await button(gm.page,'Preview handout').click();
      await expect(director.getByRole('heading',{name:'At the seventh stone'})).toBeVisible();
      await button(gm.page,'Save campaign material').click();
      await expect.poll(async()=>(await view()).materials.find(m=>m.id===letter.id)?.historyCount).toBe(1);
      await gm.page.getByTestId('director-material').locator('summary').filter({hasText:'Campaign copy history'}).click();
      await expect(gm.page.getByLabel('Previous version')).toBeVisible();
      await button(gm.page,'Direction').click();
      await expect(gm.page.getByTestId('adventure-director')).toContainText('Pinned');
    }
    await button(scout.page,'Adventure journal').click();
    const journal=scout.page.getByRole('dialog',{name:'Adventure journal'});
    await journal.getByRole('button',{name:new RegExp(letter.title)}).first().click();
    await captures(scout.page,'handout');
    await button(scout.page,'Chronicle').click();
    await expect(journal).toContainText('Night at Alder Ford');
    await captures(scout.page,'journal');
    await button(scribe.page,'Adventure journal').click();
    await expect(scribe.page.getByRole('dialog')).not.toContainText(clue.title);
    if(!baseline){
      await button(scout.page,'Materials').click();
      await scout.page.getByRole('combobox',{name:'Filter materials'}).selectOption('personal');
      await expect(journal).toContainText(clue.title);
      await expect(journal).not.toContainText(letter.title);
      const liveVersion=(await view()).version;
      await button(gm.page,'Sources').click();
      const source=director.getByRole('link',{name:'Open published source'});
      await expect(source).toHaveAttribute('href','#adventures/'+id+'?revision=2');
      const opened=gm.context.waitForEvent('page');
      await source.click({modifiers:['Control']});
      const readOnly=await opened;
      await expect(readOnly.locator('.adv-top')).toContainText('Published revision · r2');
      await expect(readOnly.getByRole('textbox',{name:'Node title'})).toHaveCount(0);
      await readOnly.close();
      await button(gm.page,'Keep current release').click();
      await expect(director).toHaveCount(0);
      expect((await view()).version).toBe(liveVersion);

    }
  }finally{
    await Promise.all([gm.context.close(),scout.context.close(),scribe.context.close()]);
    if(evidence&&!baseline){
      await gm.page.video()?.saveAs(join(target,'conduct-session.webm'));
      await scout.page.video()?.saveAs(join(target,'read-documents.webm'));
    }
  }
});

test('A standalone campaign prepares a private table before installing an adventure',async({page})=>{
  test.skip(process.env.NRI_CAMPAIGN_BEFORE==='1','Standalone preparation starts in V0.5.1');
  expect((await page.request.post('/api/auth/register',{data:{email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID(),displayName:'Table host'}})).status()).toBe(201);
  const title='Riverside dispatches',materialTitle='The ferry ledger';
  const create=await page.request.post('/api/campaigns',{data:{title}});
  expect(create.status()).toBe(201);
  const {campaign}=await create.json();
  expect((await page.request.post('/api/master-studio/materials',{data:{id:crypto.randomUUID(),document:{kind:'DOCUMENT',title:materialTitle,publicText:'The ledger was signed at dawn.'}}})).status()).toBe(201);
  const path='/api/campaigns/'+campaign.id;
  const before=await(await page.request.get(path+'/lobby')).json();
  await page.goto('/');await button(page,title).click();
  await button(page,'Add to table').click();
  await button(page,'Import private copy').click();
  await expect(page.locator('.adv-board')).toContainText(materialTitle);
  await button(page,'Close adventure panel').click();
  await page.reload();
  await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
  await page.locator('.adv-board').getByRole('button',{name:materialTitle,exact:true}).click();
  await expect(page.getByTestId('director-material')).toContainText('The ledger was signed at dawn.');
  await expect(page.getByLabel('Audience',{exact:true})).toHaveValue('GM');
  expect(await(await page.request.get(path+'/lobby')).json()).toEqual(before);
  expect(await(await page.request.get(path+'/scenes')).json()).toEqual([]);
});
