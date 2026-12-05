import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
import {sql} from 'drizzle-orm';
import {defaultRuleValues} from '@nri/contracts/rules';

const url=new URL(process.env.DATABASE_URL);
assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));
assert.equal(url.pathname,'/nri_item_exchange_test');
assert.equal(process.env.NODE_ENV,'test');
const {db}=await import('../dist/db/index.js');
await migrate(db,{migrationsFolder:'./drizzle'});
const {createApp}=await import('../dist/app.js');
const {officialVersions}=await import('../dist/modules/rulesets/packages.js');
const app=await createApp();
async function request(who,path,method='GET',data,key=randomUUID()){
  const res=await app.inject({method,url:'/api'+path,headers:{...(who?{cookie:who.cookie}:{}),'idempotency-key':key},...(data===undefined?{}:{payload:data})});
  return {status:res.statusCode,data:res.body?res.json():null,cookies:res.cookies};
}
async function ok(who,path,method='GET',data,key){
  const res=await request(who,path,method,data,key);
  assert.ok(res.status<300,method+' '+path+' '+res.status+' '+JSON.stringify(res.data));return res.data;
}
async function account(displayName){
  const r=await request(null,'/auth/register','POST',{displayName,email:randomUUID()+'@example.test',password:randomUUID()});
  assert.equal(r.status,201);const cookie=r.cookies.find(c=>c.name==='nri_session');
  assert.ok(cookie);return {id:r.data.user.id,cookie:cookie.name+'='+cookie.value};
}
try{
  const gm=await account('Storekeeper'),west=await account('West scout'),east=await account('East scout');
  const {campaign}=await ok(gm,'/campaigns','POST',{title:'Item exchange rehearsal'});
  const campaignPath='/campaigns/'+campaign.id;
  const {invitation}=await ok(gm,'/invitations','POST',{campaignId:campaign.id});
  for(const p of [west,east])await ok(p,'/invitations/'+invitation+'/accept','POST');
  const rules=officialVersions.find(v=>v.pin.packageId==='everdoor.ember-guild-expedition');
  assert.ok(rules);
  await ok(gm,campaignPath+'/rules-lock','PUT',{pin:rules.pin,expectedRevision:null});
  const {scene}=await ok(gm,'/scenes','POST',{campaignId:campaign.id,title:'Causeway',gridSize:48});
  const form=rules.definition.forms[0],currency=rules.definition.itemPolicy.currencies[0];
  const contacts=[];
  for(const [p,name] of [[west,'West porter'],[east,'East porter']]){
    const values=defaultRuleValues(form);
    const {template}=await ok(p,'/character-templates','POST',{name,pin:rules.pin,formId:form.id,values});
    const {admission}=await ok(p,campaignPath+'/character-admissions','POST',{templateId:template.id,expectedTemplateRevision:1});
    const approval=await ok(gm,campaignPath+'/character-admissions/'+admission.id+'/decision','POST',{decision:'APPROVE',expectedRevision:1});
    const characterId=approval.admission.characterId;
    const {token}=await ok(gm,'/tokens','POST',{sceneId:scene.id,name,x:12,y:12});
    const owned=await ok(gm,'/tokens/'+token.id+'/owner','POST',{ownerUserId:p.id});
    await ok(gm,campaignPath+'/tokens/'+token.id+'/character','PATCH',{expectedTokenVersion:owned.token.version,characterId});
    contacts.push(characterId);
  }
  const [a,b]=contacts,base=campaignPath+'/item-exchange';
  const cmd=(p,v,key)=>ok(p,base,'POST',v,key);
  const read=(p,characterId)=>ok(p,base+'?sceneId='+scene.id+'&characterId='+characterId);
  const {ids}=await ok(gm,'/item-studio/examples/ember','POST',{language:'en'});
  const material=(await ok(gm,'/item-studio/definitions')).items.find(d=>ids.includes(d.id)&&d.document.stackable&&d.document.price?.amount>0);
  assert.ok(material);
  const layers=await ok(gm,'/scenes/'+scene.id+'/layers');
  const layer=layers.find(l=>l.kind==='OBJECTS');
  async function site(kind,name){
    const {object}=await ok(gm,'/scenes/'+scene.id+'/objects','POST',{layerId:layer.id,kind:'RECTANGLE',x:576,y:576,width:48,height:48});
    await cmd(gm,{type:'place',sceneId:scene.id,name,kind,objectId:object.id});
    return (await read(gm,a)).sites.find(s=>s.objectId===object.id);
  }
  const chest=await site('CHEST','Sealed parcel');
  const stock=siteId=>cmd(gm,{type:'stock',siteId,definitionId:material.id,revision:1,quantity:4});
  await stock(chest.id);
  let ch=(await read(gm,a)).sites.find(s=>s.id===chest.id);
  const item=ch.contents[0];
  const line=(i,quantity=1)=>({itemId:i.id,version:i.version,quantity});
  assert.equal((await read(west,a)).sites.find(s=>s.id===chest.id)?.contents.length,0);
  const take=(id,q=1)=>({type:'take',siteId:chest.id,characterId:id,lines:[line(item,q)]});
  assert.equal((await request(west,base,'POST',take(a))).status,404);
  assert.equal((await request(west,base+'?characterId='+b)).status,404);
  await cmd(gm,{type:'access',siteId:ch.id,version:ch.version,access:'GRANTED',characterIds:[a],reach:2});
  assert.equal((await read(east,b)).sites.find(s=>s.id===ch.id)?.contents.length,0);
  ch=(await read(gm,a)).sites.find(s=>s.id===ch.id);
  assert.equal((await read(west,a)).sites.find(s=>s.id===ch.id).contents[0].quantity,4);
  await cmd(gm,{type:'access',siteId:ch.id,version:ch.version,access:'CLOSED',characterIds:[],reach:2});
  assert.equal((await request(west,base,'POST',take(a))).status,404);
  assert.equal((await read(west,a)).sites.find(s=>s.id===ch.id).contents.length,0);
  ch=(await read(gm,a)).sites.find(s=>s.id===ch.id);
  await cmd(gm,{type:'access',siteId:ch.id,version:ch.version,access:'PARTY',characterIds:[],reach:2});
  const claims=await Promise.all([[west,a],[east,b]].map(([p,id])=>request(p,base,'POST',take(id,4))));
  assert.deepEqual(claims.map(r=>r.status).sort(),[200,409]);
  const [winner,win,other,lose]=claims[0].status===200?[west,a,east,b]:[east,b,west,a];
  assert.equal((await read(winner,win)).bag[0].quantity,4);
  console.log('PASS closed chest, per-character grant and concurrent claim');
  await cmd(other,{type:'contact',characterId:lose,listed:true});
  await cmd(winner,{type:'offer',characterId:win,recipientId:lose,lines:[line((await read(winner,win)).bag[0],2)]});
  let deal=(await read(winner,win)).trades[0];
  await cmd(winner,{type:'confirm',tradeId:deal.id,characterId:win,version:deal.version});
  deal=(await read(other,lose)).trades[0];
  assert.equal(deal.acceptedA,true);
  await cmd(other,{type:'edit',tradeId:deal.id,characterId:lose,version:deal.version,lines:[]});
  deal=(await read(winner,win)).trades[0];
  assert.equal(deal.acceptedA,false);
  await cmd(winner,{type:'confirm',tradeId:deal.id,characterId:win,version:deal.version});
  deal=(await read(other,lose)).trades[0];
  const key=randomUUID(),confirm={type:'confirm',tradeId:deal.id,characterId:lose,version:deal.version};
  await cmd(other,confirm,key);await cmd(other,confirm,key);
  assert.equal((await read(other,lose)).trades[0].state,'COMPLETED');
  assert.equal((await read(winner,win)).bag[0].quantity,2);
  assert.equal((await read(other,lose)).bag[0].quantity,2);
  console.log('PASS partial trade, counteroffer, two approvals and receipt replay');
  const owned=(await read(other,lose)).bag[0];
  await cmd(other,{type:'drop',characterId:lose,sceneId:scene.id,lines:[line(owned)]});
  const dropped=(await read(winner,win)).sites.find(s=>s.name==='◇');
  assert.equal(dropped.contents[0].quantity,1);
  await cmd(winner,{type:'take',siteId:dropped.id,characterId:win,lines:[line(dropped.contents[0])]});
  const merchant=await site('MERCHANT','Port outfitter');
  await stock(merchant.id);
  await cmd(gm,{type:'access',siteId:merchant.id,version:merchant.version,access:'PARTY',characterIds:[],reach:2});
  const before=await read(winner,win);
  const sample=before.sites.find(s=>s.id===merchant.id).contents[0],cost=sample.price.amount;
  const buy={type:'purchase',siteId:merchant.id,characterId:win,line:line(sample)};
  assert.equal((await request(winner,base,'POST',{...buy,price:0})).status,400);
  const buyerKey=randomUUID();await cmd(winner,buy,buyerKey);await cmd(winner,buy,buyerKey);
  const paid=await read(winner,win);
  assert.equal(paid.wallet[currency],before.wallet[currency]-cost);
  assert.equal(paid.sites.find(s=>s.id===merchant.id).contents[0].quantity,3);
  assert.equal((await request(winner,base,'POST',buy)).status,409);
  const sellItem=paid.bag.find(i=>i.price?.currency===currency);
  await cmd(winner,{type:'sell',siteId:merchant.id,characterId:win,line:line(sellItem)});
  const sold=await read(winner,win);
  assert.equal(sold.wallet[currency],before.wallet[currency]);
  assert.equal(sold.sites.find(s=>s.id===merchant.id).contents.reduce((sum,i)=>sum+i.quantity,0),4);
  const held=(await read(winner,win)).bag[0],version=held.version;
  const bad={type:'deposit',characterId:win,siteId:chest.id,lines:[line(held),{itemId:randomUUID(),version:1,quantity:1}]};
  assert.equal((await request(winner,base,'POST',bad)).status,409);
  assert.equal((await read(winner,win)).bag.find(i=>i.id===held.id).version,version);
  console.log('PASS drop and pick-up, limited stock, authoritative currency, replay and batch rollback');
  await stock(chest.id);
  const chestStack=(await read(winner,win)).sites.find(s=>s.id===chest.id).contents[0];
  await cmd(winner,{type:'take',siteId:chest.id,characterId:win,lines:[line(chestStack,4)]});
  const left=(await read(winner,win)).bag.find(i=>i.id===chestStack.id);
  const right=(await read(other,lose)).bag[0];
  await cmd(winner,{type:'offer',characterId:win,recipientId:lose,lines:[line(left)]});
  deal=(await read(other,lose)).trades.find(t=>t.state==='OPEN');
  await cmd(other,{type:'edit',tradeId:deal.id,characterId:lose,version:deal.version,lines:[line(right)]});
  assert.equal((await request(winner,base,'POST',{type:'confirm',tradeId:deal.id,characterId:win,version:deal.version})).status,409);
  deal=(await read(winner,win)).trades.find(t=>t.id===deal.id);
  await cmd(winner,{type:'confirm',tradeId:deal.id,characterId:win,version:deal.version});
  deal=(await read(other,lose)).trades.find(t=>t.id===deal.id);
  // Fill the destination in one test-fixture insert. The real trade still uses the normal HTTP command.
  await db.execute(sql`INSERT INTO item_instances(campaign_id,holder_kind,holder_id,definition_id,definition_revision,quantity,origin_id)
    SELECT ${campaign.id},'CHARACTER',${win},${material.id},1,1,gen_random_uuid()
    FROM generate_series(1,256-(SELECT count(*)::int FROM item_instances WHERE campaign_id=${campaign.id} AND holder_id=${win}))`);
  const beforeFailed=(await db.execute(sql`SELECT count(*)::int AS n FROM item_transactions WHERE campaign_id=${campaign.id}`)).rows[0].n;
  const cannotFinish=await request(other,base,'POST',{type:'confirm',tradeId:deal.id,characterId:lose,version:deal.version});
  assert.equal(cannotFinish.status,409);
  const afterFailed=await read(winner,win);
  assert.equal(afterFailed.bag.find(i=>i.id===left.id).quantity,4);
  assert.equal(afterFailed.bag.find(i=>i.id===left.id).version,left.version);
  assert.equal((await read(other,lose)).bag.find(i=>i.id===right.id).version,right.version);
  assert.equal(afterFailed.trades.find(t=>t.id===deal.id).acceptedB,false);
  assert.equal((await db.execute(sql`SELECT count(*)::int AS n FROM item_transactions WHERE campaign_id=${campaign.id}`)).rows[0].n,beforeFailed);
  await cmd(other,{type:'cancel',characterId:lose,tradeId:deal.id,version:deal.version});
  assert.equal((await read(winner,win)).trades.find(t=>t.id===deal.id).state,'CANCELLED');
  console.log('PASS stale approvals, whole-transaction rollback after second leg exceeds capacity, unchanged audit and cancellation');

  const parcel = await site('CHEST', 'Parcel kept during map edits');
  await stock(parcel.id);
  const tools = (await ok(gm, '/item-studio/definitions')).items.filter(d => ids.includes(d.id) && !d.document.stackable);
  const adjustable = tools.find(d => d.document.maxCharges > 0 || d.document.maxDurability > 0);
  const second = tools.find(d => d.id !== adjustable?.id);
  assert.ok(adjustable && second);
  await cmd(gm, { type: 'stock', siteId: parcel.id, definitionId: second.id, revision: 1, quantity: 1 });
  const personal = campaignPath + '/characters/' + lose + '/inventory';
  const bag = await ok(gm, personal, 'POST', { kind: 'grant', definitionId: adjustable.id, revision: 1, quantity: 1 });
  let tool = bag.items.find(i => i.definitionId === adjustable.id);
  const state = tool.charges !== null && tool.charges > 0 ? { charges: tool.charges - 1 }
    : tool.durability !== null && tool.durability > 0 ? { durability: tool.durability - 1 } : null;
  assert.ok(state, 'Expected a fixture with individual state');
  const adjusted = await ok(gm, personal, 'POST', { kind: 'adjust', id: tool.id, expectedVersion: tool.version, ...state });
  tool = adjusted.items.find(i => i.id === tool.id);
  await cmd(gm, { type: 'access', siteId: parcel.id, version: parcel.version, access: 'GRANTED', characterIds: [lose], reach: 4 });
  await cmd(other, { type: 'deposit', siteId: parcel.id, characterId: lose, lines: [line(tool)] });
  const view = p => read(p, p === other ? lose : win).then(result => result.sites.find(s => s.id === parcel.id));
  const contents = () => db.execute(sql`SELECT id,origin_id,quantity,version,charges,durability,properties
    FROM item_instances WHERE campaign_id=${campaign.id} AND holder_kind='CHEST' AND holder_id=${parcel.id} ORDER BY id`).then(r => r.rows);
  let full = await view(other);
  assert.equal(full.contents.length, 3);
  assert.equal((await view(winner)).contents.length, 0);
  const lot = full.contents.find(i => i.quantity === 4);
  const partial = { type: 'take', siteId: parcel.id, characterId: lose, lines: [line(lot, 2)] };
  await cmd(other, partial);
  assert.equal((await request(other, base, 'POST', partial)).status, 409);
  full = await view(other);
  assert.equal(full.contents.find(i => i.id === lot.id).quantity, 2);
  await cmd(gm, { type: 'access', siteId: parcel.id, version: full.version, access: 'CLOSED', characterIds: [lose], reach: 4 });
  const chestState = await contents(), chestView = await view(gm);
  assert.equal(chestState.find(i => i.id === tool.id).charges, tool.charges);
  assert.equal(chestState.find(i => i.id === tool.id).durability, tool.durability);
  const mapPath = '/scenes/' + scene.id;
  const placed = (await ok(gm, mapPath + '/objects')).find(o => o.id === parcel.objectId);
  const mutateMap = (action, expectedVersion) => request(gm, mapPath + '/object-lifecycle', 'PATCH',
    { action, objects: [{ objectId: parcel.objectId, expectedVersion }] });
  let removed = await mutateMap('delete', placed.version);
  assert.equal(removed.status, 200);
  assert.equal(await view(other), undefined);
  assert.equal(await view(gm), undefined);
  assert.equal((await request(other, base, 'POST', partial)).status, 404);
  const heldStack = (await ok(other, personal)).items.find(i => i.originId === lot.id && i.quantity === 2);
  assert.ok(heldStack);
  const independent = await ok(other, personal, 'POST', { kind: 'split', id: heldStack.id, expectedVersion: heldStack.version, quantity: 1 });
  assert.equal((await mutateMap('restore', placed.version)).status, 409);
  for (let cycle = 0; cycle < 2; cycle++) {
    const restored = await mutateMap('restore', removed.data.objects[0].version);
    assert.equal(restored.status, 200);
    assert.equal(restored.data.objects[0].id, parcel.objectId);
    assert.deepEqual(await contents(), chestState);
    assert.deepEqual(await view(gm), chestView);
    assert.deepEqual((await view(other)).contents, []);
    assert.deepEqual(await ok(other, personal), independent);
    if (cycle === 0) {
      removed = await mutateMap('delete', restored.data.objects[0].version);
      assert.equal(removed.status, 200);
      assert.equal(await view(other), undefined);
    }
  }
  console.log('PASS filled chest restores map identity, customized item state and closed access without rolling back independent inventory');

  const liveMap = (await ok(gm, mapPath + '/objects')).find(o => o.id === parcel.objectId);
  await cmd(gm, { type: 'access', siteId: parcel.id, version: chestView.version, access: 'GRANTED', characterIds: [lose], reach: 4 });
  const remaining = (await view(other)).contents.find(i => i.id === lot.id);
  const [cut, claim] = await Promise.all([
    mutateMap('delete', liveMap.version),
    request(other, base, 'POST', { ...partial, lines: [line(remaining)] }),
  ]);
  assert.equal(cut.status, 200);
  assert.ok([200, 404].includes(claim.status));
  assert.equal(await view(other), undefined);
  assert.equal((await mutateMap('restore', cut.data.objects[0].version)).status, 200);
  const quantity = (await view(other)).contents.find(i => i.id === lot.id).quantity;
  const transferred = (await ok(other, personal)).items.filter(i => i.originId === lot.id).reduce((sum, i) => sum + i.quantity, 0);
  assert.equal(quantity + transferred, 4);
  assert.equal(quantity, claim.status === 200 ? 1 : 2);
  console.log('PASS simultaneous claim and map deletion serialize without duplicating loot');
}finally{await app.close();}
