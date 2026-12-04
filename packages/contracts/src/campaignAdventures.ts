import { z } from 'zod';

const id = z.uuid();
export const questStages = ['UNAVAILABLE', 'AVAILABLE', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'FAILED', 'CANCELLED'] as const;
export const audienceSchema = z.discriminatedUnion('scope', [
  z.object({scope:z.literal('GM')}).strict(),
  z.object({scope:z.literal('PARTY')}).strict(),
  z.object({scope:z.literal('SELECTED'), users:z.array(id).min(1).max(64).refine(ids=>new Set(ids).size===ids.length)}).strict(),
]);
export type AdventureAudience = z.infer<typeof audienceSchema>;
export const cardLayoutSchema = z.object({
  x:z.number().int().min(0).max(90), y:z.number().int().min(0).max(90),
  width:z.number().int().min(10).max(100), height:z.number().int().min(10).max(100),
  order:z.number().int().min(0).max(100),
}).strict().refine(v=>v.x+v.width<=100 && v.y+v.height<=100, 'The card must fit on the board');
export type CardLayout = z.infer<typeof cardLayoutSchema>;
export const chronicleSchema = z.object({
  id, title:z.string().trim().min(1).max(120), body:z.string().max(8000), gmNotes:z.string().max(4000),
  gameDate:z.string().max(80), session:z.number().int().min(1).max(10000), published:z.boolean(),
  audience:audienceSchema, related:z.array(id).max(32), nodeId:id.nullable(),
}).strict();
export type ChronicleEntry = z.infer<typeof chronicleSchema>;
export const directorActionSchema = z.discriminatedUnion('type', [
  z.object({type:z.literal('ACTIVATE'), nodeId:id, sceneId:id.optional()}).strict(),
  z.object({type:z.literal('SPAWN_PLAYER'),materialId:id,placementId:id,playerId:id}).strict(),
  z.object({type:z.literal('LAUNCH'), materialId:id}).strict(),
  z.object({type:z.literal('EDIT_MATERIAL'),materialId:id,title:z.string().trim().min(1).max(120),
    publicText:z.string().max(16000),gmNotes:z.string().max(16000)}).strict(),
  z.object({type:z.literal('REVEAL'), materialId:id, audience:audienceSchema}).strict(),
  z.object({type:z.literal('QUEST'), materialId:id, stage:z.enum(questStages), goals:z.array(z.string().trim().min(1).max(500)).max(32)}).strict(),
  z.object({type:z.literal('LAYOUT'), materialId:id, layout:cardLayoutSchema.nullable()}).strict(),
  z.object({type:z.literal('CHRONICLE'), entry:chronicleSchema}).strict(),
]);
export const directorCommandSchema = z.object({requestId:id, expectedVersion:z.number().int().positive(),action:directorActionSchema}).strict();
export const adventureDeploySchema = z.object({requestId:id,title:z.string().trim().min(1).max(80).optional(),campaignId:id.optional()}).strict();
export type DirectorAction = z.infer<typeof directorActionSchema>;
export type QuestStage = typeof questStages[number];

const publicMaterialSchema = z.object({
  id, kind:z.string(), title:z.string(), publicText:z.string(), image:z.string().nullable(),
  stage:z.enum(questStages).nullable(), goals:z.array(z.string()), layout:cardLayoutSchema.nullable(),
}).strict();
export type PublicMaterial = z.infer<typeof publicMaterialSchema>;
const publicEntrySchema = chronicleSchema.pick({id:true,title:true,body:true,gameDate:true,session:true});
const memberSchema = z.object({id,name:z.string()});
const nodeSchema = z.object({boards:z.array(z.object({id,title:z.string(),projection:z.enum(['TOP_DOWN','DIMETRIC'])})).default([]),id,title:z.string(),chapter:z.string(),publicText:z.string(),gmNotes:z.string(),materials:z.array(id),sceneId:id.nullable()});
const edgeSchema = z.object({from:id,to:id,title:z.string(),condition:z.string()});
const directorMaterialSchema = publicMaterialSchema.extend({
  relatedIds:z.array(id).default([]),gmNotes:z.string(),audience:audienceSchema,launched:z.boolean(),details:z.string(),
  spawns:z.array(z.object({id,label:z.string(),x:z.number(),y:z.number()})),
}).strict();
export const campaignAdventureViewSchema = z.discriminatedUnion('view', [
  z.object({view:z.literal('PLAYER'),handouts:z.array(publicMaterialSchema),chronicle:z.array(publicEntrySchema)}).strict(),
  z.object({view:z.literal('DIRECTOR'),version:z.number().int().positive(),title:z.string(),revision:z.number(),
    currentNodeId:id,nodes:z.array(nodeSchema),edges:z.array(edgeSchema),members:z.array(memberSchema),
    materials:z.array(directorMaterialSchema),chronicle:z.array(chronicleSchema)}).strict(),
]);
export type CampaignAdventureView = z.infer<typeof campaignAdventureViewSchema>;
export type DirectorView = Extract<CampaignAdventureView,{view:'DIRECTOR'}>;
export type CampaignNode = DirectorView['nodes'][number];

export function visibleToPlayer(audience: AdventureAudience, userId:string) {
  return audience.scope === 'PARTY' || (audience.scope === 'SELECTED' && audience.users.includes(userId));
}
