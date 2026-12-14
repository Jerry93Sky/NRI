import { readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import { playerSheetControl } from '../tokens/control.js';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { dndEditionForPackage } from '@nri/contracts/dnd';
import { turnPrice, spellLimit, combatBudgetSchema, dndTurnCost, type CombatEdit, type CombatBudget, type Economy, type RuleCommand } from '@nri/contracts/rule-http';
import { auditEvents, campaignRulesLocks, characters, initiativeEntries, initiatives, tokens } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';
import { effectiveRuleValues } from '../inventory/effective.js';
import { publishedPackage, ruleForm, RulesFault } from '../rulesets/packages.js';
import { readSceneLighting } from '../geometry/lightingState.js';

const fresh = (): CombatBudget => ({ action:true, bonus:true, reaction:true, surge:false, slotCast:false, bonusCast:false, moved:0, dash:0 });
const conflict = (code:string):never => { throw new RulesFault(409,code); };
type Actor = { tx: Transaction; campaignId:string; userId:string; manager:boolean };
type Filter = { tokenId?:string; characterId?:string };

// All callers hold the campaign gate. Movement holds token locks as well. Never put budgets into the public initiative projection.
async function find(tx:Transaction,campaignId:string,filter:Filter) {
  const [game]=await tx.select({tracker:initiatives,pin:campaignRulesLocks}).from(initiatives)
    .innerJoin(campaignRulesLocks,eq(campaignRulesLocks.campaignId,initiatives.campaignId))
    .where(and(eq(initiatives.campaignId,campaignId),eq(initiatives.active,true)));
  if(!game?.tracker.sceneId)return;
  const edition=dndEditionForPackage(game.pin);
  if(!edition)return;
  const {tracker}=game;
  const [current]=await tx.select({id:initiativeEntries.id}).from(initiativeEntries)
    .where(eq(initiativeEntries.trackerId,tracker.id))
    .orderBy(desc(initiativeEntries.score),asc(initiativeEntries.tieOrder),asc(initiativeEntries.id)).offset(tracker.activeIndex).limit(1);
  const rows=await tx.select({entry:initiativeEntries, token:tokens, sheet:characters})
    .from(initiativeEntries).innerJoin(tokens,eq(tokens.id,initiativeEntries.tokenId))
    .leftJoin(characters,and(eq(characters.id,tokens.characterId),eq(characters.campaignId,campaignId)))
    .where(and(eq(initiativeEntries.trackerId,tracker.id),eq(tokens.sceneId,game.tracker.sceneId),isNull(tokens.deletedAt),
      filter.tokenId ? eq(tokens.id,filter.tokenId):undefined,filter.characterId ? eq(tokens.characterId,filter.characterId):undefined));
  const actor=rows.find(r=>r.entry.id===current?.id)??rows[0];
  if(!actor)return;
  const {entry,token,sheet}=actor;
  const speed=sheet && dndEditionForPackage(sheet) ?
    (await effectiveRuleValues(tx,sheet,ruleForm(await publishedPackage(tx,sheet),sheet.formId))).speed : undefined;
  const role=sheet&&readDndLevelOneProfile(sheet.values)?.classId;
  const level=Number(sheet?.values.level??1);
  const cunning=role==='rogue'&&level>=2;
  const state:Economy={...combatBudgetSchema.parse(entry.economy??fresh()),entryId:entry.id,version:entry.economyRevision,
    cunning,bonusDash:cunning||(edition==='2024'&&role==='monk'&&level>=2),extraAttackFeature:role==='fighter'&&level>=5,
    turn:tracker.version,active:current?.id===entry.id,edition,speed:typeof speed==='number'&&speed>=0?speed:30};
  return {state,token,hidden:entry.hidden||token.hidden};
}

async function save(tx:Transaction,state:Economy) {
  const {entryId,version,extraAttackFeature:_extra,bonusDash:_dash,cunning:_cunning,turn:_turn,edition:_edition,speed:_speed,active:_active,...economy}=state;
  const [result]=await tx.update(initiativeEntries).set({economy,economyRevision:version+1})
    .where(and(eq(initiativeEntries.id,entryId),eq(initiativeEntries.economyRevision,version))).returning({id:initiativeEntries.id});
  if(!result)conflict('COMBAT_STALE');
  state.version++;
}

export async function beginTurn(tx:Transaction,id:string) {
  await tx.execute(sql`UPDATE token_stealth SET data=data-'ready',version=version+1
    WHERE token_id=(SELECT token_id FROM initiative_entries WHERE id=${id}) AND data ? 'ready'`);
  await tx.update(initiativeEntries).set({economy:fresh(),economyRevision:sql`${initiativeEntries.economyRevision}+1`})
    .where(eq(initiativeEntries.id,id));
}

function spend(s:Economy,cost:'action'|'bonus'|'reaction'|'magic') {
  if(cost!=='reaction'&&!s.active)conflict('COMBAT_NOT_TURN');
  if(cost==='bonus'||cost==='reaction'){
    if(!s[cost])conflict(cost==='bonus'?'COMBAT_BONUS':'COMBAT_REACTION');
    s[cost]=false;
  } else if(s.surge && (cost!=='magic'||s.edition==='2014'))s.surge=false;
  else if(s.action)s.action=false;
  else conflict('COMBAT_ACTION');
}

export async function tokenEconomy(ctx:Actor,tokenId:string,edit?:CombatEdit) {
  const row=await find(ctx.tx,ctx.campaignId,{tokenId});
  if(!row||(!ctx.manager&&(row.hidden||row.token.ownerUserId!==ctx.userId||
    !await playerSheetControl(ctx.tx,ctx.campaignId,row.token.characterId,ctx.userId))))return null;
  const s=row.state;
  if(!edit)return s;
  if(edit.entryId!==s.entryId||edit.version!==s.version||edit.turn!==s.turn)conflict('COMBAT_STALE');
  const op=edit.operation;
  if(op==='action'||op==='bonus'||op==='reaction')spend(s,op);
  else if(op==='object'){
    if(!s.active)conflict('COMBAT_NOT_TURN');
    if(s.objectUsed)spend(s,'action');
    s.objectUsed=true;
  }
  else if(op==='bonus-dash'&&s.bonusDash){spend(s,'bonus');s.dash+=s.speed}
  else if(op==='dash'){spend(s,'action');s.dash+=s.speed}
  else {
    if(!ctx.manager)throw new RulesFault(403,'FORBIDDEN');
    if(op==='bonus-dash')conflict('COMBAT_BONUS');
    if(op==='reset')Object.assign(s,fresh(),{objectUsed:false,otherSpell:false,monkFollowUp:false,extraAttack:false});
    if(op==='restore-action'){s.action=true;s.extraAttack=false;s.monkFollowUp=false}
    if(op==='restore-bonus'){s.bonus=true}
    if(op==='restore-reaction')s.reaction=true;
    if(op==='restore-move')s.moved=0;
  }
  await save(ctx.tx,s);
  await ctx.tx.insert(auditEvents).values({campaignId:ctx.campaignId,actorId:ctx.userId,targetId:s.entryId,action:'combat.'+op});
  return s;
}

export async function payRule(ctx:Actor,characterId:string,input:RuleCommand,edition:'2014'|'2024',melee:boolean,monkWeapon=false) {
  if(dndTurnCost(edition,input.actionId,input.spellId)==='free')return;
  const row=await find(ctx.tx,ctx.campaignId,{characterId});
  if(!row){
    if(input.opportunity||input.ambush||input.turnStamp)conflict('COMBAT_STALE');
    return;
  }
  if(!ctx.manager&&(row.hidden||row.token.ownerUserId!==ctx.userId))throw new RulesFault(403,'FORBIDDEN');
  if(input.boardTarget&&input.boardTarget.sourceTokenId!==row.token.id)conflict('COMBAT_STALE');
  const s=row.state;
  const cost=turnPrice(s,input.actionId,input.spellId);
  if(cost==='long')return conflict('COMBAT_LONG_CAST');
  if(cost==='rest')return conflict('COMBAT_REST');
  const stamp=input.turnStamp;
  if(stamp&&(stamp.entryId!==s.entryId||stamp.turn!==s.turn||stamp.version!==s.version))conflict('COMBAT_STALE');
  const limit=spellLimit(s,input.actionId,input.spellId);
  if(limit.blocked)conflict('COMBAT_SPELL');
  if(s.active){
    s.slotCast ||= limit.castsSlot;
    s.bonusCast ||= limit.bonusSpell;
    s.otherSpell ||= limit.otherSpell;
  }
  if(input.ambush){
    if(s.active)conflict('COMBAT_NOT_TURN');
    spend(s,'reaction');
  } else if(input.opportunity){
    if(!melee||s.active)conflict('COMBAT_NOT_TURN');
    spend(s,'reaction');
  } else if(cost==='surge'){
    if(!s.active)conflict('COMBAT_NOT_TURN');
  } else if(cost==='extra'){
    if(!s.active)conflict('COMBAT_NOT_TURN');
    s.extraAttack=false;
  } else if(cost==='flame'){
    // This command creates the flame and immediately hurls it.
    spend(s,'bonus');spend(s,'magic');
  } else if(cost!=='free'){
    spend(s,cost);
    if(cost==='action'&&/^(weapon-attack-|unarmed-attack$|martial-arts-attack$)/.test(input.actionId)){
      if(s.extraAttackFeature)s.extraAttack=true;
      if(monkWeapon||!input.actionId.startsWith('weapon-'))s.monkFollowUp=true;
    }
  }
  if(cost!=='surge')await save(ctx.tx,s);
  return {entryId:s.entryId,turn:s.turn};
}

// A pending roll already reserved its action. Only a committed Surge grants the extra action.
export async function settleRule(ctx:Actor,characterId:string,id:string,spell:string|undefined,paid?:{entryId:string;turn:number}) {
  const row=await find(ctx.tx,ctx.campaignId,{characterId});
  if(!row){if(paid)conflict('COMBAT_STALE');return}
  const s=row.state;
  if(dndTurnCost(s.edition,id,spell)==='free')return;
  if(!paid||paid.entryId!==s.entryId||paid.turn!==s.turn)conflict('COMBAT_STALE');
  if(id==='action-surge'){s.surge=true;await save(ctx.tx,s)}
}

type Point={x:number;y:number};
export async function payMovement(tx:Transaction,campaignId:string,scene:{unitLabel:string;unitsPerCell:number},
  paths:{previous:Point&{id:string;sceneId:string};patch:{x?:number|undefined;y?:number|undefined}}[],
  via:Point[],preview:boolean) {
  if(!paths.length)return;
  // Skip per-token lookups for free movement outside a running encounter.
  if(paths.length>1){
    const [active]=await tx.select({id:initiatives.id}).from(initiatives)
      .where(and(eq(initiatives.campaignId,campaignId),eq(initiatives.active,true)));
    if(!active)return;
  }
  const updates:Economy[]=[];
  let feet:number|undefined;
  for(const {previous,patch} of paths){
    const row=await find(tx,campaignId,{tokenId:previous.id});
    if(!row)continue;
    const s=row.state;
    if(!s.active)return 'COMBAT_NOT_TURN' as const;
    feet??=(await readSceneLighting(tx,previous.sceneId)).vision?.feetPerCell??(scene.unitLabel.toLowerCase()==='ft'?scene.unitsPerCell:5);
    let from:Point=previous;
    for(const to of [...via,{x:patch.x??previous.x,y:patch.y??previous.y}]){
      s.moved+=feet*Math.max(Math.abs(from.x-to.x),Math.abs(from.y-to.y));
      from=to;
    }
    s.moved=Math.round(s.moved*1e6)/1e6;
    if(s.moved>s.speed+s.dash)return 'COMBAT_DISTANCE' as const;
    updates.push(s);
  }
  if(!preview)for(const state of updates)await save(tx,state);
}
