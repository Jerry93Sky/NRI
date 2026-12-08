import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { and,eq,sql } from 'drizzle-orm';
import { z } from 'zod';
import { editableMaterial, materialDocumentSchema } from '@nri/contracts/master-studio';
import { db } from '../../db/index.js';
import { hydrateMapDocument } from '../map-studio/media.js';
import { mapProjects,mapRevisions } from '../../db/schema.js';
import { mapThumbnail } from '../map-studio/background.js';
import { cookieName } from '../../config/runtime.js';
import { digest, parseBody } from '../../security/access.js';
import { commandSessionIsActive, lockCommandSession, type Transaction } from '../../security/commandAccess.js';
import { createMasterMaterial, materialError, readMasterMaterial, saveMasterMaterial } from './service.js';

const path = '/api/master-studio/materials';
const pathId = z.strictObject({id:z.uuid()});
const pathRevision = pathId.extend({revision:z.coerce.number().int().positive().max(2147483646)});
const imageQuery=z.object({revision:z.coerce.number().int().positive().max(2147483646).optional()});
const create = z.strictObject({ id:z.uuid(), document:materialDocumentSchema });
const save = z.strictObject({ expectedRevision:z.int().positive().max(2147483645), document:materialDocumentSchema });
const options = { bodyLimit:384 * 1024 };
async function personal<T>(request:FastifyRequest, reply:FastifyReply, action:(tx:Transaction,owner:string)=>Promise<T>) {
  reply.header('Cache-Control','private, no-store');
  const cookie = request.cookies[cookieName];
  if (!cookie) materialError('UNAUTHENTICATED',401);
  const hash = digest(cookie);
  return db.transaction(async tx=>{
    const actor = await lockCommandSession(tx,hash);
    if (!actor) materialError('UNAUTHENTICATED',401);
    const result = await action(tx,actor.userId);
    if (!await commandSessionIsActive(tx,hash)) materialError('UNAUTHENTICATED',401);
    return result;
  });
}

export function registerMasterStudioRoutes(app:FastifyInstance) {
  app.get('/api/master-studio/maps/:id/revisions/:revision/thumbnail',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {id,revision}=parseBody(pathRevision,req.params);
    const {projection}=parseBody(z.object({projection:z.enum(['TOP_DOWN','DIMETRIC'])}),req.query);
    const [row]=await tx.select({document:mapRevisions.document}).from(mapProjects).innerJoin(mapRevisions,eq(mapRevisions.projectId,mapProjects.id))
      .where(and(eq(mapProjects.id,id),eq(mapProjects.ownerId,owner),eq(mapRevisions.revision,revision)));
    if(!row)materialError('NOT_FOUND',404);
    rep.type('image/webp');
    return mapThumbnail(id+':'+revision+':'+projection,{...await hydrateMapDocument(tx, owner, row.document),projection});
  }));
  app.get(path,(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {rows} = await tx.execute(sql`WITH current_materials AS (
      SELECT m.id,m.revision,m.updated_at,r.document FROM master_materials m JOIN master_material_revisions r
      ON r.material_id=m.id AND r.revision=m.revision WHERE m.owner_id=${owner}
    ), usages AS (
      SELECT m.id AS source, p->>'id' AS target FROM current_materials m CROSS JOIN LATERAL jsonb_array_elements(m.document->'links') p
      UNION SELECT m.id,p->'npc'->>'id' FROM current_materials m CROSS JOIN LATERAL jsonb_array_elements(m.document->'placements') p
      UNION SELECT a.id,p->>'id' FROM adventure_projects a JOIN adventure_revisions r ON r.adventure_id=a.id AND r.revision=a.revision
        CROSS JOIN LATERAL jsonb_array_elements(r.document->'nodes') n CROSS JOIN LATERAL jsonb_array_elements(n->'materials') p WHERE a.owner_id=${owner}
      UNION SELECT a.id,p->>'id' FROM adventure_projects a JOIN adventure_publications pub ON pub.adventure_id=a.id
        CROSS JOIN LATERAL jsonb_array_elements(pub.materials) p WHERE a.owner_id=${owner}
    ) SELECT r.id,r.revision,r.updated_at AS "updatedAt",coalesce(u.n,0) AS "usageCount",left(r.document->>'publicText',200) AS excerpt,
      r.document->>'kind' AS kind,r.document->>'title' AS title,r.document->>'folder' AS folder,r.document->'tags' AS tags,
      (r.document->>'favorite')::boolean AS favorite,(r.document->>'archived')::boolean AS archived,
      r.document->>'image' IS NOT NULL AS "hasImage",r.document->>'coverImage' IS NOT NULL AS "hasCover",r.document->'mapPins'->0->>'id' AS "mapPreview"
      FROM current_materials r LEFT JOIN (SELECT target,count(*)::int AS n FROM usages GROUP BY target) u ON u.target=r.id::text
      ORDER BY r.updated_at DESC,r.id`);
    return {materials:rows};
  }));
  app.post(path+'/batch',options,(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const input=parseBody(z.strictObject({items:z.array(pathId.extend({revision:z.int().positive()})).min(1).max(100),
      patch:z.union([z.strictObject({favorite:z.boolean()}),z.strictObject({archived:z.boolean()}),z.strictObject({folder:z.string().max(80)})])}),req.body);
    if(new Set(input.items.map(item=>item.id)).size!==input.items.length) materialError('INVALID_REFERENCE');
    for(const item of input.items.sort((a,b)=>a.id.localeCompare(b.id))) {
      const current=await readMasterMaterial(tx,owner,item.id,item.revision);
      if(!current)materialError('NOT_FOUND',404);
      await saveMasterMaterial(tx,owner,item.id,item.revision,materialDocumentSchema.parse({...editableMaterial(current),...input.patch}));
    }
    return {updated:input.items.length};
  }));
  app.get(path+'/:id',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {id} = parseBody(pathId,req.params);
    return { material:await readMasterMaterial(tx,owner,id) ?? materialError('NOT_FOUND',404) };
  }));
  app.get(path+'/:id/revisions/:revision',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {id,revision} = parseBody(pathRevision,req.params);
    return { material:await readMasterMaterial(tx,owner,id,revision) ?? materialError('NOT_FOUND',404) };
  }));
  app.get(path+'/:id/revisions',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {id}=parseBody(pathId,req.params);
    if (!await readMasterMaterial(tx,owner,id)) materialError('NOT_FOUND',404);
    const result = await tx.execute(sql`SELECT revision,created_at AS "createdAt", document->>'title' AS title
      FROM master_material_revisions WHERE material_id=${id} ORDER BY revision DESC`);
    return { revisions:result.rows };
  }));
  app.get(path+'/:id/usage',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {id}=parseBody(pathId,req.params);
    if (!await readMasterMaterial(tx,owner,id)) materialError('NOT_FOUND',404);
    const result = await tx.execute(sql`SELECT m.id, m.revision,r.document->>'title' AS title FROM master_materials m
      JOIN master_material_revisions r ON r.material_id=m.id AND r.revision=m.revision
      WHERE m.owner_id=${owner} AND (
        r.document->'links' @> ${JSON.stringify([{id}])}::jsonb OR
        r.document->'placements' @> ${JSON.stringify([{npc:{id}}])}::jsonb)
      ORDER BY title,m.id`);
    const adventures=await tx.execute(sql`SELECT p.id,r.revision,r.document->>'title' AS title,false AS published
      FROM adventure_projects p JOIN adventure_revisions r ON r.adventure_id=p.id AND r.revision=p.revision
      WHERE p.owner_id=${owner} AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.document->'nodes') n WHERE n->'materials' @> ${JSON.stringify([{id}])}::jsonb)
      UNION ALL SELECT p.id,a.revision,r.document->>'title',true FROM adventure_projects p
      JOIN adventure_publications a ON a.adventure_id=p.id JOIN adventure_revisions r ON r.adventure_id=p.id AND r.revision=a.revision
      WHERE p.owner_id=${owner} AND a.materials @> ${JSON.stringify([{id}])}::jsonb ORDER BY title,revision`);
    return { materials:result.rows,adventures:adventures.rows };
  }));
  app.get(path+'/:id/image',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {id}=parseBody(pathId,req.params);
    const material=await readMasterMaterial(tx,owner,id,parseBody(imageQuery,req.query).revision);
    if (!material?.image) materialError('NOT_FOUND',404);
    rep.type('image/webp');
    return Buffer.from(material.image.slice('data:image/webp;base64,'.length),'base64');
  }));
  app.get(path+'/:id/cover',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {id}=parseBody(pathId,req.params);
    const material=await readMasterMaterial(tx,owner,id,parseBody(imageQuery,req.query).revision);
    if(!material?.coverImage)materialError('NOT_FOUND',404);
    rep.type('image/webp');
    return Buffer.from(material.coverImage.slice('data:image/webp;base64,'.length),'base64');
  }));
  app.get(path+'/:id/thumbnail',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {id}=parseBody(pathId,req.params);
    const material=await readMasterMaterial(tx,owner,id,parseBody(imageQuery,req.query).revision);
    const pin=material?.mapPins[0];
    if (!pin) materialError('NOT_FOUND',404);
    const [row]=await tx.select({document:mapRevisions.document}).from(mapProjects).innerJoin(mapRevisions,eq(mapRevisions.projectId,mapProjects.id))
      .where(and(eq(mapProjects.id,pin.id),eq(mapProjects.ownerId,owner),eq(mapRevisions.revision,pin.revision)));
    if (!row) materialError('NOT_FOUND',404);
    rep.type('image/webp');
    return mapThumbnail(pin.id+':'+pin.revision+':'+pin.projection,{...await hydrateMapDocument(tx, owner, row.document),projection:pin.projection});
  }));
  app.post(path,options,(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const input=parseBody(create,req.body);
    const material=await createMasterMaterial(tx,owner,input.document,input.id);
    rep.code(201);
    return {material};
  }));
  app.put(path+'/:id',options,(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {id}=parseBody(pathId,req.params);
    const input=parseBody(save,req.body);
    return {material:await saveMasterMaterial(tx,owner,id,input.expectedRevision,input.document)};
  }));
  app.post(path+'/:id/duplicate',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {id}=parseBody(pathId,req.params);
    const input=parseBody(z.strictObject({id:z.uuid(),revision:z.int().positive().max(2147483646),title:z.string().trim().min(1).max(120)}),req.body);
    const source=await readMasterMaterial(tx,owner,id,input.revision);
    if (!source) materialError('NOT_FOUND',404);
    const document={ ...editableMaterial(source),title:input.title,archived:false,favorite:false };
    const material=await createMasterMaterial(tx,owner,document,input.id,source);
    rep.code(201);
    return {material};
  }));
}
