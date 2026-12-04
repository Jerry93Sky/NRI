import {z} from 'zod';
export const styleSchema=z.object({color:z.string().regex(/^#[0-9a-f]{6}$/i),borderColor:z.string().regex(/^#[0-9a-f]{6}$/i),
  width:z.number().min(.25).max(100),height:z.number().min(.25).max(100),opacity:z.number().min(0).max(1),
  showName:z.boolean(),marker:z.string().max(24),auraRadius:z.number().min(0).max(32)});
export const presetsSchema=z.array(z.object({name:z.string().min(1).max(48),style:styleSchema})).max(32);
export type Preset=z.infer<typeof presetsSchema>[number];
const record=z.object({favorite:z.boolean(),folder:z.string().max(48),category:z.string().max(48),opened:z.number()});
export const sceneShelfSchema=z.record(z.string(),record);
export type SceneShelfEntries=z.infer<typeof sceneShelfSchema>;