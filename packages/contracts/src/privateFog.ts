import { z } from 'zod';

const axis = z.int().positive().max(1280);
const encoded = (maximum: number) => z.string().max(maximum).regex(/^[A-Za-z0-9+/]*={0,2}$/);
export const layeredFogMedia = 'application/vnd.everdoor.fog-layers+json';
export const layeredFogPacketSchema = z.strictObject({
  receipt: z.uuid(), base: z.uuid().nullable(), width: axis, height: axis,
  layout: z.strictObject({
    width: z.int().positive().max(16384), height: z.int().positive().max(16384),
    cellSize: z.int().min(32).max(256), columns: z.int().positive().max(64), rows: z.int().positive().max(64),
    bytes: z.int().positive().max(512),
  }),
  known: encoded(684), visible: encoded(684), discovery: encoded(10 * 1024 * 1024),
  tones: z.array(z.tuple([z.int().min(0).max(4095), z.number().min(0).max(16),
    z.number().min(0).max(16), z.number().min(0).max(16), z.boolean()])).max(4096),
}).refine(({ layout }) => layout.columns === Math.ceil(layout.width / layout.cellSize) &&
  layout.rows === Math.ceil(layout.height / layout.cellSize) && layout.bytes === Math.ceil(layout.rows * layout.columns / 8));

export type LayeredFogPacket = z.infer<typeof layeredFogPacketSchema>;
