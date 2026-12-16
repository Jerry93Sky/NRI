import { signIn,labOrigin as base } from './ford-lab-session.mjs';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const {chromium,expect}=createRequire(new URL('../apps/web/package.json',import.meta.url))('@playwright/test');
assert.equal(base,'http://127.0.0.1:35613');
const home='.data/spatial-lab/';
const {creds,campaignId}=JSON.parse(readFileSync(home+'demo.json'));
const scene=JSON.parse(readFileSync(home+'village-'+campaignId+'.json')).id;
const endpoint=base+'/api/scenes/'+scene+'/spatial';
const browser=await chromium.launch({args:process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]});
const { io } = createRequire(new URL('../apps/web/package.json', import.meta.url))('socket.io-client');
const { once } = await import('node:events');
 const actor=async p=>(await (await p.request.get(base+'/api/scenes/'+scene+'/tokens')).json()).find(t=>t.name==='Ян');
 async function move(p,x,y,blocked=false){
  const t=await actor(p);
  const s=io(base,{transports:['websocket'],autoConnect:false,reconnection:false,
    extraHeaders:{Origin:base,Cookie:(await p.context().cookies()).map(c=>c.name+'='+c.value).join('; ')}});
  try{
   s.connect();await once(s,'connect',{signal:AbortSignal.timeout(6000)});
   assert.ok((await s.timeout(5000).emitWithAck('campaign:join',campaignId)).ok);
   const result=await s.timeout(6000).emitWithAck('token:move',{tokenId:t.id,expectedVersion:t.version,x,y});
   console.log(t.name,x,y,result.error??'ok');
   if(blocked)assert.equal(result.error,'MOVE_BLOCKED');else assert.ok(result.ok);
  }finally{s.disconnect()}
 }

const errors=[];
const gm=await browser.newPage({locale:'ru-RU',viewport:{width:1600,height:940}});
const player=await browser.newPage({locale:'ru-RU',viewport:{width:1600,height:940}});
for(const p of [gm,player]){
  p.on('pageerror',e=>{errors.push(e.name);console.log(e.message.slice(0,120))});
  p.on('response',r=>{if(r.status()>=500||r.url().includes('/ford/')&&!r.ok())errors.push(r.status())});
}
const click=name=>gm.getByRole('button',{name,exact:true}).click({timeout:8000});
const read=async p=>(await (await p.request.get(endpoint)).json()).studio;
const put=(p,data)=>p.request.put(endpoint,{headers:{Origin:base},data});
const view=p=>p.locator('canvas[data-inn-model=dusk]');
async function enter(p){
  await p.goto(base+'/#campaigns/'+campaignId+'/table');
  await p.getByTestId('spatial-profile').selectOption('low');
  await view(p).waitFor({timeout:60000});
  await p.locator('.ws-open').click();
  if(p===gm)await click('Строить');
}
async function save(fn){
  const [res]=await Promise.all([gm.waitForResponse(r=>r.url()===endpoint&&r.request().method()==='PUT',{timeout:14000}),fn()]);
  assert.equal(res.status(),200);
  const doc=(await res.json()).studio;
  await expect(gm.locator('.ws')).toHaveAttribute('data-revision',String(doc.revision));
  return doc;
}
const open=()=>gm.locator('.ws-dock button').filter({hasText:'Здания'}).click();
const parts=async(n,p=gm)=>expect(view(p)).toHaveAttribute('data-kit-parts',String(n),{timeout:35000});
const undo=()=>save(()=>gm.getByTitle('Отменить правку карты').click());
async function measure(label){
  await gm.waitForTimeout(1000);
  const stats=await view(gm).evaluate(async el=>{
    const values=[];let last=performance.now();
    const observer=new MutationObserver(()=>{const t=performance.now();values.push(t-last);last=t});
    observer.observe(el,{attributes:true,attributeFilter:['data-ford-figures']});
    await new Promise(resolve=>setTimeout(resolve,5000));
    observer.disconnect();values.shift();values.sort((a,b)=>a-b);
    return [values.length,Math.round(values[Math.ceil(values.length*.95)-1]*10)/10,Math.round(values.at(-1)),+el.dataset.kitBatches];
  });
  console.log(label,'5s [frames,p95 ms,max ms,batches]',stats);
  assert.ok(stats[0]>10);
}
try{
  await signIn(gm,base,creds[0]);await signIn(player,base,creds[2]);
  await enter(gm);
  const before=await read(gm);
  assert.ok(!before.props.some(o=>o.house),'restore a clean lab copy');
  await measure('reference');
  for(const [name,n] of [['Cottage',39],['Workshop',73],['Townhouse',100],['Crosswing',91],['Mercer',100],['Wayfarer',112]]){
    await open();
    const start=performance.now();
    await gm.locator('[data-house='+name+']').click();
    await parts(n);
    await view(gm).evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    console.log(name,'select to +2 RAF ms',Math.round(performance.now()-start));
    await measure(name);
    await gm.screenshot({path:home+name+'.png'});
    if(name==='Townhouse'){
      await click('Без крыши');
      await expect.poll(async()=>Number(await view(gm).getAttribute('data-kit-parts'))).toBeLessThan(n);
      await gm.waitForTimeout(500);
      await gm.screenshot({path:home+'house-open.png'});
      await click('Весь дом');
    }
    const saved=await save(()=>click('Поставить дом'));
    assert.equal(saved.props.at(-1).house.parts.length,n);
    assert.deepEqual((await read(player)).props.at(-1),saved.props.at(-1));
    if(name==='Cottage'){
      const house=saved.props.at(-1),x=house.x/32,y=house.y/32;
      await move(player,24,34);await move(player,24,y+2.5);await move(player,x,y+2.5);
      await move(player,x,y,true);
      await open();await gm.locator('[data-built]').last().click();
      const entry=house.house.parts.findIndex(p=>p.module==='Entry');
      await gm.getByLabel('Деталь на плане').selectOption(String(entry));
      await click('Открыть дверь');await save(()=>click('Сохранить дом'));
      await move(player,x,y);await move(player,x+2,y,true);
      await move(player,x,y+2.5);await move(player,24,y+2.5);await move(player,24,34);await move(player,27,34);
      await undo();
      console.log('Door closed, opened, ground floor passage and side wall passed');
    }
    await undo();
    await parts(0);
  }
  await open();await click('＋ Построить с нуля');
  const grid=gm.locator('.ed-drawing');
  const rect=await grid.boundingBox();
  for(const x of [-2,0,2])for(const y of [-1,1])await grid.click({position:{x:rect.width*(.5+x/16),y:rect.height*(.5-y/16)}});
  await parts(6);
  await click('Обвести пол стенами');await parts(20);
  await click('Крыша');await click('Собрать двускатную крышу');await parts(30);
  await gm.getByTitle('Отменить деталь').click();await parts(20);
  await gm.getByTitle('Вернуть деталь').click();await parts(30);
  await gm.getByLabel('Название дома').fill('Архитектурная проба');
  await gm.waitForTimeout(500);await gm.screenshot({path:home+'house-built.png'});
  const saved=await save(()=>click('Поставить дом'));
  assert.equal(saved.props.at(-1).house.parts.length,30);
  assert.equal((await put(gm,before)).status(),409);
  assert.equal((await put(player,saved)).status(),403);
  const invalid=structuredClone(saved);
  invalid.props.at(-1).house.parts[0].module='unknown';
  assert.equal((await put(gm,invalid)).status(),400);
  assert.equal((await read(player)).private,undefined);
  await enter(player);
  await parts(30,player);
  await gm.reload();await enter(gm);await parts(30);
  await open();await gm.locator('[data-built]').last().click();
  await click('Двор');await gm.locator('[data-module=Bench]').click();
  await grid.click({position:{x:rect.width*.6,y:rect.height*.72}});
  await parts(31);
  await save(()=>click('Сохранить дом'));await parts(31,player);
  await open();await gm.locator('[data-built]').last().click();await click('Копировать дом');
  await save(()=>click('Поставить дом'));await parts(62,player);
  await open();await gm.locator('[data-built]').last().click();await save(()=>click('Удалить дом'));await parts(31,player);
  await open();await gm.locator('[data-built]').last().click();await save(()=>click('Удалить дом'));await parts(0,player);
  assert.deepEqual((await read(player)).props,before.props);
  assert.deepEqual(errors,[]);
  console.log('Templates, construction, layers, revisions, roles, reload, copy and delete passed');
}catch(e){
  await gm.screenshot({path:home+'house-failure.png'}).catch(()=>{});
  throw e;
}finally{await browser.close()}
