import { mapDocumentSchema, type MapDocument, type MapElement, type MapProjection, type MapSceneAppearance } from '@nri/contracts/map-studio';

type Prop = Extract<MapElement,{kind:'PROP'}>;
export function scenePropAppearance(doc: MapDocument, item: Prop, projection: MapProjection): MapSceneAppearance {
  const resource = item.resourceId ? doc.resources?.find(r => r.id === item.resourceId) : undefined;
  return { asset: item.asset, elevation: item.elevation,
    ...(item.finish ? {finish:item.finish} : {}), ...(item.flipX ? {flipX:true} : {}), ...(item.flipY ? {flipY:true} : {}),
    ...(resource ? { image: projection === 'DIMETRIC' ? resource.dimetric ?? resource.top : resource.top,
      ...(resource.anchorX !== undefined && { anchorX: resource.anchorX }),
      ...(resource.anchorY !== undefined && { anchorY: resource.anchorY }),
    } : {}) };
}

export function cosmeticSceneChanges(before: MapDocument, after: MapDocument): string[] | null {
  const normalized = mapDocumentSchema.parse(before);
  const target = mapDocumentSchema.parse(after);
  const previous = new Map(normalized.elements.map(e => [e.id,e]));
  const changed: string[] = [];
  const originalArt = target.elements.map(e => {
    const old = previous.get(e.id);
    if (e.kind !== 'PROP' || old?.kind !== 'PROP' || e.asset !== old.asset) return e;
    if (e.finish !== old.finish || Boolean(e.flipX) !== Boolean(old.flipX) || Boolean(e.flipY) !== Boolean(old.flipY) ||
        e.opacity !== old.opacity || e.elevation !== old.elevation || e.resourceId !== old.resourceId) changed.push(e.id);
    return {...e,finish:old.finish,flipX:old.flipX,flipY:old.flipY,opacity:old.opacity,elevation:old.elevation,resourceId:old.resourceId};
  });
  const comparable = mapDocumentSchema.parse({...target,elements:originalArt,library:normalized.library,title:normalized.title,description:normalized.description});
  return JSON.stringify(normalized) === JSON.stringify(comparable) ? changed : null;
}
