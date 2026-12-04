import { z } from 'zod';
import { doorStateSchema } from '@nri/contracts/geometry';

const rowVersion = z.number().int().positive().max(2147483647);

export const playerDoorCommandSchema = z.strictObject({
  tokenId: z.uuid().toLowerCase(),
  state: doorStateSchema.extract(['OPEN', 'CLOSED']),
  expectedVersion: rowVersion,
});

export const playerDoorListSchema = z.strictObject({
  doors: z.array(z.strictObject({
    id: z.uuid(),
    tokenId: z.uuid(),
    state: doorStateSchema,
    version: rowVersion,
    direction: z.enum(['NORTH', 'SOUTH', 'EAST', 'WEST', 'HERE']),
  })),
});

export type PlayerDoorCommand = z.infer<typeof playerDoorCommandSchema>;
export type PlayerDoor = z.infer<typeof playerDoorListSchema>['doors'][number];
