import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

assert.equal(process.env.NODE_ENV,'test');
const campaignId=randomUUID();
process.env.SPATIAL_DEMO_CAMPAIGN_ID=campaignId;
const root='../apps/server/dist/';
const {db,pool}=await import(root+'db/index.js');
const {users,campaigns,scenes,characters,tokens,sceneEnvironment}=await import(root+'db/schema.js');
const {manualSheet}=await import(root+'modules/characters/builtInPackages.js');
const {resolveBoardParticipants}=await import(root+'modules/rulesets/dndBoardTarget.js');
const {innOccupants}=await import(root+'modules/geometry/environment.js');
const {innSeats,stairWell,furnitureFootprints}=await import('../packages/contracts/src/spatial.ts');
const rollback=new Error('end fixture');
try {
  assert.ok(furnitureFootprints([],true).some(f=>f.contains(stairWell.x,stairWell.y)));
  assert.equal(furnitureFootprints([],false).length,0);
  assert.equal(innSeats.length,8);
  await db.transaction(async tx=>{
    const [user]=await tx.insert(users).values({email:randomUUID()+'@example.test',passwordHash:randomUUID(),displayName:'Fixture'}).returning();
    await tx.insert(campaigns).values({id:campaignId,ownerId:user.id,title:'Inn'});
    const [scene]=await tx.insert(scenes).values({campaignId,title:'Inn',isActive:true}).returning();
    const [a,b]=await tx.insert(characters).values(['A','B'].map(name=>({...manualSheet.pin,campaignId,kind:'PC',
      name,ownerUserId:user.id,formId:manualSheet.formId,values:{notes:''}}))).returning();
    const [source,target]=await tx.insert(tokens).values([a,b].map(c=>({name:c.name,characterId:c.id,manualCharacter:true,
      ownerUserId:user.id,sceneId:scene.id,x:16,y:21,color:'#406785'}))).returning();
    const ctx={tx,campaignId,userId:user.id,manager:true};
    const input={sceneId:scene.id,sourceTokenId:source.id,targetTokenId:target.id};
    const resolve=()=>resolveBoardParticipants(ctx,a.id,input);
    assert.equal((await resolve()).target.id,target.id);
    await tx.insert(sceneEnvironment).values({sceneId:scene.id,revision:1,document:{
      objects:[],log:[],upstairs:[target.id],seated:{[source.id]:0},loot:['book']}});
    const state=await innOccupants(tx,scene.id);
    assert.equal(state.seated[source.id],0);
    assert.ok(state.upper.has(target.id));
    await assert.rejects(resolve,{status:404,message:'NOT_FOUND'});
    await assert.rejects(()=>resolveBoardParticipants({...ctx,manager:false},a.id,input),{status:404,message:'NOT_FOUND'});
    throw rollback;
  });
} catch(e) {
  if(e!==rollback)throw e;
  console.log('Inn stairs, seats and coincident cross-floor targets passed (rolled back)');
} finally {await pool.end()}
