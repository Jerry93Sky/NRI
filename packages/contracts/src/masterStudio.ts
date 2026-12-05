import { z } from 'zod';
import { createCharacterTemplateSchema } from '@nri/contracts/character-persistence';

export const materialKinds = ['MAP', 'LOCATION', 'NPC', 'NPC_GROUP', 'QUEST', 'ENCOUNTER', 'EVENT', 'DIALOGUE', 'NOTE', 'DOCUMENT', 'IMAGE', 'CLUE', 'SITUATION'] as const;
const clean = (max: number) => z.string().max(max).regex(/^[^\u0000\uD800-\uDFFF]*$/u);
const short = clean(120).trim().min(1);
export const materialPinSchema = z.strictObject({ id: z.uuid(), revision: z.int().positive().max(2147483646) });
export const masterMapPinSchema = materialPinSchema.extend({ projection: z.enum(['TOP_DOWN', 'DIMETRIC']) });
const placementSchema = z.strictObject({
  id: z.uuid(), label: short, kind: z.enum(['NPC', 'SPAWN','DECOR']), npc: materialPinSchema.nullable().default(null),
  allegiance: z.enum(['ALLY','HOSTILE','NEUTRAL']).optional(), rotation:z.number().min(-180).max(180).optional(), scale:z.number().min(0.5).max(3).optional(),
  x: z.number().min(0).max(8192), y: z.number().min(0).max(8192), hidden: z.boolean().default(false),
}).refine(row => row.kind === 'NPC' ? row.npc !== null : row.npc === null);
const lines = z.array(clean(500).trim().min(1)).max(32).default([]);
const image = z.string().max(128 * 1024).regex(/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/);
export const documentTemplates=['LETTER','DIARY','NOTICE','NOTE','SCROLL','TECHNICAL'] as const;
export const materialDocumentSchema = z.strictObject({
  kind: z.enum(materialKinds), title: short, publicText: clean(16000).default(''), gmNotes: clean(16000).default(''),
  folder: clean(80).default(''), tags: z.array(clean(32).trim().min(1)).max(16).default([]),
  favorite: z.boolean().default(false), archived: z.boolean().default(false),
  links: z.array(materialPinSchema).max(64).default([]), mapPins: z.array(masterMapPinSchema).max(12).default([]),
  characterPin: materialPinSchema.nullable().default(null), image: image.nullable().default(null), coverImage:image.nullable().optional(),
  locationSecrets:clean(6000).optional(),
  subtype: clean(100).default(''), role: clean(250).default(''), motivation: clean(1000).default(''),
  appearance:clean(3000).optional(), biography:clean(6000).optional(), personality:clean(3000).optional(),
  relationships:clean(3000).optional(), documentTemplate:z.enum(documentTemplates).optional(),
  conditions: lines, goals: lines, outcomes: lines, actions: lines,
  loot: z.strictObject({name:short,stock:z.array(z.strictObject({definitionId:z.uuid(),revision:z.int().positive(),quantity:z.int().min(1).max(1000)})).min(1).max(16)}).optional(),
  placements: z.array(placementSchema).max(48).default([]),
}).superRefine((d, ctx) => {
  if(d.loot && d.kind!=='ENCOUNTER')ctx.addIssue({code:'custom',message:'Only encounters hold loot',path:['loot']});
  if (d.characterPin && d.kind !== 'NPC') ctx.addIssue({code:'custom', message:'Only NPCs use character sheets', path:['characterPin']});
  if(d.coverImage && d.kind!=='LOCATION')ctx.addIssue({code:'custom',message:'Only locations use a separate cover',path:['coverImage']});
  if (d.placements.length && (d.kind !== 'ENCOUNTER' || d.mapPins.length !== 1))
    ctx.addIssue({code:'custom', message:'Encounter placements require one pinned map', path:['placements']});
  for (const [field, ids] of [['placements',d.placements.map(v=>v.id)], ['links',d.links.map(v=>v.id)], ['mapPins',d.mapPins.map(v=>v.id)]] as const) {
    if (new Set(ids).size !== ids.length) ctx.addIssue({code:'custom', message:'Duplicate resource', path:[field]});
  }
});
export type MaterialKind = typeof materialKinds[number];
export type MaterialPin = z.infer<typeof materialPinSchema>;
export type MaterialDocument = z.infer<typeof materialDocumentSchema>;
export type MasterCharacterSnapshot = z.infer<typeof createCharacterTemplateSchema>;
export type Material = MaterialDocument & MaterialPin & { characterSnapshot: MasterCharacterSnapshot | null };
export type MaterialRow = Pick<Material,'id'|'revision'|'kind'|'title'|'tags'|'folder'|'favorite'|'archived'> & { updatedAt:string; hasImage:boolean; hasCover?:boolean; mapPreview:string|null; usageCount?:number; excerpt?:string };
export function editableMaterial(value: Material): MaterialDocument {
  const { id: _id, revision: _revision, characterSnapshot: _snapshot, ...document } = value;
  return document;
}
