import type { AdventureDocument } from '@nri/contracts/adventures';
import type { Material, MaterialPin } from '@nri/contracts/master-studio';
import {
  visibleToPlayer, type CampaignCopyRevision,type AdventureAudience, type CampaignAdventureView, type CampaignNode, type CardLayout,
  type ChronicleEntry, type DirectorView, type PublicMaterial, type QuestStage,
} from '@nri/contracts/campaign-adventures';
import { jsonb, integer, pgTable, uuid } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';

export type InstanceMaterial = {
  pinned?:boolean; history?:CampaignCopyRevision[]; archived?:boolean; sessionOnly?:boolean;
  id:string; source:Material; working?:Pick<Material,'title'|'publicText'|'gmNotes'> & {documentTemplate?:PublicMaterial['documentTemplate']}; audience:AdventureAudience; stage:QuestStage|null; goals:string[]; layout:CardLayout|null;
  encounterSceneId:string|null; launched:boolean; characterId:string|null; portraitAssetId?:string;
};
export type InstanceState = {
  deployment?:{actorId:string;requestId:string;digest:string};
  title:string; currentNodeId:string|null; nodes:CampaignNode[]; edges:DirectorView['edges'];
  materials:InstanceMaterial[]; chronicle:ChronicleEntry[];
};
export const instances = pgTable('campaign_adventures',{
  campaignId:uuid('campaign_id').primaryKey(),publicationId:uuid('publication_id'),
  adventureId:uuid('adventure_id'),revision:integer('release_revision'),
  version:integer('version').notNull().default(1),state:jsonb('director_state').$type<InstanceState>().notNull(),
});
export function fault(code:string,statusCode=409):never {
  throw Object.assign(new Error(code),{code,statusCode});
}
export const pinKey = (pin:MaterialPin) => pin.id + ':' + pin.revision;

export function emptyCampaignWorkspace(title:string):InstanceState{
  return {title,currentNodeId:null,nodes:[],edges:[],materials:[],chronicle:[]};
}
// Preserve board identifiers and grants when a prepared campaign receives its first release.
export function attachPreparedWorkspace(state:InstanceState,prior:InstanceState) {
  const local=new Map(prior.materials.map(m=>[pinKey(m.source),m]));
  const ids=new Map<string,string>();
  for(const material of state.materials){
    const previous=local.get(pinKey(material.source));
    if(!previous)continue;
    ids.set(material.id,previous.id);local.delete(pinKey(material.source));
    Object.assign(material,{...previous,encounterSceneId:material.encounterSceneId,characterId:material.characterId,
      portraitAssetId:material.portraitAssetId});
  }
  for(const node of state.nodes)node.materials=node.materials.map(id=>ids.get(id)??id);
  state.materials.push(...local.values());
  state.chronicle=prior.chronicle;
  if(state.materials.length>256||Buffer.byteLength(JSON.stringify(state))>12*1024*1024)fault('ADVENTURE_LIMIT',413);
}
export function newInstanceMaterial(source:Material):InstanceMaterial {
  return {id:randomUUID(),source,audience:{scope:'GM'},stage:source.kind==='QUEST'?'UNAVAILABLE':null,
    goals:[...source.goals],layout:null,encounterSceneId:null,launched:false,characterId:null};
}
export function instantiate(document:AdventureDocument, materials:Material[]):InstanceState {
  if (!document.startNodeId) fault('MISSING_START');
  const indexed = new Map(materials.map(source=>[pinKey(source),newInstanceMaterial(source)]));
  const nodes = document.nodes.map(node=>({
    id:node.id,title:node.title,chapter:node.chapter,publicText:node.publicText,gmNotes:node.gmNotes,sceneId:null,boards:[],
    materials:node.materials.map(pin=>indexed.get(pinKey(pin))?.id ?? fault('MISSING_PIN')),
  }));
  return {
    title:document.title,currentNodeId:document.startNodeId,nodes,
    edges:document.edges.map(({from,to,title,condition})=>({from,to,title,condition})),
    materials:[...indexed.values()],chronicle:[],
  };
}
function publicMaterial(m:InstanceMaterial):PublicMaterial {
  return {id:m.id,kind:m.source.kind,title:m.working?.title??m.source.title,publicText:m.working?.publicText??m.source.publicText,image:m.source.image,
    documentTemplate:m.working?.documentTemplate??m.source.documentTemplate??null,personal:m.audience.scope==='SELECTED',stage:m.stage,goals:[],layout:m.layout};
}
export function projectAdventure(row:typeof instances.$inferSelect, manager:boolean, userId:string, members:DirectorView['members']):CampaignAdventureView {
  const state=row.state;
  if (!manager) {
    return {view:'PLAYER',handouts:state.materials.filter(m=>!m.archived&&visibleToPlayer(m.audience,userId)).map(publicMaterial),
      chronicle:state.chronicle.filter(e=>e.published && visibleToPlayer(e.audience,userId))
        .map(({id,title,body,gameDate,session,layout})=>({id,title,body,gameDate,session,...(layout?{layout}:{})}))};
  }
  const localIds=new Map(state.materials.map(m=>[pinKey(m.source),m.id]));
  function related(m:InstanceMaterial){
    const refs=[...m.source.links,...m.source.placements.flatMap(p=>p.npc?[p.npc]:[])];
    return [...new Set(refs.flatMap(pin=>{const local=localIds.get(pinKey(pin));return local?[local]:[];}))];
  }
  return {view:'DIRECTOR', title:state.title,revision:row.revision, version:row.version,
    nodes:state.nodes,edges:state.edges,currentNodeId:state.currentNodeId,members,chronicle:state.chronicle,
    materials:state.materials.map(m=>({...publicMaterial(m),sourceId:m.source.id,sourceRevision:m.source.revision,pinned:m.pinned??false,historyCount:m.history?.length??0,goals:m.goals,relatedIds:related(m),gmNotes:m.working?.gmNotes??m.source.gmNotes,audience:m.audience,launched:m.launched,...(m.archived&&{archived:true}),...(m.sessionOnly&&{sessionOnly:true}),
      details:[m.source.role,m.source.motivation,m.source.appearance,m.source.biography,m.source.personality,m.source.relationships,m.source.locationSecrets,...m.source.conditions,...m.source.outcomes,...m.source.actions].filter(Boolean).join('\n'),
      spawns:m.source.placements.filter(p=>p.kind==='SPAWN').map(({id,label,x,y})=>({id,label,x,y})),
    }))};
}
