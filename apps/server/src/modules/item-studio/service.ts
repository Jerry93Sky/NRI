import { sql } from 'drizzle-orm';
import { itemDocumentSchema,validateItemPolicy,type ItemDocument,type ItemRecord } from '@nri/contracts/item-studio';
import type { Transaction } from '../../security/commandAccess.js';
import { verifyImage } from '../map-studio/resources.js';
import { publishedPackage, RulesFault } from '../rulesets/packages.js';

export function itemFault(code:string,statusCode:number):never {
  throw Object.assign(new Error(code),{code,statusCode});
}
const columns=sql`d.id,d.revision,d.document,d.archived,d.favorite,ARRAY(
  SELECT r.revision FROM item_revisions r WHERE r.definition_id=d.id ORDER BY r.revision DESC
) AS published`;
export async function listDefinitions(tx:Transaction,owner:string) {
  const result=await tx.execute<ItemRecord>(sql`SELECT ${columns} FROM item_definitions d
    WHERE d.owner_id=${owner} AND d.campaign_id IS NULL ORDER BY d.updated_at DESC,d.id`);
  return result.rows;
}
export async function listPlayableDefinitions(tx: Transaction, owner: string) {
  const { rows } = await tx.execute<ItemRecord>(sql`SELECT d.id,p.revision,p.document,d.archived,d.favorite,ARRAY[p.revision] AS published
    FROM item_definitions d JOIN LATERAL (
      SELECT revision,document FROM item_revisions WHERE definition_id=d.id ORDER BY revision DESC LIMIT 1
    ) p ON true
    WHERE d.owner_id=${owner} AND d.campaign_id IS NULL AND NOT d.archived ORDER BY d.updated_at DESC,d.id`);
  return rows;
}
export async function readDefinition(tx:Transaction,owner:string,id:string,lock=false) {
  const result=await tx.execute<ItemRecord>(sql`SELECT ${columns} FROM item_definitions d
    WHERE d.owner_id=${owner} AND d.id=${id} AND d.campaign_id IS NULL ${lock?sql`FOR UPDATE OF d`:sql``}`);
  return result.rows[0]??itemFault('NOT_FOUND',404);
}
export async function getPublishedItemForGrant(tx:Transaction,ownerId:string,definitionId:string,revision:number,
  options?:{publishedRelease?:true;campaignId?:string}):Promise<ItemDocument>{
  const {rows}=await tx.execute<{document:ItemDocument}>(sql`SELECT r.document FROM item_revisions r
    JOIN item_definitions d ON d.id=r.definition_id WHERE r.definition_id=${definitionId} AND r.revision=${revision}
    AND ((d.owner_id=${ownerId} AND d.campaign_id IS NULL) OR d.campaign_id=${options?.campaignId??null}::uuid)
    AND (${options?.publishedRelease===true} OR NOT d.archived) FOR SHARE OF d`);
  return rows[0]?.document??itemFault('NOT_FOUND',404);
}
export async function checkItemDraft(tx:Transaction,owner:string,doc:ItemDocument,publishing:boolean) {
  if(doc.image)await verifyImage(doc.image);
  let rules=null;
  if(doc.rulesPin){
    try{rules=await publishedPackage(tx,doc.rulesPin,{owner});}
    catch(error){if(error instanceof RulesFault)itemFault(error.code,error.status);throw error;}
    if(!rules.itemPolicy)itemFault('ITEM_POLICY_REQUIRED',422);
  }
  if(publishing&&!validateItemPolicy(doc,rules))itemFault('ITEM_POLICY_MISMATCH',422);
}
export async function publishItem(tx:Transaction,owner:string,id:string,revision:number) {
  const current=await readDefinition(tx,owner,id,true);
  if(current.archived)itemFault('ITEM_ARCHIVED',409);
  if(current.revision!==revision)itemFault('REVISION_CONFLICT',409);
  if(!current.published.includes(revision)){
    const document=itemDocumentSchema.parse(current.document);
    await checkItemDraft(tx,owner,document,true);
    await tx.execute(sql`INSERT INTO item_revisions(definition_id,revision,document) VALUES (
      ${id},${revision},${JSON.stringify(document)}::jsonb)`);
  }
  return readDefinition(tx,owner,id);
}
