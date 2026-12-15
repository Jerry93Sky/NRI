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

 const gm=await browser.newPage({locale:'ru-RU',viewport:{width:1600,height:940}});
 const y=await browser.newPage();
 await signIn(gm,base,creds[0]);
 await signIn(y,base,creds[2]);
 gm.on('pageerror',err=>errors.push(err.message));
 gm.on('response',response=>{if(response.url().includes('/ford/')&&!response.ok()) errors.push(response.status())});
 await gm.goto(base+'/#campaigns/'+campaignId+'/table');
 await gm.getByTestId('spatial-profile').selectOption('low');
 await gm.locator('[data-inn-model="dusk"]').waitFor({timeout:60000});
 await gm.locator('.ws-open').click();
 await gm.getByText('Строить',{exact:true}).click();
 const read=async(p,path)=>(await p.request.get(sp+path)).json();
 const initial=(await read(gm,'/spatial')).studio;
 const actor=async p=>(await read(p,'/tokens')).find(t=>t.name==='Ян');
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

 const button=name=>gm.getByRole('button',{name,exact:true});
 const save=async locator=>{
   const [res]=await Promise.all([gm.waitForResponse(r=>r.url()===sp+'/spatial'&&r.request().method()==='PUT'),locator.click()]);
   assert.equal(res.status(),200);
   await expect(gm.locator('.ws')).toHaveAttribute('data-revision',String((await res.json()).studio.revision));
 };
 try{
  await gm.locator('.ws-library').click();
  await gm.locator('.ford-open').click();
  await expect(gm.locator('.ford-tray img')).toHaveCount(97);
  await gm.waitForFunction(()=>[...document.querySelectorAll('.ford-tray img')].every(i=>i.naturalWidth));
  await gm.screenshot({path:home+'ford-catalog.png'});
  for (const [tab,count,asset] of [['Кухня',15,'Stew'],['Декор',10,'Carpet'],['Кабинет',15,'Desk'],['Рынок',16,'Balance']]) {
    await button(tab).click();
    await expect(gm.locator('.ford-tray img')).toHaveCount(count);
    await gm.screenshot({path:home+asset+'.png'});
    await gm.locator('.ford-tray button').filter({has:gm.locator('img[src="/ford/'+asset+'.webp"]')}).click();
    await save(gm.locator('.ws-gold').filter({hasText:/Готово|Поставить/}).first());
    assert.equal((await read(y,'/spatial')).studio.props.at(-1).asset,asset);
    if(asset==='Carpet'){await move(y,27,39);await move(y,27,34)}
    await save(gm.getByTitle('Отменить правку карты'));
    await gm.locator('.ws-library').click();
    await gm.locator('.ford-open').click();
  }
  await button('Зал').click();
  await gm.getByPlaceholder('Найти предмет').fill('стойка');
  await gm.locator('.ford-tray .ws-grid button').click();
  await gm.getByTitle('Повернуть вправо',{exact:true}).click();
  await gm.getByTitle('Увеличить',{exact:true}).click();
  await gm.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('/ford/Counter.glb')));
  await save(gm.locator('.ws-gold').filter({hasText:/Готово|Поставить/}).first());
  const doc=(await read(y,'/spatial')).studio;
  assert.equal(doc.private,undefined);
  const added=doc.props.at(-1);
  assert.equal(added.asset,'Counter');
  assert.equal(added.angle,15);
  assert.equal(added.scale,1.05);
  console.log('Placed at',added.x/32,added.y/32);
  const yan=await actor(y);
  assert.equal(yan.x,27);assert.equal(yan.y,34);
  await move(y,27,39,true);
  await save(gm.getByTitle('Отменить правку карты'));
  assert.deepEqual((await read(y,'/spatial')).studio.props,initial.props);
  await save(gm.locator('.ws').getByTitle('Повторить',{exact:true}));
  assert.deepEqual((await read(y,'/spatial')).studio.props.at(-1),added);
  await save(gm.getByTitle('Отменить правку карты'));
  await move(y,27,39);await move(y,27,34);
  assert.deepEqual(errors,[]);
  console.log('Catalog placement, player view, collision and undo/redo passed');
 }catch(e){await gm.screenshot({path:home+'catalog-debug.png'});throw e}
}finally{await browser.close()}
