import { fitMapPoint, mapLimits, splitMapBarrier, type MapDocument, type MapElement, type MapPoint, type MapProp } from '@nri/contracts/map-studio';
import { addRoom, placeProp, uid } from './editorModel';

export const buildingKits = {
  cottage: { title: ['Cottage','Жилой дом'], width: 3, depth: 3, props: ['bed','chest'], roof: true },
  tavern: { title: ['Tavern','Таверна'], width: 5, depth: 4, props: ['table','chair','barrel'], roof: true },
  warehouse: { title: ['Warehouse','Склад'], width: 4, depth: 3, props: ['crate','barrel','crate'], roof: true },
  shed: { title: ['Shed','Сарай'], width: 2, depth: 2, props: ['crate'], roof: true },
  dungeon: { title: ['Vault','Подземелье'], width: 4, depth: 4, props: ['column','chest'], roof: false },
} as const;
export type BuildingKit = keyof typeof buildingKits;
export function placeBuilding(doc: MapDocument, key: BuildingKit, anchor: MapPoint): MapElement[] {
  const kit=buildingKits[key], cell=Math.min(80,Math.max(32,doc.grid.size));
  const w=Math.min(doc.width,kit.width*cell), h=Math.min(doc.height,kit.depth*cell);
  const point=fitMapPoint(anchor,doc);
  const a={x:Math.min(doc.width-w,point.x),y:Math.min(doc.height-h,point.y)};
  const room=addRoom(a,{x:a.x+w,y:a.y+h},key==='dungeon'?'stone':'wood','FLOORS');
  const floor=room[0]!;
  const pieces: MapElement[]=room.flatMap((e):MapElement[]=> {
    if(e.kind==='BARRIER' && e.obstacle.start.y===a.y+h && e.obstacle.end.y===a.y+h) {
      return splitMapBarrier(e,{x:a.x+w/2,y:a.y+h},'DOOR',cell*.7,uid) ?? [e];
    }
    return [e];
  });
  const fixtures:readonly MapProp[]=kit.props;
  fixtures.forEach((asset,i)=>pieces.push({...placeProp(asset,{x:a.x+w*(i+1)/(fixtures.length+1),y:a.y+h*.48},'FURNITURE',.7),roomId:floor.id}));
  if(kit.roof){
    const roof=placeProp('roof',{x:a.x+w/2,y:a.y+h/2},'ROOFS');
    if(roof.kind==='PROP') pieces.push({...roof,roomId:floor.id,width:w,depth:h,finish:key==='cottage'?'thatch':'terracotta'});
  }
  return pieces.length+doc.elements.length<=mapLimits.elements && pieces.every(e=>!doc.layers.find(l=>l.id===e.layer)?.locked) ? pieces : [];
}
