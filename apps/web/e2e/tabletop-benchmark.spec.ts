import {test,expect,type Locator} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import type {PublicToken} from '@nri/contracts';
import {revealTableControls} from './helpers/tabletop';

test.use({viewport:{width:1440,height:900},actionTimeout:8000});
test('measure common GM table operations on a prepared campaign',async({page,browser},info)=>{
  const campaignTitle='Table benchmark '+crypto.randomUUID().slice(0,6);
  async function register(p:typeof page,name:string){const r=await p.request.post('/api/auth/register',{data:{email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID(),displayName:name}});expect(r.ok()).toBe(true);return (await r.json()).user.id;}
  await register(page,'Benchmark guide');
  const {campaign}=await (await page.request.post('/api/campaigns',{data:{title:campaignTitle}})).json();
  const scene=(await (await page.request.post('/api/scenes',{data:{campaignId:campaign.id,title:'Stone bridge'}})).json()).scene;
  const other=await browser.newContext({baseURL:info.project.use.baseURL!});
  const guest=await other.newPage();const user=await register(guest,'Runner');
  const invite=(await (await page.request.post('/api/invitations',{data:{campaignId:campaign.id}})).json()).invitation;
  expect((await guest.request.post('/api/invitations/'+invite+'/accept')).ok()).toBe(true);
  await other.close();
  const b=(name:string)=>page.getByRole('button',{name,exact:true});
  const results:{operation:string;actions:number;screens:number;ms:number}[]=[];
  async function measure(operation:string,actions:number|(()=>number),screens:number,fn:()=>Promise<void>){
    const start=Date.now();await fn();results.push({operation,actions:typeof actions==='number'?actions:actions(),screens,ms:Date.now()-start});
    await writeFile(info.outputPath('operations.json'),JSON.stringify(results,null,2));
  }
  async function openParent(l:Locator){
    const details=l.locator('xpath=ancestor::details[1]');
    if(await details.count()&&await details.getAttribute('open')===null)await details.locator('summary').first().click();
  }
  await page.goto('/');await page.getByRole('button',{name:new RegExp(campaignTitle)}).click();
  const table=page.getByRole('button',{name:/Open table/});
  await measure('resume',1,1,async()=>{await table.click();await expect(page.locator('.live-status')).toHaveText('Live');});
  await measure('create-scene',3,0,async()=>{await page.getByRole('button',{name:/^＋ Add scene/}).click();await page.getByLabel('Scene name').fill('Reed bank');await b('Create').click();await expect(page.locator('.scene-tab-wrap.selected')).toContainText('Reed bank');});
  await measure('switch-scene',1,0,async()=>{await page.locator('.scene-tab').filter({hasText:'Stone bridge'}).click();await expect(page.locator('.scene-tab-wrap.selected')).toContainText('Stone bridge');});
  const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=128;c.height=64;const ctx=c.getContext('2d')!;ctx.fillStyle='#809a80';ctx.fillRect(0,0,128,64);return c.toDataURL('image/png').split(',')[1]!;});
  const uploaded=page.waitForResponse(response=>response.request().method()==='PUT'&&response.url().endsWith('/background')&&response.ok());
  await measure('map-upload',3,0,async()=>{const chooser=page.waitForEvent('filechooser');await revealTableControls(page,'preparation-tools');await b('Upload map').click();await (await chooser).setFiles({name:'bridge.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});await expect(page.getByRole('status').filter({hasText:'Map uploaded'})).toBeVisible();});
  const {scene:frame}=await (await uploaded).json() as {scene:{width:number;height:number}};
  let gridActions=4;
  await measure('grid',()=>gridActions,0,async()=>{await revealTableControls(page,'scene-commands');await b('Grid & size').click();await page.locator('input[name=gridSize]').fill('50');const opacity=page.locator('input[name=gridOpacity]');if(await opacity.evaluate(el=>(el as HTMLInputElement).validity.stepMismatch)){await opacity.fill('0.4');gridActions++;}
    const units=page.locator('input[name=unitsPerCell]');if(await units.evaluate(el=>(el as HTMLInputElement).validity.stepMismatch)){await units.fill('5.01');gridActions++;}
    await page.locator('.settings-dialog button.primary').click();await expect(page.locator('.settings-dialog')).toHaveCount(0);});
  const tokenUrl='/api/scenes/'+scene.id+'/tokens';
  const tokens=async():Promise<PublicToken[]>=>await (await page.request.get(tokenUrl)).json();
  await measure('place-token',1,0,async()=>{await b('Add token').click();await expect.poll(async()=>(await tokens()).length).toBe(1);});
  const token=(await tokens())[0]!;
  const owner=page.getByLabel('Owner '+token.name,{exact:true});
  const details=page.locator('.token-property-card').filter({hasText:token.name}).first();
  await measure('assign-owner',2,0,async()=>{await details.locator('summary').first().click();await owner.selectOption(user);await expect.poll(async()=>(await tokens())[0]!.ownerUserId).toBe(user);});
  const current=(await tokens())[0]!;
  expect((await page.request.patch('/api/tokens/'+token.id,{data:{expectedVersion:current.version,resources:[{label:'Resolve',current:2,maximum:4,visible:true},{label:'Focus',current:1,maximum:2,visible:false}]}})).ok()).toBe(true);
  const track=page.locator('.owned-token-resources').filter({hasText:token.name});
  await measure('resource',1,0,async()=>{await track.getByRole('button',{name:'−',exact:true}).first().click();await expect.poll(async()=>(await tokens())[0]?.resources[0]?.current).toBe(1);});
  await buttonFit();
  async function buttonFit(){await b('Fit scene').click();await expect(page.locator('.table-canvas canvas')).toBeVisible();}
  const bounds=(await page.locator('.table-canvas canvas').boundingBox())!;
  const scale=Math.max(.1,Math.min(4,Math.min(bounds.width/frame.width,bounds.height/frame.height)*.9));
  const xy=(x:number,y:number)=>({x:bounds.x+(bounds.width-frame.width*scale)/2+x*50*scale,y:bounds.y+(bounds.height-frame.height*scale)/2+y*50*scale});
  const at=xy(token.x,token.y),next=xy(token.x+1,token.y);
  await measure('move',1,0,async()=>{await page.mouse.move(at.x,at.y);await page.mouse.down();await page.mouse.move(next.x,next.y,{steps:5});await page.mouse.up();await expect.poll(async()=>(await tokens())[0]!.x).toBe(token.x+1);});
  await measure('measure',3,0,async()=>{await b('Measure').click();await page.mouse.click(next.x+40,next.y+50);await page.mouse.click(next.x+100,next.y+50);await expect(b('Clear ruler')).toHaveAttribute('aria-pressed','true');});
  await b('Clear ruler').click();
  const second=await page.request.post('/api/tokens',{data:{sceneId:scene.id,name:'Companion',x:token.x+2,y:token.y}});
  expect(second.ok()).toBe(true);await expect(page.getByRole('checkbox',{name:/Select Companion/})).toHaveCount(1);
  await measure('select-group',2,0,async()=>{await b('Select area').click();const a=xy(token.x+.35,token.y-.8),z=xy(token.x+2.7,token.y+.8);
    await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(z.x,z.y,{steps:8});await page.mouse.up();
    await expect(page.getByRole('checkbox',{name:/Select Companion/})).toBeChecked();});
  const start=b('Start initiative');await openParent(start);
  await measure('initiative',1,0,async()=>{await start.click();await expect(page.getByRole('button',{name:/Next turn/})).toBeVisible();});
});
