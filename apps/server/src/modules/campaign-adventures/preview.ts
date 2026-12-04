import { eq,sql } from 'drizzle-orm';
import { isDeepStrictEqual } from 'node:util';
import type { ReleasePreview } from '@nri/contracts/campaign-adventures';
import type { Material } from '@nri/contracts/master-studio';
import type { Transaction } from '../../security/commandAccess.js';
import { readOwnedRelease } from '../adventures/publication.js';
import { fault,instances } from './model.js';

export async function previewCampaignRelease(tx:Transaction,campaignId:string,ownerId:string,revision?:number):Promise<ReleasePreview> {
  const [instance]=await tx.select().from(instances).where(eq(instances.campaignId,campaignId));
  if(!instance?.adventureId||!instance.revision)fault('NOT_FOUND',404);
  const versions=await tx.execute<{revision:number}>(sql`select v.revision from adventure_publications v
    join adventure_projects p on p.id=v.adventure_id where p.owner_id=${ownerId} and p.id=${instance.adventureId}
    order by v.revision desc`);
  const available=versions.rows.map(r=>r.revision);
  const selected=revision??available[0];
  if(!selected||!available.includes(selected))fault('SOURCE_UNAVAILABLE',404);
  const before=await readOwnedRelease(tx,ownerId,instance.adventureId,instance.revision);
  const after=await readOwnedRelease(tx,ownerId,instance.adventureId,selected);
  if(!before||!after)fault('SOURCE_UNAVAILABLE',404);
  const fields=(a:object,b:object)=>Object.keys({...a,...b}).filter(k=>!isDeepStrictEqual(Reflect.get(a,k),Reflect.get(b,k)));
  const changes:ReleasePreview['changes']=[];
  function compare<T extends {id:string;title:string}>(entity:'MATERIAL'|'SCENE'|'TRANSITION',a:T[],b:T[],summary:(row:T)=>string,conflict:(row:T)=>boolean){
    const original=new Map(a.map(r=>[r.id,r]));
    const proposed=new Map(b.map(r=>[r.id,r]));
    for(const id of new Set([...original.keys(),...proposed.keys()])){
      const old=original.get(id),next=proposed.get(id);
      if(isDeepStrictEqual(old,next))continue;
      const row=(next??old)!;
      changes.push({entity,label:row.title,change:old?(next?'CHANGED':'REMOVED'):'ADDED',
        fields:old&&next?fields(old,next):[],before:old?summary(old):'',after:next?summary(next):'',conflict:conflict(row)});
    }
  }
  const docA=before.document,docB=after.document;
  const {nodes:_a,edges:_b,...metaA}=docA;
  const {nodes:_c,edges:_d,...metaB}=docB;
  const metadataFields=fields(metaA,metaB);
  const aIds=new Set(docA.nodes.map(n=>n.id)),bIds=new Set(docB.nodes.map(n=>n.id));
  if(!isDeepStrictEqual(docA.nodes.filter(n=>bIds.has(n.id)).map(n=>n.id),docB.nodes.filter(n=>aIds.has(n.id)).map(n=>n.id)))metadataFields.push('sceneOrder');
  if(metadataFields.length)changes.push({entity:'ADVENTURE',label:docB.title,change:'CHANGED',fields:metadataFields,before:docA.title,after:docB.title,
    conflict:docA.startNodeId!==docB.startNodeId || !isDeepStrictEqual(docA.rulesPin,docB.rulesPin)});
  const nodeTitle=(nodes:typeof docA.nodes,id:string)=>nodes.find(n=>n.id===id)?.title??'';
  compare('SCENE',docA.nodes,docB.nodes,n=>[n.title,n.chapter,n.publicText].filter(Boolean).join(' · ').slice(0,320),n=>
    n.id===instance.state.currentNodeId || instance.state.nodes.some(v=>v.id===n.id&&v.sceneId!==null));
  compare('TRANSITION',docA.edges,docB.edges,e=>[nodeTitle(docB.nodes,e.from)||nodeTitle(docA.nodes,e.from),'→',nodeTitle(docB.nodes,e.to)||nodeTitle(docA.nodes,e.to),e.condition].join(' ').slice(0,320),e=>e.from===instance.state.currentNodeId);
  compare('MATERIAL',before.materials,after.materials,(m:Material)=>['r'+m.revision,m.title,m.publicText].filter(Boolean).join(' · ').slice(0,320),m=>
    instance.state.materials.some(local=>local.source.id===m.id && (Boolean(local.working||local.layout||local.launched||local.pinned)||local.audience.scope!=='GM'||(local.stage!==null&&local.stage!=='UNAVAILABLE'))));
  return {adventureId:instance.adventureId,current:instance.revision,selected,available,changes};
}
