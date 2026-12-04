import { z } from 'zod';
import { characterPackagePinSchema } from '@nri/contracts/characters';

export const adventureKinds = ['CHAPTER','SCENE','LOCATION','MAP','MEETING','DIALOGUE','QUEST','EVENT','CHOICE','ENCOUNTER','CLUE','ENDING'] as const;
export const adventureLimits={nodes:250,edges:1000,coordinate:32768,pins:48} as const;
export type AdventureKind = typeof adventureKinds[number];
export const coverNames = ['cartographer','ember','tide','hearth','caravan'] as const;
const text = () => z.string().regex(/^[^\u0000\uD800-\uDFFF]*$/u);
const title = text().trim().min(1).max(100);
const prose = text().max(4000);
const revision = z.number().int().min(1).max(2147483646);
const pin = z.strictObject({id:z.uuid(), revision});
export const adventureNodeSchema = z.strictObject({
  id:z.uuid(), kind:z.enum(adventureKinds), title, description:prose.default(''), publicText:prose, gmNotes:prose, chapter:text().max(80),
  visibility:z.enum(['PUBLIC','GM_ONLY']).default('PUBLIC'),
  x:z.number().min(0).max(adventureLimits.coordinate), y:z.number().min(0).max(adventureLimits.coordinate), materials:z.array(pin).max(adventureLimits.pins),
});
export const adventureEdgeSchema = z.strictObject({
  id:z.uuid(), from:z.uuid(), to:z.uuid(), title, description:prose, condition:prose, gmNotes:prose,
});
export const adventureDocumentSchema = z.strictObject({
  format:z.literal(1),title,description:prose,author:text().max(80),cover:z.enum(coverNames),
  tags:z.array(text().trim().min(1).max(40)).max(12),players:text().max(40),duration:text().max(60),
  rulesPin:characterPackagePinSchema.nullable(), startNodeId:z.uuid().nullable(),nodes:z.array(adventureNodeSchema).max(adventureLimits.nodes),
  edges:z.array(adventureEdgeSchema).max(adventureLimits.edges),
}).superRefine((doc,ctx)=>{
  const ids=new Set(doc.nodes.map(n=>n.id));
  const fail=(message:string)=>ctx.addIssue({code:'custom',message});
  if(ids.size!==doc.nodes.length || new Set(doc.edges.map(e=>e.id)).size!==doc.edges.length) fail('DUPLICATE_ID');
  if(doc.startNodeId && !ids.has(doc.startNodeId)) fail('UNKNOWN_START');
  for(const node of doc.nodes) if(new Set(node.materials.map(m=>m.id)).size!==node.materials.length) fail('DUPLICATE_MATERIAL');
  for(const edge of doc.edges) if(!ids.has(edge.from)||!ids.has(edge.to)) fail('DANGLING_EDGE');
});
export type AdventureDocument=z.infer<typeof adventureDocumentSchema>;
// While typing, authors can temporarily erase a title. Keep this recovery format local.
export const adventureDraftSchema=adventureDocumentSchema.safeExtend({title:text().max(100),
  nodes:z.array(adventureNodeSchema.extend({title:text().max(100)})).max(adventureLimits.nodes),
  edges:z.array(adventureEdgeSchema.extend({title:text().max(100)})).max(adventureLimits.edges)});
export const adventureRecoverySchema=z.strictObject({revision:z.int().positive(),time:z.number(),doc:adventureDraftSchema});
export type AdventureNode=z.infer<typeof adventureNodeSchema>;
export type AdventureEdge=z.infer<typeof adventureEdgeSchema>;
export type AdventurePin=z.infer<typeof pin>;
export const adventureCreateSchema=z.strictObject({id:z.uuid(),document:adventureDocumentSchema});
export const adventureSaveSchema=z.strictObject({expectedRevision:revision,document:adventureDocumentSchema});
export const adventurePublishSchema=z.strictObject({expectedRevision:revision});
export const demoAdventureSchema=z.strictObject({id:z.uuid(),language:z.enum(['ru','en'])});
export function createAdventureNode(title:string, index:number, kind:AdventureKind='SCENE'):AdventureNode {
  return {id:crypto.randomUUID(),kind,title,chapter:'',description:'',publicText:'',gmNotes:'',visibility:'PUBLIC',x:48+index%4*250,y:48+Math.floor(index/4)*124,materials:[]};
}
export function blankAdventure(title:string):AdventureDocument {
  return {format:1,title,description:'',author:'',cover:'cartographer',tags:[],players:'',duration:'',rulesPin:null,startNodeId:null,nodes:[],edges:[]};
}
export function removeAdventureNode(doc:AdventureDocument,id:string):AdventureDocument {
  const nodes=doc.nodes.filter(n=>n.id!==id);
  return {...doc,nodes,startNodeId:doc.startNodeId===id?nodes[0]?.id??null:doc.startNodeId,edges:doc.edges.filter(e=>e.from!==id&&e.to!==id)};
}
export function unreachableNodes(doc:AdventureDocument):AdventureNode[]{
  const outgoing=new Map<string,string[]>();
  for(const edge of doc.edges){let next=outgoing.get(edge.from);if(!next){next=[];outgoing.set(edge.from,next);}next.push(edge.to);}
  const reachable=new Set<string>(), queue=doc.startNodeId?[doc.startNodeId]:[];
  while(queue.length){const node=queue.pop()!; if(reachable.has(node))continue;reachable.add(node);
    queue.push(...(outgoing.get(node)??[]));}
  return doc.nodes.filter(n=>!reachable.has(n.id));
}
export type AdventureCard={id:string;title:string;revision:number;cover:AdventureDocument['cover'];publishedRevision:number|null;updatedAt:string};
export type AdventureProject={id:string;revision:number;document:AdventureDocument;releases:number[]};
export function compareAdventureVersions(older:AdventureDocument,newer:AdventureDocument) {
  function changes<T extends {id:string}>(a:T[],b:T[]){
    const previous=new Map(a.map(v=>[v.id,v])), current=new Set(b.map(v=>v.id));
    return {added:b.filter(v=>!previous.has(v.id)).map(v=>v.id),removed:a.filter(v=>!current.has(v.id)).map(v=>v.id),
      changed:b.filter(v=>previous.has(v.id)&&JSON.stringify(previous.get(v.id))!==JSON.stringify(v)).map(v=>v.id)};
  }
  const metadata=(['title','description','author','cover','tags','players','duration','rulesPin','startNodeId'] as const)
    .filter(field=>JSON.stringify(older[field])!==JSON.stringify(newer[field]));
  const oldIds=new Set(older.nodes.map(n=>n.id)),newIds=new Set(newer.nodes.map(n=>n.id));
  const reordered=older.nodes.filter(n=>newIds.has(n.id)).map(n=>n.id).join()!==newer.nodes.filter(n=>oldIds.has(n.id)).map(n=>n.id).join();
  return {metadata,reordered,nodes:changes(older.nodes,newer.nodes),edges:changes(older.edges,newer.edges)};
}
