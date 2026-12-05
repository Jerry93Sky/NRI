import { z } from 'zod';
import { documentTemplates } from '@nri/contracts/master-studio';

const id = z.uuid();
const safeText=(size:number)=>z.string().max(size).regex(/^[^\u0000\uD800-\uDFFF]*$/u);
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
  layout:cardLayoutSchema.nullable().optional(),id, title:z.string().trim().min(1).max(120), body:z.string().max(8000), gmNotes:z.string().max(4000),
  gameDate:z.string().max(80), session:z.number().int().min(1).max(10000), published:z.boolean(),
  audience:audienceSchema, related:z.array(id).max(32), nodeId:id.nullable(),
}).strict();
export type ChronicleEntry = z.infer<typeof chronicleSchema>;
export const campaignDocumentTemplateSchema=z.enum(documentTemplates);
export const campaignImportKinds=['DOCUMENT','NOTE','CLUE','IMAGE','NPC','QUEST','EVENT','DIALOGUE','SITUATION','LOCATION','MAP','NPC_GROUP'] as const;
export const releasePreviewSchema=z.strictObject({
  adventureId:id,current:z.int(),selected:z.int(),available:z.array(z.int()),changes:z.array(z.strictObject({
    entity:z.enum(['MATERIAL','SCENE','TRANSITION','ADVENTURE']),label:z.string(),change:z.enum(['ADDED','CHANGED','REMOVED']),
    before:z.string(),after:z.string(),fields:z.array(z.string()),conflict:z.boolean(),
  })),
});
export type ReleasePreview=z.infer<typeof releasePreviewSchema>;
export const campaignCopyRevisionSchema=z.strictObject({
  version:z.int().positive(),title:z.string(),publicText:z.string(),gmNotes:z.string(),documentTemplate:campaignDocumentTemplateSchema.nullable(),
});
export type CampaignCopyRevision=z.infer<typeof campaignCopyRevisionSchema>;
export const directorActionSchema = z.discriminatedUnion('type', [
  z.strictObject({type:z.literal('CREATE_HANDOUT'),id,kind:z.enum(['CLUE','NOTE','DOCUMENT']),title:safeText(120).trim().min(1),
    publicText:safeText(16000),gmNotes:safeText(16000),audience:audienceSchema}),
  z.strictObject({type:z.literal('ARCHIVE_MATERIAL'),materialId:id,archived:z.boolean()}),
  z.strictObject({type:z.literal('IMPORT'),id,revision:z.int().positive(),place:z.boolean()}),
  z.strictObject({type:z.literal('PIN'),materialId:id,pinned:z.boolean()}),
  z.object({type:z.literal('ACTIVATE'), nodeId:id, sceneId:id.optional()}).strict(),
  z.object({type:z.literal('SPAWN_PLAYER'),materialId:id,placementId:id,playerId:id}).strict(),
  z.object({type:z.literal('LAUNCH'), materialId:id}).strict(),
  z.object({type:z.literal('EDIT_MATERIAL'),materialId:id,title:z.string().trim().min(1).max(120),
    publicText:z.string().max(16000),gmNotes:z.string().max(16000),documentTemplate:campaignDocumentTemplateSchema.nullable().optional()}).strict(),
  z.object({type:z.literal('REVEAL'), materialId:id, audience:audienceSchema}).strict(),
  z.object({type:z.literal('QUEST'), materialId:id, stage:z.enum(questStages), goals:z.array(z.string().trim().min(1).max(500)).max(32)}).strict(),
  z.strictObject({type:z.literal('ENTRY_LAYOUT'),entryId:id,layout:cardLayoutSchema.nullable()}),
  z.object({type:z.literal('LAYOUT'), materialId:id, layout:cardLayoutSchema.nullable()}).strict(),
  z.object({type:z.literal('CHRONICLE'), entry:chronicleSchema}).strict(),
]);
export const directorCommandSchema = z.object({requestId:id, expectedVersion:z.number().int().positive(),action:directorActionSchema}).strict();
export const adventureDeploySchema = z.object({requestId:id,title:z.string().trim().min(1).max(80).optional(),campaignId:id.optional()}).strict();
export type DirectorAction = z.infer<typeof directorActionSchema>;
const livePoint=z.strictObject({x:z.number().min(-32768).max(32768),y:z.number().min(-32768).max(32768)});
const liveReference={id,revision:z.int().positive()};
const liveTarget=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('MAP'),point:livePoint.optional()}),
  z.strictObject({kind:z.literal('CHARACTER'),characterId:id}),
]);
export const livePlacementSourceSchema=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('MANUAL_SHEET'),id,version:z.int().positive()}),
  z.strictObject({kind:z.literal('MATERIAL'),...liveReference,point:livePoint.optional(),hidden:z.boolean().default(false)}),
  z.strictObject({kind:z.literal('CHARACTER'),id,point:livePoint.optional(),hidden:z.boolean().default(false)}),
  z.strictObject({kind:z.literal('ITEM'),...liveReference,quantity:z.int().min(1).max(1000),target:liveTarget}),
  z.strictObject({kind:z.literal('MANUAL_ITEM'),title:safeText(80).trim().min(1),description:safeText(2000),
    quantity:z.int().min(1).max(1000),target:liveTarget}),
]);
export const livePlacementSchema=z.strictObject({sceneId:id,requestId:id,source:livePlacementSourceSchema});
export type LivePlacement=z.infer<typeof livePlacementSchema>;
export type QuestStage = typeof questStages[number];

const publicMaterialSchema = z.object({
  id, kind:z.string(), title:z.string(), publicText:z.string(), image:z.string().nullable(),
  documentTemplate:campaignDocumentTemplateSchema.nullable().default(null),personal:z.boolean().default(false),stage:z.enum(questStages).nullable(), goals:z.array(z.string()), layout:cardLayoutSchema.nullable(),
}).strict();
export type PublicMaterial = z.infer<typeof publicMaterialSchema>;
const publicEntrySchema = chronicleSchema.pick({id:true,title:true,body:true,gameDate:true,session:true,layout:true});
const memberSchema = z.object({id,name:z.string()});
const nodeSchema = z.object({boards:z.array(z.object({id,title:z.string(),projection:z.enum(['TOP_DOWN','DIMETRIC'])})).default([]),id,title:z.string(),chapter:z.string(),publicText:z.string(),gmNotes:z.string(),materials:z.array(id),sceneId:id.nullable()});
const edgeSchema = z.object({from:id,to:id,title:z.string(),condition:z.string()});
const directorMaterialSchema = publicMaterialSchema.extend({
  archived:z.boolean().optional(),sessionOnly:z.boolean().optional(),
  historyCount:z.int().nonnegative().default(0),pinned:z.boolean().default(false),sourceId:id,sourceRevision:z.int().positive(),relatedIds:z.array(id).default([]),gmNotes:z.string(),audience:audienceSchema,launched:z.boolean(),details:z.string(),
  spawns:z.array(z.object({id,label:z.string(),x:z.number(),y:z.number()})),
}).strict();
export const campaignAdventureViewSchema = z.discriminatedUnion('view', [
  z.object({view:z.literal('PLAYER'),handouts:z.array(publicMaterialSchema),chronicle:z.array(publicEntrySchema)}).strict(),
  z.object({view:z.literal('DIRECTOR'),version:z.number().int().positive(),title:z.string(),revision:z.number().nullable(),
    currentNodeId:id.nullable(),nodes:z.array(nodeSchema),edges:z.array(edgeSchema),members:z.array(memberSchema),
    materials:z.array(directorMaterialSchema),chronicle:z.array(chronicleSchema)}).strict(),
]);
export type CampaignAdventureView = z.infer<typeof campaignAdventureViewSchema>;
export type DirectorView = Extract<CampaignAdventureView,{view:'DIRECTOR'}>;
export type CampaignNode = DirectorView['nodes'][number];

export function visibleToPlayer(audience: AdventureAudience, userId:string) {
  return audience.scope === 'PARTY' || (audience.scope === 'SELECTED' && audience.users.includes(userId));
}
