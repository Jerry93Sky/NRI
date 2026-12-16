import * as T from 'three';
import { Kit } from './art';
import { graphics } from './graphics';
import { attachSight, sightline } from './sight';
import { clock, gust } from './weather';
import { rainLight } from './rainlight';
import { soil } from './surfaces';

async function assets(){
  const {GLTFLoader}=await import('three/examples/jsm/loaders/GLTFLoader.js');
  const {scene}=await new GLTFLoader().loadAsync(new URL('./riverbank.glb',import.meta.url).href);
  const result=new Map<string,T.BufferGeometry>();
  scene.traverse(n=>{
    if(n instanceof T.Mesh)result.set(n.name,n.geometry);
  });
  return result;
}
let source:ReturnType<typeof assets>|undefined;

function pigment(stone:boolean){
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:stone?.74:.87});
  attachSight(mat);
  const sight=mat.onBeforeCompile;
  mat.onBeforeCompile=(shader,renderer)=>{
    sight.call(mat,shader,renderer);
    Object.assign(shader.uniforms,{clock,gust,damp:rainLight.damp,frost:rainLight.frost,gravel:{value:soil}});
    shader.vertexShader='varying vec3 bankPos; uniform float clock,gust;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
        #include <begin_vertex>
        bankPos=(instanceMatrix*vec4(position,1.)).xyz;
        ${stone?'':`transformed.x+=position.y*position.y*.25*gust*sin(clock*1.7+bankPos.z*2.+bankPos.x*.83);`}
      `);
    shader.fragmentShader='varying vec3 bankPos; uniform float damp,frost; uniform sampler2D gravel;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        ${stone?`float mineral=texture2D(gravel,bankPos.xz*1.78+bankPos.y*vec2(.34,1.33)).g;
        diffuseColor.rgb*=clamp(.47+mineral*2.7,.45,1.48)*(1.-.26*damp);
        diffuseColor.rgb*=mix(vec3(.41,.5,.49),vec3(1.),smoothstep(-.57,-.27,bankPos.y));`:
        `diffuseColor.rgb*=vec3(.94,1.14,1.07);`}
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.73,.81,.9),frost*smoothstep(-.09,.22,bankPos.y));
      `);
  };
  mat.customProgramCacheKey=()=>stone?'bank-rock-v1':'bank-sprig-v1';
  sightline(mat,stone);
  return mat;
}
const foliage=pigment(false), stone=pigment(true);

// Mesh instances are decorative and never enter the movement or targeting lists.
export function riverbank(scene:T.Scene,height:(x:number,z:number)=>number,refresh:()=>void){
  const group=new T.Group();
  scene.add(group);
  const low=graphics.profile==='low', dense=graphics.profile==='ultra'||graphics.profile==='high';
  (source??=assets()).then(library=>{
    if(!group.parent)return;
    const k=new Kit(), rand=()=>k.rand();
    function add(name:string,x:number,y:number,z:number,r:number){
      const rock=name.startsWith('Schist');
      k.add(x,y,z,r*(.75+.54*rand()),r,r*(.78+.45*rand()),k.pick(['#e4e6d9','#ffffff','#fff1d2','#ebf6f1']),
        library.get(name)!,rock?(rand()-.5)*.51:0,rand()*6.28,rock?(rand()-.5)*.26:0);
    }
    for(const side of [-1,1]){
      for(let j=0;j<20;j++){
        const z=-4.5+j*.65+rand()*.31;
        if(z>.63&&z<4.4)continue;
        if(low&&j%2)continue;
        const x=3+side*2-(z>7?1:0);
        const size=.47+rand()*.72;
        const px=x+side*(rand()*.43-.19);
        add('Schist'+j%3,px,Math.max(-.36,height(px,z))+.035,z,size);
        if(!low||j%4===0){
          const a=x+side*(.29+rand()*.26);
          add('Fern',a,height(a,z)-.014,z,.59+rand()*.71);
          if(j%3===0)add('Loosestrife',a+.11*side,height(a+.11*side,z)-.01,z-.13,.88);
        }
        if(dense){
          add('Schist'+(j+1)%3,x-.36*side,-.39,z+.32,.42+rand()*.54);
          add('Fern',x+.51*side,height(x+.51*side,z+.34),z+.34,1);
        }
      }
    }
    for(const [x,z] of [[-.31,.27],[.18,.39],[.24,4.52],[-.33,4.61],[-2.8,.24],[-5.66,.25],[5.87,4.4]]){
      const y=height(x,z);
      add('Fern',x,y,z,.98);
      if(!low)add('Loosestrife',x+.14,height(x+.14,z),z,.73);
    }
    const items=k.build();
    for(const n of items.children)if(n instanceof T.InstancedMesh){
      n.material=n.geometry===library.get('Fern')||n.geometry===library.get('Loosestrife')?foliage:stone;
      n.castShadow=!low&&n.material===stone;
    }
    group.add(items);
    refresh();
  }).catch(()=>{source=undefined;console.warn('Riverbank meshes unavailable')});
  return ()=>{group.removeFromParent();group.traverse(n=>{if(n instanceof T.InstancedMesh)n.dispose()})};
}
