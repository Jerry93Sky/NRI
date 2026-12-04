import { z } from 'zod';

const webp = z.string().max(128 * 1024).regex(/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/);
const normalized = z.number().min(0).max(1);
export const importedMapResourceSchema = z.strictObject({
  id: z.uuid(), name: z.string().trim().min(1).max(64), kind: z.enum(['PROP', 'MATERIAL']),
  top: webp, dimetric: webp.optional(),
  anchorX: normalized.optional(), anchorY: normalized.optional(),
  width: z.number().min(1).max(4096), depth: z.number().min(1).max(4096), elevation: z.number().min(0).max(512),
  tags: z.array(z.string().trim().min(1).max(32)).max(8).optional(),
  rights: z.enum(['OWNED', 'AUTHORIZED']),
});
export type ImportedMapResource = z.infer<typeof importedMapResourceSchema>;
