import {z} from 'zod';
export const sheetProfileSchema=z.strictObject({
  biography:z.string().max(8000).refine(value=>!/[\u0000\uD800-\uDFFF]/u.test(value)),portrait:z.string().max(90000).regex(/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/).nullable(),
  columns:z.union([z.literal(1),z.literal(2)]),revision:z.int().nonnegative()
});
export type SheetProfile=z.infer<typeof sheetProfileSchema>;
export const defaultSheetProfile:SheetProfile={biography:'',portrait:null,columns:1,revision:0};
