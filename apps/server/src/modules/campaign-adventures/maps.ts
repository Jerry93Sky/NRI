import { and, eq, desc } from 'drizzle-orm';
import { createHash,randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { AdventureDocument } from '@nri/contracts/adventures';
import type { Material } from '@nri/contracts/master-studio';
import type { MapDocument } from '@nri/contracts/map-studio';
import { renderMapBackground } from '../map-studio/background.js';
import { hydrateMapDocument } from '../map-studio/media.js';
import { insertMapScene, mapSceneImageBytes } from '../map-studio/publication.js';
import { uploadDirectory } from '../../config/runtime.js';
import { db } from '../../db/index.js';
import { assets, mapProjects, mapRevisions, scenes, sceneLayers } from '../../db/schema.js';
import { defaultLayerRows } from '../../domain/defaultLayers.js';
import type { Transaction } from '../../security/commandAccess.js';
import { fault, pinKey, type InstanceState } from './model.js';

type MapPin=Material['mapPins'][number];
export async function cleanRolledBackMedia(keys:string[]) {
  // A dropped COMMIT acknowledgement can still mean the transaction committed.
  for(const key of keys) {
    const [existing]=await db.select({id:assets.id}).from(assets).where(eq(assets.storageKey,key)).limit(1);
    if(!existing) await unlink(resolve(uploadDirectory,key)).catch(error=>{if(error.code!=='ENOENT')throw error;});
  }
}
export async function storeMedia(bytes:Buffer,files:string[]) {
  const key=randomUUID()+'.webp';
  try {await writeFile(resolve(uploadDirectory,key),bytes,{flag:'wx'});}
  catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')files.push(key);throw error;}
  files.push(key);
  return key;
}
export async function createNpcPortraits(tx:Transaction,campaignId:string,ownerId:string,state:InstanceState,files:string[]) {
  const known=new Map<string,string>();
  for(const material of state.materials) {
    if(material.source.kind!=='NPC'||!material.source.image)continue;
    const bytes=Buffer.from(material.source.image.slice('data:image/webp;base64,'.length),'base64');
    const checksum=createHash('sha256').update(bytes).digest('hex');
    let assetId=known.get(checksum);
    if(!assetId){
      const storageKey=await storeMedia(bytes,files);
      const [asset]=await tx.insert(assets).values({campaignId,name:'Portrait.webp',uploaderId:ownerId,
        category:'TOKEN',storageKey,mediaType:'image/webp',size:bytes.length,checksum}).returning({id:assets.id});
      assetId=asset!.id;known.set(checksum,assetId);
    }
    material.portraitAssetId=assetId;
  }
}
export async function createAdventureScenes(tx:Transaction,campaignId:string,ownerId:string,document:AdventureDocument,
  state:InstanceState,files:string[]) {
  const pending=new Map<string,{doc:MapDocument;bytes:Buffer;key:string;assetId?:string}>();
  const [last]=await tx.select({order:scenes.sortOrder}).from(scenes).where(eq(scenes.campaignId,campaignId)).orderBy(desc(scenes.sortOrder)).limit(1);
  const initialOrder=last?.order??-1;
  let total=0;
  let ordinal=0;
  async function create(pin:MapPin|undefined,title:string) {
    if(++ordinal>128)fault('ADVENTURE_SCENE_LIMIT',422);
    if(!pin) {
      const [scene]=await tx.insert(scenes).values({campaignId,title,sortOrder:initialOrder+ordinal}).returning({id:scenes.id});
      await tx.insert(sceneLayers).values(defaultLayerRows.map(l=>({...l,sceneId:scene!.id})));
      return scene!.id;
    }
    const identity=pinKey(pin)+'/'+pin.projection;
    let prepared=pending.get(identity);
    if(!prepared) {
      if(pending.size>=24)fault('ADVENTURE_MAP_LIMIT',422);
      const [source]=await tx.select({doc:mapRevisions.document}).from(mapRevisions)
        .innerJoin(mapProjects,eq(mapRevisions.projectId,mapProjects.id))
        .where(and(eq(mapProjects.ownerId,ownerId),eq(mapRevisions.projectId,pin.id),eq(mapRevisions.revision,pin.revision))).limit(1);
      if(!source || (source.doc.projectionLock && source.doc.projectionLock!==pin.projection))fault('MAP_UNAVAILABLE',422);
      const doc = await hydrateMapDocument(tx, ownerId, source.doc);
      if(mapSceneImageBytes(doc,pin.projection)>384*1024)fault('SCENE_ART_LIMIT',422);
      const bytes=await renderMapBackground(doc);
      total+=bytes.length;
      if(total>32*1024*1024)fault('ADVENTURE_MAP_LIMIT',422);
      const key=await storeMedia(bytes,files);
      prepared={doc,key,bytes};pending.set(identity,prepared);
    }
    const scene=await insertMapScene(tx,{campaignId,ownerId,title,projection:pin.projection},
      prepared.doc,prepared.bytes,prepared.key,prepared.assetId);
    prepared.assetId=scene.backgroundAssetId;
    return scene.id;
  }
  const sources=new Map(state.materials.map(m=>[m.id,m]));
  for(const [index,node] of state.nodes.entries()) {
    const linked=node.materials.map(id=>sources.get(id)!);
    const allPins=new Map(linked.flatMap(m=>m.source.mapPins.map(pin=>[pinKey(pin)+'/'+pin.projection,pin] as const)));
    const pins=[...allPins.values()];
    const pin=pins[0];
    const kind=document.nodes[index]!.kind;
    if(!pin && node.id!==state.currentNodeId && !['SCENE','LOCATION','ENCOUNTER'].includes(kind))continue;
    const name=document.nodes[index]?.visibility==='GM_ONLY'?'Scene '+(index+1):node.publicText.trim().split('\n')[0]?.slice(0,80) || 'Scene '+(index+1);
    if(!pin)node.sceneId=await create(undefined,name);
    for(const [boardIndex,map] of pins.entries()){
      const id=await create(map,boardIndex===0?name:'Map '+(ordinal+1));
      const data=pending.get(pinKey(map)+'/'+map.projection)!;
      node.boards.push({id,title:data.doc.title,projection:map.projection});
      if(boardIndex===0)node.sceneId=id;
      for(const m of linked){
        const p=m.source.mapPins[0];
        if(m.source.kind==='ENCOUNTER' && !m.encounterSceneId && p && pinKey(p)===pinKey(map) && p.projection===map.projection)
          m.encounterSceneId=id;
      }
    }
    for(const m of linked)if(m.source.kind==='ENCOUNTER'&&!m.source.mapPins.length&&!m.encounterSceneId)m.encounterSceneId=node.sceneId;
  }
  for(const material of state.materials) {
    if(material.source.kind==='ENCOUNTER' && !material.encounterSceneId)
      material.encounterSceneId=await create(material.source.mapPins[0],'Encounter '+(ordinal+1));
  }
}
