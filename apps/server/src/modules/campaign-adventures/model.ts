import type { AdventureDocument } from '@nri/contracts/adventures';
import type { Material, MaterialPin } from '@nri/contracts/master-studio';
import {
  visibleToPlayer, type AdventureAudience, type CampaignAdventureView, type CampaignNode, type CardLayout,
  type ChronicleEntry, type DirectorView, type PublicMaterial, type QuestStage,
} from '@nri/contracts/campaign-adventures';
import { jsonb, integer, pgTable, uuid } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';

export type InstanceMaterial = {
  id:string; source:Material; audience:AdventureAudience; stage:QuestStage|null; goals:string[]; layout:CardLayout|null;
  encounterSceneId:string|null; launched:boolean; characterId:string|null;
};
export type InstanceState = {
  deployment?:{actorId:string;requestId:string;digest:string};
  title:string; currentNodeId:string; nodes:CampaignNode[]; edges:DirectorView['edges'];
  materials:InstanceMaterial[]; chronicle:ChronicleEntry[];
};
export const instances = pgTable('campaign_adventures',{
  campaignId:uuid('campaign_id').primaryKey(),publicationId:uuid('publication_id').notNull(),
  adventureId:uuid('adventure_id').notNull(),revision:integer('release_revision').notNull(),
  version:integer('version').notNull().default(1),state:jsonb('director_state').$type<InstanceState>().notNull(),
});
export function fault(code:string,statusCode=409):never {
  throw Object.assign(new Error(code),{code,statusCode});
}
export const pinKey = (pin:MaterialPin) => pin.id + ':' + pin.revision;

export function instantiate(document:AdventureDocument, materials:Material[]):InstanceState {
  if (!document.startNodeId) fault('MISSING_START');
  const indexed = new Map(materials.map(source=>[pinKey(source),{
    id:randomUUID(),source, audience:{scope:'GM'},stage:source.kind==='QUEST'?'UNAVAILABLE':null,
    goals:[...source.goals],layout:null,encounterSceneId:null,launched:false,characterId:null,
  } satisfies InstanceMaterial]));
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
  return {id:m.id,kind:m.source.kind,title:m.source.title,publicText:m.source.publicText,image:m.source.image,
    stage:m.stage,goals:[],layout:m.layout};
}
export function projectAdventure(row:typeof instances.$inferSelect, manager:boolean, userId:string, members:DirectorView['members']):CampaignAdventureView {
  const state=row.state;
  if (!manager) {
    return {view:'PLAYER',handouts:state.materials.filter(m=>visibleToPlayer(m.audience,userId)).map(publicMaterial),
      chronicle:state.chronicle.filter(e=>e.published && visibleToPlayer(e.audience,userId))
        .map(({id,title,body,gameDate,session})=>({id,title,body,gameDate,session}))};
  }
  return {view:'DIRECTOR', title:state.title,revision:row.revision, version:row.version,
    nodes:state.nodes,edges:state.edges,currentNodeId:state.currentNodeId,members,chronicle:state.chronicle,
    materials:state.materials.map(m=>({...publicMaterial(m),goals:m.goals,gmNotes:m.source.gmNotes,audience:m.audience,launched:m.launched,
      details:[m.source.role,m.source.motivation,...m.source.conditions,...m.source.outcomes,...m.source.actions].filter(Boolean).join('\n'),
      spawns:m.source.placements.filter(p=>p.kind==='SPAWN').map(({label,x,y})=>({label,x,y})),
    }))};
}
