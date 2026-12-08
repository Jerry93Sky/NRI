import { mapDocumentSchema, mapLimits, pinMapDocument, type ImportedMapResource, type MapDocument, type MapLayer } from '@nri/contracts/map-studio';

export function includeMedia(document: MapDocument, input: ImportedMapResource) {
  const entries = document.resources ?? [];
  const existing = entries.find(resource => resource.media && input.media
    ? resource.media.assetId === input.media.assetId && resource.media.version === input.media.version
    : resource.id === input.id && resource.top === input.top && resource.dimetric === input.dimetric);
  if (existing) return { document, resource: existing };
  const id = entries.some(entry => entry.id === input.id) ? crypto.randomUUID() : input.id;
  const resource = { ...input, id };
  const next = { ...document, resources: [...entries, resource] };
  return mapDocumentSchema.safeParse(next).success && new Blob([JSON.stringify(pinMapDocument(next))]).size <= mapLimits.documentBytes - 512
    ? { document: next, resource } : undefined;
}

export function mediaLayer(resource: ImportedMapResource): MapLayer['id'] {
  if (resource.kind === 'MATERIAL') return 'TERRAIN';
  if (resource.tags?.includes('roof')) return 'ROOFS';
  if (resource.tags?.includes('lantern')) return 'DECORATIONS';
  if (resource.category === 'FOREST') return 'NATURE';
  if (resource.category === 'INTERIORS') return 'FURNITURE';
  return 'STRUCTURES';
}
