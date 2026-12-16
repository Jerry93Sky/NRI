import { signIn, labOrigin as origin } from './ford-lab-session.mjs';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium, expect } = createRequire(process.cwd() + '/apps/web/package.json')('@playwright/test');
const home = '.data/spatial-lab/';
const { creds, campaignId } = JSON.parse(readFileSync(home + 'demo.json', 'utf8'));
assert.ok(creds.every((u) => u.email.endsWith('@example.test')));
assert.equal(process.env.NRI_LAB_CLONE,'1');
const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=d3d11'] });
const errors = [];

try{
 const [gm,p,b]=await Promise.all(creds.slice(0,3).map(async (u,i)=>{
  const page=await (await browser.newContext({viewport:{width:1600,height:940}})).newPage();
  page.on('pageerror',e=>{errors.push(e.name);console.log(e.message.slice(0,140))});
  await signIn(page,origin,u);
  if(i===1){
    await page.goto(origin+'/#campaigns/'+campaignId+'/table');
    await page.getByTestId('spatial-profile').selectOption('low');
    await page.locator('[data-spatial-ready=true]').waitFor();
    await page.locator('.ws-open').click();
  }
  return page;
 }));
 const measure=async(label)=>{const samples=await p.evaluate(async()=>{
  const d=[];let last=performance.now();
  for(let i=0;i<180;i++){await new Promise(requestAnimationFrame);const end=performance.now();d.push(end-last);last=end}
  return d.sort((a,b)=>a-b);
 });
 console.log(label,samples[90],samples[170],samples[179]);};
 await p.waitForTimeout(1000);await measure('before');
 const board=p.getByTestId('spatial-board');
 const href=await p.locator('.ed-hero-link').getAttribute('href');
 const scene=new URL(href,origin).searchParams.get('scene');
 const api=origin+'/api/campaigns/'+campaignId+'/scenes/'+scene+'/heroes';
 const map=origin+'/api/scenes/'+scene;
 const get=async (page,path=api)=>{const r=await page.request.get(path);assert.equal(r.status(),200,path);return r.json()};
 const post=(page,data,key=crypto.randomUUID())=>page.request.post(api,{data,headers:{Origin:origin,'Idempotency-Key':key}});
 const list=await get(p);
 const before=await get(p,map+'/tokens');
 // On a fresh village clone both legacy placements use the same defaults
 // in the roster and on the board, without creating a saved revision.
 const projected=(await get(p,map+'/spatial')).looks;
 for(const [client,marker,gender] of [[p,'ford:mira',0],[b,'ford:yan',1]]){
   const roster=await get(client);
   const placement=before.find(t=>t.marker===marker&&t.ownerUserId===roster.viewer);
   assert.ok(placement);
   // The public token projection omits characterId. Match by its visible look.
   const pc=roster.heroes.find(h=>h.look&&JSON.stringify(h.look)===JSON.stringify(projected[placement.id]));
   assert.ok(pc);
   if(pc.revision===0){assert.equal(pc.look?.gender,gender);assert.equal(pc.look?.race,1)}
   assert.deepEqual(projected[placement.id],pc.look);
 }
 const editor=await p.context().newPage();
 editor.on('pageerror',e=>console.log(e.message.slice(0,160)));
 await editor.goto(origin+href);
 await editor.locator('#roster option').first().waitFor({state:'attached'});
 const save=async()=>{
  const [res]=await Promise.all([editor.waitForResponse(r=>r.url()===api&&r.request().method()==='POST'),editor.click('#next')]);
  const data=res.request().postDataJSON();
  if(!res.ok()) console.log(res.status(),(await res.text()).slice(0,160));
  assert.equal(res.status(),201);
  await editor.locator('dialog').waitFor();
  await editor.click('#close');
  return {data,key:await res.request().headerValue('idempotency-key'),...await res.json()};
 };
 await editor.locator('[data-key="race"][data-i="3"]').click();
 await editor.locator('[data-key="detail"][data-i="2"]').first().click();
 await editor.locator('[data-axis=jaw]').press('End');
 await editor.locator('[data-key="detail"][data-i="3"]').first().click();
 await editor.selectOption('[data-id="style"]','9');
 if(await editor.locator('#classLook').count())await editor.click('#classLook');
 await editor.screenshot({path:home+'hero-edit.png'});
 const first=await save();
 assert.equal(first.data.look.style,9);
 assert.equal(first.data.look.outfit,5);
 assert.equal(first.data.look.jaw,10);
 assert.equal(first.data.look.race,3);
 const updated=(await get(p)).heroes.find(h=>h.id===first.id);
 assert.deepEqual(updated.look,first.data.look);
 for(const bad of [{style:13},{outfit:7},{cut:7},{face:6},{race:6},{jaw:-1},{stature:11},{custom:16}]){
   assert.equal((await post(p,{...first.data,look:{...first.data.look,...bad}})).status(),400);
 }
 assert.equal(first.id,list.heroes[0].id);
 const count=async()=>Number(await board.getAttribute('data-hero-figures'));
 await expect.poll(count,{timeout:15000}).toBeGreaterThan(0);
 assert.deepEqual(before,await get(p,map+'/tokens'));
 assert.equal((await post(b,first.data)).status(),404);
 assert.equal((await post(p,first.data)).status(),409);
 assert.equal((await post(p,{...first.data,look:{...first.data.look,skin:99}})).status(),400);
 console.log('edit and permissions passed');
 const old=await count();
 await editor.selectOption('#roster','');
 await editor.locator('[data-key="race"][data-i="4"]').click();
 await editor.click('#next');
 await editor.locator('[data-key="job"][data-i="3"]').click();
 for(let i=0;i<3;i++)await editor.click('#next');
 await editor.fill('#heroName','Лада '+Date.now().toString().slice(-6));
 await editor.fill('#bio','Путник');
 await editor.screenshot({path:home+'hero-create.png'});
 const hero=await save();
 assert.equal(hero.data.look.style,4);
 assert.equal(hero.data.look.cut,2);
 assert.equal((await post(p,hero.data,hero.key)).status(),200);
 await editor.close();
 await expect.poll(count,{timeout:15000}).toBe(old+1);
 const now=await get(p,map+'/tokens');
 assert.equal(now.length,before.length+1);
 const token=now.find(t=>!before.some(v=>t.id===v.id));
 assert.equal(token.ownerUserId,list.viewer);
 const sheet=await get(p,origin+'/api/campaigns/'+campaignId+'/characters/'+hero.id);
 assert.ok(JSON.stringify(sheet).includes('Путник'));
 await expect(p.locator('[data-spatial-token="'+token.id+'"]')).toHaveAttribute('data-movable','true');
 const {io}=createRequire(process.cwd()+'/apps/web/package.json')('socket.io-client');
 const {once}=await import('node:events');
 const socket=io(origin,{transports:['websocket'],autoConnect:false,reconnection:false,
  extraHeaders:{Origin:origin,Cookie:(await p.context().cookies()).map(c=>c.name+'='+c.value).join('; ')}});
 try{
  socket.connect();
  await once(socket,'connect',{signal:AbortSignal.timeout(6000)});
  assert.ok((await socket.timeout(5000).emitWithAck('campaign:join',campaignId)).ok);
  const ack=await socket.timeout(6000).emitWithAck('token:move',{tokenId:token.id,expectedVersion:token.version,x:token.x+1,y:token.y});
  assert.ok(ack.ok);
 }finally{socket.disconnect()}
 console.log('sheet and owner move passed');
 for(const peer of [gm,p,b])assert.deepEqual((await get(peer,map+'/spatial')).looks[token.id],hero.data.look);
 await p.reload();await p.getByTestId('spatial-profile').selectOption('low');
 await expect.poll(count,{timeout:30000}).toBe(old+1);
 await p.locator('.ws-open').click();
 await p.waitForTimeout(1500);
 await p.screenshot({path:home+'hero-map.png'});
 await measure('edited and new');
 const hidden=async(t,hidden)=>{
  const response=await gm.request.patch(origin+'/api/tokens/'+t.id,{headers:{Origin:origin},data:{expectedVersion:t.version,hidden}});
  assert.ok(response.ok(),String(response.status()));
 };
 const moved=(await get(gm,map+'/tokens')).find(t=>t.id===token.id);
 assert.equal(moved.x,token.x+1);
 await hidden(moved,true);
 assert.equal((await get(b,map+'/spatial')).looks[token.id],undefined);
 await hidden((await get(gm,map+'/tokens')).find(t=>t.id===token.id),false);
 const added=await gm.request.post(origin+'/api/tokens',{headers:{Origin:origin,'Idempotency-Key':crypto.randomUUID()},data:{sceneId:scene,name:'Разбойник',marker:'ford:raider',x:24,y:33}});
 assert.ok(added.ok(),String(added.status()));
 await expect(board).toHaveAttribute('data-raider','ready',{timeout:15000});
 await p.waitForTimeout(1000);await measure('with Raider');
 await p.screenshot({path:home+'hero-raider.png'});
 const marker=p.locator('[data-look="ford:raider"]').last();
 await marker.waitFor({state:'attached'});
 const center=async(locator)=>{
   const a=await locator.boundingBox(),b=await p.locator('canvas[data-inn-model]').boundingBox();
   if(!a||!b)return;
   const dx=b.x+b.width/2-a.x-a.width/2,dy=b.y+b.height/2-a.y-a.height/2+68;
   await p.mouse.move(640,320);
   await p.mouse.down();await p.mouse.move(640+dx,320+dy,{steps:10});await p.mouse.up();
   await p.waitForTimeout(600);
 };
 await center(marker);
 await p.mouse.move(705,355);
 for(let i=0;i<7;i++)await p.mouse.wheel(0,-100);
 await p.waitForTimeout(1300);
 await p.keyboard.press('h');
 await p.waitForTimeout(500);
 await p.screenshot({path:home+'raider-close.png'});
 console.log('hidden projection and Raider passed');
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
