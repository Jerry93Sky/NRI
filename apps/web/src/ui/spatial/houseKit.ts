import type { HousePart,ModuleName } from '@nri/contracts/spatial';

type Layer=HousePart['layer'];
export const levels:Record<Layer,string>={Ground:'I · Зал',Upper:'II · Этаж',Roof:'Крыша',Garden:'Двор'};
export const sets:Record<Layer,ModuleName[]>={
  Ground:['Floor','Brace','Window','StoneWindow','Entry','DoorLeaf','Post','Stairs','OutsideStair'],
  Upper:['Deck','HalfDeck','UpperBrace','UpperWindow','UpperEntry','UpperPost','Landing','Guard','Balcony','DoorLeaf','Oriel','OrielHood','OrielKnees','Jetty','Gallery','HerbBox','Shutters'],
  Roof:['Slope','Copings','Gable','Verge','Flue','Dormer','Lichen','HalfRidge','HalfSlope','LeanEnd','LeanSlope','RidgeT','ValleyL','ValleyR'],
  Garden:['Porch','Steps','Arcade','Counter','Cloth','Ivy','Vine','Flowers','Bench','Cask','HerbBox','Shutters'],
};
export function part(module:ModuleName,x:number,y:number,layer:Layer,yaw=0,z=layer==='Upper'||layer==='Roof'?3.35:0):HousePart{
  return {module,xyz:[x,y,z],layer,yaw};
}
export function leaf(p:HousePart){
  const [x,y,z]=p.xyz,a=p.yaw*Math.PI/180;
  return part('DoorLeaf',+(x-.64*Math.cos(a)+.09*Math.sin(a)).toFixed(3),
    +(y-.64*Math.sin(a)-.09*Math.cos(a)).toFixed(3),p.layer,p.yaw,z+(p.module==='Entry' ? .45 : 0));
}
export function wall(p:HousePart){
  return ['Oriel','Brace','UpperBrace','Window','StoneWindow','UpperWindow','Entry','UpperEntry'].includes(p.module);
}
export function surround(parts:HousePart[],floor:'Ground'|'Upper'){
  const high=floor==='Upper',tiles=parts.filter(p=>p.module===(high?'Deck':'Floor')&&p.layer===floor);
  const out=[...parts];
  const occupied=(x:number,y:number)=>tiles.some(p=>p.xyz[0]===x&&p.xyz[1]===y);
  const middle=tiles.slice().sort((a,b)=>a.xyz[1]-b.xyz[1]||Math.abs(a.xyz[0])-Math.abs(b.xyz[0]))[0];
  const posts=new Map<string,[number,number]>();
  for(const {xyz:[x,y]} of tiles){
    for(const [dx,dy,yaw] of [[0,-1,0],[1,0,90],[0,1,180],[-1,0,-90]] as const){
      if(occupied(x+2*dx,y+2*dy))continue;
      const a=x+dx,b=y+dy;
      if(!out.some(p=>wall(p)&&p.layer===floor&&p.xyz[0]===a&&p.xyz[1]===b)){
        const front=!high&&yaw===0&&middle?.xyz[0]===x&&middle.xyz[1]===y;
        out.push(part(front?'Entry':high?'UpperWindow':dy===1?'Brace':'Window',a,b,floor,yaw));
      }
      for(const sign of [-1,1]){
        const u=a+dy*sign,v=b-dx*sign;
        const n=[-1,1].flatMap(i=>[-1,1].map(j=>occupied(u+i,v+j))).filter(Boolean).length;
        if(n===1||n===3)posts.set(u+','+v,[u,v]);
      }
    }
  }
  for(const [x,y] of posts.values())if(!out.some(p=>p.layer===floor&&p.xyz[0]===x&&p.xyz[1]===y))
    out.push(part(high?'UpperPost':'Post',x,y,floor));
  return out;
}

// The kit supports a six-metre gable. Only generate roofs over a complete rectangle.
export function roof(parts:HousePart[]){
  const high=parts.some(p=>p.layer==='Upper');
  const tiles=parts.filter(p=>p.module===(high?'Deck':'Floor'));
  const axis=(i:0|1)=>[...new Set(tiles.map(p=>p.xyz[i]))].sort((a,b)=>a-b);
  const xs=axis(0),ys=axis(1);
  if(!tiles.length||xs.length*ys.length!==tiles.length||[xs,ys].some(vals=>vals.some((v,i)=>i>0&&v - vals[i-1]! !== 2)))return;
  const alongY=xs.length===3;
  if(!alongY&&ys.length!==3)return;
  const mid=(alongY?xs:ys)[1]!,row=alongY?ys:xs,z=high?6.25:3.35;
  const add=(m:ModuleName,v:number,yaw:number)=>part(m,alongY?mid:v,alongY?v:mid,'Roof',yaw-(alongY?0:90),z);
  const out=parts.filter(p=>!['Slope','Gable','Verge','Copings'].includes(p.module));
  for(const v of row)out.push(add('Slope',v,-90),add('Slope',v,90),add('Copings',v,-90));
  for(const sign of [-1,1]){
    const v=(sign===1?row.at(-1)!:row[0]!)+sign;
    out.push(add('Gable',v,sign*90),add('Verge',v,sign*90));
  }
  return out;
}
