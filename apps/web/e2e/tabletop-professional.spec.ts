import {test,expect,type Page} from '@playwright/test';
import {blankAdventure,createAdventureNode} from '@nri/contracts/adventures';
import type {PublicToken,PublicSceneObject} from '@nri/contracts';

test.use({viewport:{width:1440,height:900},actionTimeout:8000,video:process.env.NRI_TABLETOP_VIDEO==='1'?'on':'off'});
async function account(p:Page,name:string){
  const res=await p.request.post('/api/auth/register',{data:{email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID(),displayName:name}});
  expect(res.status()).toBe(201);return (await res.json()).user.id as string;
}
const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true});

test('edit distinct transitions in a four-chapter adventure, then publish the saved revision',async({page},info)=>{
  await account(page,'River Guide');
  const doc=blankAdventure('Tides of the northern coast'),id=crypto.randomUUID();
  const chapters=['Crossing','Marsh','Tower','Return'];
  for(let i=0;i<36;i++){
    const node=createAdventureNode('Beacon '+(i+1),i);node.chapter=chapters[Math.floor(i/9)]!;
    node.x=70+i%6*270;node.y=90+Math.floor(i/6)*180;doc.nodes.push(node);
  }
  doc.startNodeId=doc.nodes[0]!.id;
  function link(from:number,to:number,title:string,condition=''){
    const edge={id:crypto.randomUUID(),from:doc.nodes[from]!.id,to:doc.nodes[to]!.id,title,condition,gmNotes:'',description:''};
    doc.edges.push(edge);return edge;
  }
  for(let i=0;i<35;i++)link(i,i+1,'Coastal road '+(i+1));
  const alternative=link(0,1,'Ferry at dawn','Tide rising'),back=link(1,0,'Walk back','Tide falling');
  const url='/api/adventures/'+id;
  expect((await page.request.post('/api/adventures',{data:{id,document:doc}})).ok()).toBe(true);
  await page.goto('/#adventures/'+id);await button(page,'Fit graph').click();
  const search=page.getByRole('searchbox',{name:'Find nodes or transitions'});
  await search.fill('Tide rising');
  await page.locator('.adv-structure').getByRole('button',{name:/Ferry at dawn/}).click();
  await expect(page.getByLabel('Transition label',{exact:true})).toHaveValue('Ferry at dawn');
  await page.getByRole('textbox',{name:'Condition',exact:true}).fill('Wait for sunrise');
  const wire=(edge:string)=>page.locator('[data-story-edge="'+edge+'"]');
  expect(await wire(alternative.id).getAttribute('d')).not.toBe(await wire(doc.edges[0]!.id).getAttribute('d'));
  await search.fill('Walk back');await page.locator('.adv-structure').getByRole('button',{name:/Walk back/}).click();
  await expect(page.getByRole('textbox',{name:'Condition',exact:true})).toHaveValue('Tide falling');
  await search.fill('');
  const head=button(page,'Crossing 9');
  await head.press('Enter');await expect(page.getByRole('heading',{name:'Selected nodes · 9'})).toBeVisible();
  const box=(await head.boundingBox())!;const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+34,y+22,{steps:8});await page.mouse.up();
  await button(page,'Undo').click();await button(page,'Redo').click();
  await button(page,'Save').click();await expect(page.locator('.adv-top [role=status]')).toHaveText(/^Saved/);
  const saved=(await (await page.request.get(url)).json()).project;
  expect(saved.document.nodes[0].x).not.toBe(doc.nodes[0]!.x);
  expect(saved.document.nodes[9].x).toBe(doc.nodes[9]!.x);
  expect(saved.document.edges.find((e:{id:string})=>e.id===alternative.id).condition).toBe('Wait for sunrise');
  expect(saved.document.edges.find((e:{id:string})=>e.id===back.id)).toEqual(back);
  await page.reload();await search.fill('Wait for sunrise');
  await page.locator('.adv-structure').getByRole('button',{name:/Ferry at dawn/}).click();
  await page.screenshot({path:info.outputPath('adventure.png')});
  await button(page,'Publish revision').click();await expect(page.getByText('Published · r'+saved.revision,{exact:true})).toBeVisible();
});


test('GM and two players share routes, scene areas and token appearance',async({page,browser},info)=>{
  await account(page,'Coast guide');
  const title='Beacon table '+crypto.randomUUID().slice(0,6);
  const {campaign}=await (await page.request.post('/api/campaigns',{data:{title}})).json();
  const first=(await (await page.request.post('/api/scenes',{data:{campaignId:campaign.id,title:'Causeway',gridSize:48}})).json()).scene;
  const {scene}=await (await page.request.patch('/api/scenes/'+first.id,{data:{expectedVersion:first.version,width:1920,height:960}})).json();
  const peers=await Promise.all([0,1].map(()=>browser.newContext({baseURL:info.project.use.baseURL!})));
  try{
    const players=await Promise.all(peers.map(c=>c.newPage()));
    const users=[];
    for(const [i,p] of players.entries()){
      users.push(await account(p,'Traveller '+(i+1)));
      const invite=(await (await page.request.post('/api/invitations',{data:{campaignId:campaign.id}})).json()).invitation;
      expect((await p.request.post('/api/invitations/'+invite+'/accept')).ok()).toBe(true);
    }
    const route='/api/scenes/'+scene.id;
    const tokens=async(p:Page):Promise<PublicToken[]>=>await (await p.request.get(route+'/tokens')).json();
    const cx=Math.floor(scene.width/96),cy=Math.floor(scene.height/96);
    async function token(name:string,x:number,y:number){return (await (await page.request.post('/api/tokens',{data:{name,x,y,sceneId:scene.id}})).json()).token as PublicToken;}
    const actor=await token('Beacon keeper',cx,cy),companion=await token('Pilot',cx,cy),secret=await token('Unrevealed sentry',cx,cy);
    expect((await page.request.patch('/api/tokens/'+secret.id,{data:{expectedVersion:secret.version,hidden:true}})).ok()).toBe(true);
    expect((await page.request.post('/api/tokens/'+actor.id+'/owner',{data:{ownerUserId:users[0]}})).ok()).toBe(true);
    for(const p of [page,...players]){await p.goto('/');await p.getByRole('button',{name:new RegExp(title)}).click();await p.getByRole('button',{name:/Open table/}).click();await expect(p.locator('.live-status')).toHaveText('Live');}
    const area=page.locator('.area-tools');await area.locator('summary').click();
    for(const [kind,label] of [['AREA_CIRCLE','Circle'],['AREA_SQUARE','Square'],['AREA_RECTANGLE','Rectangle'],['AREA_CONE','Cone'],['AREA_LINE','Line']]){
      await area.getByRole('combobox',{name:'Shape',exact:true}).selectOption(kind!);await area.getByRole('button',{name:'Place area'}).click();
      await expect(area.getByRole('combobox',{name:'Area',exact:true}).locator('option:checked')).toContainText(label!);
      await button(page,'Preview targets').click();await expect(area.locator('output')).toContainText('Beacon keeper');
      await expect(area.locator('output')).not.toContainText('Unrevealed sentry');
    }
    const objects:PublicSceneObject[]=await (await page.request.get(route+'/objects')).json();
    const last=objects.find(o=>o.kind==='AREA_LINE')!;
    for(const p of players)expect((await p.request.post(route+'/areas/preview',{data:{objectId:last.id,expectedVersion:last.version}})).status()).toBe(403);
    await page.screenshot({path:info.outputPath('areas.png')});
    await button(page,'Rotate 15°').click();
    await expect.poll(async()=>((await (await page.request.get(route+'/objects')).json()) as PublicSceneObject[]).find(o=>o.id===last.id)?.rotation).toBe(15);
    await button(page,'Delete area').click();await expect(area.getByRole('combobox',{name:'Area',exact:true}).locator('option')).toHaveCount(5);
    const line=async()=>((await (await page.request.get(route+'/objects')).json()) as PublicSceneObject[]).find(o=>o.id===last.id);
    await button(page,'Undo').click();
    await expect.poll(async()=>(await line())?.rotation).toBe(15);
    await button(page,'Redo').click();
    await expect.poll(line).toBeUndefined();
    await area.locator('summary').click();
    await button(page,'Fit scene').click();
    const bounds=(await page.locator('.table-canvas canvas').boundingBox())!;
    const scale=Math.max(.1,Math.min(4,Math.min(bounds.width/scene.width,bounds.height/scene.height)*.9));
    const xy=(x:number,y:number)=>({x:bounds.x+(bounds.width-scene.width*scale)/2+x*48*scale,y:bounds.y+(bounds.height-scene.height*scale)/2+y*48*scale});
    const from=xy(cx,cy);await page.mouse.click(from.x,from.y,{button:'right'});
    const hud=page.getByRole('region',{name:'Token actions'});await hud.getByRole('combobox',{name:'Tokens at this point',exact:true}).selectOption(actor.id);
    await hud.getByText('Appearance and markers',{exact:true}).click();
    await hud.getByLabel('Visible marker').fill('Inspired');await hud.getByLabel('Visible marker').press('Tab');
    await expect.poll(async()=>(await tokens(players[0]!)).find(t=>t.id===actor.id)?.marker).toBe('Inspired');
    await hud.getByLabel('Aura radius in cells').fill('2');await hud.getByLabel('Aura radius in cells').press('Tab');
    await expect.poll(async()=>(await tokens(players[1]!)).find(t=>t.id===actor.id)?.auraRadius).toBe(2);
    await hud.getByLabel('Appearance preset on this device').fill('Guide');
    await button(page,'Save appearance').click();
    await expect(button(page,'Apply appearance')).toBeEnabled();
    await hud.getByLabel('Visible marker').fill('On watch');await hud.getByLabel('Visible marker').press('Tab');
    await expect.poll(async()=>(await tokens(page)).find(t=>t.id===actor.id)?.marker).toBe('On watch');
    await button(page,'Apply appearance').click();
    await expect.poll(async()=>(await tokens(players[1]!)).find(t=>t.id===actor.id)?.marker).toBe('Inspired');
    await button(page,'Plan route').click();
    for(const [x,y] of [[cx-2,cy-2],[cx-3,cy]]){const pt=xy(x!,y!);await page.mouse.click(pt.x,pt.y);}
    await button(page,'Remove waypoint').click();
    const end=xy(cx-3,cy+1);await page.mouse.click(end.x,end.y);
    await expect(button(page,'Confirm movement')).toBeEnabled();await page.screenshot({path:info.outputPath('route.png')});
    await button(page,'Confirm movement').click();await expect(hud).toHaveCount(0);
    for(const p of players){await expect.poll(async()=>(await tokens(p)).find(t=>t.id===actor.id)?.x).toBe(cx-3);
      expect((await tokens(p)).map(t=>t.id)).not.toContain(secret.id);}
    expect((await tokens(page)).find(t=>t.id===companion.id)?.x).toBe(cx);
    const actorX=async()=>(await tokens(players[0]!)).find(t=>t.id===actor.id)?.x;
    await button(page,'Undo').click();await expect.poll(actorX).toBe(cx);
    await button(page,'Redo').click();await expect.poll(actorX).toBe(cx-3);
    const traveler=(await tokens(page)).find(t=>t.id===actor.id)!;
    const geometry=route+'/geometry';
    const wall=await page.request.post(geometry,{data:{kind:'WALL',visibility:'SECRET',doorState:null,blocksMovement:true,blocksVision:true,
      start:{x:(cx-2)*48,y:cy*48},end:{x:(cx-2)*48,y:(cy+3)*48}}});expect(wall.status()).toBe(201);
    const revision=(await (await page.request.get(geometry)).json()).revision;
    expect((await page.request.patch(geometry+'/movement-policy',{data:{enabled:true,expectedRevision:revision}})).ok()).toBe(true);
    const preview={tokenId:actor.id,x:cx-3,y:cy+2,expectedVersion:traveler.version,waypoints:[{x:cx,y:cy+1}]};
    const blocked=await page.request.post('/api/tokens/route-preview',{data:preview});expect(await blocked.json()).toEqual({error:'MOVE_BLOCKED'});
    expect((await players[0]!.request.post('/api/tokens/route-preview',{data:preview})).status()).toBe(403);
    const draft=(await (await page.request.post('/api/scenes',{data:{campaignId:campaign.id,title:'North pier'}})).json()).scene;
    const transfer={sourceSceneId:scene.id,destinationSceneId:draft.id,expectedVersion:traveler.version,x:3,y:4};
    const path='/api/tokens/'+actor.id+'/transfer';
    expect((await players[0]!.request.post(path,{data:transfer})).status()).toBe(403);
    const moved=await page.request.post(path,{data:transfer});expect(moved.status()).toBe(200);
    const placement=(await moved.json()).token;
    expect(placement).toMatchObject({id:actor.id,sceneId:draft.id,ownerUserId:users[0],marker:'Inspired',auraRadius:2});
    expect((await page.request.post(path,{data:transfer})).status()).toBe(409);
    expect((await tokens(players[0]!)).some(t=>t.id===actor.id)).toBe(false);
    expect((await page.request.post(path,{data:{sourceSceneId:draft.id,destinationSceneId:scene.id,expectedVersion:placement.version,x:traveler.x,y:traveler.y}})).ok()).toBe(true);
    const shelf=page.locator('.scene-shelf');await shelf.locator('summary').click();await shelf.getByLabel('Favorite scene').check();await shelf.getByLabel('Folder',{exact:true}).fill('Coast');
    await page.reload();await page.getByRole('button',{name:new RegExp(title)}).click();await page.getByRole('button',{name:/Open table/}).click();await shelf.locator('summary').click();await expect(shelf.getByLabel('Favorite scene')).toBeChecked();
    await expect(shelf.getByLabel('Folder',{exact:true})).toHaveValue('Coast');
    await shelf.locator('summary').click();await button(page,'Fit scene').click();
    const vb=(await page.locator('.table-canvas canvas').boundingBox())!;
    const scale2=Math.max(.1,Math.min(4,Math.min(vb.width/scene.width,vb.height/scene.height)*.9));
    await page.mouse.click(vb.x+(vb.width-scene.width*scale2)/2+traveler.x*48*scale2,vb.y+(vb.height-scene.height*scale2)/2+traveler.y*48*scale2,{button:'right'});
    const received=Promise.all(players.map(p=>p.evaluate(()=>new Promise<void>(resolve=>window.addEventListener('nri-focus-camera',()=>resolve(),{once:true})))));
    await button(page,'Center party cameras').click();await received;
    const persisted=(await (await page.request.get('/api/campaigns/'+campaign.id+'/scenes')).json()).find((s:{id:string})=>s.id===scene.id);
    expect(persisted.cameraX).toBe(traveler.x*48);
  }finally{await Promise.all(peers.map(c=>c.close()));}
});
