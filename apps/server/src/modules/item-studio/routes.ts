import {randomUUID} from 'node:crypto';
import type {FastifyInstance,FastifyRequest,FastifyReply} from 'fastify';
import {sql,and,eq} from 'drizzle-orm';
import {z} from 'zod';
import {itemDocumentSchema} from '@nri/contracts/item-studio';
import {db} from '../../db/index.js';
import {rulesetProjects,rulesetVersions} from '../../db/schema.js';
import {cookieName} from '../../config/runtime.js';
import {digest,parseBody} from '../../security/access.js';
import {commandSessionIsActive,lockCommandSession,type Transaction} from '../../security/commandAccess.js';
import {publishedPin} from '../rulesets/packages.js';
import {checkItemDraft,getPublishedItemForGrant,itemFault,listDefinitions,listPlayableDefinitions,publishItem,readDefinition} from './service.js';
import {editions,policyView,sampleEdition} from './examples.js';

async function personal<T>(request:FastifyRequest,reply:FastifyReply,action:(tx:Transaction,owner:string)=>Promise<T>){
  reply.header('Cache-Control','private, no-store');
  const cookie=request.cookies[cookieName];if(!cookie)itemFault('UNAUTHENTICATED',401);
  const hash=digest(cookie);
  return db.transaction(async tx=>{
    const actor=await lockCommandSession(tx,hash);if(!actor)itemFault('UNAUTHENTICATED',401);
    const result=await action(tx,actor.userId);
    if(!await commandSessionIsActive(tx,hash))itemFault('UNAUTHENTICATED',401);
    return result;
  });
}
const library='/api/item-studio/definitions';
const ref=z.strictObject({id:z.uuid()});
const version=z.int().positive().max(2147483645);
const revision=z.strictObject({expectedRevision:version});
const create=z.strictObject({id:z.uuid(),document:itemDocumentSchema});
const locale=z.strictObject({language:z.enum(['ru','en']).optional()});
const options={bodyLimit:224*1024};
function recordId(req:FastifyRequest){return parseBody(ref,req.params).id;}

export function registerItemStudioRoutes(app:FastifyInstance){
  app.get(library,(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {view}=parseBody(z.object({view:z.literal('published').optional()}),req.query);
    return {items:await (view==='published'?listPlayableDefinitions(tx,owner):listDefinitions(tx,owner))};
  }));
  app.get('/api/item-studio/examples',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {language}=parseBody(locale,req.query),ru=language==='ru';
    const own=await tx.select({definition:rulesetVersions.definition}).from(rulesetVersions)
      .innerJoin(rulesetProjects,eq(rulesetProjects.id,rulesetVersions.projectId))
      .where(and(eq(rulesetProjects.ownerId,owner),eq(rulesetProjects.archived,false)));
    return {editions:editions.map(key=>sampleEdition(key,ru)),
      personal:own.filter(v=>v.definition.itemPolicy).map(v=>policyView(publishedPin(v.definition),v.definition))};
  }));
  app.post('/api/item-studio/examples/:edition',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {edition}=parseBody(z.strictObject({edition:z.enum(editions)}),req.params);
    const {language}=parseBody(locale,req.body??{});
    const sample=sampleEdition(edition,language==='ru');
    const ids:string[]=[];
    for(const [index,doc] of sample.examples.entries()){
      const sampleKey=[edition,language??'en',index].join('-');
      const inserted=await tx.execute<{id:string}>(sql`INSERT INTO item_definitions(id,owner_id,document,sample_key)
        VALUES (${randomUUID()},${owner},${JSON.stringify(doc)}::jsonb,${sampleKey})
        ON CONFLICT(owner_id,sample_key) DO NOTHING RETURNING id`);
      const id=inserted.rows[0]?.id;
      if(id){await publishItem(tx,owner,id,1);ids.push(id);}
      else{const current=await tx.execute<{id:string}>(sql`SELECT id FROM item_definitions WHERE owner_id=${owner} AND sample_key=${sampleKey}`);ids.push(current.rows[0]!.id);}
    }
    return {ids};
  }));
  app.post(library,options,(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const input=parseBody(create,req.body);
    await checkItemDraft(tx,owner,input.document,false);
    const result=await tx.execute(sql`INSERT INTO item_definitions(id,owner_id,document) VALUES (
      ${input.id},${owner},${JSON.stringify(input.document)}::jsonb) ON CONFLICT DO NOTHING RETURNING id`);
    if(!result.rows.length)itemFault('REVISION_CONFLICT',409);
    rep.code(201);return {item:await readDefinition(tx,owner,input.id)};
  }));
  app.get(library+'/:id',(req,rep)=>personal(req,rep,async(tx,owner)=>({item:await readDefinition(tx,owner,recordId(req))})));
  app.put(library+'/:id',options,(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const input=parseBody(revision.extend({document:itemDocumentSchema}),req.body),id=recordId(req);
    const current=await readDefinition(tx,owner,id,true);
    if(current.revision!==input.expectedRevision||current.archived)itemFault('REVISION_CONFLICT',409);
    await checkItemDraft(tx,owner,input.document,false);
    await tx.execute(sql`UPDATE item_definitions SET document=${JSON.stringify(input.document)}::jsonb,
      revision=revision+1,updated_at=now() WHERE id=${id}`);
    return {item:await readDefinition(tx,owner,id)};
  }));
  app.patch(library+'/:id',options,(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const input=parseBody(revision.extend({archived:z.boolean().optional(),favorite:z.boolean().optional()})
      .refine(i=>i.archived!==undefined||i.favorite!==undefined),req.body),id=recordId(req);
    const current=await readDefinition(tx,owner,id,true);
    if(current.revision!==input.expectedRevision)itemFault('REVISION_CONFLICT',409);
    await tx.execute(sql`UPDATE item_definitions SET archived=${input.archived??current.archived},favorite=${input.favorite??current.favorite},
      revision=revision+1,updated_at=now() WHERE id=${id}`);
    return {item:await readDefinition(tx,owner,id)};
  }));
  app.post(library+'/:id/publish',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const {expectedRevision}=parseBody(revision,req.body);
    return {item:await publishItem(tx,owner,recordId(req),expectedRevision)};
  }));
  app.get(library+'/:id/revisions/:revision',(req,rep)=>personal(req,rep,async(tx,owner)=>{
    const p=parseBody(ref.extend({revision:z.coerce.number().int().positive()}),req.params);
    return {document:await getPublishedItemForGrant(tx,owner,p.id,p.revision,{publishedRelease:true})};
  }));
}
