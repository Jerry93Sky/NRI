import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {migrate} from 'drizzle-orm/node-postgres/migrator';

const connection=new URL(process.env.DATABASE_URL);
assert.equal(process.env.NODE_ENV,'test');
assert.equal(connection.pathname,'/nri_inventory_test');
assert.ok(['localhost','127.0.0.1','[::1]'].includes(connection.hostname));
const uploads=await mkdtemp(join(tmpdir(),'everdoor-inventory-'));
process.env.UPLOAD_DIR=uploads;
const {db,pool}=await import('../dist/db/index.js');
await migrate(db,{migrationsFolder:'./drizzle'});
const {createApp}=await import('../dist/app.js');
const {officialVersions}=await import('../dist/modules/rulesets/packages.js');
const app=await createApp();
async function request(actor,path,method='GET',payload,key=randomUUID()) {
  const r=await app.inject({url:'/api'+path,method,headers:{...(actor&&{cookie:actor}),'idempotency-key':key},...(payload&&{payload})});
  return {status:r.statusCode,data:r.json(),cookie:r.cookies.find(c=>c.name==='nri_session')?.value};
}
async function ok(actor,path,method,payload,key) {
  const r=await request(actor,path,method,payload,key);
  assert.ok(r.status>=200&&r.status<300,[method,path,r.status,r.data.error].join(' '));
  return r.data;
}
async function account(displayName) {
  const r=await request(null,'/auth/register','POST',{email:randomUUID()+'@example.invalid',displayName,password:randomUUID()});
  assert.equal(r.status,201);return 'nri_session='+r.cookie;
}
async function rejects(status,actor,path,payload,code) {
  const r=await request(actor,path,payload?'POST':'GET',payload);
  assert.equal(r.status,status,r.data.error);
  if(code) assert.equal(r.data.error,code);
}
try {
  const gm=await account('Crossing guide'),player=await account('Crossing keeper'),other=await account('Visitor');
  for(const [edition,slug] of [['ember','ember-guild'],['tide','tide-survey'],['glass','glass-chorus']]) {
    const {definition,pin}=officialVersions.find(v=>v.pin.packageId==='everdoor.'+slug+'-expedition');
    const {campaign}=await ok(gm,'/campaigns','POST',{title:'Item trial '+edition,rulesPin:pin});
    const cp='/campaigns/'+campaign.id;
    const {invitation}=await ok(gm,'/invitations','POST',{campaignId:campaign.id});
    for(const who of [player,other]) await ok(who,'/invitations/'+invitation+'/accept','POST',{});
    const {template}=await ok(player,'/character-templates','POST',{name:'Guide',pin,formId:definition.forms[0].id,values:{}});
    const {admission}=await ok(player,cp+'/character-admissions','POST',{templateId:template.id,expectedTemplateRevision:1});
    const {admission:approved}=await ok(gm,cp+'/character-admissions/'+admission.id+'/decision','POST',{decision:'APPROVE',expectedRevision:1});
    const sheet=cp+'/characters/'+approved.characterId,path=sheet+'/inventory';
    const defs=(await ok(gm,'/item-studio/examples/'+edition,'POST',{language:'en'})).ids;
    const grant=(index,quantity=1)=>ok(gm,path,'POST',{kind:'grant',definitionId:defs[index],revision:1,quantity});
    const get=()=>ok(player,path),cmd=(input,key)=>ok(player,path,'POST',input,key);
    const ref=i=>({id:i.id,expectedVersion:i.version});
    const byId=(v,id)=>v.items.find(i=>i.id===id);
    const {items:[tool]}=await grant(0);
    const {items:all}=await grant(1,6),stack=all.find(i=>i.definitionId===defs[1]);
    const bag=(await grant(3)).items.find(i=>i.definitionId===defs[3]);
    const stat=tool.spec.modifiers[0].fieldId,base=(await ok(player,sheet)).character.values[stat];
    const equipped=await cmd({kind:'equip',...ref(tool),slot:tool.spec.slots[0]});
    assert.equal(equipped.effectiveValues[stat],base+tool.spec.modifiers[0].amount);
    const action=tool.spec.actions[0];assert.ok(equipped.availableActionIds[tool.id].includes(action.id));
    const key=randomUUID(),use={kind:'use',...ref(byId(equipped,tool.id)),actionId:action.id};
    const used=await cmd(use,key);assert.equal(byId(used,tool.id).charges,tool.charges-action.chargeCost);
    assert.equal(used.journal.length,1);assert.equal(used.journal[0].actionLabel,action.label);
    assert.deepEqual(await cmd(use,key),used);
    const char=(await ok(player,sheet)).character;
    assert.equal(char.values[stat],base);
    const rule=definition.actions.find(a=>!a.targetFieldId&&a.audience!=='manager'&&a.automation==='auto'&&a.id!=='rest');
    const {run}=await ok(player,sheet+'/rule-actions','POST',{actionId:rule.id,expectedRevision:char.revision,mode:'apply'});
    const replay=await ok(gm,sheet+'/rule-actions/'+run.id+'/replay');
    assert.equal(replay.input.values[stat],equipped.effectiveValues[stat]);assert.equal(replay.verified,true);
    const removed=await cmd({kind:'unequip',...ref(byId(used,tool.id))});
    assert.equal(removed.effectiveValues[stat],base);
    assert.equal((await ok(player,sheet)).character.values[stat],base);
    assert.ok(!removed.availableActionIds[tool.id].includes(action.id));
    await rejects(404,other,path);
    await rejects(403,player,path,{kind:'grant',definitionId:defs[0],revision:1,quantity:1});
    await rejects(400,gm,path,{kind:'grant',definitionId:defs[0],revision:1,quantity:-1});
    await rejects(409,player,path,use,'REVISION_CONFLICT');
    const split=await cmd({kind:'split',...ref(stack),quantity:2});
    const piece=split.items.find(i=>i.originId===stack.originId&&i.id!==stack.id);
    assert.equal(piece.quantity,2);
    const moved=await cmd({kind:'move',items:[ref(piece)],parentId:bag.id});
    const filled=byId(moved,bag.id);assert.ok(filled.version>bag.version);
    await rejects(409,player,path,{kind:'move',items:[ref(filled)],parentId:bag.id},'CONTAINER_CYCLE');
    await rejects(409,gm,path,{kind:'delete',...ref(filled)},'CONTAINER_NOT_EMPTY');
    const root=await cmd({kind:'move',items:[ref(byId(moved,piece.id))],parentId:null});
    const joined=await cmd({kind:'merge',...ref(byId(root,piece.id)),targetId:stack.id,targetVersion:byId(root,stack.id).version});
    assert.equal(byId(joined,stack.id).quantity,6);
    assert.equal(joined.items.length,3);
    const before=await get();
    await rejects(409,player,path,{kind:'move',items:[ref(byId(before,stack.id)),{id:tool.id,expectedVersion:1}],parentId:bag.id});
    assert.deepEqual(await get(),before);
    const simultaneous=await Promise.all([1,2].map(()=>request(player,path,'POST',{kind:'split',...ref(byId(before,stack.id)),quantity:1})));
    assert.deepEqual(simultaneous.map(r=>r.status).sort(),[200,409]);
    const after=await get();assert.equal(after.items.filter(i=>i.originId===stack.originId).reduce((n,i)=>n+i.quantity,0),6);
    const {rows:[ledger]}=await pool.query('SELECT count(*)::int AS n FROM item_transactions WHERE campaign_id=$1 AND action=$2',[campaign.id,'use']);
    assert.equal(ledger.n,1);
    const newTool=(await grant(0)).items.find(i=>i.definitionId===defs[0]&&i.id!==tool.id);
    const original=byId(await get(),tool.id),slot=original.spec.slots[0];
    const inSlot=await cmd({kind:'equip',...ref(original),slot});
    await rejects(409,player,path,{kind:'equip',...ref(newTool),slot},'SLOT_OCCUPIED');
    const swapped=await cmd({kind:'equip',...ref(newTool),slot,replace:ref(byId(inSlot,tool.id))});
    assert.equal(byId(swapped,newTool.id).equippedSlot,slot);assert.equal(byId(swapped,tool.id).equippedSlot,null);
    if(edition==='ember') {
      // Inject one failure after the character and instance writes, scoped to this synthetic item only.
      const fixture='inv_fault_'+randomUUID().replaceAll('-','');
      await pool.query(`CREATE FUNCTION ${fixture}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'synthetic inventory rollback'; END; $$`);
      try {
        await pool.query(`CREATE TRIGGER ${fixture} BEFORE INSERT ON item_transactions FOR EACH ROW
          WHEN (NEW.instance_id='${newTool.id}'::uuid AND NEW.action='use') EXECUTE FUNCTION ${fixture}()`);
        const preCharacter=(await ok(player,sheet)).character;
        const requestId=randomUUID(),action={kind:'use',...ref(byId(swapped,newTool.id)),actionId:newTool.spec.actions[0].id};
        const failed=await request(player,path,'POST',action,requestId);
        assert.equal(failed.status,500);
        assert.deepEqual(await get(),swapped);
        assert.deepEqual((await ok(player,sheet)).character,preCharacter);
        await pool.query(`DROP TRIGGER ${fixture} ON item_transactions`);
        const retry=await cmd(action,requestId);
        assert.equal(byId(retry,newTool.id).charges,newTool.charges-newTool.spec.actions[0].chargeCost);
        assert.equal(retry.journal.length,swapped.journal.length+1);
        console.log('PASS transaction rollback after character, item and journal writes, followed by same-key retry');
      } finally {
        await pool.query(`DROP TRIGGER IF EXISTS ${fixture} ON item_transactions`);
        await pool.query(`DROP FUNCTION ${fixture}()`);
      }
    }
    const liquid=byId(swapped,stack.id),herb=liquid.spec.actions[0],value=swapped.effectiveValues[herb.resourceId];
    const calibrated=await ok(gm,path,'POST',{kind:'adjust',...ref(liquid),properties:{potency:1}});
    const consumed=await cmd({kind:'use',...ref(byId(calibrated,stack.id)),actionId:herb.id});
    assert.equal(consumed.effectiveValues[herb.resourceId],value+1);
    assert.equal(byId(consumed,stack.id).quantity,liquid.quantity-1);
    await rejects(403,player,path,{kind:'adjust',...ref(byId(consumed,stack.id)),properties:{potency:9}});
    await rejects(422,gm,path,{kind:'adjust',...ref(byId(consumed,stack.id)),properties:{potency:100}});
    const bulky=(await grant(1,13)).items.find(i=>i.quantity===13);
    await rejects(409,player,path,{kind:'move',items:[ref(bulky)],parentId:bag.id},'CONTAINER_FULL');
    assert.equal(byId(await get(),bulky.id).parentId,null);
    const wardId=randomUUID(),author='/item-studio/definitions';
    await ok(gm,author,'POST',{id:wardId,document:{...tool.spec,title:'Watchkeeper’s circlet',equippedStates:['focused'],actions:[]}});
    await ok(gm,author+'/'+wardId+'/publish','POST',{expectedRevision:1});
    const {character:npc}=await ok(gm,cp+'/characters','POST',{name:'Sentinel',formId:definition.forms[0].id,values:{}});
    const npcPath=cp+'/characters/'+npc.id,npcBag=npcPath+'/inventory',rulePath=npcPath+'/rule-actions';
    const {items:[ward]}=await ok(gm,npcBag,'POST',{kind:'grant',definitionId:wardId,revision:1,quantity:1});
    assert.deepEqual((await ok(gm,rulePath)).conditions,[]);
    const wearing=await ok(gm,npcBag,'POST',{kind:'equip',...ref(ward),slot});
    assert.equal((await ok(gm,rulePath)).conditions.length,1);
    await ok(gm,rulePath,'POST',{actionId:'recover',expectedRevision:(await ok(gm,npcPath)).character.revision,mode:'apply'});
    assert.equal((await ok(gm,rulePath)).conditions.length,1);
    await ok(gm,npcBag,'POST',{kind:'unequip',...ref(byId(wearing,ward.id))});
    assert.deepEqual((await ok(gm,rulePath)).conditions,[]);
    console.log('PASS',edition,'equip, item action, replay, base restoration, stack lifecycle, scoped permissions, rollback and concurrent version check');
  }
} finally { await app.close();await rm(uploads,{recursive:true,force:true}); }
