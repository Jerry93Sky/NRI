import { mapDocumentSchema, mapLimits, newMap, pinMapDocument, type MapDocument, type MapLayer, type MapPoint } from '@nri/contracts/map-studio';
import { moveElements, uid } from './editorModel';
import { roomSelection } from './openingEditing';
import { selectionFrame } from './selectionTransform';

export type MapClipboard = {
  ownerId: string; layers: MapLayer[]; resources: NonNullable<MapDocument['resources']>;
  elements: MapDocument['elements']; lights: MapDocument['lighting']['lights'];
};
export function captureSelection(ownerId: string, doc: MapDocument, selection?: ReadonlySet<string>): MapClipboard {
  const ids = selection && roomSelection(doc, selection);
  const locked = new Set(doc.layers.filter(l => l.locked).map(l => l.id));
  const elements = doc.elements.filter(e => !ids || ids.has(e.id) && !locked.has(e.layer) && !e.locked);
  const lights = doc.lighting.lights.filter(l => !ids || ids.has(l.id) && !locked.has('LIGHTING'));
  const layerIds = new Set(elements.map(e => e.layer));
  if (lights.length) layerIds.add('LIGHTING');
  return { ownerId, elements, lights, layers: doc.layers.filter(l => layerIds.has(l.id)),
    resources: (doc.resources ?? []).filter(resource => elements.some(item => item.resourceId === resource.id)) };
}

type ClipboardError = 'locked' | 'visibility' | 'capacity' | 'fit' | 'empty';
type Paste = { document: MapDocument; ids: Set<string> } | { error: ClipboardError };
export function pasteSelection(doc: MapDocument, clip: MapClipboard, at?: MapPoint | 'original'): Paste {
  if (!clip.elements.length && !clip.lights.length) return { error: 'empty' };
  for (const source of clip.layers) {
    const dest = doc.layers.find(l => l.id === source.id);
    if (!dest || dest.locked) return { error: 'locked' };
    if ((source.private && !dest.private) || (!source.visible && dest.visible) || (source.opacity === 0 && dest.opacity > 0)) return { error: 'visibility' };
  }
  if (doc.elements.length + clip.elements.length > mapLimits.elements || doc.lighting.lights.length + clip.lights.length > 16) return { error: 'capacity' };
  const remap = new Map(clip.elements.map(item => [item.id, uid()]));
  const runs = new Map<string, string>();
  for (const e of clip.elements) {
    if (e.kind !== 'BARRIER' || !e.wallRunId || runs.has(e.wallRunId)) continue;
    if (clip.elements.some(other => other !== e && other.kind === 'BARRIER' && e.wallRunId === other.wallRunId)) runs.set(e.wallRunId, uid());
  }
  const groups = new Map([...new Set(clip.elements.flatMap(e => e.groupId ? [e.groupId] : []))].map(id => [id, uid()]));
  const resources = [...doc.resources ?? []], resourceIds = new Map<string, string>();
  for (const resource of clip.resources) {
    const existing = resources.find(item => item.id === resource.id);
    if (existing && JSON.stringify(existing) === JSON.stringify(resource)) { resourceIds.set(resource.id, resource.id); continue; }
    const id = existing ? uid() : resource.id;
    resources.push({ ...resource, id }); resourceIds.set(resource.id, id);
  }
  const copies = clip.elements.map(e => ({ ...e, id: remap.get(e.id)!, groupId: e.groupId ? groups.get(e.groupId) : undefined,
    resourceId: e.resourceId ? resourceIds.get(e.resourceId) : undefined, roomId: e.roomId ? remap.get(e.roomId) : undefined,
    ...(e.kind === 'BARRIER' ? { wallRunId: e.wallRunId ? runs.get(e.wallRunId) : undefined } : {}) }));
  const lights = clip.lights.map(light => ({ ...light, id: uid() }));
  const ids = new Set([...copies, ...lights].map(e => e.id));
  const next = { ...doc, ...(resources.length ? { resources } : {}), lighting: { ...doc.lighting, lights: [...doc.lighting.lights, ...lights] }, elements: [...doc.elements, ...copies] };
  const frame = at && at !== 'original' ? selectionFrame(copies, lights) : null;
  const delta = at && at !== 'original' && frame ? { x: at.x - frame.center.x, y: at.y - frame.center.y } : { x: doc.grid.size / 2, y: doc.grid.size / 2 };
  const fixedIds = new Set<string>(copies.filter(e => e.locked).map(e => e.id));
  const movable = fixedIds.size ? { ...next, elements: next.elements.map(e => fixedIds.has(e.id) ? { ...e, locked: false } : e) } : next;
  const moved = at === 'original' ? movable : moveElements(movable, ids, delta.x, delta.y);
  const displaced = fixedIds.size ? { ...moved, elements: moved.elements.map(e => fixedIds.has(e.id) ? { ...e, locked: true } : e) } : moved;
  if (new Blob([JSON.stringify(pinMapDocument(displaced))]).size > mapLimits.documentBytes || !mapDocumentSchema.safeParse(displaced).success) return { error: 'fit' };
  return { document: displaced, ids };
}

export function makePrefab(title: string, doc: MapDocument, clip: MapClipboard): Paste {
  const blank = newMap(title, doc.width, doc.height);
  const target: MapDocument = { ...blank, projection: doc.projection, grid: doc.grid, ground: doc.ground,
    library: { folder: '', category: '', tags: [], favorite: false, prefab: true },
    layers: doc.layers.map(l => ({ ...l, locked: false })) };
  const result = pasteSelection(target, clip, 'original');
  return 'error' in result ? result : { ...result, document: { ...result.document, layers: doc.layers } };
}
