import { z } from 'zod';

const version = z.int().positive().max(2147483647);
export const lobbyParamsSchema = z.strictObject({ campaignId: z.uuid() });
export const lobbyChangeSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('ready'), ready: z.boolean(), expectedVersion: version }),
  z.strictObject({ action: z.literal('session'), playing: z.boolean(), expectedVersion: version }),
  z.strictObject({ action: z.literal('layout'), sceneFirst: z.boolean(), expectedVersion: version }),
]);
export const lobbyStateSchema = z.strictObject({
  version, sceneFirst: z.boolean(), playing: z.boolean(), ready: z.array(z.uuid()),
});
export type LobbyChange = z.infer<typeof lobbyChangeSchema>;
export type LobbyState = z.infer<typeof lobbyStateSchema>;
