import {z} from 'zod';
export const areaKinds=['AREA_CIRCLE','AREA_SQUARE','AREA_RECTANGLE','AREA_CONE','AREA_LINE'] as const;
export type AreaKind=typeof areaKinds[number];
export const areaPreviewSchema=z.strictObject({objectId:z.uuid(),expectedVersion:z.number().int().positive()});
export const isArea=(kind:string):kind is AreaKind=>areaKinds.some(k=>k===kind);
export function areaContains(area:{kind:string;x:number;y:number;width:number;height:number;rotation:number},point:{x:number;y:number}){
  if(!isArea(area.kind))return false;
  const dx=point.x-area.x-area.width/2,dy=point.y-area.y-area.height/2;
  const angle=-area.rotation*Math.PI/180;
  const x=dx*Math.cos(angle)-dy*Math.sin(angle),y=dx*Math.sin(angle)+dy*Math.cos(angle);
  const halfWidth=area.width/2,halfHeight=area.height/2;
  const radius=Math.min(halfWidth,halfHeight);
  switch(area.kind){
    case 'AREA_CIRCLE':return Math.hypot(x,y)<=radius;
    case 'AREA_SQUARE':return Math.abs(x)<=radius&&Math.abs(y)<=radius;
    case 'AREA_CONE':return x>=-halfWidth&&x<=halfWidth&&Math.abs(y)<=halfHeight*(x+halfWidth)/area.width;
    default:return Math.abs(x)<=halfWidth&&Math.abs(y)<=halfHeight;
  }
}
