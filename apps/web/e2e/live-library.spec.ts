import {expect,test,type Page} from '@playwright/test';

async function post(page:Page,path:string,data:unknown){
  const response=await page.request.post(path,{data});
  expect(response.ok(),path).toBe(true);
  return response.json();
}
async function account(page:Page,name:string){
  const {user}=await post(page,'/api/auth/register',{displayName:name,email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID()});
  return user.id as string;
}

test('GM improvises a private clue, a manual sheet and an item on a rules-free table',async({browser,baseURL},info)=>{
  const contexts=await Promise.all(['host','player','observer'].map(()=>browser.newContext({baseURL:baseURL!,locale:'en-US',viewport:{width:1440,height:900}})));
  try{
    const [gm,player,observer]=await Promise.all(contexts.map(c=>c.newPage())) as [Page,Page,Page];
    await account(gm,'Case Keeper');const owner=await account(player,'Rowan');await account(observer,'West Observer');
    const title='A quiet harbor '+crypto.randomUUID().slice(0,5);
    const {campaign}=await post(gm,'/api/campaigns',{title,description:'A rules-free table for the live library'});
    const {scene}=await post(gm,'/api/scenes',{campaignId:campaign.id,title:'Quayside',gridSize:48});
    for(const peer of [player,observer]){
      const {invitation}=await post(gm,'/api/invitations',{campaignId:campaign.id});
      await post(peer,'/api/invitations/'+invitation+'/accept',{});
    }
    const {token}=await post(gm,'/api/tokens',{sceneId:scene.id,name:'Rowan’s boat',x:8,y:9});
    await post(gm,'/api/tokens/'+token.id+'/owner',{ownerUserId:owner});
    await post(gm,'/api/master-studio/materials',{id:crypto.randomUUID(),document:{kind:'NPC',title:'Harbor cartographer',gmNotes:'PRIVATE cartography'}});
    await gm.goto('/');await gm.getByRole('button',{name:title,exact:true}).click();
    await gm.getByRole('button',{name:/Open table/}).click();await expect(gm.locator('.live-status')).toHaveText('Live');
    await gm.getByRole('button',{name:'Live Library',exact:true}).click();
    const library=gm.locator('.live-library');
    await library.getByLabel('Find a source').fill('cartographer');
    await library.getByRole('button',{name:/Harbor cartographer/}).click();
    await library.getByRole('button',{name:'Place on map',exact:true}).click();
    await expect(library.getByRole('status')).toContainText('Placed on the map');
    const tokensPath='/api/scenes/'+scene.id+'/tokens';
    await expect.poll(async()=>JSON.stringify(await (await player.request.get(tokensPath)).json())).toContain('Harbor cartographer');
    expect(await (await player.request.get(tokensPath)).text()).not.toContain('PRIVATE cartography');
    await library.getByRole('button',{name:'Create here',exact:true}).click();
    await library.getByLabel('New session entry').selectOption('clue');
    await library.getByLabel('Clue title').fill('Letter under the oar');
    await library.getByLabel('Clue text').fill('Meet by the western pier.');
    await library.getByLabel('Private GM notes').fill('PRIVATE false meeting');
    await library.getByLabel('Handout audience').selectOption({label:'Rowan'});
    await library.getByRole('button',{name:'Save clue',exact:true}).click();
    await expect(library.getByRole('status')).toContainText('Clue saved');
    const path='/api/campaigns/'+campaign.id+'/adventure';
    const playerRead=async()=>(await player.request.get(path)).text();
    await expect.poll(playerRead).toContain('Meet by the western pier.');
    expect(await playerRead()).not.toContain('PRIVATE false meeting');
    expect(await (await observer.request.get(path)).text()).not.toContain('western pier');
    await library.getByRole('button',{name:'Session materials',exact:true}).click();
    await library.getByLabel('Player text').fill('Reception moved to the east pier.');
    await library.getByRole('button',{name:'Save session copy',exact:true}).click();
    await expect.poll(playerRead).toContain('east pier');
    await library.getByRole('button',{name:'Remove from session',exact:true}).click();
    await expect.poll(playerRead).not.toContain('east pier');
    await library.getByLabel('Archived materials').check();
    await library.getByRole('button',{name:'Restore privately',exact:true}).click();
    await expect(library.getByRole('status')).toContainText('Restored privately');
    expect(await playerRead()).not.toContain('east pier');
    await library.getByRole('button',{name:'Create here',exact:true}).click();
    await library.getByLabel('New session entry').selectOption('sheet');
    await library.getByLabel('Existing scene token').selectOption({label:'Rowan’s boat'});
    await library.getByRole('button',{name:'Attach manual sheet',exact:true}).click();
    await expect(library.getByRole('status')).toContainText('Manual sheet attached');
    const heroPath='/api/campaigns/'+campaign.id+'/characters';
    const visible=await player.request.get(heroPath);expect(visible.ok()).toBe(true);
    const hero=(await visible.json()).items[0];expect(hero.name).toBe('Rowan’s boat');
    await library.getByLabel('New session entry').selectOption('item');
    await library.getByLabel('Manual item name').fill('Twisted brass key');
    await library.getByLabel('Manual item description').fill('Opens the disused warehouse');
    await library.getByLabel('Item destination').selectOption(hero.id);
    await library.getByRole('button',{name:'Create and give',exact:true}).click();
    await expect(library.getByRole('status')).toContainText('Added to inventory');
    const bag=heroPath+'/'+hero.id+'/inventory';
    await expect.poll(async()=>(await player.request.get(bag)).text()).toContain('Twisted brass key');
    expect((await observer.request.get(bag)).ok()).toBe(false);
    expect(await (await gm.request.get('/api/item-studio/definitions')).text()).not.toContain('Twisted brass key');
    expect((await (await player.request.get(path+'/session-items')).status())).toBe(403);
    const denied=await player.request.post(path+'/place-live',{data:{sceneId:scene.id,requestId:crypto.randomUUID(),
      source:{kind:'MANUAL_ITEM',title:'Denied',description:'',quantity:1,target:{kind:'CHARACTER',characterId:hero.id}}}});
    expect(denied.status()).toBe(403);
    if(process.env.NRI_LIVE_SCREENSHOTS==='1')await gm.screenshot({path:info.outputPath('live-library.png')});
  }finally{await Promise.all(contexts.map(c=>c.close()));}
});
