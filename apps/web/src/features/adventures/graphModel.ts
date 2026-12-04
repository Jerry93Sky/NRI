import type { AdventureDocument, AdventureEdge, AdventureKind, AdventureNode } from '@nri/contracts/adventures';
import { adventureLimits } from '@nri/contracts/adventures';
import type { MaterialKind, MaterialRow } from '@nri/contracts/master-studio';
import type { ComponentProps } from 'react';
import { InstrumentIcon } from '../experience/InstrumentIcon';

export type Translate=(en:string,ru:string)=>string;
export type Point={x:number;y:number};
export type Camera=Point & {k:number};
export type StoryAsset={key:string;id:string;revision:number;title:string;kind:MaterialKind;rawMap:boolean;thumbnail?:string};
export type StorySelection={nodes:string[];edge:string|null};
export const nodeWidth=192,nodeHeight=78;
type Icon=ComponentProps<typeof InstrumentIcon>['name'];
const kinds:Record<AdventureKind,[string,string,Icon]>={
  CHAPTER:['Chapter','Глава','folder'],SCENE:['Scene','Сцена','sheet'],LOCATION:['Location','Локация','compass'],
  MAP:['Map','Карта','map'],MEETING:['Meeting','Встреча','people'],DIALOGUE:['Dialogue','Диалог','chat'],
  QUEST:['Quest','Задание','flag'],EVENT:['Event','Событие','lamp'],CHOICE:['Choice','Развилка','layout'],
  ENCOUNTER:['Encounter','Столкновение','dice'],CLUE:['Clue','Улика','archive'],ENDING:['Ending','Финал','flag'],
};
export const nodeKindName=(kind:AdventureKind,t:Translate)=>t(kinds[kind][0],kinds[kind][1]);
export const nodeIcon=(kind:AdventureKind)=>kinds[kind][2];
export const assetKind:Record<MaterialKind,AdventureKind>={LOCATION:'LOCATION',MAP:'MAP',NPC:'MEETING',NPC_GROUP:'MEETING',
  QUEST:'QUEST',ENCOUNTER:'ENCOUNTER',EVENT:'EVENT',DIALOGUE:'DIALOGUE',CLUE:'CLUE',NOTE:'SCENE',DOCUMENT:'SCENE',IMAGE:'SCENE',SITUATION:'CHOICE'};
const materialLabels:Record<MaterialKind,[string,string]>={LOCATION:['Location','Локация'],MAP:['Map','Карта'],NPC:['NPC','Персонаж'],NPC_GROUP:['NPC group','Группа'],
  QUEST:['Quest','Задание'],ENCOUNTER:['Encounter','Столкновение'],EVENT:['Event','Событие'],DIALOGUE:['Dialogue','Диалог'],CLUE:['Clue','Улика'],
  NOTE:['Note','Записка'],DOCUMENT:['Document','Документ'],IMAGE:['Image','Иллюстрация'],SITUATION:['Situation','Ситуация']};
export const assetName=(kind:MaterialKind,t:Translate)=>t(...materialLabels[kind]);
export function materialArt(row:MaterialRow,revision:number) {
  const part=row.hasCover?'cover':row.hasImage?'image':row.mapPreview?'thumbnail':null;
  return part?'/api/master-studio/materials/'+row.id+'/'+part+'?revision='+revision:undefined;
}
export function nodeBounds(nodes:Point[]) {
  if(!nodes.length)return{x:0,y:0,w:480,h:260};
  const x=Math.min(...nodes.map(n=>n.x)),y=Math.min(...nodes.map(n=>n.y));
  return{x,y,w:Math.max(...nodes.map(n=>n.x))-x+nodeWidth,h:Math.max(...nodes.map(n=>n.y))-y+nodeHeight};
}
export function boundedDelta(nodes:Point[],wanted:Point):Point {
  const b=nodeBounds(nodes),max=adventureLimits.coordinate;
  return {x:Math.round(Math.max(-b.x,Math.min(max-b.x-b.w+nodeWidth,wanted.x))),
    y:Math.round(Math.max(-b.y,Math.min(max-b.y-b.h+nodeHeight,wanted.y)))};
}
export function edgePath(a:Point,b:Point,self=false,laneIndex=0) {
  const start=a.x+nodeWidth,end=b.x,ay=a.y+nodeHeight/2,by=b.y+nodeHeight/2;
  const separation=Math.min(120,laneIndex*24);
  if(self)return 'M'+start+' '+ay+' C'+(start+57)+' '+(ay-78-separation)+' '+(end-57)+' '+(by-78-separation)+' '+end+' '+by;
  if(b.x<a.x&&Math.abs(ay-by)<nodeHeight){
    const lane=Math.max(ay,by)+nodeHeight/2+28+separation;
    return `M${start} ${ay} Q${start+32} ${ay} ${start+32} ${ay+24} V${lane-12} Q${start+32} ${lane} ${start+20} ${lane} H${end-20} Q${end-32} ${lane} ${end-32} ${lane-12} V${by+24} Q${end-32} ${by} ${end} ${by}`;
  }
  const control=Math.min(115,Math.max(46,Math.abs(end-start)*.42));
  return 'M'+start+' '+ay+' C'+(start+control)+' '+(ay-separation)+' '+(end-control)+' '+(by-separation)+' '+end+' '+by;
}
export function fragment(doc:AdventureDocument,ids:string[]) {
  const set=new Set(ids);
  return {nodes:doc.nodes.filter(n=>set.has(n.id)),edges:doc.edges.filter(e=>set.has(e.from)&&set.has(e.to))};
}
export function pasteNodes(doc:AdventureDocument,source:{nodes:AdventureNode[];edges:AdventureEdge[]},suffix:string,at?:Point) {
  if(!source.nodes.length||doc.nodes.length+source.nodes.length>adventureLimits.nodes||doc.edges.length+source.edges.length>adventureLimits.edges)return null;
  const b=nodeBounds(source.nodes);
  const delta=boundedDelta(source.nodes,at?{x:at.x-b.x,y:at.y-b.y}:{x:35,y:38});
  const ids=new Map(source.nodes.map(n=>[n.id,crypto.randomUUID()]));
  const nodes=source.nodes.map(n=>({...n,id:ids.get(n.id)!,title:n.title.slice(0,100-suffix.length)+suffix,x:n.x+delta.x,y:n.y+delta.y}));
  const edges=source.edges.map(e=>({...e,id:crypto.randomUUID(),from:ids.get(e.from)!,to:ids.get(e.to)!}));
  return {doc:{...doc,nodes:[...doc.nodes,...nodes],edges:[...doc.edges,...edges],startNodeId:doc.startNodeId??nodes[0]!.id},ids:nodes.map(n=>n.id)};
}
