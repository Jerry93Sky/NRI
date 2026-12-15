import { signIn } from './ford-lab-session.mjs';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const stage=process.argv[2]??'r91';assert.match(stage,/^[a-z0-9-]+$/);
const home = '.data/spatial-lab/';
const { creds, campaignId } = JSON.parse(readFileSync(home + 'demo.json', 'utf8'));

const base='http://127.0.0.1:35613';

assert.ok(creds.every((u) => u.email.endsWith('@example.test')));
assert.equal(process.env.NRI_LAB_CLONE,'1');
const browser = await chromium.launch({
  args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [],
});
const errors = [];
try {
 const p=await browser.newPage({locale:'ru-RU',viewport:{width:1600,height:940}});
 p.on('pageerror',err=>{errors.push(err.message.slice(0,150));console.error(errors.at(-1))});
 p.on('console',msg=>{if(msg.type()==='error'){errors.push(msg.text().slice(0,400));console.error(errors.at(-1))}});
 p.setDefaultTimeout(75000);
 await signIn(p,base,creds[1]);
 await p.goto(base+'/#campaigns/'+campaignId+'/table');
 const profile=p.getByTestId('spatial-profile');
 await profile.selectOption(process.argv[3]??'balanced');
 await p.locator('[data-inn-model="dusk"][data-raider="ready"]').waitFor({timeout:75000});
 await p.locator('.ws-open').click();
 await p.waitForTimeout(1400);

 await p.locator('canvas[data-riverbank=ready]').waitFor({timeout:30000});
 const snap=async name=>{
   await p.waitForTimeout(1700);
   await p.screenshot({path:home+stage+'-'+name+'.png'});
   const stats=await p.evaluate(async()=>{
     const frame=[], end=performance.now()+3600;let last=performance.now();
     while(performance.now()<end){
       await new Promise(requestAnimationFrame);const now=performance.now();frame.push(now-last);last=now;
     }
     frame.sort((a,b)=>a-b);
     return [frame.length,frame[Math.floor(frame.length*.5)],frame[Math.floor(frame.length*.95)]];
   });
   console.log(name,stats);
 };
 const pan=async(dx,dy)=>{
   await p.mouse.move(675,326);
   await p.mouse.down();await p.mouse.move(675+dx,326+dy,{steps:10});await p.mouse.up();
   await p.waitForTimeout(850);
 };
 const marker=p.locator('[data-look="ford:raider"]').last();
 await marker.waitFor({state:'attached'});
 const center=async(locator)=>{
   const a=await locator.boundingBox(),b=await p.locator('canvas[data-inn-model]').boundingBox();
   assert.ok(a&&b);
   const dx=b.x+b.width/2-a.x-a.width/2,dy=b.y+b.height/2-a.y-a.height/2+38;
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

 await snap('party');
 await p.keyboard.press('h');
 for(let i=0;i<5;i++)await p.mouse.wheel(0,100);
 await p.waitForTimeout(1400);
 await pan(-565,4);
 await p.keyboard.press('h');
 await snap('ford');
 assert.deepEqual(errors,[]);
 console.log('Both frames captured');
}finally{await browser.close()}
