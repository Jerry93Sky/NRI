import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

const requireWeb = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { chromium, expect } = requireWeb('@playwright/test');
const origin = new URL(process.env.NRI_ADVENTURE_REVIEW_URL ?? 'http://127.0.0.1:4197');
if (!['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)) throw Error('Use an isolated local review server');
const browser = await chromium.launch({ headless: false, args:['--start-maximized'] });
try {
  const context = await browser.newContext({ baseURL:origin.origin, locale:'ru-RU', viewport:null });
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
  const lobby = await tab(demo.url());
  await lobby.getByRole('button',{name:'Версии',exact:true}).click();
  await lobby.getByRole('button',{name:'Создать кампанию',exact:true}).click();
  await expect(lobby.locator('.campaign-lobby h1')).toHaveText('Исчезновение торгового каравана');
  const table = await tab('/');
  await table.getByRole('button',{name:'Исчезновение торгового каравана',exact:true}).click();
  await table.locator('.chart-item button').click();
  await expect(table.locator('.table-canvas canvas')).toBeVisible({timeout:30000});
  await demo.getByRole('button',{name:'Узел',exact:true}).click();
  await index.reload();
  await master.reload();
  await expect(master.locator('.ms-card').first()).toBeVisible();
  await master.bringToFront();
  console.log('READY: Master Studio, Adventure Builder, editable caravan, independent campaign lobby and tabletop.');
  await once(browser,'disconnected');
} finally {
  if (browser.isConnected()) await browser.close();
}
