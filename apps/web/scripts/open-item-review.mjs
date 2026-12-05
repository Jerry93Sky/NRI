import {once} from 'node:events';
import {chromium,expect} from '@playwright/test';
import {makeItemAdventure} from './item-review-data.mjs';

const origin=new URL(process.env.NRI_ITEM_REVIEW_ORIGIN??'http://127.0.0.1:4180');
if(origin.hostname!=='127.0.0.1'||process.env.NRI_ITEM_REVIEW_ISOLATED!=='1')throw Error('Use an isolated local review instance.');
const browser=await chromium.launch({headless:false,args:['--start-maximized']});
try {
  const gm=await browser.newContext({baseURL:origin.origin,locale:'ru-RU',reducedMotion:'reduce',viewport:null});
  const seats=await Promise.all([0,1].map(()=>browser.newContext({baseURL:origin.origin,locale:'ru-RU',reducedMotion:'reduce',viewport:null})));
  const pages=await Promise.all([gm,...seats].map(c=>c.newPage()));
  const trial=await makeItemAdventure(pages,true);
  const {campaignId,characters,scene,ids}=trial;
  const cp='/api/campaigns/'+campaignId;
  async function send(path,data){
    const r=await gm.request.post(path,{data,headers:{'idempotency-key':crypto.randomUUID()}});
    if(!r.ok())throw Error(path+' returned '+r.status()+': '+(await r.json()).error);
  }
  await send(cp+'/characters/'+characters[0]+'/inventory',{kind:'grant',definitionId:ids[0],revision:1,quantity:1});
  await send(cp+'/characters/'+characters[0]+'/inventory',{kind:'grant',definitionId:ids[3],revision:1,quantity:1});
  const [chest]=(await (await gm.request.get(cp+'/item-exchange?sceneId='+scene.id)).json()).sites;
  await send(cp+'/item-exchange',{type:'access',siteId:chest.id,version:chest.version,access:'PARTY',characterIds:[],reach:4});
  await send(cp+'/item-exchange',{type:'place',sceneId:scene.id,name:'Лавка на причале',kind:'MERCHANT'});
  const shop=(await (await gm.request.get(cp+'/item-exchange?sceneId='+scene.id)).json()).sites.find(s=>s.kind==='MERCHANT');
  await send(cp+'/item-exchange',{type:'stock',siteId:shop.id,definitionId:ids[1],revision:1,quantity:5});
  const latestShop=(await (await gm.request.get(cp+'/item-exchange?sceneId='+scene.id)).json()).sites.find(s=>s.id===shop.id);
  await send(cp+'/item-exchange',{type:'access',siteId:shop.id,version:latestShop.version,access:'PARTY',characterIds:[],reach:4});
  async function board(page){
    await page.goto('/');
    await page.getByRole('button',{name:trial.title,exact:true}).click();
    await page.getByRole('button',{name:/Открыть стол|Open table/}).click();
    await expect(page.locator('.table-canvas canvas')).toBeVisible();
    await expect(page.locator('.live-status')).toBeVisible();
  }
  const [author,first,second]=pages;
  await author.goto('/#item-studio');await expect(author.getByRole('heading',{name:'Мастерская предметов',exact:true})).toBeVisible();
  await author.locator('.is-entries button').filter({hasText:'Сигнальный фонарь'}).click();
  const host=await gm.newPage();await board(host);
  await host.getByRole('button',{name:'Добыча и обмен',exact:true}).click();
  await expect(host.getByTestId('item-exchange').getByLabel('Объект карты')).toBeVisible();
  await host.getByTestId('item-exchange').getByLabel('Объект карты').selectOption({label:'Лавка на причале'});
  for(const [i,page] of [first,second].entries()){
    await board(page);
    if(i===1){
      await page.getByRole('button',{name:'Добыча и обмен',exact:true}).click();
      await page.getByTestId('item-exchange').getByRole('button',{name:'Обмен персонажей',exact:true}).click();
    }else{
      await page.getByRole('button',{name:'Добыча и обмен',exact:true}).click();
      await page.getByTestId('item-exchange').getByRole('combobox',{name:'Объект карты'}).selectOption({label:'Ларь смотрителя'});
      await expect(page.getByTestId('item-exchange').getByRole('group',{name:'Содержимое сундука'})).toBeVisible();
    }
  }
  for(const name of ['Лист','Инвентарь','Экипировка']){
    const sheet=await seats[0].newPage();await board(sheet);
    await sheet.getByRole('button',{name:/Студия персонажей|Character Studio/}).first().click();
    const modal=sheet.getByRole('dialog');
    await modal.getByRole('button',{name:/Мира/}).first().click();
    if(name!=='Лист')await modal.getByRole('button',{name,exact:true}).click();
    await expect(modal.getByRole('button',{name,exact:true})).toHaveAttribute('aria-pressed','true');
  }
  await author.bringToFront();
  console.log('READY: Item Studio, sheet, inventory, equipment, chest, shop and trade in seven browser tabs.');
  await once(browser,'disconnected');
}finally{await browser.close();}
