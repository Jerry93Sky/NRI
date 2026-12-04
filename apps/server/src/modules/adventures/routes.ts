import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isDeepStrictEqual } from 'node:util';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { adventureCreateSchema, adventureDocumentSchema, adventurePublishSchema, adventureSaveSchema, demoAdventureSchema,
  type AdventureDocument, type AdventureProject, unreachableNodes } from '@nri/contracts/adventures';
import { db } from '../../db/index.js';
import { cookieName } from '../../config/runtime.js';
import { digest,parseBody } from '../../security/access.js';
import { commandSessionIsActive,lockCommandSession,type Transaction } from '../../security/commandAccess.js';
import { adventureFault,collectAdventureMaterials,readOwnedRelease } from './publication.js';
import { createCaravanDemo } from './caravan.js';
import { createMasterMaterial } from '../master-studio/service.js';
import { materialDocumentSchema } from '@nri/contracts/master-studio';

const base='/api/adventures';
const idPath=z.strictObject({id:z.uuid()});
const revPath=idPath.extend({revision:z.coerce.number().int().positive().max(2147483646)});
const options={bodyLimit:512*1024};
const idOf=(req:FastifyRequest)=>parseBody(idPath,req.params).id;

async function own<T>(req:FastifyRequest,reply:FastifyReply,fn:(tx:Transaction,owner:string)=>Promise<T>) {
  reply.header('Cache-Control','private, no-store');
  const cookie=req.cookies[cookieName];if(!cookie)adventureFault(401,'UNAUTHENTICATED');
  const hash=digest(cookie);
  const result=await db.transaction(async tx=>{
    const actor=await lockCommandSession(tx,hash);if(!actor)adventureFault(401,'UNAUTHENTICATED');
    const data=await fn(tx,actor.userId);
    if(!await commandSessionIsActive(tx,hash))adventureFault(401,'UNAUTHENTICATED');
    return data;
  });
  return reply.send(result);
}
async function project(tx:Transaction,owner:string,id:string,lock=false):Promise<AdventureProject>{
  // Acquire the project lock before joining its immutable revision. A waiter at READ
  // COMMITTED must take a fresh snapshot after another author advances the pointer.
  const locked=await tx.execute<{revision:number}>(sql`select revision from adventure_projects
    where id=${id} and owner_id=${owner} ${lock?sql`for update`:sql`for share`}`);
  const head=locked.rows[0];if(!head)adventureFault(404,'NOT_FOUND');
  const snapshot=await tx.execute(sql`select r.document,
    array(select v.revision from adventure_publications v where v.adventure_id=r.adventure_id order by v.revision desc) as releases
    from adventure_revisions r where r.adventure_id=${id} and r.revision=${head.revision}`);
  const row=snapshot.rows[0];if(!row)throw new Error('Adventure revision is missing');
  return {id,revision:head.revision,document:adventureDocumentSchema.parse(row.document),releases:row.releases as number[]};
}
async function append(tx:Transaction,id:string,revision:number,document:AdventureDocument){
  await tx.execute(sql`insert into adventure_revisions(adventure_id,revision,document) values(${id},${revision},${JSON.stringify(document)}::jsonb)`);
}
async function create(tx:Transaction,owner:string,id:string,make:()=>Promise<AdventureDocument>,input?:AdventureDocument){
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('adventures:' || ${owner},0))`);
  const existing=await tx.execute(sql`select r.document from adventure_projects p join adventure_revisions r on r.adventure_id=p.id and r.revision=1 where p.id=${id} and p.owner_id=${owner}`);
  if(existing.rows.length){
    if(input && !isDeepStrictEqual(adventureDocumentSchema.parse(existing.rows[0]!.document),input))adventureFault(409,'CONFLICT');
    return {project:await project(tx,owner,id)};
  }
  const count=await tx.execute(sql`select count(*)::int as n from adventure_projects where owner_id=${owner}`);
  if(Number(count.rows[0]?.n)>=100)adventureFault(409,'ADVENTURE_LIMIT');
  const doc=await make();
  const inserted=await tx.execute(sql`insert into adventure_projects(id,owner_id,revision,title) values(${id},${owner},1,${doc.title}) on conflict do nothing returning id`);
  if(!inserted.rows.length)adventureFault(409,'CONFLICT');
  await append(tx,id,1,doc);return {project:await project(tx,owner,id)};
}
export function registerAdventureRoutes(app:FastifyInstance){
  app.get(base,(req,rep)=>own(req,rep,async(tx,owner)=>({projects:(await tx.execute(sql`
    select p.id,p.title,p.revision,p.updated_at as "updatedAt",r.document->>'cover' as cover,
    (select max(v.revision) from adventure_publications v where v.adventure_id=p.id) as "publishedRevision"
    from adventure_projects p join adventure_revisions r on r.adventure_id=p.id and r.revision=p.revision
    where p.owner_id=${owner} order by p.updated_at desc,p.id`)).rows})));
  app.get(base+'/:id',(req,rep)=>own(req,rep,async(tx,owner)=>({project:await project(tx,owner,idOf(req))})));
  app.post(base+'/:id/map-material',(req,rep)=>own(req,rep,async(tx,owner)=>{
    await project(tx,owner,idOf(req));
    const {mapId,revision}=parseBody(z.strictObject({mapId:z.uuid(),revision:z.int().positive()}),req.body);
    const map=await tx.execute<{title:string;projection:'TOP_DOWN'|'DIMETRIC'}>(sql`SELECT r.document->>'title' AS title,r.document->>'projection' AS projection
      FROM map_projects p JOIN map_revisions r ON r.project_id=p.id AND r.revision=${revision}
      WHERE p.id=${mapId} AND p.owner_id=${owner} AND p.archived_at IS NULL`);
    const source=map.rows[0];if(!source)adventureFault(404,'MAP_UNAVAILABLE');
    const mapPin={id:mapId,revision,projection:source.projection};
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('master-library:' || ${owner},0))`);
    const matches=await tx.execute<{id:string;revision:number;title:string}>(sql`SELECT m.id,m.revision,r.document->>'title' AS title FROM master_materials m
      JOIN master_material_revisions r ON r.material_id=m.id AND r.revision=m.revision
      WHERE m.owner_id=${owner} AND r.document->>'kind'='MAP' AND r.document->>'archived'='false'
      AND r.document->'mapPins'=${JSON.stringify([mapPin])}::jsonb ORDER BY m.id LIMIT 1`);
    const material=matches.rows[0]??await createMasterMaterial(tx,owner,materialDocumentSchema.parse({kind:'MAP',title:source.title,mapPins:[mapPin]}));
    return {pin:{id:material.id,revision:material.revision},title:material.title};
  }));
  app.get(base+'/:id/revisions/:revision',(req,rep)=>own(req,rep,async(tx,owner)=>{
    const {id,revision}=parseBody(revPath,req.params);
    const result=await tx.execute(sql`select r.document from adventure_revisions r join adventure_projects p on p.id=r.adventure_id where p.owner_id=${owner} and p.id=${id} and r.revision=${revision}`);
    if(!result.rows[0])adventureFault(404,'NOT_FOUND');
    return {revision,document:adventureDocumentSchema.parse(result.rows[0].document)};
  }));
  app.post(base,options,(req,rep)=>own(req,rep,async(tx,owner)=>{
    const {id,document}=parseBody(adventureCreateSchema,req.body);
    return create(tx,owner,id,async()=>{await collectAdventureMaterials(tx,owner,document);return document;},document);
  }));
  app.post(base+'/caravan',(req,rep)=>own(req,rep,async(tx,owner)=>{
    const {id,language}=parseBody(demoAdventureSchema,req.body);
    return create(tx,owner,id,()=>createCaravanDemo(tx,owner,language));
  }));
  app.put(base+'/:id',options,(req,rep)=>own(req,rep,async(tx,owner)=>{
    const id=idOf(req),input=parseBody(adventureSaveSchema,req.body);
    const current=await project(tx,owner,id,true);
    if(isDeepStrictEqual(current.document,input.document))return {project:current};
    if(input.expectedRevision!==current.revision)adventureFault(409,'CONFLICT');
    await collectAdventureMaterials(tx,owner,input.document);
    const revision=current.revision+1;
    await append(tx,id,revision,input.document);
    await tx.execute(sql`update adventure_projects set revision=${revision},title=${input.document.title},updated_at=now() where id=${id}`);
    return {project:{...current,revision,document:input.document}};
  }));
  for (const action of ['validate','publish'] as const) {
    app.post(base+'/:id/'+action,(req,rep)=>own(req,rep,async(tx,owner)=>{
      const id=idOf(req),{expectedRevision}=parseBody(adventurePublishSchema,req.body);
      const current=await project(tx,owner,id,true);
      if(action==='publish' && current.releases.includes(expectedRevision)){
        const published=await readOwnedRelease(tx,owner,id,expectedRevision);
        if(!published)throw new Error('Published adventure is missing');
        return {revision:expectedRevision,warnings:unreachableNodes(published.document).map(node=>node.id)};
      }
      if(current.revision!==expectedRevision)adventureFault(409,'CONFLICT');
      if(!current.document.nodes.length || !current.document.startNodeId)adventureFault(422,'START_REQUIRED');
      const {materials,rulesPin}=await collectAdventureMaterials(tx,owner,current.document);
      const warnings=unreachableNodes(current.document).map(node=>node.id);
      if(action==='validate')return {warnings,materials:materials.length};
      await tx.execute(sql`insert into adventure_publications(adventure_id,revision,materials,rules_pin)
        values(${id},${current.revision},${JSON.stringify(materials)}::jsonb,${JSON.stringify(rulesPin)}::jsonb) on conflict(adventure_id,revision) do nothing`);
      return {revision:current.revision,warnings};
    }));
  }
}
