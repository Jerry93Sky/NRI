import { eq } from 'drizzle-orm';
import { environmentSchema } from '@nri/contracts/spatial';
import { spatialDemoCampaignId } from '../../config/runtime.js';
import { sceneEnvironment } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';

// Called after resolving the scene and campaign. Floor membership is server state.
export async function floorMatch(tx:Transaction, campaignId:string, sceneId:string) {
  if(campaignId!==spatialDemoCampaignId) return (_a:string,_b:string)=>true;
  const [row]=await tx.select({document:sceneEnvironment.document}).from(sceneEnvironment)
    .where(eq(sceneEnvironment.sceneId,sceneId));
  const upper=new Set(environmentSchema.shape.upstairs.parse((row?.document as {upstairs?:unknown})?.upstairs));
  return (a:string,b:string)=>upper.has(a)===upper.has(b);
}
