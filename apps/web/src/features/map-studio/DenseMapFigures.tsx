import { memo, useId, useMemo } from 'react';
import { mapProjectPoint, type MapDocument, type MapElement } from '@nri/contracts/map-studio';
import { mapDecorationImage, mapImageFrame, orderedMapFigures, renderMapSvg } from '@nri/contracts/map-art';

type View = {x:number;y:number;width:number;height:number};
type Prop = Extract<MapElement,{kind:'PROP'}>;
const isFigure = (item:MapElement) => item.kind==='PROP'||item.kind==='BARRIER';
export const terrainOnly = (doc:MapDocument):MapDocument => ({...doc,elements:doc.elements.filter(item=>!isFigure(item))});

// Native SVG instances share decoded catalog illustrations. Maps with a dense procedural
// foreground, imported materials, or top-down night compositing use the full renderer.
export function canInstanceFigures(doc:MapDocument,lights:boolean){
  if(doc.elements.length<160 || doc.resources?.length || (lights && (doc.lighting.ambient==='NIGHT'||doc.lighting.lights.length)))return false;
  let raster=0,other=0;
  for(const item of doc.elements){
    if(item.kind==='PROP' && mapDecorationImage(item.asset,item.finish,doc.projection))raster++;
    else if(isFigure(item))other++;
  }
  return raster>=128 && other<=32;
}
const RasterProp=memo(function RasterProp({item,projection,symbol,alpha}:{item:Prop;projection:MapDocument['projection'];symbol:string;alpha:number}){
  const at=mapProjectPoint(item.at,projection);
  const f=mapImageFrame(projection,item.width,item.depth,item.elevation,item.rotation);
  return <g opacity={alpha*(item.opacity??1)} transform={`translate(${at.x} ${at.y}) rotate(${f.rotation}) translate(0 ${f.centerY}) scale(${item.flipX?-1:1} ${item.flipY?-1:1})`}>
    <use href={'#'+symbol} x={-f.width*f.anchorX} y={-f.height*f.anchorY} width={f.width} height={f.height}/>
  </g>;
});
const VectorProp=memo(function VectorProp({doc,item,view}:{doc:MapDocument;item:MapElement;view:View}){
  const href=useMemo(()=> 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(renderMapSvg({...doc,elements:[item]},
    {projection:doc.projection,studio:true,standalone:true,overlay:true})),[doc,item]);
  return <image {...view} href={href}/>;
});
export function DenseMapFigures({doc,items,view,roofs}:{doc:MapDocument;items:MapElement[];view:View;roofs:boolean}){
  const prefix=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  const shapes=useMemo(()=>{
    const symbols=new Map<string,string>();
    for(const item of doc.elements){
      if(item.kind!=='PROP')continue;
      const image=mapDecorationImage(item.asset,item.finish,doc.projection);
      if(image)symbols.set(item.asset,image);
    }
    return symbols;
  },[doc.elements,doc.projection]);
  const layers=useMemo(()=>new Map(doc.layers.map(layer=>[layer.id,layer])),[doc.layers]);
  const ordered=useMemo(()=>orderedMapFigures(items.filter(item=>isFigure(item)&&layers.get(item.layer)?.visible &&
    (roofs || item.kind!=='PROP'||item.asset!=='roof')),doc.layers,doc.projection),[items,layers,roofs,doc.layers,doc.projection]);
  return <g pointerEvents="none">
    <defs><clipPath id={prefix+'-bounds'}><rect width={doc.width} height={doc.height}/></clipPath>
      {[...shapes].map(([asset,href])=><symbol id={prefix+asset} key={asset} viewBox="0 0 1 1" preserveAspectRatio="none"><image width="1" height="1" preserveAspectRatio="none" href={href}/></symbol>)}
    </defs>
    <g clipPath={doc.projection==='TOP_DOWN'?'url(#'+prefix+'-bounds)':undefined}>{ordered.map(item=>{
      if(item.kind==='PROP' && mapDecorationImage(item.asset,item.finish,doc.projection))return <RasterProp key={item.id} item={item} projection={doc.projection} symbol={prefix+item.asset} alpha={layers.get(item.layer)?.opacity??1}/>;
      return <VectorProp key={item.id} doc={doc} item={item} view={view}/>;
    })}</g>
  </g>;
}
