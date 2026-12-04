import { type MapPoint } from '@nri/contracts/map-studio';

type Interval = [number, number];
const dot = (a: MapPoint,b: MapPoint) => a.x*b.x+a.y*b.y;
const minus = (a: MapPoint,b: MapPoint) => ({x:a.x-b.x,y:a.y-b.y});
const lerp = (a: MapPoint,b: MapPoint,t: number) => ({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});

function disc(a: MapPoint, d: MapPoint, center: MapPoint, radius: number): Interval | null {
  const offset = minus(a,center), aa=dot(d,d), bb=dot(d,offset), cc=dot(offset,offset)-radius*radius;
  if (!aa) return cc<=0 ? [0,1] : null;
  const delta=bb*bb-aa*cc;
  return delta>0 ? [(-bb-Math.sqrt(delta))/aa,(-bb+Math.sqrt(delta))/aa] : null;
}
function band(origin: number, slope: number, low: number, high: number): Interval | null {
  if (Math.abs(slope)<1e-10) return origin>=low && origin<=high ? [0,1] : null;
  const a=(low-origin)/slope,b=(high-origin)/slope;
  return [Math.min(a,b),Math.max(a,b)];
}

// Intersect each stroke segment with the round-ended eraser path, retaining its exterior spans.
export function eraseStroke(points: MapPoint[], trail: MapPoint[], radius: number): MapPoint[][] {
  const runs: MapPoint[][]=[];
  let current: MapPoint[]|null=null;
  let changed=false;
  for(let i=0;i<Math.max(1,points.length-1);i++){
    const a=points[i]!,b=points[i+1]??a,d=minus(b,a);
    const intervals: Interval[]=[];
    const add=(span: Interval|null) => { if(span && Math.min(span[1],1)>Math.max(span[0],0)) intervals.push([Math.max(span[0],0),Math.min(span[1],1)]); };
    for(let j=0;j<trail.length;j++){
      const p=trail[j]!,q=trail[j+1];
      add(disc(a,d,p,radius));
      if(!q) continue;
      const axis=minus(q,p),length=Math.hypot(axis.x,axis.y);
      if(!length) continue;
      const u={x:axis.x/length,y:axis.y/length},n={x:-u.y,y:u.x},v=minus(a,p);
      const along=band(dot(v,u),dot(d,u),0,length),across=band(dot(v,n),dot(d,n),-radius,radius);
      if(along && across) add([Math.max(along[0],across[0]),Math.min(along[1],across[1])]);
    }
    const keep=(start:number,end:number) => {
      if(!current){ current=[lerp(a,b,start)]; runs.push(current); }
      if(points.length>1) current.push(lerp(a,b,end));
    };
    let cursor=0;
    for(const [low,high] of intervals.sort((x,y)=>x[0]-y[0])){
      changed=true;
      if(low>cursor) keep(cursor,low);
      current=null;
      cursor=Math.max(cursor,high);
    }
    if(cursor<1) keep(cursor,1);
  }
  return changed ? runs : [points];
}
