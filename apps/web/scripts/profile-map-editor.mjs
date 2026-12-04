import { chromium, expect as check } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';

// Run explicitly against a disposable, loopback-only Map Studio installation.
const origin = process.env.MAP_BENCH_ORIGIN;
if (!origin || new URL(origin).hostname !== '127.0.0.1' || process.env.MAP_BENCH_ISOLATED !== '1') {
  throw new Error('Set MAP_BENCH_ORIGIN and MAP_BENCH_ISOLATED=1 for an isolated localhost instance.');
}
const extended = process.env.MAP_BENCH_OPERATIONS === '1';
const runs = Number(process.env.MAP_BENCH_REPETITIONS ?? (extended ? 3 : 5));
if (!Number.isInteger(runs) || runs < 2 || runs > 100) throw new Error('Use 2–100 repetitions.');
if (extended && runs > 3) throw new Error('Use 2–3 repetitions to keep up to 40 scattered props per gesture within the 1,024-element map limit.');
const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: origin, viewport: { width: 1600, height: 960 }, locale: 'en-US' });
const page = await context.newPage();
const button = name => page.getByRole('button', { name, exact: true }).first();
const canvas = page.getByTestId('map-studio-canvas');
const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const api = '/api/map-studio/projects';
const painted = process.env.MAP_BENCH_ART === 'painted';
const data = { suite: extended ? 'operations' : 'navigation', art: painted ? 'painted' : 'procedural', browser: browser.version(), origin: new URL(origin).origin, repetitions: runs, profiles: [] };
const ms = x => Math.round(x * 10) / 10;
const percentile = (values, n) => [...values].sort((a,b) => a-b)[Math.ceil(values.length * n) - 1];
function summary(values) {
  return { n: values.length, median: ms(percentile(values,.5)), p95: ms(percentile(values,.95)) };
}

async function fixture() {
  const signup = await page.request.post('/api/auth/register', { data: { displayName: 'Map performance lab', email: randomUUID()+'@example.test', password: 'benchmark-'+randomUUID() } });
  if (signup.status() !== 201) throw new Error('Fixture registration failed: '+signup.status());
  await page.goto('/#maps');
  await button('New map').click(); await page.getByLabel('Map name', {exact:true}).fill('Performance template'); await button('Create map').click();
  await canvas.waitFor();
  const id = new URL(page.url()).hash.split('/')[1];
  return (await (await page.request.get(api+'/'+id)).json()).project.document;
}

function objects(cells,count) {
  const extent = cells*48, middle = extent/2;
  const props = painted ? ['mossStump','crankWell','supplyCrate','ochreTent','berryBush','bronzeChest'] : ['oak','pine','shrub','boulder','table','barrel','lantern','column'];
  let seed = 8093;
  const rand = () => { seed = (Math.imul(seed,1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const make = (asset,x,y) => ({ id:randomUUID(), kind:'PROP', layer:'NATURE', asset, at:{x,y}, width:48,depth:44,elevation:40,rotation:0,order:0 });
  const result = [];
  while (result.length < count-1) {
    const x = Math.round(rand()*(extent-96))+48, y = Math.round(rand()*(extent-96))+48;
    if (Math.abs(x-middle)<extent*.2 && Math.abs(y-middle)<extent*.2) continue;
    result.push(make(props[result.length%props.length],x,y));
  }
  result.push(make('oak',middle,middle));
  return result;
}

async function cursorAt(x,y,iso) {
  return canvas.evaluate((svg,p) => {
    const at = new DOMPoint(p.x,p.y).matrixTransform(svg.getScreenCTM());
    return { x:at.x, y:at.y };
  }, iso ? {x:x-y,y:(x+y)/2} : {x,y});
}
async function fromEvent(event, action, verify) {
  await page.evaluate(event => {
    window.mapBenchmarkStart = undefined;
    window.addEventListener(event,() => {window.mapBenchmarkStart=performance.now();},{once:true,capture:true});
  },event);
  await action(); if (verify) await verify();
  return page.evaluate(() => {
    if (window.mapBenchmarkStart === undefined) throw new Error('Missing input timestamp');
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now()-window.mapBenchmarkStart))));
  });
}
// Opt-in traces contain only aggregate durations. Raw Chrome events can include local URLs.
async function traceDrag() {
  const cdp=await context.newCDPSession(page);
  const names=new Set(['Paint','PrePaint','Layout','UpdateLayoutTree','RasterTask','Decode Image','EventDispatch','FireAnimationFrame','FunctionCall']);
  const totals={};
  cdp.on('Tracing.dataCollected',({value})=>{
    for(const event of value){
      if(event.ph!=='X'||!names.has(event.name)||!Number.isFinite(event.dur))continue;
      const row=totals[event.name]??={count:0,totalMs:0,maxMs:0};
      row.count++;row.totalMs+=event.dur/1000;row.maxMs=Math.max(row.maxMs,event.dur/1000);
    }
  });
  await cdp.send('Tracing.start',{categories:'devtools.timeline,disabled-by-default-devtools.timeline',transferMode:'ReportEvents'});
  return async()=>{
    const finished=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve));
    await cdp.send('Tracing.end');await finished;await cdp.detach();
    return Object.fromEntries(Object.entries(totals).map(([name,v])=>[name,{...v,totalMs:ms(v.totalMs),maxMs:ms(v.maxMs)}]));
  };
}

async function watchFrames() {
  await page.evaluate(() => {
    window.mapBenchFrames={previous:performance.now(), intervals:[], active:true};
    const sample = t => { const s=window.mapBenchFrames; if(!s.active)return;
      if(t>s.previous)s.intervals.push(t-s.previous); s.previous=t; requestAnimationFrame(sample); };
    requestAnimationFrame(sample);
  });
}
async function stopFrames() {
  return page.evaluate(()=> {window.mapBenchFrames.active=false; return window.mapBenchFrames.intervals;});
}


function installTextureCounters() {
  const contexts = [], known = new WeakMap(), textures = new WeakSet();
  window.mapLastTextureUpload=performance.now();
  window.mapTextureCounts = () => contexts.map(record => ({ ...record }));
  for (const ctor of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    const proto = ctor?.prototype;
    if (!proto || !Object.hasOwn(proto, 'createTexture')) continue;
    for (const name of ['texImage2D','texSubImage2D','texStorage2D','compressedTexImage2D']) {
      if(!Object.hasOwn(proto,name))continue;
      const upload=proto[name];
      proto[name]=function(...args) {
        const result=upload.apply(this,args);
        window.mapLastTextureUpload=performance.now();
        const record=known.get(this);
        if(record)record.uploads++;
        return result;
      };
    }
    const create = proto.createTexture, remove = proto.deleteTexture;
    proto.createTexture = function (...args) {
      let record = known.get(this);
      if (!record) {
        record = { created: 0, deleted: 0, lost: 0, restored: 0, uploads: 0 };
        known.set(this, record); contexts.push(record);
        this.canvas.addEventListener('webglcontextlost', () => record.lost++);
        this.canvas.addEventListener('webglcontextrestored', () => record.restored++);
      }
      const result = create.apply(this,args);
      if (result) { textures.add(result); record.created++; }
      return result;
    };
    proto.deleteTexture = function (texture) {
      const result = remove.call(this,texture);
      if (texture && textures.delete(texture)) known.get(this).deleted++;
      return result;
    };
  }
}
async function requestOK(response, expected) {
  if(response.status() !== expected) throw new Error('Unexpected fixture response '+response.status()+' (expected '+expected+')');
  return response.json();
}
async function openPlayerScene(campaign,sceneId) {
  const playerContext = await browser.newContext({baseURL:origin,viewport:{width:1600,height:960},locale:'en-US'});
  try {
    await playerContext.addInitScript(installTextureCounters);
    const player = await playerContext.newPage();
    await requestOK(await player.request.post('/api/auth/register',{data:{displayName:'Map load lab',email:randomUUID()+'@example.test',password:'benchmark-'+randomUUID()}}),201);
    const {invitation} = await requestOK(await page.request.post('/api/invitations',{data:{campaignId:campaign.id}}),201);
    await requestOK(await player.request.post('/api/invitations/'+encodeURIComponent(invitation)+'/accept'),200);
    const scenes = await requestOK(await page.request.get('/api/campaigns/'+campaign.id+'/scenes'),200);
    const scene=scenes.find(item=>item.id===sceneId);
    await requestOK(await page.request.put('/api/scenes/'+sceneId+'/activate',{data:{expectedVersion:scene.version}}),200);
    await player.goto('/');
    await player.getByRole('button',{name:new RegExp(campaign.title)}).click();
    const open=player.getByRole('button',{name:'Open table',exact:false});
    // Observe the authenticated scene responses after entry from the campaign lobby.
    const objects=player.waitForResponse(r=>r.url().endsWith('/api/scenes/'+sceneId+'/objects') && r.ok());
    const clock=performance.now();
    await open.click();
    await check(player.locator('.live-status')).toHaveText('Live');
    const tabletop=player.locator('.table-canvas canvas');
    await tabletop.waitFor();
    const response=await objects;
    const entries=await response.json();
    if(!entries.length)throw new Error('Published scene had no Player decorations');
    await player.waitForFunction(()=>window.mapTextureCounts?.().some(c=>c.created>0));
    await player.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const openMs=ms(performance.now()-clock);
    await player.waitForFunction(()=>window.mapTextureCounts().some(record=>record.uploads>0) && performance.now()-window.mapLastTextureUpload>=500);
    const textureIdleMs=ms(performance.now()-clock);
    const during=await player.evaluate(()=>window.mapTextureCounts());
    await player.getByRole('button',{name:/Campaign lobby/i}).first().click();
    await tabletop.waitFor({state:'detached'});
    await player.evaluate(()=>new Promise(resolve=>setTimeout(resolve,300)));
    const after=await player.evaluate(()=>window.mapTextureCounts());
    return {openMs,textureIdleMs,objects:entries.length,during,after};
  } finally {await playerContext.close();}
}

async function extendedProfile(cells,doc,campaign) {
  const extent=cells*48, profile={cells,props:doc.elements.length,modes:{}};
  const tree=doc.elements.at(-1), peer=doc.elements.at(-2);
  let loc={...tree.at}, peerPos={...peer.at};
  let propCount=doc.elements.length, strokes=0;
  const select=page.getByLabel('Map objects',{exact:true});
  const status=page.locator('.map-editor-footer [role=status]');
  const fields=name=>page.getByLabel(name,{exact:true});
  const persisted=async()=> (await requestOK(await page.request.get(api+'/'+doc.id),200)).project;
  const drag=async(a,b,steps)=>{await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps});await page.mouse.up();};
  const captureSave=async()=> {
    const completed=page.waitForResponse(r=>r.url().endsWith(api+'/'+doc.id) && r.request().method()==='PUT' && r.ok());
    const elapsed=await fromEvent('pointerdown',()=>button('Save').click(),async()=>{await completed;await check(status).toHaveText(/Saved/);});
    return elapsed;
  };
  for (const iso of [false,true]) {
    const key=iso?'2.5D':'2D';
    await button(key).click();
    const readings={brush:[],resize:[],group:[],finish:[],save:[],scatter:[],brushFrames:[]};
    const burstSizes=[];
    for(let i=0;i<runs;i++){
      await button('Select').click(); await select.selectOption(tree.id);
      const oldWidth=Number(await fields('Width').inputValue());
      const box=await page.getByTestId('map-handle-width').boundingBox();
      const p={x:box.x+box.width/2,y:box.y+box.height/2};
      const sign=i%2===0?1:-1;
      readings.resize.push(await fromEvent('pointerdown',()=>drag(p,{x:p.x+sign*7,y:p.y+sign*(iso?3.5:0)},6)));
      if(Math.abs(Number(await fields('Width').inputValue())-oldWidth)<.1)throw new Error('Resize did not change width');
      const finish=await fields('Finish').inputValue()==='autumn'?'frost':'autumn';
      readings.finish.push(await fromEvent('change',()=>fields('Finish').selectOption(finish),()=>check(fields('Finish')).toHaveValue(finish)));
      await select.selectOption([tree.id,peer.id]);
      const delta=sign*cells, before=await cursorAt(loc.x,loc.y,iso), after=await cursorAt(loc.x+delta,loc.y+delta,iso);
      readings.group.push(await fromEvent('pointerdown',()=>drag(before,after,10)));
      const start=await cursorAt(extent*.22,extent*(.61+.01*i),iso), end=await cursorAt(extent*.73,extent*(.67+.01*i),iso);
      await button('Brush').click();
      const toolSettings=page.locator('.map-inspector details').filter({has:page.getByText('Tool settings',{exact:true})});
      if(!await toolSettings.evaluate(node=>node.open)) await toolSettings.locator('summary').click();
      const size=toolSettings.getByRole('slider',{name:/Size \/ radius/});
      await size.press('Home'); await watchFrames();
      readings.brush.push(await fromEvent('pointerdown',()=>drag(start,end,48)));
      readings.brushFrames.push(...await stopFrames());
      await button('Scatter').click();
      if(!await toolSettings.evaluate(node=>node.open)) await toolSettings.locator('summary').click();
      await size.press('End'); await toolSettings.getByRole('slider',{name:/Density/}).press('End');
      const scatter=await cursorAt(extent*.07,extent*(.07+.01*i),iso);
      readings.scatter.push(await fromEvent('pointerdown',()=>page.mouse.click(scatter.x,scatter.y)));
      readings.save.push(await captureSave());
      const project=await persisted();
      const updated=project.document.elements.find(e=>e.id===tree.id);
      const other=project.document.elements.find(e=>e.id===peer.id);
      if(Math.abs(updated.at.x-loc.x-delta)>3 || Math.abs(updated.at.y-loc.y-delta)>3 ||
         Math.abs(other.at.x-peerPos.x-delta)>3 || Math.abs(other.at.y-peerPos.y-delta)>3 || updated.finish!==finish) {
        throw new Error('Group or finish failed for '+[cells,key,i,updated.at.x,loc.x,other.at.x,peerPos.x,delta]);
      }
      const nextStrokes=project.document.elements.filter(e=>e.kind==='STROKE' && e.points.length>4).length;
      const nextProps=project.document.elements.filter(e=>e.kind==='PROP').length;
      if(nextStrokes!==strokes+1 || nextProps-propCount<2)throw new Error('Brush or scatter produced no geometry');
      burstSizes.push(nextProps-propCount); propCount=nextProps; strokes=nextStrokes;
      loc={...updated.at};peerPos={...other.at};
    }
    const result=Object.fromEntries(Object.entries(readings).map(([field,times])=>[field,summary(times)]));
    result.placedPerBurst=burstSizes;
    if(cells===20) {
      await button('Publish scene').click();
      const panel=page.getByRole('dialog',{name:'Publish map'});
      await panel.getByLabel('Campaign').selectOption(campaign.id);
      const response=page.waitForResponse(r=>r.url().endsWith('/publish')&&r.request().method()==='POST');
      result.publishMs=ms(await fromEvent('pointerdown',()=>panel.getByRole('button',{name:'Create scene'}).click(),()=>panel.getByRole('button',{name:'Open GM scene'}).waitFor()));
      const {sceneId}=await requestOK(await response,201);
      result.player=await openPlayerScene(campaign,sceneId);
      await panel.getByRole('button',{name:'Close panel'}).click();
      await page.reload(); await canvas.waitFor();
    }
    profile.modes[key]=result;
    console.log(cells,key,JSON.stringify(result));
  }
  return profile;
}

try {
  const template = await fixture();
  const campaign=extended ? (await requestOK(await page.request.post('/api/campaigns',{data:{title:'Map performance '+randomUUID().slice(0,8),description:''}}),201)).campaign : undefined;
  if(extended)await page.reload();
  for (const [cells,count] of [[20,100],[40,350],[80,750]]) {
    const elements = objects(cells,count);
    if(extended) elements.at(-2).at={x:cells*24+cells*5,y:cells*24};
    const reply = await page.request.post(api,{data:{...template, title:'Bench '+cells,width:cells*48,height:cells*48,grid:{...template.grid,snap:false},elements}});
    if(reply.status() !== 201) throw new Error('Fixture create failed: '+reply.status());
    const {project} = await reply.json();
    const start=performance.now(); await page.goto('/#maps/'+project.id); await canvas.waitFor(); await frame();
    const open=ms(performance.now()-start);
    if(extended) {
      data.profiles.push(await extendedProfile(cells,{ ...project.document,id:project.id },campaign));
      if(process.env.MAP_BENCH_OUTPUT) await writeFile(process.env.MAP_BENCH_OUTPUT,JSON.stringify(data,null,2)+'\n');
      continue;
    }
    await button('Select').click();
    let x = cells*24, y = cells*24;
    const profile={cells,props:count,openMs:open,modes:{}};
    const samples={};
    for (const key of ['2D','2.5D']) samples[key]={switch:[],select:[],drag:[],frames:[]};
    for(let i=0;i<runs;i++) {
      for(const iso of [true,false]){
        const key=iso?'2.5D':'2D', s=samples[key];
        s.switch.push(await fromEvent('pointerdown',()=>button(key).click(),()=>canvas.waitFor()));
        const at=await cursorAt(x,y,iso);
        await canvas.focus(); await page.keyboard.press('Escape');
        s.select.push(await fromEvent('pointerdown',()=>page.mouse.click(at.x,at.y),()=>page.getByTestId('map-handle-width').waitFor()));
        const shift=(i%2===0 ? 1 : -1)*(iso ? 1 : -1)*cells*2;
        const to=await cursorAt(x+shift,y+shift,iso);
        const stopTrace=process.env.MAP_BENCH_TRACES==='1' && cells===80 && i===runs-1?await traceDrag():null;
        await page.mouse.move(at.x,at.y); await watchFrames();
        s.drag.push(await fromEvent('pointerdown',async()=>{
          await page.mouse.down(); await page.mouse.move(to.x,to.y,{steps:10}); await page.mouse.up();
        }));
        s.frames.push(...await stopFrames());
        if(stopTrace){profile.trace??={};profile.trace[key]=await stopTrace();}
        const inspectorX=Number(await page.getByLabel('X',{exact:true}).inputValue());
        const inspectorY=Number(await page.getByLabel('Y',{exact:true}).inputValue());
        if (Math.abs(inspectorX-x-shift)>2 || Math.abs(inspectorY-y-shift)>2) throw new Error('Drag missed target: '+[cells,key,i,x,y,inspectorX,inspectorY]);
        x=inspectorX;y=inspectorY;
      }
    }
    await page.locator('.map-editor-footer [role=status]').filter({hasText:'Saved'}).waitFor();
    for(const key of ['2D','2.5D']) {
      const s=samples[key];
      profile.modes[key]={switch:summary(s.switch),select:summary(s.select),drag:summary(s.drag),frame:summary(s.frames),
        rafHz:ms(1000*s.frames.length/s.frames.reduce((a,b)=>a+b,0))};
    }
    const cdp=await context.newCDPSession(page); await cdp.send('Performance.enable');
    const metrics=(await cdp.send('Performance.getMetrics')).metrics;
    profile.heapMiB=ms(metrics.find(v=>v.name==='JSHeapUsedSize').value/(1024*1024)); await cdp.detach();
    data.profiles.push(profile); console.log(JSON.stringify(profile));
    if(process.env.MAP_BENCH_OUTPUT) await writeFile(process.env.MAP_BENCH_OUTPUT,JSON.stringify(data,null,2)+'\n');
  }
  console.log('Chromium '+data.browser);
} finally { await context.close(); await browser.close(); }
