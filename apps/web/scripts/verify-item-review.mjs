import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {request} from '@playwright/test';

const origin=new URL(process.env.NRI_ITEM_REVIEW_ORIGIN??'http://127.0.0.1:4180');
assert.equal(origin.hostname,'127.0.0.1');
assert.equal(process.env.NRI_ITEM_REVIEW_ISOLATED,'1');
assert.ok(process.argv[2],'Pass the local evidence directory');
const evidence=resolve(process.argv[2]);
const demo=JSON.parse(await readFile(resolve(evidence,'session.json'),'utf8'));
const context=await request.newContext({baseURL:origin.origin,storageState:resolve(evidence,'actor-2.json')});
try{
  const path='/api/campaigns/'+demo.campaignId+'/characters/'+demo.characters[1];
  async function get(url){const response=await context.get(url);assert.equal(response.status(),200,url);return response.json();}
  const view=await get(path+'/inventory');
  assert.ok(view.items.find(i=>i.spec.title===demo.traded));
  assert.ok(view.items.find(i=>i.spec.title===demo.purchased));
  const other=await context.get('/api/campaigns/'+demo.campaignId+'/characters/'+demo.characters[0]+'/inventory');
  assert.ok([403,404].includes(other.status()),'Private inventory was not denied');
  const profile=await get(path+'/profile');
  assert.equal(profile.columns,2);
  assert.equal(profile.biography,'Ferryman and keeper of the quay log.');
  const exchange=await get('/api/campaigns/'+demo.campaignId+'/item-exchange?characterId='+demo.characters[1]+'&sceneId='+demo.scene.id);
  assert.ok(exchange.trades.find(t=>t.state==='COMPLETED'));
  assert.ok(exchange.sites.some(s=>s.kind==='MERCHANT'&&s.contents.some(i=>i.name===demo.purchased&&i.quantity===2)));
  assert.equal(exchange.wallet.crowns,22);
  console.log('Restored inventory, sheet profile, privacy, completed trade, merchant stock and currency verified.');
}finally{await context.dispose();}
