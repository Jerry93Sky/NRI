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
}finally{await app.close();}
