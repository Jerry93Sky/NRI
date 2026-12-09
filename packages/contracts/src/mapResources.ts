import { z } from 'zod';

const webp = z.string().max(128 * 1024).regex(/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/);
const normalized = z.number().min(0).max(1);
export const mapMediaCategory = z.enum(['FOREST', 'ROADS_WATER', 'VILLAGE', 'INTERIORS', 'DUNGEON', 'OTHER']);
export const mapMediaReference = z.strictObject({ assetId: z.uuid(), version: z.int().positive().max(2147483647) });
export const importedMapResourceSchema = z.strictObject({
  id: z.uuid(), name: z.string().trim().min(1).max(64), kind: z.enum(['PROP', 'MATERIAL']),
  top: webp, dimetric: webp.optional(),
  anchorX: normalized.optional(), anchorY: normalized.optional(),
  width: z.number().min(1).max(4096), depth: z.number().min(1).max(4096), elevation: z.number().min(0).max(512),
  tags: z.array(z.string().trim().min(1).max(32)).max(8).optional(),
  rights: z.enum(['OWNED', 'AUTHORIZED']),
  category: mapMediaCategory.optional(), nameRu: z.string().trim().min(1).max(64).optional(), media: mapMediaReference.optional(),
});
export type ImportedMapResource = z.infer<typeof importedMapResourceSchema>;

export const mapMediaItemSchema = importedMapResourceSchema.omit({ id: true, top: true, dimetric: true, media: true }).extend({
  assetId: z.uuid(), version: z.int().positive(), editable: z.boolean(), paired: z.boolean(),
  favorite: z.boolean(), usedAt: z.iso.datetime().nullable(), checksum: z.string().regex(/^[0-9a-f]{64}$/),
});
export const mapMediaCatalogSchema = z.strictObject({ items: z.array(mapMediaItemSchema).max(48), nextOffset: z.int().nonnegative().nullable() });
export type MapMediaItem = z.infer<typeof mapMediaItemSchema>;
