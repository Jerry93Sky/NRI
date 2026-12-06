import { z } from 'zod';

export const sheetImageSchema = z.string().max(90000).regex(/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/).nullable();
export const sheetProfileContentSchema = z.strictObject({
  biography: z.string().max(8000).refine(value => !/[\u0000\uD800-\uDFFF]/u.test(value)),
  portrait: sheetImageSchema,
  tokenImage: sheetImageSchema.optional(),
  columns: z.union([z.literal(1), z.literal(2)]),
});
export const sheetProfileSchema = sheetProfileContentSchema.extend({ revision: z.int().nonnegative().max(2147483647) });
export type SheetProfile = z.infer<typeof sheetProfileSchema>;
export type SheetProfileContent = z.infer<typeof sheetProfileContentSchema>;
export const defaultSheetProfile: SheetProfile = { biography: '', portrait: null, tokenImage: null, columns: 1, revision: 0 };
