import type {Server} from 'socket.io';
import {and,eq,gt,isNull,inArray} from 'drizzle-orm';
import {dndEditionForPackage} from '@nri/contracts/dnd';
import {evaluateRuleFields} from '@nri/contracts/rules';
import {combatCueSchema,isFordScene,type CombatCue,type CombatUnit} from '@nri/contracts/spatial';
import {spatialDemoCampaignId} from '../../config/runtime.js';
import {db} from '../../db/index.js';
import {characters,ruleCharacterStates,ruleRuns,scenes,tokens} from '../../db/schema.js';
import {withSceneAudience} from '../../realtime/campaignAudience.js';
import type {Transaction} from '../../security/commandAccess.js';
import {activeRuleEffects,applyModifiers} from '../inventory/effective.js';
import {publishedPackage,ruleForm} from '../rulesets/packages.js';
import {readVisionBlockers} from '../visibility/projection.js';
import {readSceneLighting} from './lightingState.js';
import {createSceneSight} from '../visibility/sight.js';

type Scene=typeof scenes.$inferSelect;

// Only used by the opt-in public spatial scene, after its visibility checks.
export async function combatUnits(tx:Transaction,scene:Scene,manager:boolean,userId:string,share=false){
  const rows=await tx.select({t:tokens,c:characters,states:ruleCharacterStates.states}).from(tokens)
    .innerJoin(characters,and(eq(characters.id,tokens.characterId),eq(characters.campaignId,scene.campaignId)))
    .leftJoin(ruleCharacterStates,eq(ruleCharacterStates.characterId,characters.id))
    .where(and(eq(tokens.sceneId,scene.id),eq(tokens.hidden,false),gt(tokens.opacity,0),isNull(tokens.deletedAt),isNull(characters.archivedAt)));
  const units:CombatUnit[]=[];
  const blocks=await readVisionBlockers(tx,scene.id);
  const lighting=await readSceneLighting(tx,scene.id);
  const position=(p:{x:number;y:number})=>({x:p.x*scene.gridSize,y:p.y*scene.gridSize});
  for(const {t,c,states} of rows){
    if(c.formatVersion!==2||!dndEditionForPackage(c))continue;
    const unit:CombatUnit={id:t.id,conditions:[]};
    units.push(unit);
    const personal=manager||(c.ownerUserId===userId&&t.ownerUserId===userId);
    if(personal){
      unit.feetPerCell=lighting.vision?.feetPerCell??(scene.unitLabel.toLowerCase()==='ft'?scene.unitsPerCell:5);
      const sight=createSceneSight(scene,[{origin:position(t),radius:Math.hypot(scene.width,scene.height)}],blocks);
      unit.visibleTargets=rows.filter(r=>r.c.id!==c.id&&sight.canSeePoint(position(r.t))).map(r=>r.t.id);
    }
    if(!personal&&!(share&&c.kind==='NPC'&&!t.ownerUserId&&!c.ownerUserId))continue;
    const definition=await publishedPackage(tx,c);
    const gear=await activeRuleEffects(tx,c);
    const values=applyModifiers(c.values,ruleForm(definition,c.formId),gear.modifiers);
    const derived=evaluateRuleFields(definition,c.formId,values);
    if(!derived.ok)continue;
    const ac=derived.value['armour-class'],max=derived.value['hit-points-max'];
    if(typeof ac==='number')unit.armour=ac;
    if(typeof max==='number'&&max>0&&typeof values['hit-points']==='number'){
      unit.hp=values['hit-points'];unit.maximum=max;
      unit.temp=Number(values['temporary-hit-points']??0);
      unit.dead=unit.hp===0&&values['death-failures']===3;
    }
    if(personal){
      const active=new Set([...(states??[]),...gear.states]);
      unit.conditions=definition.states.filter(s=>active.has(s.id)&&(manager||s.read!=='manager')).map(s=>s.label);
      if(values['innate-sorcery-active']===1)unit.conditions.push('Врождённая магия');
    }
  }
  return units;
}

export async function publishCombat(io:Server,campaignId:string,runId:string){
  if(campaignId!==spatialDemoCampaignId)return;
  const [run]=await db.select().from(ruleRuns).where(and(eq(ruleRuns.id,runId),eq(ruleRuns.campaignId,campaignId)));
  if(!run||run.status==='pending')return;
  const r=run.record,b=r.boardTarget;
  const spell=r.spellId??run.actionId;
  const healing=['cure-wounds','healing-word','second-wind','lay-on-hands'].includes(spell);
  const support=run.status==='applied'&&(healing||['mage-armor','shield','shield-of-faith','armour-of-shadows','bless','rage','start-rage'].includes(spell));
  if(!b&&!support)return;
  const [scene]=await db.select().from(scenes).where(and(eq(scenes.campaignId,campaignId),eq(scenes.isActive,true),isNull(scenes.archivedAt)));
  if(!scene||!isFordScene(scene)||(b&&b.sceneId!==scene.id))return;
  await withSceneAudience(io,campaignId,scene.id,async(tx,scope)=>{
    if(!scope.isActive||scope.tacticalVisibilityEnabled)return;
    const rows=await tx.select({t:tokens,owner:characters.ownerUserId}).from(tokens)
      .innerJoin(characters,and(eq(characters.id,tokens.characterId),eq(characters.campaignId,campaignId)))
      .where(and(eq(tokens.sceneId,scene.id),isNull(tokens.deletedAt),eq(tokens.hidden,false),gt(tokens.opacity,0),isNull(characters.archivedAt),
        b?inArray(tokens.id,[b.sourceTokenId,b.targetTokenId]):eq(tokens.characterId,run.characterId)));
    if(!b&&rows.length!==1)return;
    const source=rows.find(a=>a.t.characterId===run.characterId&&(!b||a.t.id===b.sourceTokenId));
    const target=b?rows.find(a=>a.t.id===b.targetTokenId&&a.t.characterId===run.targetId):source;
    if(!source||!target)return;
    const outcome=r.result.outcomeId;
    const kind:CombatCue['kind']=!b?(healing?'heal':'guard'):
      r.weaponId?(['shortbow','longbow','light-crossbow','dart'].includes(r.weaponId)?'shot':'strike'):
      /frost|ice/.test(spell)?'ice':/fire|flame/.test(spell)?'flare':/spell|bolt|blast|grasp|whip/.test(spell)?'calm':'strike';
    const tint=spell==='guiding-bolt'?'radiant':spell==='shocking-grasp'?'lightning':spell==='thorn-whip'?'nature':undefined;
    const cue=combatCueSchema.parse({id:run.id,sceneId:scene.id,source:source.t.id,target:target.t.id,kind,tint,
      result:!b?'cast':outcome==='critical'?'critical':outcome==='hit'?'hit':'miss'});
    for(const who of scope.recipients){
      if(who.role==='PLAYER'&&r.audience!=='public'&&!(r.audience==='owner'&&r.ownerAtExecution===who.userId&&source.owner===who.userId))continue;
      if(scope.canSend(who))who.socket.emit('spatial:combat',cue);
    }
  });
}
