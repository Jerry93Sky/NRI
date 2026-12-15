import {signIn,labOrigin as base} from './ford-lab-session.mjs';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium,expect}=createRequire(new URL('../apps/web/package.json',import.meta.url))('@playwright/test');
assert.equal(base,'http://127.0.0.1:35613');
const home='.data/spatial-lab/';
const {creds,campaignId}=JSON.parse(readFileSync(home+'demo.json'));
const profile=process.argv[2]??'ultra';
assert.ok(['low','balanced','high','ultra'].includes(profile));
const tag=home+'detail-'+profile;
const browser=await chromium.launch({args:process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]});
try{
  const gm=await browser.newPage({locale:'ru-RU',viewport:{width:1600,height:940}});
  const errors=[];
  gm.on('pageerror',e=>errors.push(e.message.slice(0,120)));
  gm.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,250))});
  gm.on('response',r=>{if(r.status()>=500)errors.push(r.status())});
  const board=gm.locator('canvas[data-inn-model=dusk]');
  const shot=async label=>gm.screenshot({path:tag+label+'.png'});
  gm.setDefaultTimeout(75000);
  try{
    await signIn(gm,base,creds[0]);
    await gm.goto(base+'/#campaigns/'+campaignId+'/table');
    await gm.getByTestId('spatial-profile').selectOption(profile);
    await board.waitFor();
    await expect.poll(async()=>Number(await board.getAttribute('data-hero-figures')),{timeout:35000}).toBeGreaterThanOrEqual(2);
    await gm.locator('.ws-open').click();
    await gm.locator('.ws header button').filter({hasText:'Строить'}).click();
    await gm.waitForTimeout(1400);
    await shot('-overview');
    await gm.locator('.ws-dock button').filter({hasText:'Здания'}).click();
    await gm.locator('[data-house=Mercer]').click();
    await expect(board).toHaveAttribute('data-kit-parts','100',{timeout:35000});
    if(profile==='ultra')await expect(board).toHaveAttribute('data-ford-render','3200x1880');
    await gm.waitForTimeout(1000);
    const stats=await board.evaluate(async el=>{
      const values=[];let last=performance.now();
      const observer=new MutationObserver(()=>{const t=performance.now();values.push(t-last);last=t});
      observer.observe(el,{attributes:true,attributeFilter:['data-ford-figures']});
      await new Promise(resolve=>setTimeout(resolve,5000));
      observer.disconnect();values.shift();values.sort((a,b)=>a-b);
      return [values.length,Math.round(values[Math.ceil(values.length*.95)-1]*10)/10,Math.round(values.at(-1)),el.dataset.fordRender??el.width+'x'+el.height];
    });
    console.log(profile,'Mercer 5s [frames,p95 ms,max ms,scene]',stats);
    assert.ok(stats[0]>10);
    await shot('');
    await gm.getByTitle('Закрыть без сохранения').click();
    await gm.locator('.ws header button').filter({hasText:'Игра'}).click();
    await gm.keyboard.press('h');await gm.waitForTimeout(1400);
    await shot('-play');
    await gm.mouse.move(800,490);
    for(let i=1;i<=4;i++){
      await gm.mouse.wheel(0,-120);await gm.waitForTimeout(650);
      if(i%2===0)await shot('-close'+i);
    }
    await gm.setViewportSize({width:1920,height:1080});
    if(profile==='ultra')await expect(board).toHaveAttribute('data-ford-render','3840x2160');
    await gm.waitForTimeout(750);
    await shot('-wide');
    assert.deepEqual(errors,[]);
  }catch(e){console.error(errors.slice(0,3));throw e}
} finally { await browser.close() }
