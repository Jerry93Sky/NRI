import {test,expect,type Page} from '@playwright/test';
import {blankAdventure,createAdventureNode,type AdventureDocument} from '@nri/contracts/adventures';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

function graph(count:number){
  const doc=blankAdventure('Atlas of the river kingdoms');
  const locations=['Sable Quay','Floodgate','Lantern House','The ferry','Old Mint','Copper Ford','North Tower','Moss Hall','The observatory','Salt Archive'];
  const chapters=['The western bank','The willow road','The drowned orchard','The marble halls','The copper ascent'];
  const cols=Math.ceil(Math.sqrt(count));
  for(let i=0;i<count;i++){
    const n=createAdventureNode(locations[i%locations.length]+' · '+(Math.floor(i/locations.length)+1),i,(['LOCATION','QUEST','DIALOGUE','ENCOUNTER','CLUE','EVENT','MAP','CHOICE','SCENE','ENDING'] as const)[i%10]);
    n.chapter=chapters[Math.min(4,Math.floor(i/(cols*Math.ceil(count/cols/5))))]!;
    n.x=48+(i%cols)*248;n.y=60+Math.floor(i/cols)*144;doc.nodes.push(n);
  }
  doc.startNodeId=doc.nodes[0]!.id;
  function link(a:number,b:number){doc.edges.push({id:crypto.randomUUID(),from:doc.nodes[a]!.id,to:doc.nodes[b]!.id,title:locations[b%10]!,description:'',gmNotes:'',condition:''});}
  for(let i=0;i<count;i++){if(i+1<count)link(i,i+1);if(i+cols<count&&i%2===0)link(i,i+cols);}
  return doc;
}

type FrameStats={frames:number;p50:number;p95:number;max:number};
async function measure(page:Page,action:()=>Promise<void>):Promise<FrameStats>{
  await page.evaluate(()=>{const w=window as Window&{stopGraphFrames?:()=>number[]};let prev=0,frame=0;const values:number[]=[];
    const sample=(now:number)=>{if(prev)values.push(now-prev);prev=now;frame=requestAnimationFrame(sample);};frame=requestAnimationFrame(sample);
    w.stopGraphFrames=()=>{cancelAnimationFrame(frame);return values;};});
  await action();
  const values=await page.evaluate(()=>(window as Window&{stopGraphFrames:()=>number[]}).stopGraphFrames());
  expect(values.length).toBeGreaterThan(5);values.sort((a,b)=>a-b);
  const pct=(factor:number)=>Math.round(values[Math.min(values.length-1,Math.floor(values.length*factor))]!*10)/10;
  return {frames:values.length,p50:pct(.5),p95:pct(.95),max:pct(1)};
}
test('graph supports 250 saved nodes and profiles pan, drag and cursor-relative zoom at four sizes',async({page,browser},info)=>{
  test.setTimeout(180_000);await page.setViewportSize({width:1366,height:768});
  const auth=await page.request.post('/api/auth/register',{data:{email:crypto.randomUUID()+'@example.test',password:crypto.randomUUID(),displayName:'Graph reviewer'}});expect(auth.status()).toBe(201);
  const dir=process.env.NRI_ADVENTURE_MATURITY_DIR??info.outputDir;await mkdir(dir,{recursive:true});
  const measurements=[];
  for(const count of [10,50,100,250]){
    const id=crypto.randomUUID(),doc=graph(count),url='/api/adventures/'+id;
    const created=await page.request.post('/api/adventures',{data:{id,document:doc}});expect(created.ok()).toBe(true);
    await page.goto('/#adventures/'+id);await expect(page.locator('.adv-node')).toHaveCount(count);
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await button('Fit graph').click();
    if(count===250)await page.screenshot({path:join(dir,'large-graph-overview.png')});
    const zoomLabel=page.locator('.adv-camera output');
    while(parseInt((await zoomLabel.textContent())!)<82)await button('Zoom in').click();
    await button('Center selection').click();
    const host=page.locator('.adv-surface'),bounds=(await host.boundingBox())!,cx=bounds.x+bounds.width/2,cy=bounds.y+bounds.height/2;
    const pan=await measure(page,async()=>{await page.mouse.move(cx,cy);await page.mouse.down({button:'middle'});
      await page.mouse.move(cx+150,cy+55,{steps:32});await page.mouse.move(cx,cy,{steps:32});await page.mouse.up({button:'middle'});});
    const first=page.locator('.adv-node').first(),node=(await first.boundingBox())!;
    const move=await measure(page,async()=>{await page.mouse.move(node.x+node.width/2,node.y+node.height/2);await page.mouse.down();
      await page.mouse.move(node.x+node.width/2+82,node.y+node.height/2+35,{steps:42});await page.mouse.up();});
    const zoom=await measure(page,async()=>{await page.mouse.move(cx+32,cy-24);for(let i=0;i<28;i++)await page.mouse.wheel(0,i<14?-16:16);});
    measurements.push({nodes:count,edges:doc.edges.length,pan,move,zoom});
    await button('Save').click();await expect(page.locator('.adv-top [role=status]')).toHaveText(/^Saved · r/);
    const result:AdventureDocument=(await (await page.request.get(url)).json()).project.document;
    expect(result.nodes[0]!.x).toBeGreaterThan(doc.nodes[0]!.x);expect(result.nodes).toHaveLength(count);
    if(count===250){await page.setViewportSize({width:1920,height:1080});await button('Center selection').click();await page.screenshot({path:join(dir,'large-graph-detail.png')});
      const extra=createAdventureNode('Overflow',250);expect((await page.request.put(url,{data:{expectedRevision:2,document:{...result,nodes:[...result.nodes,extra]}}})).status()).toBe(400);}
  }
  await writeFile(join(dir,'graph-profile.json'),JSON.stringify({browser:browser.version(),viewport:'1366×768',metric:'requestAnimationFrame intervals, ms',measurements},null,2)+'\n');
});
