import {test,expect,type Locator,type Page} from '@playwright/test';
import {writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {makeItemAdventure} from '../scripts/item-review-data.mjs';

test.use({actionTimeout:10000});

test('two travellers recover a light, equip it, signal, trade and visit the pier merchant',async({browser,baseURL},info)=>{
  test.setTimeout(180000);
  const localCapture=process.env.NRI_ITEM_EVIDENCE_DIR;
  const contexts=await Promise.all([0,1,2].map(()=>browser.newContext({baseURL:baseURL!,locale:'en-US',reducedMotion:'reduce',
    viewport:{width:1440,height:900},...(localCapture?{recordVideo:{dir:info.outputPath('video'),size:{width:1008,height:630}}}:{})})));
  try{
    const [gm,mira,finn]=await Promise.all(contexts.map(c=>c.newPage())) as [Page,Page,Page];
    const game=await makeItemAdventure([gm,mira,finn]);
    const pages=[gm,mira,finn],title='Harbour signal lamp';
    const button=(p:Page|Locator,name:string)=>p.getByRole('button',{name,exact:true});
    const stamp=async(p:Page,name:string)=>{if(localCapture)await p.screenshot({path:info.outputPath(name+'.png'),animations:'disabled'});};
    const screen=(p:Page)=>p.getByTestId('item-exchange');
    const open=async(p:Page)=>{await button(p,'Loot and trade').click();await expect(screen(p)).toBeVisible();};
    const close=async(p:Page)=>{await button(p.getByRole('dialog',{name:'Loot and trade'}),'Close').click();};
    async function board(p:Page){await p.goto('/');await p.getByRole('button',{name:game.title,exact:true}).click();await p.getByRole('button',{name:/Open table/}).click();await expect(p.locator('.live-status')).toHaveText('Live');await button(p,'Fit scene').click();}
    async function coord(p:Page,dx:number,dy=0){
      const b=(await p.locator('.table-canvas canvas').boundingBox())!,s=game.scene;
      const scale=Math.max(.1,Math.min(4,Math.min(b.width/s.width,b.height/s.height)*.9));
      return {x:b.x+(b.width-s.width*scale)/2+(Math.floor(s.width/s.gridSize/2)+dx)*s.gridSize*scale,
        y:b.y+(b.height-s.height*scale)/2+(Math.floor(s.height/s.gridSize/2)+dy)*s.gridSize*scale};
    }
    const hud=(p:Page)=>p.getByRole('region',{name:'Token actions'});
    const pack=(p:Page)=>p.getByRole('region',{name:'Character inventory'});
    async function bag(p:Page,dx:number){await button(p,'Fit scene').click();const pt=await coord(p,dx);await p.mouse.click(pt.x,pt.y,{button:'right'});await button(hud(p),'Inventory').click();await expect(pack(p)).toBeVisible();}
    async function chest(p:Page){
      await button(p,'Fit scene').click();
      const {x,y,width,height}=game.chest,scene=game.scene;
      const pt=await coord(p,(x+width/2)/scene.gridSize-Math.floor(scene.width/scene.gridSize/2),
        (y+height/2)/scene.gridSize-Math.floor(scene.height/scene.gridSize/2));
      await p.mouse.click(pt.x,pt.y,{button:'right'});await expect(screen(p)).toBeVisible();
    }
    const matching=(p:Page,area:string,name:string)=>screen(p).getByRole('group',{name:area,exact:true}).getByRole('checkbox',{name:new RegExp(name)});
    async function prepare(p:Page){const section=screen(p).locator('details').filter({hasText:'Prepare placement'});if(await section.getAttribute('open')===null)await section.locator('summary').click();}
    async function stock(name:string,n:number){const ui=screen(gm),sel=ui.getByRole('combobox',{name:/^Published item/});
      await sel.selectOption({label:name+' · r1'});await ui.getByLabel('Stock quantity').fill(String(n));await button(ui,'Add stock').click();
      await expect(ui.getByRole('checkbox',{name:new RegExp(name)}).first()).toBeVisible();}
    async function unlock(){const ui=screen(gm);await ui.getByLabel('Placement access').selectOption('PARTY');await button(ui,'Save access').click();await expect(ui.getByLabel('Placement access')).toHaveValue('PARTY');}
    const timings:{stage:string;ms:number}[]=[];let then=Date.now();const mark=(stage:string)=>{const now=Date.now();timings.push({stage,ms:now-then});then=now;};
    await gm.goto('/#item-studio');await gm.locator('.is-entries button').filter({hasText:'Signal lantern'}).click();await button(gm,'Duplicate').click();
    await gm.getByLabel('Item name',{exact:true}).fill(title);await button(gm,'Mechanics').click();await gm.getByLabel('Bonus',{exact:true}).fill('3');
    await button(gm,'Publish revision').click();await expect(gm.getByText('Published revision 1',{exact:true})).toBeVisible();
    await stamp(gm,'item-studio');mark('author and publish');
    await Promise.all(pages.map(board));
    await open(gm);await prepare(gm);await stock(title,1);await close(gm);
    for(const [p,from,to] of [[mira,-2,-1],[finn,2,1]] as const){
      const a=await coord(p,from),b=await coord(p,to);
      await p.mouse.move(a.x,a.y);await p.mouse.down();await p.mouse.move(b.x,b.y,{steps:6});await p.mouse.up();
    }
    await chest(mira);await expect(screen(mira).getByText(title,{exact:true})).toHaveCount(0);await close(mira);
    await open(gm);await prepare(gm);await unlock();await close(gm);
    await chest(mira);await chest(finn);
    await matching(mira,'Chest contents',title).check();await stamp(mira,'loot');await button(screen(mira),'Take selected').click();
    await expect(matching(mira,'Chest contents',title)).toHaveCount(0);await button(screen(finn),'Refresh').click();await expect(matching(finn,'Chest contents',title)).toHaveCount(0);
    await close(mira);await close(finn);mark('approach, reveal and claim');
    await bag(mira,-1);await pack(mira).locator('article button').filter({hasText:title}).click();await button(pack(mira),'Equip').click();
    await expect(button(pack(mira),'Unequip')).toBeVisible();await button(hud(mira),'Equipment').click();
    const equip=mira.getByRole('region',{name:'Character equipment'});await expect(equip.locator('.pack-stats').first()).toContainText('Resolve');
    await stamp(mira,'equipment');const before=await equip.locator('.pack-stats').first().innerText();
    await equip.locator('article button').filter({hasText:title}).click();await button(equip,'Send a signal').click();await expect(equip.getByText('3 / 4',{exact:true})).toBeVisible();
    await button(equip,'Unequip').click();await expect(equip.locator('article')).toHaveCount(0);
    await expect(equip.locator('.pack-stats').first()).not.toHaveText(before);await mira.keyboard.press('Escape');mark('equip, use and remove');
    await open(finn);await button(screen(finn),'Character trade').click();const optIn=screen(finn).getByLabel('Accept offers for this character');await optIn.click();await expect(optIn).toBeChecked();
    await open(mira);await button(screen(mira),'Character trade').click();await button(screen(mira),'Refresh').click();
    await screen(mira).getByRole('checkbox',{name:new RegExp(title)}).check();await screen(mira).getByLabel('Recipient').selectOption(game.characters[1]);
    await button(screen(mira),'Offer selected items').click();await button(screen(mira),'Confirm trade').click();
    await expect(screen(mira).getByText(/Open · r2/)).toBeVisible();
    await button(screen(finn),'Refresh').click();await expect(screen(finn).getByText(/Open · r2/)).toBeVisible();
    await button(screen(finn),'Confirm trade').click();await expect(screen(finn).getByText(/Completed · r/)).toBeVisible();await stamp(finn,'trade');
    await close(mira);await close(finn);mark('two-party trade');
    await open(gm);await screen(gm).getByLabel('Map placement').selectOption('MERCHANT');await screen(gm).getByLabel('Placement name').fill('Pier outfitter');
    await button(screen(gm),'Place on map').click();await screen(gm).getByLabel('Map object').selectOption({label:'Pier outfitter'});await prepare(gm);
    await stock('Keeper’s cordial',3);await unlock();await close(gm);
    await open(finn);await screen(finn).getByLabel('Map object').selectOption({label:'Pier outfitter'});
    const balance=screen(finn).locator('output').filter({hasText:'crowns'});const old=Number((await balance.innerText()).split('·')[1]);
    await matching(finn,'Shop stock','Keeper’s cordial').check();await button(screen(finn),'Buy selected').click();
    await expect(balance).toContainText('crowns · '+(old-3));await expect(screen(finn).getByRole('group',{name:'Shop stock'})).toContainText('×2');
    await close(finn);await finn.reload();await board(finn);await bag(finn,1);
    await expect(pack(finn)).toContainText(title);await expect(pack(finn)).toContainText('Keeper’s cordial');await stamp(finn,'inventory');
    await button(hud(finn),'Open character sheet').click();
    const sheet=finn.getByRole('dialog',{name:'Character Studio'});
    await button(sheet,'Profile').click();
    await sheet.getByLabel('Biography',{exact:true}).fill('Ferryman and keeper of the quay log.');
    await sheet.getByLabel('Sheet columns').selectOption('2');
    await button(sheet,'Save profile').click();
    await expect(sheet.getByText('Profile saved',{exact:true})).toBeVisible();
    await button(sheet,'Sheet').click();
    await expect(sheet.locator('.character-studio-sheet')).toHaveAttribute('data-columns','2');
    await stamp(finn,'character-sheet');mark('shop, profile and reconnect');
    console.log('Item journey stages (automation):',JSON.stringify(timings));
    if(localCapture){
      await mkdir(localCapture,{recursive:true});
      for(const [i,c] of contexts.entries())await c.storageState({path:join(localCapture,'actor-'+i+'.json')});
      await writeFile(join(localCapture,'session.json'),JSON.stringify({...game,purchased:'Keeper’s cordial',traded:title,timings}));
    }
  }finally{await Promise.all(contexts.map(c=>c.close()));}
});
