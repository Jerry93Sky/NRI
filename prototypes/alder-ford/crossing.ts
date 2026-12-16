import * as T from 'three';
import { sightline } from './sight';
import { Kit } from './art';
import { clock, gust, soft } from './weather';
import { rainLight } from './rainlight';
import { graphics } from './graphics';

// Public, authored verges along the inn frontage. One cut and folded blade
// shared by sedges, broad leaves, and the shorter growth between stones.
export function crossing(scene:T.Scene, height:(x:number,z:number)=>number){
  const k=new Kit(), blade=new T.BufferGeometry();
  blade.setAttribute('position',new T.Float32BufferAttribute([
    0,0,0, -.46,.34,.15, 0,.39,.07, .46,.34,.15,
    -.28,.69,.34, 0,.72,.28, .28,.69,.34, 0,.91,.72
  ],3));
  blade.setIndex([0,2,1,0,3,2,1,2,4,4,2,5,2,3,6,2,6,5,4,5,7,5,6,7]);
  blade.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.89});
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{seasonTime:clock,airSpeed:gust});
    shader.vertexShader='uniform float seasonTime,airSpeed;\n'+shader.vertexShader
      .replace('#include <color_vertex>',`
        #include <color_vertex>
        vColor.rgb*=.21+1.23*position.y;
      `).replace('#include <project_vertex>',`
        vec2 base=instanceMatrix[3].xz;
        float breeze=sin(2.5*base.x+3.1*base.y+1.94*seasonTime);
        transformed.z+=position.y*position.y*.115*airSpeed*(breeze+.42*sin(4.4*seasonTime+base.x*7.));
        #include <project_vertex>
      `);
  };
  sightline(mat,true);
  const full=graphics.settings.grass>2;
  for(let bank=0;bank<2;bank++){
    const n=full?230:90;
    for(let i=0;i<n;i++){
      const x=-6.67+k.rand()*6.62;
      if(!bank && (x<-2.75||x>-.12))continue;
      const z=bank?4.16+.2*Math.sin(5.3*x)+k.rand()*.67:1.04+.15*Math.sin(4*x)-k.rand()*.59;
      const h=height(x,z);
      if(h<-.08||h>.18)continue;
      const big=k.rand()>.79;
      const color=k.pick(['#a1a149','#8c8f34','#687a32','#b79b45','#7a8734','#485c25']);
      const size=(.07+k.rand()*.18)*(big?1.37:1);
      for(let j=0;j<13;j++){
        const a=j*2.4, radius=.033*k.rand();
        k.add(x+Math.sin(a)*radius,h-.012,z+Math.cos(a)*radius,big?.056:.017,
          size*(.43+.58*k.rand()),size*(.32+.57*k.rand()),color,blade,.19*k.rand(),a);
      }
    }
  }
  const plants=k.build();
  for(const node of plants.children)if(node instanceof T.InstancedMesh){
    node.material=mat;node.castShadow=false;node.userData.unique=node.userData.ownMaterial=true;
  }
  scene.add(plants);
  // A soft glow at the actual height of the four pier lights, clipped by
  // nearer actors/posts. It moves and disappears with the server bridge.
  const glow=new T.SpriteMaterial({map:soft,color:0xff9b35,transparent:true,opacity:.32,depthWrite:false,blending:T.AdditiveBlending});
  const halos=Array.from({length:4},()=>new T.Sprite(glow));
  scene.add(...halos);
  return {
    frame(time:number){
      const p=rainLight.piers.value,turn=rainLight.across.value;
      for(let i=0;i<halos.length;i++){
        const s=halos[i],x=i<2?-1.9:1.9,z=i%2?-1.41:1.41;
        s.visible=p.z>.5;
        s.position.set(p.x+(turn?z:x),1.196,p.y+(turn?-x:z));
        s.scale.setScalar(.54+.017*Math.sin(6.7*time+i*3.1));
      }
    },
    dispose(){glow.dispose()}
  };
}
