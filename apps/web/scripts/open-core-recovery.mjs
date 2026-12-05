import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium,expect} from '@playwright/test';

const origin=new URL(process.env.NRI_RECOVERY_ORIGIN??'http://127.0.0.1:4184');
if(origin.hostname!=='127.0.0.1'||process.env.NRI_RECOVERY_ISOLATED!=='1'||!process.argv[2])throw Error('Use an isolated local review instance with a saved browser session.');
const evidence=resolve(process.argv[2]),game=JSON.parse(await readFile(resolve(evidence,'campaign.json'),'utf8'));
if(!/^#campaigns\/[0-9a-f-]{36}\/table$/.test(game.hash))throw Error('Invalid saved campaign link');
const browser=await chromium.launch({headless:false,args:['--start-maximized']});
try {
  const gm=await browser.newContext({baseURL:origin.origin,locale:'ru-RU',viewport:null,storageState:resolve(evidence,'gm.json')});
  const table=await gm.newPage();await table.goto('/'+game.hash);
  await expect(table.locator('.table-canvas canvas')).toBeVisible();
  const scene=table.locator('.scene-tab').filter({hasText:'Arrival platform'});if(await scene.count())await scene.click();
  const catalogue=await gm.newPage();await catalogue.goto('/#campaigns');
  await expect(catalogue.getByRole('heading',{name:/Your campaigns|Ваши кампании/})).toBeVisible();
  await table.bringToFront();
  console.log('READY: the game master table and the campaign catalogue.');
  await once(browser,'disconnected');
}finally{await browser.close();}
