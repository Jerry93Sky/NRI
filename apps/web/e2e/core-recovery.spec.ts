import { revealTableControls, useAdvancedTable } from './helpers/tabletop';
import {test,expect,type Page,type TestInfo} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {waitForMovableToken} from './helpers/tabletop';

test.use({actionTimeout:10000});

const exact=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const viewport={width:1366,height:768};
async function capture(page:Page,info:TestInfo,name:string){
  if(process.env.NRI_RECOVERY_EVIDENCE==='1')await page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled'});
}
async function account(page:Page,name:string){
  await exact(page,'Create account').click();
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Email',{exact:true}).fill(crypto.randomUUID()+'@example.test');
  await page.getByLabel('Password',{exact:true}).fill(crypto.randomUUID());
  await exact(page,'Create account').click();
}
async function scene(page:Page,name:string){
  await page.getByRole('button',{name:/Add scene/}).first().click();
  await page.getByLabel('Scene name').fill(name);
  await exact(page,'Create').click();
  await expect(page.locator('.scene-tab-wrap.selected')).toContainText(name);
}

test('GM and two guests start an unprepared campaign and improvise from the tabletop',async({browser,baseURL},info)=>{
  test.setTimeout(180000);
  const options={baseURL:baseURL!,locale:'en-US',viewport,reducedMotion:'reduce' as const};
  const stage=await browser.newContext(options);
  const signUp=await stage.newPage();
  await signUp.goto('/');
  await account(signUp,'Recovery guide');
  await expect(signUp.getByRole('heading',{name:'Your campaigns'})).toBeVisible();
  const storageState=await stage.storageState();
  await stage.close();
  const gmContext=await browser.newContext({...options,storageState,permissions:['clipboard-read','clipboard-write']});
  let recordedContext:typeof gmContext|undefined;
  const visitors=await Promise.all([0,1].map(()=>browser.newContext(options)));
  try{
    let gm=await gmContext.newPage();
    await gm.goto('/');
    await capture(gm,info,'catalog');
    await exact(gm,'Create a new adventure').click();
    await gm.getByLabel('Campaign name').fill('Station after sunset');
    await gm.getByText('Genre and door appearance',{exact:true}).click();
    await gm.getByLabel('Genre',{exact:true}).selectOption('science-fiction');
    await exact(gm,'Use genre suggestion').click();
    await capture(gm,info,'campaign-create');
    await exact(gm,'Create').click();
    await expect(gm.getByRole('heading',{name:'Station after sunset',exact:true})).toBeVisible();
    await capture(gm,info,'lobby');
    const invite=gm.waitForResponse(r=>r.url().endsWith('/api/invitations')&&r.status()===201);
    await exact(gm,'Invite players').click();
    const invitation=(await (await invite).json()).invitation;
    const guests=await Promise.all(visitors.map(c=>c.newPage()));
    for(const [i,p] of guests.entries()){
      await p.goto('/?invite='+encodeURIComponent(invitation));
      await account(p,['Rowan','Ari'][i]!);
      await expect(p.getByRole('heading',{name:'Station after sunset',exact:true})).toBeVisible();
      await expect(exact(p,'Invite players')).toHaveCount(0);
    }
    const manual=gm.locator('.manual-invitation');
    if(await manual.isVisible())await manual.getByRole('button',{name:'Cancel',exact:true}).click();
    if(process.env.NRI_RECOVERY_EVIDENCE==='1'){
      recordedContext=await browser.newContext({...options,storageState:await gmContext.storageState(),
        recordVideo:{dir:info.outputPath('video'),size:{width:1092,height:614}}});
      gm=await recordedContext.newPage();
      await gm.goto('/');
      await exact(gm,'Station after sunset').click();
    }
    await gm.getByRole('button',{name:/Open table/}).click();
    await useAdvancedTable(gm);
    await scene(gm,'Arrival platform');
    await expect(gm.locator('.table-canvas canvas')).toBeVisible();
    const png=await gm.evaluate(()=>{
      const c=document.createElement('canvas');c.width=640;c.height=480;const g=c.getContext('2d')!;
      g.fillStyle='#504c47';g.fillRect(0,0,640,480);g.fillStyle='#6b6955';g.fillRect(20,100,580,275);
      g.fillStyle='#a08a5d';g.fillRect(44,352,550,16);return c.toDataURL('image/png').split(',')[1]!;
    });
    const background=gm.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/background')&&r.ok());
    const map=gm.waitForEvent('filechooser');await revealTableControls(gm, 'preparation-tools'); await exact(gm,'Upload map').click();
    await (await map).setFiles({name:'arrival.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await expect(gm.getByRole('status').filter({hasText:'Map uploaded'})).toBeVisible();
    const {scene:sceneState}=await (await background).json() as {scene:{width:number;height:number;campaignId:string}};
    expect(sceneState.width/sceneState.height).toBeCloseTo(640/480,2);
    await revealTableControls(gm, 'scene-commands');
    await exact(gm,'Grid & size').click();await gm.locator('input[name=gridSize]').fill('50');
    await gm.locator('.settings-dialog button.primary').click();await expect(gm.locator('.settings-dialog')).toHaveCount(0);
    await exact(gm,'Add token').click();
    await capture(gm,info,'gm');
    await Promise.all(guests.map(async p=>{await p.getByRole('button',{name:/Open table/}).click();await useAdvancedTable(p);await expect(p.locator('.live-status')).toHaveText('Live');}));
    const [rowan,ari]=guests as [Page,Page];
    const firstToken = gm.locator('.token-property-card').filter({ hasText: 'Token 1' });
    await firstToken.locator('summary').click();
    await firstToken.getByRole('combobox', { name: /owner/i }).selectOption({ label: 'Rowan' });
    await capture(guests[0]!,info,'player');
    const board=gm.locator('.table-canvas canvas');
    await revealTableControls(gm, 'preparation-tools'); await exact(gm,'Quick NPC').click();
    const form=gm.getByRole('dialog',{name:'Quick NPC'});
    await form.getByLabel('NPC name').fill('Stranded conductor');
    await form.locator('summary').click();await form.getByLabel('Resource 1',{exact:true}).fill('Resolve');
    await form.getByLabel('Starting maximum 1').fill('4');
    await form.getByLabel('GM note').fill('Knows the emergency exit');
    await capture(gm,info,'quick-npc');
    await form.getByRole('button',{name:'Choose map position'}).click();
    const target=()=>board.boundingBox().then(b=>({x:b!.x+b!.width/2,y:b!.y+b!.height/2}));
    const placement=gm.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/tokens')&&r.ok());
    let pt=await target();
    await gm.mouse.click(pt.x,pt.y);
    const {token}=await (await placement).json() as {token:{x:number;y:number}};
    async function point(x:number,y:number){
      const b=(await board.boundingBox())!;
      const scale=Math.max(.1,Math.min(4,Math.min(b.width/sceneState.width,b.height/sceneState.height)*.9));
      return {x:b.x+b.width/2+(x-sceneState.width/2)*scale,y:b.y+b.height/2+(y-sceneState.height/2)*scale};
    }
    const tokenPoint=()=>point(token.x*50,token.y*50);
    await expect(gm.getByRole('status').filter({hasText:'NPC placed on the map'})).toBeVisible();
    pt=await waitForMovableToken(gm,tokenPoint);
    await gm.mouse.click(pt.x,pt.y,{button:'right'});
    const hud=gm.getByRole('region',{name:'Token actions'});
    const remove=hud.getByRole('button',{name:'Remove token from scene'});await expect(remove).toBeVisible();
    await expect.poll(()=>hud.evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThan(2);
    await capture(gm,info,'token');
    await remove.click();
    await expect(hud).toHaveCount(0);
    await expect(gm.getByRole('status').filter({hasText:'Token removed from the scene'})).toBeVisible();
    await capture(gm,info,'removed');
    const recovered=gm.waitForResponse(r=>r.url().endsWith('/token-lifecycle')&&r.ok());
    await gm.keyboard.press('Control+z');await recovered;
    pt=await waitForMovableToken(gm,tokenPoint);await gm.mouse.click(pt.x,pt.y,{button:'right'});
    await expect(hud.getByText('Stranded conductor',{exact:true})).toBeVisible();
    await gm.keyboard.press('Escape');
    const resolve=gm.locator('.owned-token-resources').filter({hasText:'Stranded conductor'})
      .locator('.token-resource-quick').filter({hasText:'Resolve'});
    await expect(resolve.locator('output')).toHaveText('4 / 4');
    await resolve.getByRole('button',{name:'−',exact:true}).click();
    await expect(resolve.locator('output')).toHaveText('3 / 4');
    await exact(gm,'Live Library').click();
    const library=gm.getByRole('complementary',{name:'Live session library'});
    await expect(library).toBeVisible();
    if((await library.locator('details.live-library').getAttribute('open'))===null)await library.locator('summary').first().click();
    await library.getByRole('button',{name:'Upload or manage images'}).click();
    const files=gm.locator('.asset-library-dialog');
    await files.getByRole('combobox',{name:'Upload as'}).selectOption('DECORATION');
    const image=gm.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/assets')&&r.status()===201);
    await files.locator('input[type=file]').setInputFiles({name:'platform-bench.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await image;
    await files.locator('header button').click();
    await library.getByRole('button',{name:/platform-bench/}).click();
    const objectCreated=gm.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/objects')&&r.status()===201);
    await library.getByRole('button',{name:'Place on map',exact:true}).click();
    const {object: bench}=await (await objectCreated).json();
    await expect(library.getByRole('status')).toContainText('Placed on the map');
    await exact(gm,'Live Library').click();
    await exact(gm,'Fit scene').click();
    const benchAt=await point(bench.x+bench.width/2,bench.y+bench.height/2);
    const objectMenu=gm.getByRole('region',{name:'Object actions'});
    async function openBench() {
      await gm.mouse.click(benchAt.x,benchAt.y,{button:'right'});
      const underneath=hud.getByRole('button',{name:'Objects at this point',exact:true});
      await expect(objectMenu.or(underneath)).toBeVisible();
      if(await underneath.isVisible())await underneath.click();
      await expect(objectMenu).toBeVisible();
    }
    await openBench();
    await objectMenu.getByRole('button',{name:'Hide object',exact:true}).click();
    const benchPath=`/api/scenes/${bench.sceneId}/objects`;
    const readBench=async()=>((await (await gm.request.get(benchPath)).json()) as Array<{id:string;visible:boolean}>).find(item=>item.id===bench.id);
    await expect.poll(async()=>(await readBench())?.visible).toBe(false);
    await openBench();
    await objectMenu.getByRole('button',{name:'Delete object',exact:true}).click();
    await expect.poll(readBench).toBeUndefined();
    await exact(gm,'Undo').click();
    await expect.poll(async()=>(await readBench())?.id).toBe(bench.id);
    await exact(gm,'Live Library').click();
    await library.getByRole('button',{name:'Create here',exact:true}).click();
    await library.getByRole('combobox',{name:'New session entry'}).selectOption('clue');
    await library.getByLabel('Clue title').fill('Ticket for a closed station');
    await library.getByLabel('Clue text').fill('The last platform is behind the workshop.');
    await library.getByRole('combobox',{name:'Handout audience'}).selectOption({label:'Rowan'});
    await library.getByRole('button',{name:'Save clue',exact:true}).click();
    await expect(library.getByText('Clue saved',{exact:true})).toBeVisible();
    await library.getByRole('combobox',{name:'New session entry'}).selectOption('sheet');
    await library.getByRole('combobox',{name:'Existing scene token'}).selectOption({label:'Stranded conductor'});
    await library.getByRole('button',{name:'Attach manual sheet',exact:true}).click();
    await expect(library.getByText(/Manual sheet attached/)).toBeVisible();
    await library.getByRole('combobox',{name:'Existing scene token'}).selectOption({label:'Token 1'});
    await library.getByRole('button',{name:'Attach manual sheet',exact:true}).click();
    await expect(library.getByText(/Manual sheet attached/)).toBeVisible();
    await library.getByRole('combobox',{name:'New session entry'}).selectOption('item');
    await library.getByLabel('Manual item name').fill('Brass platform key');
    await library.getByRole('combobox',{name:'Item destination'}).selectOption({label:'Token 1'});
    await library.getByRole('button',{name:'Create and give',exact:true}).click();
    await expect(library.getByText(/Added to inventory|Item granted/)).toBeVisible();
    const charactersPath=`/api/campaigns/${sceneState.campaignId}/characters`;
    await expect.poll(async()=>{
      const {items}=await (await rowan.request.get(charactersPath)).json();
      const recipient=items.find((item:{name:string})=>item.name==='Token 1');
      return recipient ? await (await rowan.request.get(`${charactersPath}/${recipient.id}/inventory`)).text() : '';
    }).toContain('Brass platform key');
    await capture(gm,info,'library');
    await exact(gm,'Live Library').click();
    await exact(rowan,'Adventure journal').click();
    await expect(rowan.getByText('Ticket for a closed station',{exact:true})).toBeVisible();
    await expect(ari.getByText('Ticket for a closed station',{exact:true})).toHaveCount(0);
    await exact(gm,'Fit scene').click();pt=await tokenPoint();await gm.mouse.click(pt.x,pt.y,{button:'right'});
    await hud.getByRole('button',{name:'Open character sheet',exact:true}).click();
    const sheet=gm.getByRole('dialog',{name:'Character Studio'});
    await expect(sheet.getByRole('heading',{name:'Stranded conductor',exact:true})).toBeVisible();
    await capture(gm,info,'character-sheet');await gm.keyboard.press('Escape');
    await expect(sheet).toBeHidden();await expect(board).toBeVisible();
    await gm.locator('.chat-compose input').fill('Meet beside the old lamp.');
    await gm.locator('.chat-compose button').click();
    await expect(ari.getByText('Meet beside the old lamp.',{exact:true})).toBeVisible();
    await ari.locator('.chat-compose input').fill('We will take the service stairs.');
    await ari.locator('.chat-compose button').click();
    await expect(gm.getByText('We will take the service stairs.',{exact:true})).toBeVisible();
    await gm.locator('.manual-roll summary').click();
    await gm.getByLabel('Dice count',{exact:true}).fill('2');
    await gm.getByRole('combobox',{name:'Die type',exact:true}).selectOption('6');
    await gm.getByLabel('Modifier',{exact:true}).fill('1');
    await exact(gm,'Roll selected dice').click();
    await expect(gm.locator('.roll-row').first()).toContainText('2d6+1');
    await gm.locator('.manual-roll summary').click();
    await exact(gm,'Fit scene').click();
    const obstacleEditor=exact(gm,'Obstacles');
    const selectedObstacle=gm.getByRole('group',{name:'Selected obstacle'});
    const clickMap=async(x:number,y:number)=>{
      const location=await point(x,y);
      await gm.mouse.click(location.x,location.y);
    };
    async function placeObstacle(tool:string, label:string, start:number, end:number){
      await exact(gm,tool).click();
      await clickMap(start,700);await clickMap(end,700);
      await expect(selectedObstacle.locator('strong')).toHaveText(label);
      await expect(exact(gm,label==='Wall'?'Delete obstacle':'Remove and leave gap')).toBeEnabled();
    }
    await obstacleEditor.click();
    await expect(gm.getByRole('group',{name:'Obstacle tools'})).toBeVisible();
    await expect(gm.locator('.geometry-editor [role=status]')).toHaveCount(0);
    await placeObstacle('Draw wall','Wall',550,1100);
    await exact(gm,'Draw door').click();
    await clickMap(550,500);
    await gm.keyboard.press('Escape');
    await exact(gm,'Draw door').click();
    const cut=gm.waitForResponse(r=>r.url().endsWith('/opening')&&r.status()===201);
    await clickMap(950,700);
    const {obstacle:door}=await (await cut).json();
    await expect(gm.getByLabel('Door state')).toBeEnabled();
    await exact(gm,'Select obstacle').click();
    const from=await point(950,700), to=await point(900,700);
    const movedDoor=gm.waitForResponse(r=>r.url().endsWith('/geometry/'+door.id)&&r.request().method()==='PATCH'&&r.ok());
    await gm.mouse.move(from.x,from.y);await gm.mouse.down();await gm.mouse.move(to.x,to.y,{steps:6});await gm.mouse.up();
    expect((await (await movedDoor).json()).obstacle.start.x).toBeLessThan(door.start.x);
    await expect(exact(gm,'Undo')).toBeEnabled();
    const undoDoor=gm.waitForResponse(r=>r.url().endsWith('/geometry/history')&&r.status()===204);
    await gm.keyboard.press('Control+z');await undoDoor;
    await expect(gm.getByLabel('Door state')).toBeEnabled();
    await gm.getByLabel('Door state').selectOption('OPEN');
    await expect(gm.getByLabel('Door state')).toHaveValue('OPEN');
    await expect(gm.getByLabel('Door state')).toBeEnabled();
    await placeObstacle('Draw window','Window',1100,1250);
    await expect(gm.getByLabel('Blocks vision',{exact:true})).not.toBeChecked();
    await gm.getByLabel('Blocks vision',{exact:true}).click();
    await expect(gm.getByLabel('Blocks vision',{exact:true})).toBeEnabled();
    await expect(gm.getByLabel('Blocks vision',{exact:true})).toBeChecked();
    await gm.getByText('Movement and vision',{exact:true}).click();
    const tactical=gm.getByLabel('Enable tactical visibility',{exact:true});
    await tactical.click();
    await expect(tactical).toBeChecked();
    await exact(gm,'Lighting').click();
    const lighting=gm.locator('.geometry-lighting');
    await lighting.getByRole('button',{name:'Add light',exact:true}).click();
    await gm.keyboard.press('Escape');
    await expect(lighting.getByRole('button',{name:'Add light',exact:true})).toBeVisible();
    await lighting.getByRole('button',{name:'Add light',exact:true}).click();
    await clickMap(750,850);
    await lighting.getByText('Exact coordinates',{exact:true}).click();
    await expect(lighting.getByLabel('X',{exact:true})).not.toHaveValue(String(Math.floor(sceneState.width/2)));
    await lighting.getByLabel('Radius (px)',{exact:true}).fill('320');
    const lightPath=`/api/scenes/${bench.sceneId}/lighting`;
    const readLights=async()=>(await (await gm.request.get(lightPath)).json()).lighting.lights;
    const saveLight=async()=>{
      const saved=gm.waitForResponse(r=>r.url().endsWith(lightPath)&&r.request().method()==='PUT'&&r.ok());
      await lighting.getByRole('button',{name:'Save lighting',exact:true}).click();await saved;
    };
    await saveLight();
    const [light]=await readLights();
    expect(light.radius).toBe(320);
    expect(light.position.x).toBeCloseTo(750, -1);
    await lighting.getByRole('button',{name:'Remove light',exact:true}).click();
    await saveLight();
    expect(await readLights()).toEqual([]);
    await exact(gm,'Undo').click();
    await expect.poll(readLights).toEqual([light]);
    await capture(gm,info,'obstacles');
    await obstacleEditor.click();
    await gm.reload();
    const inCatalogue=exact(gm,'Station after sunset');
    const openTable=gm.getByRole('button',{name:/Open table/});
    await expect(board.or(inCatalogue).or(openTable).first()).toBeVisible();
    if(await inCatalogue.isVisible())await inCatalogue.click();
    await expect(board.or(openTable).first()).toBeVisible();
    if(!await board.isVisible())await openTable.click();
    await expect(board).toBeVisible();
    await expect(gm.locator('.live-status')).toHaveText('Live');
    expect(await readLights()).toEqual([light]);
    await exact(gm,'Fit scene').click();
    await obstacleEditor.click();
    await expect(gm.locator('.geometry-editor [role=status]')).toHaveCount(0);
    await clickMap(700,700);
    await expect(selectedObstacle.locator('strong')).toHaveText('Wall');
    await clickMap(950,700);
    await expect(gm.getByLabel('Door state')).toHaveValue('OPEN');
    await clickMap(1150,700);
    await expect(selectedObstacle.locator('strong')).toHaveText('Window');
    await expect(gm.getByLabel('Blocks vision',{exact:true})).toBeChecked();
    await capture(gm,info,'obstacles-reopened');
    await obstacleEditor.click();
    await exact(gm,'Reset panels').click();
    for(const [width,height] of [[1280,720],[1366,768],[1920,1080],[2560,1440],[1024,576]]){
      await gm.setViewportSize({width:width!,height:height!});
      await expect.poll(async()=>{const area=await board.boundingBox();return Boolean(area&&area.height>260&&area.y+area.height<=height!+2);}).toBe(true);
      await capture(gm,info,'layout-en-'+width);
    }
    await exact(gm,'RU').click();
    for(const [width,height] of [[1280,720],[1366,768],[1920,1080],[2560,1440],[1024,576]]){
      await gm.setViewportSize({width:width!,height:height!});
      await expect.poll(async()=>{const area=await board.boundingBox();return Boolean(area&&area.height>260&&area.y+area.height<=height!+2);}).toBe(true);
      await capture(gm,info,'layout-ru-'+width);
    }
    await exact(gm,'EN').click();await gm.setViewportSize(viewport);
    await scene(gm,'Service stairs');
    await expect(gm.locator('.scene-tab-wrap.selected')).toContainText('Service stairs');
    await gm.locator('.workspace-menu > summary').click();await gm.locator('.workspace-menu details > summary').click();
    await gm.locator('.workspace-menu').getByRole('link',{name:'Master Studio',exact:true}).click();
    await expect(gm.locator('.ms-hero,.ms-workspace').first()).toBeVisible();
    await gm.locator('.workspace-menu > summary').click();
    await gm.getByRole('link',{name:'Return to tabletop',exact:true}).click();
    await expect(gm.locator('.scene-tab-wrap.selected')).toContainText('Service stairs');
    const sceneList=`**/api/campaigns/${sceneState.campaignId}/scenes`;
    let releaseSceneList!:()=>void;
    const sceneListGate=new Promise<void>(resolve=>{releaseSceneList=resolve;});
    await gm.route(sceneList,async route=>{await sceneListGate;await route.continue();});
    try{
      async function activate(title:string){
        await exact(gm,`Actions for ${title}`).click();
        await exact(gm,'Make active for players').click();
        const activation=gm.waitForResponse(response=>response.url().endsWith('/activate')&&response.request().method()==='PUT');
        await exact(gm,'Confirm').click();
        expect((await activation).status()).toBe(200);
        await expect(ari.locator('.scene-tab-wrap.selected')).toContainText(title);
      }
      await activate('Service stairs');
      await activate('Arrival platform');
    }finally{
      releaseSceneList();
      await gm.unrouteAll({behavior:'wait'});
    }
    if(!(await gm.locator('.scene-tab-wrap.selected').textContent())?.includes('Arrival platform')){
      await gm.locator('.scene-tab').filter({hasText:'Arrival platform'}).click();
    }
    await expect(gm.locator('.scene-tab-wrap.selected')).toContainText('Arrival platform');
    const review=process.env.NRI_RECOVERY_REVIEW;
    if(review){
      await mkdir(review,{recursive:true});
      await gm.context().storageState({path:join(review,'gm.json')});
      for(const [i,p] of guests.entries())await p.context().storageState({path:join(review,'guest-'+i+'.json')});
      await writeFile(join(review,'campaign.json'),JSON.stringify({hash:new URL(gm.url()).hash,title:'Station after sunset'}));
    }
  }finally{await Promise.all([gmContext.close(),recordedContext?.close(),...visitors.map(c=>c.close())]);}
});
