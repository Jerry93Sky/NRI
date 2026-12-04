import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';

// Run explicitly against a disposable, loopback-only Map Studio installation.
const origin = process.env.MAP_BENCH_ORIGIN;
if (!origin || new URL(origin).hostname !== '127.0.0.1' || process.env.MAP_BENCH_ISOLATED !== '1') {
  throw new Error('Set MAP_BENCH_ORIGIN and MAP_BENCH_ISOLATED=1 for an isolated localhost instance.');
}
const runs = Number(process.env.MAP_BENCH_REPETITIONS ?? 5);
if (!Number.isInteger(runs) || runs < 2 || runs > 100) throw new Error('Use 2–100 repetitions.');
const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: origin, viewport: { width: 1600, height: 960 }, locale: 'en-US' });
const page = await context.newPage();
const button = name => page.getByRole('button', { name, exact: true }).first();
const canvas = page.getByTestId('map-studio-canvas');
const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const api = '/api/map-studio/projects';
const painted = process.env.MAP_BENCH_ART === 'painted';
const data = { art: painted ? 'painted' : 'procedural', browser: browser.version(), origin: new URL(origin).origin, repetitions: runs, profiles: [] };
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
  return page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
    if (window.mapBenchmarkStart === undefined) throw new Error('Missing input timestamp');
    resolve(performance.now()-window.mapBenchmarkStart);
  }))));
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

try {
  const template = await fixture();
  for (const [cells,count] of [[20,100],[40,350],[80,750]]) {
    const elements = objects(cells,count);
    const reply = await page.request.post(api,{data:{...template, title:'Bench '+cells,width:cells*48,height:cells*48,grid:{...template.grid,snap:false},elements}});
    if(reply.status() !== 201) throw new Error('Fixture create failed: '+reply.status());
    const {project} = await reply.json();
    const start=performance.now(); await page.goto('/#maps/'+project.id); await canvas.waitFor(); await frame();
    const open=ms(performance.now()-start);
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
        await page.mouse.move(at.x,at.y); await watchFrames();
        s.drag.push(await fromEvent('pointerdown',async()=>{
          await page.mouse.down(); await page.mouse.move(to.x,to.y,{steps:10}); await page.mouse.up();
        }));
        s.frames.push(...await stopFrames());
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
