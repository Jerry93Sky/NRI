import {signIn,labOrigin as base} from './ford-lab-session.mjs';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const web=createRequire(new URL('../apps/web/package.json',import.meta.url));
const {chromium,expect}=web('@playwright/test');
assert.equal(base,'http://127.0.0.1:35613');
const home='.data/spatial-lab/';
const {creds,campaignId}=JSON.parse(readFileSync(home+'demo.json'));
const scene=JSON.parse(readFileSync(home+'village-'+campaignId+'.json')).id;
const browser=await chromium.launch({args:['--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding',
  ...(process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[])]});
const errors=[];
const page=async()=>{
  const p=await browser.newPage({locale:'en-US',viewport:{width:1600,height:940}});
  p.on('pageerror',e=>errors.push(e.name));
  p.on('response',r=>{if(r.status()>=500)errors.push(r.status())});
  return p;
};
async function enter(p){
  await p.goto(base+'/#campaigns/'+campaignId+'/table');
  await p.getByTestId('spatial-profile').selectOption('low');
  await expect(p.locator('.live-status')).toHaveText('Live',{timeout:45000});
  await p.locator('[data-inn-model=dusk]').waitFor({timeout:60000});
  await p.locator('.ws-open').click();
  return p;
}
async function post(p,path,data){
  const res=await p.request.post(base+'/api/'+path,{data,headers:{Origin:base,'Idempotency-Key':randomUUID()}});
  assert.ok(res.ok(),path.split('/')[0]+' '+res.status());
  return res.status()===204?{}:res.json();
}
const street=process.argv.includes('--street');
let original;
async function layout(p,objects){
  const url=base+'/api/scenes/'+scene+'/spatial';
  const doc=(await (await p.request.get(url)).json()).studio;
  original??=doc.props;
  const r=await p.request.put(url,{headers:{Origin:base},data:{...doc,props:[...original,...objects]}});
  assert.equal(r.status(),200);
}
let gm;
try{
  const pages=await Promise.all(creds.map(async c=>{const p=await page();await signIn(p,base,c);return enter(p)}));
  gm=pages[0];
  const loaded=(p,stalls,parts)=>Promise.all([
    expect(p.locator('[data-inn-model=dusk]')).toHaveAttribute('data-loaded-stalls',String(stalls),{timeout:55000}),
    expect(p.locator('[data-inn-model=dusk]')).toHaveAttribute('data-kit-parts',String(parts),{timeout:55000})
  ]);
  if(street){
    const place=(x,y)=>({id:randomUUID(),group:randomUUID(),scale:1,angle:0,material:0,x:32*x,y:32*y});
    const recipe=JSON.parse(readFileSync('docs/design/alder-houses/recipes.json')).Cottage;
    await layout(gm,[{...place(26,39),kind:'house',house:{title:'Коттедж',parts:recipe,view:'full'}},
      {...place(22,37),kind:'crates',asset:'Smith'}]);
    await Promise.all(pages.map(p=>loaded(p,1,39)));
    console.log('street: house + smith loaded by three clients');
  }
  const measure=async()=>{
    await gm.waitForTimeout(4500);
    const results=await Promise.all(pages.map(async p=>p.evaluate(async()=>{
      const canvas=document.querySelector('[data-inn-model=dusk]');
      const samples=[];let last=performance.now();
      const observer=new MutationObserver(()=>{const t=performance.now();samples.push(t-last);last=t});
      observer.observe(canvas,{attributes:true,attributeFilter:['data-ford-figures']});
      await new Promise(resolve=>setTimeout(resolve,10000));
      observer.disconnect();samples.shift();samples.sort((a,b)=>a-b);
      return [samples.length,Math.round(samples[Math.ceil(samples.length*.95)-1]*10)/10,Math.round(samples.at(-1))];
    })));
    console.log('GM +',pages.length-1,'players, 10s [frames,p95,max] ms',results);
    for(const result of results)assert.ok(result[0]>20);
  };
  await measure();
  for(const displayName of ['Dara','Oleg']){
    const p=await page();
    await post(p,'auth/register',{displayName,email:randomUUID()+'@example.test',password:randomUUID()});
    const {invitation}=await post(gm,'invitations',{campaignId});
    await post(p,'invitations/'+invitation+'/accept');
    const name=displayName+randomUUID().slice(0,5);
    await post(p,'campaigns/'+campaignId+'/scenes/'+scene+'/heroes',{action:'create',name,notes:'',
      look:{gender:pages.length%2,race:5,skin:3,eyes:1,face:2,cut:2,hair:1,cloth:3,outfit:2,circlet:0,stature:5}});
    await expect.poll(async()=> (await (await gm.request.get(base+'/api/scenes/'+scene+'/tokens')).json()).some(t=>t.name===name)).toBe(true);
    pages.push(await enter(p));
    if(street)await loaded(p,1,39);
  }
  await measure();
  assert.deepEqual(errors,[]);
}finally{
  try{if(original&&gm)await layout(gm,[])}
  finally{await browser.close()}
}
