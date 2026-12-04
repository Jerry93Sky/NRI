import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const requireWeb = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { chromium, expect } = requireWeb('@playwright/test');
const profile = process.argv.includes('--profile');
const origin = new URL(process.env.NRI_ADVENTURE_REVIEW_URL ?? 'http://127.0.0.1:4197');
if (!['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)) throw Error('Use an isolated local review server');
await expect.poll(async()=>fetch(new URL('/api/ready',origin)).then(r=>r.ok,()=>false),{timeout:60000}).toBe(true);
const browser = await chromium.launch({ headless: false, args:['--start-maximized'] });
try {
  const context = await browser.newContext({ baseURL:origin.origin, locale:'ru-RU', viewport:null });
  context.setDefaultTimeout(30000);
  const signup = await context.request.post('/api/auth/register', {data:{
    displayName:'Ведущая каравана', email:randomUUID()+'@example.test', password:randomUUID()+randomUUID(),
  }});
  if (signup.status()!==201) throw Error('Synthetic review account unavailable ('+signup.status()+')');
  async function tab(url) {
    const page = await context.newPage();
    await page.goto(url);
    return page;
  }
  const master = await tab('/#master-studio');
  const index = await tab('/#adventures');
  const demo = await tab('/#adventures');
  await demo.getByRole('button',{name:'Исчезновение торгового каравана',exact:true}).click();
  await expect(demo.getByLabel('Название узла',{exact:true})).toBeVisible();
  await demo.getByRole('button',{name:'Опубликовать ревизию',exact:true}).click();
  await expect(demo.getByRole('button',{name:'Создать кампанию',exact:true})).toBeEnabled({timeout:30000});
  const lobby = await tab(demo.url());
  await lobby.getByRole('button',{name:'Версии',exact:true}).click();
  const start = performance.now();
  await lobby.getByRole('button',{name:'Создать кампанию',exact:true}).click();
  await expect(lobby.locator('.campaign-lobby h1')).toHaveText('Исчезновение торгового каравана',{timeout:60000});
  const deployMs = Math.round(performance.now()-start);
  const table = await tab('/');
  await table.getByRole('button',{name:'Исчезновение торгового каравана',exact:true}).click();
  await table.locator('.chart-item button').click();
  await expect(table.locator('.table-canvas canvas')).toBeVisible({timeout:30000});
  await demo.getByRole('button',{name:'Узел',exact:true}).click();
  await index.reload();
  await master.reload();
  await expect(master.locator('.ms-card').first()).toBeVisible();
  await expect(index.locator('.adv-cards button').first()).toBeVisible();
  await expect(demo.locator('.adv-node').first()).toBeVisible();
  await expect(lobby.locator('.chart-item button')).toBeVisible();
  await expect(table.locator('.table-canvas canvas')).toBeVisible();
  if(profile) {
    const output=resolve('.data/adventure-review-profile');
    await mkdir(output,{recursive:true});
    const pages={master,index,demo,lobby,table};
    const layout=[];
    const original=await master.evaluate(()=>({width:innerWidth,height:innerHeight}));
    for (const [width,height] of [[1366,768],[1920,1080],[2560,1440]]) {
      for (const [view,page] of Object.entries(pages)) {
        await page.setViewportSize({width,height});
        await page.bringToFront();
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        const scroll=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
        layout.push({view,width,height,...scroll});
        if(view==='index' && width===1366) await page.screenshot({path:resolve(output,'adventure-catalog.png')});
      }
    }
    const opening={catalog:[],graph:[],save:[]};
    for (const [view,page,selector] of [['catalog',index,'.adv-cards button'],['graph',demo,'.adv-node']]) {
      await page.setViewportSize({width:1366,height:768});
      await page.bringToFront();
      for(let i=0;i<5;i++){
        const started=performance.now();
        await page.reload({waitUntil:'domcontentloaded'});
        await page.locator(selector).first().waitFor();
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        opening[view].push(Math.round(performance.now()-started));
      }
    }
    await master.setViewportSize({width:1366,height:768});
    await master.bringToFront();
    const count=await master.locator('.ms-card').count();
    await master.getByRole('button',{name:'Создать материал',exact:true}).click();
    await master.getByLabel('Тип материала',{exact:true}).selectOption('NOTE');
    await master.getByLabel('Название',{exact:true}).fill('Проба пера');
    for(let i=1;i<=5;i++){
      await master.getByLabel('Публичное описание',{exact:true}).fill('Запись о переправе '+i);
      const saved=master.waitForResponse(r=>r.ok() && r.url().includes('/api/master-studio/materials') && ['POST','PUT'].includes(r.request().method()));
      const started=performance.now();
      await master.getByRole('button',{name:'Сохранить материал',exact:true}).click();
      await saved;
      await expect(master.locator('.ms-notice')).toHaveText('Сохранена версия '+i);
      opening.save.push(Math.round(performance.now()-started));
    }
    await master.getByRole('button',{name:'В архив',exact:true}).click();
    await expect(master.getByRole('button',{name:'Восстановить из архива',exact:true})).toBeVisible();
    await master.getByRole('button',{name:'К библиотеке',exact:true}).click();
    const metrics={viewports:layout,samplesMs:opening,deployMs,projects:await index.locator('.adv-cards button').count(),
      nodes:await demo.locator('.adv-node').count(),edges:await demo.locator('.adv-plane path[marker-end]').count(),materials:count,chromium:browser.version()};
    await writeFile(resolve(output,'metrics.json'),JSON.stringify(metrics,null,2));
    for(const page of Object.values(pages))await page.setViewportSize(original);
  }
  if(context.pages().length!==5) throw Error('Expected five review tabs');
  await master.bringToFront();
  console.log('READY: Master Studio, Adventure Builder, editable caravan, independent campaign lobby and tabletop.');
  await once(browser,'disconnected');
} finally {
  if (browser.isConnected()) await browser.close();
}
