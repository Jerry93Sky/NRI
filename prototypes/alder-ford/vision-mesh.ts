import * as T from 'three';

export type SightZones = readonly { id:string; outer:number[]; inner:number[] }[];

// Project the server's clipped fans onto the same surface the miniatures walk on.
export function visionMesh(parent:T.Scene, coordinate:(px:number)=>number, floor:(x:number,z:number)=>number){
  const layers=[0xff9926,0xff293a].map((color,index)=>{
    const mesh=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
      color,transparent:true,opacity:index ? 0.54 : 0.32,side:T.DoubleSide,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,toneMapped:false,
    }));
    mesh.material.forceSinglePass=true;
    mesh.renderOrder=3+index;
    mesh.visible=false;
    parent.add(mesh);
    return mesh;
  });
  let key='';
  return (zones:SightZones|undefined,tokens:readonly {id:string}[])=>{
    const visible=zones?.filter(g=>tokens.some(t=>t.id===g.id))??[];
    const stamp=JSON.stringify(visible);
    if(key===stamp)return;
    key=stamp;
    layers.forEach((mesh,index)=>{
      const vertices:number[]=[],triangles:number[]=[];
      const rings=16;
      for(const zone of visible){
        const fan=index?zone.inner:zone.outer;
        if(fan.length<6)continue;
        const ox=coordinate(fan[0]!),oz=coordinate(fan[1]!);
        for(let i=2;i<fan.length;i+=2){
          const dx=coordinate(fan[i]!)-ox,dz=coordinate(fan[i+1]!)-oz;
          for(let j=0;j<=rings;j++){
            const x=ox+dx*j/rings,z=oz+dz*j/rings;
            const a=vertices.length/3,b=a-rings-1;
            vertices.push(x,floor(x,z)+0.026,z);
            if(i>2&&j)triangles.push(b-1,b,a,b-1,a,a-1);
          }
        }
      }
      mesh.geometry.dispose();
      mesh.geometry=new T.BufferGeometry();
      mesh.visible=vertices.length>0;
      if(mesh.visible){
        mesh.geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
        mesh.geometry.setIndex(triangles);
      }
    });
  };
}
