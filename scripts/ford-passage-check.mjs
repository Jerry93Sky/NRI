import {signIn,labOrigin as base} from './ford-lab-session.mjs';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const web=createRequire(process.cwd()+'/apps/web/package.json');
const {chromium,expect}=web('@playwright/test');
const {io}=web('socket.io-client');
assert.equal(base,'http://127.0.0.1:35613');
const home='.data/spatial-lab/';
const {creds,campaignId}=JSON.parse(readFileSync(home+'demo.json'));
const profile=process.argv[2]??'ultra', label=process.argv[3]??'candidate';
assert.ok(['low','ultra'].includes(profile)&&/^\w+$/.test(label));
const tag=home+'passage-'+profile+'-'+label;
const close=process.argv[4]==='follow';
const film=process.argv[4]==='film'||close;
const scene=JSON.parse(readFileSync(home+'village-'+campaignId+'.json')).id;
const browser=await chromium.launch({args:['--enable-gpu','--use-angle=d3d11']});
try {
  const p=await browser.newPage({locale:'ru-RU',viewport:{width:1600,height:900}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message.slice(0,200)));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-300))});
  p.on('response',r=>{if(r.status()>=500)errors.push(r.status())});
  const board=p.locator('canvas[data-inn-model=dusk]');
  const shot=async n=>p.screenshot({path:tag+'-'+n+'.png'});
  p.setDefaultTimeout(75000);
  await signIn(p,base,creds[1]);
  const socket=io(base,{transports:['websocket'],autoConnect:false,reconnection:false,
    extraHeaders:{Origin:base,Cookie:(await p.context().cookies()).map(c=>c.name+'='+c.value).join('; ')}});
  try {
    socket.connect();await once(socket,'connect',{signal:AbortSignal.timeout(6000)});
    assert.ok((await socket.timeout(5000).emitWithAck('campaign:join',campaignId)).ok);
    const read=async()=> (await (await p.request.get(base+'/api/scenes/'+scene+'/tokens')).json()).find(t=>t.marker==='ford:mira');
    let t=await read();
    async function move(x,y) {
      if(x===t.x&&y===t.y)return;
      const r=await socket.timeout(6500).emitWithAck('token:move',{tokenId:t.id,expectedVersion:t.version,x,y});
      assert.ok(r.token,r.error+' '+x+','+y);
      t=r.token;
    }
    const route=close?[[21,31],[22.5,33.6],[27.5,34.8],[35.9,36.5]]:[[21,31],[22.5,33.6],[27.5,34.8],[33.6,35.6],[35.8,34.9]];
    if(t.x>30)await move(27.5,34.8);
    if(t.x!==21||t.y!==31){await move(22.5,33.6);await move(21,31)}
    await p.goto(base+'/#campaigns/'+campaignId+'/table');
    await p.getByTestId('spatial-profile').selectOption(profile);
    await board.waitFor();
    await expect.poll(async()=>Number(await board.getAttribute('data-hero-figures')),{timeout:35000}).toBeGreaterThanOrEqual(2);
    await p.locator('.ws-open').click();
    await p.locator('.ws[data-mode="2"]').waitFor();
    const auto=p.locator('.ws header button').filter({hasText:'Автофокус'});
    if(close&&await auto.getAttribute('aria-pressed')!=='true')await auto.click();
    await p.keyboard.press('h');
    await p.waitForTimeout(1400);
    if(close){
      await p.mouse.move(820,465);
      for(let j=0;j<2;j++){await p.mouse.wheel(0,-120);await p.waitForTimeout(650)}
    }else{
    await p.mouse.move(1120,620);await p.mouse.down();await p.mouse.move(633,595,{steps:20});await p.mouse.up();
    }
    await p.waitForTimeout(1200);
    await shot('start');
    const marker=p.locator('[data-look="ford:mira"]');
    await board.evaluate((el,film)=>{
      const samples=[], chunks=[];
      const video=document.createElement('canvas');
      video.width=el.clientWidth;video.height=el.clientHeight;
      const ctx=film?video.getContext('2d',{alpha:false}):null;
      const observer=new MutationObserver(()=>{
        samples.push(performance.now());
        ctx?.drawImage(el,0,0,video.width,video.height);
      });
      observer.observe(el,{attributes:true,attributeFilter:['data-ford-figures']});
      const stream=film?video.captureStream(30):null;
      const rec=film?new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:18000000}):null;
      if(rec){rec.ondataavailable=e=>chunks.push(e.data);rec.start()}
      window.endPassage=async()=>{
        observer.disconnect();
        if(rec){
          await new Promise(resolve=>{rec.onstop=resolve;rec.stop()});
          stream.getTracks().forEach(t=>t.stop());
          window.clip=await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(new Blob(chunks))});
        }
        return samples;
      };
    },film);
    const start=Date.now();
    await p.waitForTimeout(550);
    for(const [x,y] of route.slice(1)){
      if(close&&x===35.9)await marker.evaluate(m=>{
        const positions=new Set();
        const watch=new MutationObserver(()=>positions.add(m.style.left));
        watch.observe(m,{attributes:true,attributeFilter:['style']});
        window.stopTracking=()=>{watch.disconnect();return positions.size};
      });
      await move(x,y);
      console.log('command',x,y,Date.now()-start);
      await p.waitForTimeout(close?(x===35.9?3620:1940):1750);
      if(close&&x===35.9){
        const samples=await p.evaluate(()=>window.stopTracking());
        const screenX=await marker.evaluate(m=>parseFloat(m.style.left));
        console.log('long move positions, screen X',samples,screenX);
        assert.ok(samples>10&&screenX>300&&screenX<1300);
      }
    }
    await p.waitForTimeout(1050);
    const stamps=await p.evaluate(()=>window.endPassage());
    const ms=stamps.slice(1).map((v,i)=>v-stamps[i]).sort((a,b)=>a-b);
    console.log(profile,label,'render',await board.getAttribute('data-ford-render'),'sample count, P95, max',ms.length,ms[Math.floor(.95*ms.length)]?.toFixed(1),ms.at(-1)?.toFixed(1));
    writeFileSync(tag+'.json',JSON.stringify({profile,label,film,route,stamps}));
    if(film)writeFileSync(tag+'.webm',Buffer.from(await p.evaluate(()=>window.clip),'base64'));
    await shot('bridge');
    assert.equal((await read()).x,route.at(-1)[0]);
    assert.ok(ms.length>40);
    assert.deepEqual(errors,[]);
  }catch(e){console.error(errors.slice(0,3));throw e}finally{socket.disconnect()}
}finally{await browser.close()}
