import { chromium,expect } from '@playwright/test';
import { newMap } from '@nri/contracts/map-studio';
import { mkdir,writeFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { randomUUID } from 'node:crypto';

const origins=[process.env.MATURITY_MAP_BEFORE,process.env.MATURITY_MAP_AFTER];
if(process.env.MATURITY_ISOLATED!=='1'||origins.some(url=>!url||new URL(url).hostname!=='127.0.0.1'))throw Error('Use two disposable loopback builds on the same test database.');
const out=resolve(process.env.MATURITY_MAP_OUTPUT);
await mkdir(out,{recursive:true});
const browser=await chromium.launch();
try {
  const account=await browser.newContext({baseURL:origins[0]});
  const registered=await account.request.post('/api/auth/register',{data:{displayName:'Map comparison',email:randomUUID()+'@example.test',password:randomUUID()}});
  expect(registered.status()).toBe(201);
  const assets=['ochreTent','bronzeChest','supplyCrate','mossStump','berryBush','crankWell','oak'];
  for(const projection of ['TOP_DOWN','DIMETRIC']){
    const d=newMap('Comparison',1536,1056);
    d.projection=projection;
    for(let i=0;i<180;i++)d.elements.push({id:randomUUID(),kind:'PROP',layer:'NATURE',asset:assets[i%7],
      at:{x:50+(i*137)%1410,y:45+(i*293)%951},width:54+(i%13),depth:50,elevation:54,rotation:(i*17)%360,order:0,opacity:i%2?.8:1,flipX:i%3===0});
    const result=await account.request.post('/api/map-studio/projects',{data:d});
    expect(result.status()).toBe(201);
    const {project}=await result.json();
    for(const [index,url] of origins.entries()){
      const ctx=await browser.newContext({storageState:await account.storageState(),viewport:{width:1600,height:960},locale:'en-US'});
      const page=await ctx.newPage();await page.goto(url+'/#maps/'+project.id);
      const canvas=page.getByTestId('map-studio-canvas');await expect(canvas).toBeVisible();
      if(index===1)await expect(canvas.locator('symbol').first()).toBeAttached();
      await page.evaluate(()=>document.fonts.ready);
      // Wait until embedded art stops repainting. A base64 SVG can decode after the outer canvas appears.
      let previous=Buffer.alloc(0);
      for(let attempt=0;attempt<24;attempt++){
        await page.waitForTimeout(160);
        const png=await canvas.screenshot();
        if(attempt>=3&&png.equals(previous)){await writeFile(join(out,projection.toLowerCase()+'-'+(index?'after':'before')+'.png'),png);break;}
        if(attempt===23)throw Error('Canvas did not settle');
        previous=png;
      }
      await ctx.close();
    }
  }
  await account.close();
} finally {await browser.close();}
