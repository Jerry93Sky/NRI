import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import pg from 'pg';
import sharp from 'sharp';
import { io } from 'socket.io-client';

const database=new URL(process.env.DATABASE_URL);
const api=new URL(process.env.NRI_API_URL);
assert.equal(process.env.NODE_ENV,'test');
assert.ok(['/nri_adventure_director_test','/nri_adventure_foundation_test'].includes(database.pathname));
for(const url of [database,api])assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
assert.ok(process.env.UPLOAD_DIR);
const media=resolve(process.env.UPLOAD_DIR);
const sql=new pg.Pool({connectionString:database.href});
const marker=randomUUID().replaceAll('-','');
const sockets=[];
async function listen(actor,campaignId) {
  const socket=io(api.origin,{autoConnect:false,reconnection:false,timeout:10000,transports:['websocket'],extraHeaders:{cookie:actor.cookie}});
  sockets.push(socket);
  await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);socket.connect();});
  assert.deepEqual(await socket.timeout(10000).emitWithAck('campaign:join',campaignId),{ok:true,role:'PLAYER'});
  const events=[];
  socket.on('adventure:changed',message=>events.push(message));
  return events;
}
async function req(actor,path,method='GET',body,status=200) {
  const response=await fetch(new URL(path,api),{method,signal:AbortSignal.timeout(60000),
    headers:{...(actor?{cookie:actor.cookie}:{}),...(body?{'content-type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})});
  const data=response.status===204?{}:await response.json();
  assert.ok([status].flat().includes(response.status),method+' '+path+' '+response.status+' '+(data.error??''));
  return {data,response,cookie:response.headers.getSetCookie()[0]?.split(';')[0]};
}
async function register(name) {
  const {data,cookie}=await req(null,'/api/auth/register','POST',{email:randomUUID()+'@example.test',password:randomUUID(),displayName:name},201);
  return {cookie,id:data.user.id};
}
const count=async(query,args)=>(await sql.query(query,args)).rows[0].n;
try {
  const gm=await register('Director'),one=await register('One'),two=await register('Two');
  const id=randomUUID();
  const {data:{project:seed}}=await req(gm,'/api/adventures/caravan','POST',{id:randomUUID(),language:'en'},[200,201]);
  const location=seed.document.nodes[0].materials[0];
  const materialBase='/api/master-studio/materials';
  const map=(await req(gm,materialBase+'/'+location.id+'/revisions/'+location.revision)).data.material.mapPins[0];
  const png=await sharp({create:{width:12,height:12,channels:3,background:'#7f634c'}}).webp().toBuffer();
  const npcId=randomUUID(),encId=randomUUID(),encTitle='Hidden portrait encounter';
  await req(gm,materialBase,'POST',{id:npcId,document:{kind:'NPC',title:'Hidden portrait',image:'data:image/webp;base64,'+png.toString('base64')}},201);
  await req(gm,materialBase,'POST',{id:encId,document:{kind:'ENCOUNTER',title:encTitle,mapPins:[map],placements:[
    {id:randomUUID(),kind:'NPC',label:'Hidden portrait',npc:{id:npcId,revision:1},hidden:true,x:120,y:200},
  ]}},201);
  const document=structuredClone(seed.document);
  document.nodes.at(-1).materials.push({id:encId,revision:1});
  const {data:{project}}=await req(gm,'/api/adventures','POST',{id,document},[200,201]);
  const release='/api/adventures/'+id+'/releases/1/deploy';
  await req(gm,'/api/adventures/'+id+'/publish','POST',{expectedRevision:1});
  await req(two,release,'POST',{requestId:randomUUID()},404);
  const title='Fixture '+marker;
  const input={requestId:randomUUID(),title};
  const mediaBefore=(await readdir(media)).sort();
  const pub=(await sql.query('select id from adventure_publications where adventure_id=$1 and revision=1',[id])).rows[0].id;
  // Fail after scenes, assets, NPCs and links were constructed but before commit.
  const hook='verify_rollback_'+marker;
  await sql.query('create function '+hook+'() returns trigger language plpgsql as $$ begin raise exception \'isolated deployment rollback\'; end $$');
  try {
    await sql.query('create trigger '+hook+' before insert on campaign_adventures for each row when (new.publication_id = \''+pub+'\'::uuid) execute function '+hook+'()');
    await req(gm,release,'POST',input,500);
    assert.deepEqual((await readdir(media)).sort(),mediaBefore);
    assert.equal(await count('select count(*)::int n from campaigns where title=$1',[title]),0);
  }finally{
    await sql.query('drop trigger if exists '+hook+' on campaign_adventures');
    await sql.query('drop function '+hook+'()');
  }
  const simultaneous=await Promise.all([req(gm,release,'POST',input,[200,201]),req(gm,release,'POST',input,[200,201])]);
  assert.deepEqual(simultaneous.map(row=>row.response.status).sort(),[200,201]);
  const campaignId=simultaneous[0].data.campaignId;
  assert.equal(campaignId,simultaneous[1].data.campaignId);
  await sql.query('delete from rest_operation_receipts where actor_id=$1 and operation_type=$2 and request_id=$3',[gm.id,'adventure.deploy',input.requestId]);
  assert.equal((await req(gm,release,'POST',input)).data.campaignId,campaignId);
  await req(gm,release,'POST',{...input,title:title+' changed'},409);
  await req(gm,release,'POST',{campaignId,requestId:randomUUID()},409);
  const path='/api/campaigns/'+campaignId+'/adventure';
  await req(two,path,'GET',undefined,403);
  const {data:{invitation}}=await req(gm,'/api/invitations','POST',{campaignId,expiresInHours:1},201);
  for(const player of [one,two])await req(player,'/api/invitations/'+invitation+'/accept','POST',{});
  const state=async(actor)=>(await req(actor,path)).data.adventure;
  const change=(version,action)=>({requestId:randomUUID(),expectedVersion:version,action});
  const start=await state(gm);
  assert.equal(start.view,'DIRECTOR');assert.ok(start.nodes.length>=6);
  assert.equal(await count('select count(*)::int n from scenes where campaign_id=$1 and is_active',[campaignId]),1);
  assert.deepEqual(await state(one),{view:'PLAYER',handouts:[],chronicle:[]});
  const [updatesOne,updatesTwo]=await Promise.all([listen(one,campaignId),listen(two,campaignId)]);
  const dormant=(await sql.query('select background_asset_id id from scenes where campaign_id=$1 and not is_active and background_asset_id is not null limit 1',[campaignId])).rows[0];
  for(const suffix of ['', '?variant=thumbnail'])await req(two,'/api/assets/'+dormant.id+suffix,'GET',undefined,404);
  const clue=start.materials.find(m=>m.kind==='CLUE');
  const reveal=change(start.version,{type:'REVEAL',materialId:clue.id,audience:{scope:'SELECTED',users:[one.id]}});
  await req(two,path+'/commands','POST',reveal,403);
  let version=(await req(gm,path+'/commands','POST',reveal)).data.version;
  assert.equal((await req(gm,path+'/commands','POST',reveal)).data.replayed,true);
  await req(gm,path+'/commands','POST',{...reveal,requestId:randomUUID()},409);
  const firstView=await state(one);
  assert.equal(firstView.handouts[0].id,clue.id);assert.equal(firstView.handouts[0].publicText,clue.publicText);
  assert.ok(!('gmNotes' in firstView.handouts[0]));assert.ok(!('audience' in firstView.handouts[0]));
  assert.deepEqual((await state(two)).handouts,[]);
  for(let i=0;i<200 && !updatesOne.length;i++)await new Promise(r=>setTimeout(r,25));
  assert.deepEqual(updatesOne,[{campaignId}]);assert.deepEqual(updatesTwo,[]);
  const group=start.materials.find(m=>m.kind==='NPC_GROUP');
  assert.ok(group.relatedIds.length);
  assert.ok(group.relatedIds.every(id=>start.materials.some(m=>m.id===id&&m.kind==='NPC')));
  const original=(await req(gm,materialBase)).data.materials.find(m=>m.title===clue.title && m.kind==='CLUE');
  const copy={type:'EDIT_MATERIAL',materialId:clue.id,title:'Revised clue',publicText:'Handwritten annotation',gmNotes:'Director marginalia'};
  version=(await req(gm,path+'/commands','POST',change(version,copy))).data.version;
  const sharedCopy=(await state(one)).handouts[0];
  assert.equal(sharedCopy.title,copy.title);assert.equal(sharedCopy.publicText,copy.publicText);assert.ok(!JSON.stringify(sharedCopy).includes(copy.gmNotes));
  assert.deepEqual((await state(two)).handouts,[]);
  assert.equal((await req(gm,materialBase+'/'+original.id+'/revisions/'+original.revision)).data.material.title,clue.title);
  const entry={id:randomUUID(),title:'Private entry',body:'Shared excerpt',gmNotes:'Only managers',gameDate:'Harvest',session:2,
    published:false,audience:{scope:'PARTY'},related:[clue.id],nodeId:start.currentNodeId};
  let next=(await req(gm,path+'/commands','POST',change(version,{type:'CHRONICLE',entry}))).data.version;
  assert.deepEqual((await state(two)).chronicle,[]);
  next=(await req(gm,path+'/commands','POST',change(next,{type:'CHRONICLE',entry:{...entry,published:true}}))).data.version;
  assert.deepEqual(Object.keys((await state(two)).chronicle[0]).sort(),['body','gameDate','id','session','title']);
  const encounter=start.materials.find(m=>m.kind==='ENCOUNTER'&&m.spawns.length);
  const place={type:'SPAWN_PLAYER',materialId:encounter.id,placementId:encounter.spawns[0].id,playerId:two.id};
  await req(gm,path+'/commands','POST',change(next,{...place,playerId:gm.id}),422);
  const once=change(next,place);
  next=(await req(gm,path+'/commands','POST',once)).data.version;
  assert.equal((await req(gm,path+'/commands','POST',once)).data.replayed,true);
  await req(gm,path+'/commands','POST',change(next,place),409);
  assert.equal(await count('select count(*)::int n from tokens where owner_user_id=$1',[two.id]),1);
  const run=change(next,{type:'LAUNCH',materialId:encounter.id});
  next=(await req(gm,path+'/commands','POST',run)).data.version;
  const total=()=>count('select count(*)::int n from tokens t join scenes s on s.id=t.scene_id where s.campaign_id=$1',[campaignId]);
  const created=await total();assert.ok(created>0);
  await req(gm,path+'/commands','POST',run);
  await req(gm,path+'/commands','POST',change(next,run.action));assert.equal(await total(),created);
  const secret=start.materials.find(m=>m.title===encTitle);
  await req(gm,path+'/commands','POST',change((await state(gm)).version,{type:'LAUNCH',materialId:secret.id}));
  const portrait=(await sql.query('select t.image_asset_id id from tokens t join scenes s on s.id=t.scene_id where s.campaign_id=$1 and t.name=$2 and t.hidden',[campaignId,'Hidden portrait'])).rows[0];
  assert.ok(portrait.id);
  for(const suffix of ['', '?variant=thumbnail'])await req(two,'/api/assets/'+portrait.id+suffix,'GET',undefined,404);
  const allowed=await fetch(new URL('/api/assets/'+portrait.id,api),{headers:{cookie:gm.cookie}});
  assert.equal(allowed.status,200);assert.deepEqual(Buffer.from(await allowed.arrayBuffer()),png);
  await req(gm,'/api/adventures/'+id,'PUT',{expectedRevision:1,document:{...project.document,title:'Edited after deployment'}});
  assert.equal((await state(gm)).title,project.document.title);
  await req(gm,'/api/campaigns/'+campaignId+'/members/'+one.id,'DELETE',undefined,204);
  await req(one,path,'GET',undefined,403);
  console.log('Verified atomic deployment with rollback and media cleanup, concurrent retries, independent scenes, protected handouts and chronicle, encounter replay and membership revocation.');
}finally{for(const socket of sockets)socket.close();await sql.end();}
