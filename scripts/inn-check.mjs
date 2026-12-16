import { signIn } from './ford-lab-session.mjs';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium, expect } = createRequire(new URL('../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const home = '.data/spatial-lab/';
const { creds, campaignId } = JSON.parse(readFileSync(home + 'demo.json', 'utf8'));
const sceneId = JSON.parse(readFileSync(home + 'village-' + campaignId + '.json', 'utf8')).id;
const base = (process.env.NRI_LAB_CLONE === '1' ? 'http://127.0.0.1:35613' : 'http://127.0.0.1:35513');
const { io } = createRequire(new URL('../apps/web/package.json', import.meta.url))('socket.io-client');
const { once } = await import('node:events');
assert.ok(creds.every((u) => u.email.endsWith('@example.test')));
assert.equal(process.env.NRI_LAB_CLONE,'1');
const browser = await chromium.launch({
  args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [],
});
const errors = [];
try {
 const sp=base+'/api/scenes/'+sceneId;
 const [gm,m,y]=await Promise.all(creds.map(async(c,i)=>{
  const p=await browser.newPage({locale:'en-US',viewport:{width:1600,height:940}});
  p.on('pageerror',e=>{errors.push(e.name);console.log(e.message.slice(0,120))});
  await signIn(p,base,c);
  if(i){
   await p.goto(base+'/#campaigns/'+campaignId+'/table');
   await p.getByTestId('spatial-profile').selectOption('low');
   await p.locator('[data-inn-model="dusk"]').waitFor({timeout:60000});
   await p.locator('.ws-open').click();
  }
  return p;
 }));
 const read=async(p,path)=>(await p.request.get(sp+path)).json();
 const actor=async p=>(await read(p,'/tokens')).find(t=>t.name===(p===m?'Мира':'Ян'));
 async function move(p,x,y,blocked=false){
  const t=await actor(p);
  const s=io(base,{transports:['websocket'],autoConnect:false,reconnection:false,
    extraHeaders:{Origin:base,Cookie:(await p.context().cookies()).map(c=>c.name+'='+c.value).join('; ')}});
  try{
   s.connect();await once(s,'connect',{signal:AbortSignal.timeout(6000)});
   assert.ok((await s.timeout(5000).emitWithAck('campaign:join',campaignId)).ok);
   const start=performance.now();
   const result=await s.timeout(6000).emitWithAck('token:move',{tokenId:t.id,expectedVersion:t.version,x,y});
   console.log(t.name,x,y,result.error??'ok',Math.round(performance.now()-start),'ms');
   if(blocked)assert.equal(result.error,'MOVE_BLOCKED');else assert.ok(result.ok);
  }finally{s.disconnect()}
 }
 const door=async(p,action)=>{
   const panel=p.getByRole('button',{name:'Nearby doors'});
   await panel.waitFor();
   if(await panel.getAttribute('aria-expanded')!=='true')await panel.click({timeout:4000});
   await p.getByRole('button',{name:action+' door'}).click({timeout:6000});
   await expect.poll(async()=> (await read(gm,'/spatial')).segments.find(s=>s.kind==='DOOR').open).toBe(action==='Open');
 };
 const toggle=async(p,key,value)=>{
   await p.locator('.inn-pin[data-inn="'+key+'"]').click({timeout:20000});
   await expect.poll(async()=> (await read(gm,'/spatial')).environment.inn?.[key]).toBe(value);
   await expect.poll(async()=> (await read(p===m?y:m,'/spatial')).environment.inn?.[key]).toBe(value);
   console.log(key,value);
 };
 const use=async(p,t)=>p.request.post(sp+'/environment',{headers:{Origin:base},data:{op:'inn',fixture:'chest',tokenId:t.id,tokenVersion:t.version,version:(await read(p,'/spatial')).environment.version}});
 assert.ok(!(await use(m,await actor(m))).ok());
 await m.screenshot({path:home+'inn-closed.png'});
 await move(m,21,29,true);
 await move(m,19,29,true);
 await door(m,'Open');
 await m.locator('.inn-cross').click();await expect.poll(async()=>(await actor(m)).y).toBe(29);await move(m,21,24);
 await move(y,21,31);await move(y,21,29);await move(y,21,27);
 await expect(y.locator('[data-inn-view=inside]')).toBeVisible();
 await move(y,16,27,true);
 await move(m,21,21);await move(m,15,21);
 assert.ok(!(await use(y,await actor(m))).ok());
 await m.waitForTimeout(1200);await m.screenshot({path:home+'inn-group.png'});
 const metrics=await m.evaluate(async()=>{
  const canvas=document.querySelector('[data-inn-view=inside]');
  const samples=[];let last=performance.now();
  const observer=new MutationObserver(()=>{const t=performance.now();samples.push(t-last);last=t});
  observer.observe(canvas,{attributes:true,attributeFilter:['data-ford-figures']});
  await new Promise(resolve=>setTimeout(resolve,5000));
  observer.disconnect();samples.shift();samples.sort((a,b)=>a-b);
  return [samples.length,samples[Math.ceil(samples.length*.95)-1],samples.at(-1)];
 });
 console.log('interior frames, P95 and max',metrics);
 assert.ok(metrics[0]>10);
 await toggle(m,'chest',true);
 await expect(y.locator('.inn-pin[data-inn=chest]')).toHaveAttribute('aria-label','Закрыть сундук');
 if(process.argv.includes('--rooms')){
   const state=async p=>(await read(p,'/spatial')).environment;
   const command=async(p,t,version,op)=>p.request.post(sp+'/environment',{headers:{Origin:base},data:{...op,tokenId:t.id,tokenVersion:t.version,version}});
   const click=async(p,selector)=>{
     const t=await actor(p);
     await expect(p.locator('[data-spatial-token="'+t.id+'"]')).toHaveAttribute('data-y',String(t.y));
     const [r]=await Promise.all([p.waitForResponse(r=>r.url()===sp+'/environment',{timeout:8500}),p.locator(selector).click({timeout:7500})]);
     if(!r.ok())console.log(selector,r.status(),(await r.text()).slice(0,100));
     assert.equal(r.status(),204);
   };
   const item=async(p,id)=>{
     const roster=await (await p.request.get(base+'/api/campaigns/'+campaignId+'/scenes/'+sceneId+'/heroes')).json();
     const pc=roster.heroes.find(h=>h.name===(p===m?'Мира':'Ян'));
     const inv=await p.request.get(base+'/api/campaigns/'+campaignId+'/characters/'+pc.id+'/inventory');
     assert.ok(inv.ok());assert.ok((await inv.text()).includes(id));
   };
   await expect(m.getByText('На сцене пока нет интерактивных предметов.')).toHaveCount(0);
   await m.screenshot({path:home+'rooms-loot.png'});
   await click(m,'[data-loot=book]');
   await expect.poll(async()=> (await state(m)).loot).toEqual(['bottle']);
   const book=(await state(m)).held.find(o=>o.kind==='book');
   await item(m,book.id);
   assert.ok(!(await state(y)).held.some(o=>o.id===book.id));
   await move(y,21,21);await move(y,15,20);
   const v=(await state(m)).version;
   const race=await Promise.all([m,y].map(async p=>command(p,await actor(p),v,{op:'loot',kind:'bottle'})));
   assert.deepEqual(race.map(r=>r.status()).sort(),[204,409]);
   const winner=race[0].ok()?m:y;
   await item(winner,(await state(winner)).held.find(o=>o.kind==='bottle').id);
   assert.deepEqual((await state(gm)).loot,[]);
   console.log('inventory, privacy and competing pickup passed');
   await m.locator('.r73-toggle').click();
   await move(y,19,21);await move(y,19,25);await move(y,16,25);
   await click(y,'[data-seat="2"]');
   await move(y,19,25,true);
   await move(m,19,21);await move(m,19,25);await move(m,15,25);
   const taken=await command(m,await actor(m),(await state(m)).version,{op:'sit',seat:2});
   assert.equal(taken.status(),409);
   await move(m,19,25);await move(m,19,29);await move(m,16,29);
   await click(m,'[data-seat="0"]');
   await m.waitForTimeout(2500);await m.screenshot({path:home+'rooms-seats.png'});
   await Promise.all([click(m,'[data-stand]'),click(y,'[data-stand]')]);
   await expect.poll(async()=> (await state(m)).seated).toEqual({});
   await move(m,14,29);await click(m,'[data-stairs=up]');
   await m.locator('[data-inn-floor="2"]').waitFor();
   await expect(y.locator('[data-inn-floor="1"]')).toBeVisible();
   await move(m,13.5,20,true);await move(m,16,24);await move(m,16,21);
   await move(m,22,21,true);
   await move(y,19,25);await move(y,19,29);await move(y,14,29);
   await click(y,'[data-stairs=up]');
   await y.locator('[data-inn-floor="2"]').waitFor();
   await move(y,23,24);await move(y,23,21);
   await m.waitForTimeout(1500);await m.screenshot({path:home+'rooms-up.png'});
   const upstairs=await m.evaluate(async()=>{
  const canvas=document.querySelector('[data-inn-view=inside]');
  const samples=[];let last=performance.now();
  const observer=new MutationObserver(()=>{const t=performance.now();samples.push(t-last);last=t});
  observer.observe(canvas,{attributes:true,attributeFilter:['data-ford-figures']});
  await new Promise(resolve=>setTimeout(resolve,5000));
  observer.disconnect();samples.shift();samples.sort((a,b)=>a-b);
  return [samples.length,samples[Math.ceil(samples.length*.95)-1],samples.at(-1)];
 });
   console.log('upstairs frames, P95 and max',upstairs);assert.ok(upstairs[0]>10);
   await m.reload();await m.getByTestId('spatial-profile').selectOption('low');
   await m.locator('[data-inn-floor="2"][data-inn-model=dusk]').waitFor();
   await m.locator('.ws-open').click();
   assert.equal((await state(gm)).upstairs.length,2);
   await move(m,16,24);await move(m,21,24);await move(m,21,28);
   await move(m,21,31,true);await move(m,21,24);await move(m,14,24);
   await click(m,'[data-stairs=down]');
   await move(m,19,29);await move(m,19,21);await move(m,15,21);
   await move(y,23,24);await move(y,14,24);await click(y,'[data-stairs=down]');
   await move(y,21,29);await move(y,21,27);
   assert.deepEqual((await state(gm)).upstairs,[]);
   console.log('seats, divided party, three rooms, reload, descent passed');
 }
 await move(m,16,22);await toggle(m,'candles',false);
 await move(m,21,21);await move(m,23,20);await toggle(m,'hearth',false);
 await move(y,21,29);await door(y,'Close');
 await move(y,21,31,true);
 await m.reload();await m.getByTestId('spatial-profile').selectOption('low');
 await m.locator('[data-inn-model=dusk][data-inn-view=inside]').waitFor();
 assert.deepEqual((await read(m,'/spatial')).environment.inn,{hearth:false,candles:false,chest:true});
 await door(y,'Open');
 await y.locator('.inn-cross').click();await expect.poll(async()=>(await actor(y)).y).toBe(31);await move(y,27,34);
 await move(m,21,21);await move(m,21,31);
 await door(m,'Close');
 await expect(y.locator('[data-inn-view=outside]')).toBeVisible();
 assert.deepEqual(errors,[]);
 console.log('group exit, door, furniture and persistent state passed');
}finally{await browser.close()}
