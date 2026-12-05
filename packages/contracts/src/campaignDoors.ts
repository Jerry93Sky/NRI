import { z } from 'zod';

export const doorIllustrations = ['hearth', 'gothic', 'victorian', 'orbital', 'neon', 'salvage'] as const;
export const doorGenres = ['fantasy', 'science-fiction', 'modern'] as const;
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const light = { lightColor: color, lightIntensity: z.int().min(0).max(100) };
const common = { genre: z.enum(doorGenres).nullable() };

export const campaignDoorSchema = z.discriminatedUnion('mode', [
  z.strictObject({ ...common, ...light, mode: z.literal('illustrated'), illustration: z.enum(doorIllustrations) }),
  z.strictObject({
    ...common, ...light, mode: z.literal('studio'),
    base: z.enum(['planked', 'panelled', 'vault']),
    frame: z.enum(['square', 'arched', 'bevelled']),
    material: z.enum(['timber', 'brushed-metal', 'frosted-glass']),
    hardware: z.enum(['ring', 'lever', 'pull']),
    symbol: z.enum(['none', 'sun', 'compass', 'keyhole']),
    ornament: z.enum(['none', 'rivets', 'inlay']),
    leafColor: color, frameColor: color, trimColor: color,
  }),
  z.strictObject({ ...common, ...light, mode: z.literal('image') }),
]);
export type CampaignDoor = z.infer<typeof campaignDoorSchema>;

export const campaignDoorDraftSchema = z.strictObject({
  appearance: campaignDoorSchema,
  image: z.string().max(120_000).regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/).optional(),
}).refine(value => !value.image || value.appearance.mode === 'image');
export type CampaignDoorDraft = z.infer<typeof campaignDoorDraftSchema>;

export const campaignDoorPatchSchema = z.strictObject({
  door: campaignDoorDraftSchema,
  expectedVersion: z.int().positive(),
});

export const defaultCampaignDoor: CampaignDoor = {
  mode: 'illustrated', genre: null, illustration: 'hearth', lightColor: '#ffc87e', lightIntensity: 100,
};

const studioBase = {
  mode: 'studio', base: 'planked', frame: 'arched', material: 'timber', hardware: 'ring',
  symbol: 'sun', ornament: 'inlay', leafColor: '#663f2c', frameColor: '#51402f', trimColor: '#dca469',
  lightColor: '#ffc87e', lightIntensity: 65,
} as const;

export function suggestedCampaignDoor(genre: CampaignDoor['genre']): Extract<CampaignDoor, {mode: 'studio'}> {
  if (genre === 'science-fiction') return {
    ...studioBase, genre, base: 'vault', frame: 'bevelled', material: 'brushed-metal', hardware: 'pull',
    symbol: 'compass', ornament: 'rivets', leafColor: '#425965', frameColor: '#2c3d4d', trimColor: '#80d2da', lightColor: '#79e9ed',
  };
  if (genre === 'modern') return {
    ...studioBase, genre, base: 'panelled', frame: 'square', material: 'frosted-glass', hardware: 'lever',
    symbol: 'none', ornament: 'none', leafColor: '#527477', frameColor: '#343a37', trimColor: '#d7b988', lightColor: '#fff0bd',
  };
  return { ...studioBase, genre };
}
