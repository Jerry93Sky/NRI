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
const audit=process.argv[4]==='audit';
const orbit=process.argv[4]==='orbit';
const recovery=process.argv[4]==='recovery';
const close=process.argv[4]==='follow'||audit||orbit;
const film=process.argv[4]==='film'||(close&&!audit);
const scene=JSON.parse(readFileSync(home+'village-'+campaignId+'.json')).id;
const browser=await chromium.launch({args:['--enable-gpu','--use-angle=d3d11']});
try {
  const p=await browser.newPage({locale:'ru-RU',viewport:{width:1600,height:900}});
  const errors=[],acks=[];
  await p.addInitScript(()=>{
    window.blocks=[];
    new PerformanceObserver(list=>{for(const t of list.getEntries())window.blocks.push([Math.round(t.startTime),Math.round(t.duration)])}).observe({type:'longtask',buffered:true});
  });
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
      const sent=performance.now();
      const r=await socket.timeout(6500).emitWithAck('token:move',{tokenId:t.id,expectedVersion:t.version,x,y});
      acks.push(Math.round(performance.now()-sent));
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
    await expect(board).toHaveAttribute('data-spatial-ready','true',{timeout:45000});
    console.log('ready ms',Math.round(await p.evaluate(()=>performance.now())));
    await p.locator('.ws-open').click();
    await p.locator('.ws[data-mode="2"]').waitFor();
    const auto=p.locator('.ws header button').filter({hasText:'Автофокус'});
    if(close&&await auto.getAttribute('aria-pressed')!=='true')await auto.click();
    if(recovery){
      assert.equal(profile,'ultra');
      // Deliberately space out frames on the test tab only, then restore
      // its real scheduler. This verifies recovery, not GPU throughput.
      await expect(board).toHaveAttribute('data-ford-render','3200x1800',{timeout:30000});
      await p.evaluate(()=>{
        const request=window.requestAnimationFrame;
        window.requestAnimationFrame=cb=>request.call(window,()=>setTimeout(()=>cb(performance.now()),128));
        window.restoreFrame=()=>{window.requestAnimationFrame=request};
      });
      await expect(board).toHaveAttribute('data-ford-pressure','2',{timeout:10000});
      await expect(board).toHaveAttribute('data-ford-render','1600x900');
      await p.evaluate(()=>window.restoreFrame());
      await expect(board).toHaveAttribute('data-ford-render','2240x1260',{timeout:30000});
      await expect(board).toHaveAttribute('data-ford-render','3200x1800',{timeout:30000});
      await expect(board).toHaveAttribute('data-ford-pressure','0');
      await expect(p.getByTestId('spatial-profile')).toHaveValue('ultra');
      console.log('forced frame gaps: native, intermediate and full Ultra restored');
    }
    await p.keyboard.press('h');
    await p.waitForTimeout(1400);
    if(close){
      await p.mouse.move(820,465);
      for(let j=0;j<2;j++){await p.mouse.wheel(0,-120);await p.waitForTimeout(650)}
    }else{
    await p.mouse.move(1120,620);await p.mouse.down();await p.mouse.move(633,595,{steps:20});await p.mouse.up();
    }
    await p.waitForTimeout(1200);
    if(audit){
      for(let j=0;j<4;j++){await p.mouse.wheel(0,-120);await p.waitForTimeout(430)}
      for(const [suffix,dx] of [['face',0],['tree',-62],['roof',-334],['side',158],['return',238]]){
        if(dx){
          await p.mouse.move(660,404);await p.mouse.down({button:'middle'});
          await p.mouse.move(660+dx,404,{steps:10});await p.mouse.up({button:'middle'});
        }
        await p.waitForTimeout(450);await shot(suffix);
      }
      for(let j=0;j<2;j++){await p.mouse.wheel(0,-120);await p.waitForTimeout(420)}
      await p.waitForTimeout(750);await shot('portrait');
      for(let j=0;j<6;j++){await p.mouse.wheel(0,120);await p.waitForTimeout(510)}
      await p.waitForTimeout(850);
    }
    if(orbit){
      for(let j=0;j<6;j++){await p.mouse.wheel(0,-120);await p.waitForTimeout(310)}
      await p.waitForTimeout(520);
    }
    await shot('start');
    acks.length=0;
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
    let positionCheck;
    await p.waitForTimeout(550);
    if(orbit){
      await p.waitForTimeout(1300);
      for(let j=0;j<2;j++){await p.mouse.wheel(0,120);await p.waitForTimeout(380)}
      // Turn a full circle with the actual orbit gesture, then pull back for the run.
      await p.mouse.move(1180,520);
      await p.mouse.down({button:'middle'});
      for(let i=1;i<=180;i++){
        const step=(1-Math.cos(Math.PI*i/180))/2;
        await p.mouse.move(1180-698*step,520);
        await p.waitForTimeout(13);
      }
      await p.mouse.up({button:'middle'});
      for(let j=0;j<3;j++){await p.mouse.wheel(0,120);await p.waitForTimeout(340)}
      await p.waitForTimeout(370);
    }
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
        positionCheck={samples,screenX};
      }
    }
    await p.waitForTimeout(1050);
    const stamps=await p.evaluate(()=>window.endPassage());
    const ms=stamps.slice(1).map((v,i)=>v-stamps[i]).sort((a,b)=>a-b);
    console.log(profile,label,'render',await board.getAttribute('data-ford-render'),'sample count, P95, max',ms.length,ms[Math.floor(.95*ms.length)]?.toFixed(1),ms.at(-1)?.toFixed(1));
    const blocks=await p.evaluate(()=>window.blocks);
    const during=blocks.filter(([start,ms])=>start+ms>=stamps[0]&&start<=stamps.at(-1));
    const maxBlock=entries=>Math.max(0,...entries.map(b=>b[1]));
    console.log('command RTT ms',acks,'longest task before / during ms',maxBlock(blocks.filter(b=>b[0]<stamps[0])),maxBlock(during));
    const render=await board.getAttribute('data-ford-render');
    const pressure=await board.getAttribute('data-ford-pressure');
    writeFileSync(tag+'.json',JSON.stringify({profile,label,film,route,stamps,acks,blocks,render,pressure,positionCheck}));
    if(film)writeFileSync(tag+'.webm',Buffer.from(await p.evaluate(()=>window.clip),'base64'));
    await shot('bridge');
    assert.equal((await read()).x,route.at(-1)[0]);
    if(close)assert.ok(positionCheck.samples>10&&positionCheck.screenX>300&&positionCheck.screenX<1300);
    assert.ok(ms.length>40);
    assert.deepEqual(errors,[]);
  }catch(e){console.error(errors.slice(0,3));throw e}finally{socket.disconnect()}
}finally{await browser.close()}
