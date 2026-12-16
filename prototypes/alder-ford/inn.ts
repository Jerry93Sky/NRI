import { sightline } from './sight';
import { furnishing } from './ford-catalog';
import * as T from 'three';
import {buildRooms} from './inn-rooms';
import {model} from './scenery';
import {innFixtures,innTables,innDefaults} from '../../packages/contracts/src/inn';
import type {Kind} from './world';

const maps:Record<string,string>={
 'slate':new URL('./inn/slate.png',import.meta.url).href,
 'mossy-masonry':new URL('./inn/mossy-masonry.png',import.meta.url).href,
 'aged-oak':new URL('./inn/aged-oak.png',import.meta.url).href,
 'wooden-floor':new URL('./inn/wooden-floor.png',import.meta.url).href,
 'flagstone':new URL('./inn/flagstone.png',import.meta.url).href,
 'lime-plaster':new URL('./inn/lime-plaster.png',import.meta.url).href,
};
const deck=.178;
export function innHeight(x:number,z:number){
 if(x>=-9&&x<=-2&&z>=-6&&z<=0)return deck;
 if(x>=-5.22&&x<=-3.78&&z>0&&z<.81)return z<.45?deck:z<.65?.112:.046;
}

// Decode one material batch at a time. Cached buffers are shared across profile changes.
async function decode(){
 const response=await fetch(new URL('./inn/dusk.bin',import.meta.url));
 if(!response.ok||!response.body)throw Error('Missing Dusk mesh');
 const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 const data=new DataView(bytes);
 const loader=new T.TextureLoader();
 const textures=new Map(await Promise.all(Object.entries(maps).map(async([name,path])=>{
   const t=await loader.loadAsync(path);
   t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
   return [name,t] as const;
 })));
 const template=new T.Group();
 for(let offset=0;offset<bytes.byteLength;){
   const [part,mat]=new TextDecoder().decode(new Uint8Array(bytes,offset,24)).replace(/\0/g,'').split(':');
   const count=data.getUint32(offset+24,true);offset+=28;
   const pos=new Float32Array(count*3),uv=new Float32Array(count*2),rgb=new Uint8Array(count*3);
   for(let i=0;i<count;i++,offset+=13){
     for(let j=0;j<3;j++){
       pos[i*3+j]=data.getInt16(offset+2*j,true)/3000;
       rgb[i*3+j]=Math.round(255*(data.getUint8(offset+10+j)/255)**2.2);
     }
     uv[i*2]=data.getInt16(offset+6,true)/512;
     uv[i*2+1]=data.getInt16(offset+8,true)/512;
   }
   const geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.BufferAttribute(pos,3));
   geo.setAttribute('uv',new T.BufferAttribute(uv,2));
   geo.setAttribute('color',new T.BufferAttribute(rgb,3,true));
   geo.computeVertexNormals();geo.computeBoundingSphere();
   const stone=mat==='weathered';
   const map=textures.get(stone?'lime-plaster':mat)??null;
   const material=new T.MeshStandardMaterial({map,vertexColors:true,
     bumpMap:map,bumpScale:mat==='flagstone'?.019:stone?.011:.004,
     roughness:mat==='wooden-floor'?.61:stone?.58:.84,side:T.DoubleSide,emissive:mat==='glass'?0xff8a26:0,emissiveIntensity:.82});
   if(stone){
     // The Blender roof uses two noise layers and moss on the upper faces.
     // Approximate those in local space, with no new sampler or baked light.
     material.onBeforeCompile=shader=>{
       shader.vertexShader='varying vec3 slateP;\n'+shader.vertexShader.replace('#include <begin_vertex>',
         '#include <begin_vertex>\n slateP=position;');
       shader.fragmentShader='varying vec3 slateP;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
         #include <color_fragment>
         vec2 p=slateP.xz+.31*slateP.yy;
         float n=texture2D(map,p*.31).g;
         float pores=texture2D(map,p*2.35).r;
         float patina=smoothstep(.51,.68,n+.44*pores+.048*sin(5.*p.x+sin(p.y*8.)));
         diffuseColor.rgb*=.72+.65*pores;
         diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.069,.085,.029)*(.47+pores),.76*patina);
       `);
     };
   }
   if(!['Trestle','Chair','Stool','Settle'].includes(part))sightline(material);
   const mesh=new T.Mesh(geo,material);
   mesh.name=part;mesh.userData.surface=mat;mesh.receiveShadow=mesh.castShadow=true;
   template.add(mesh);
   if(count>9000)await new Promise(resolve=>setTimeout(resolve,0));
 }
 return template;
}
let source:ReturnType<typeof decode>|undefined;

export function makeInn(scene:T.Scene,canvas:HTMLCanvasElement,refresh:()=>void){
 const room=new T.Group(),hinge=new T.Group(),house=new T.Group();
 hinge.position.set(-4,0,.045);house.add(hinge);
 scene.add(room,house);
 const rooms=buildRooms(scene,room);
 const add=(kind:Kind,x:number,y:number,scale=.44,rotation=0,active=false,h=0)=>{
   const m=model({kind,x:0,z:0,side:false},active);
   m.position.set(x/2-15,deck+h,y/2-15);m.rotation.y=rotation;m.scale.multiplyScalar(scale);room.add(m);
   return m;
 };
 for(const {x,y} of innTables.slice(0,2)){
   add('rug',x,y,1.08);
   add('candles',x,y,.27,0,false,.022+.79*.5);
 }
 const decorate=(asset:Parameters<typeof furnishing>[0],x:number,y:number,h=0,lit=true)=>{
   const mount=new T.Group();
   mount.position.set(x/2-15,deck+h/2,y/2-15);
   room.add(mount);
   furnishing(asset,lit).then(mesh=>{
     if(!alive)return;
     mount.add(mesh);refresh();
   }).catch(()=>console.warn('Missing inn furnishing',asset));
   return mount;
 };
 decorate('Backbar',17.6,18.87);
 decorate('ShelfStock',17.6,18.94,.834);
 decorate('Keg',19,19);
 for(const x of [15.15,16.85])decorate('Counter',x,23).scale.x=.95;
 decorate('Jug',15.48,23.04,1.038);
 decorate('Stew',16.81,23.04,1.038);
 decorate('Wheel',18.9,25.1,2.1);
 decorate('Sconce',22,18.55,1.58);
 decorate('Sconce',24.35,18.55,1.58);
 add('rug',21,27,1.06).scale.z*=2.38;
 add('rug',21,22.7,1.06).scale.z*=1.83;
 decorate('Carpet',16,21.5,.005);
 const lamps=[new T.PointLight(0xff9a47,1.3,3.8),new T.PointLight(0xffc06d,.6,3)];
 lamps[0].position.set(-3.5,.62,-5.1);lamps[1].position.set(-7,.99,-3.5);room.add(...lamps);
 const pairs=Object.entries(innFixtures).map(([key,{x,y}])=>{
   const variant=(flag:boolean)=>key==='chest'?add('chest',x,y,.45,0,flag)
     :key==='hearth'?decorate('Hearth',x,y,0,flag):decorate('Trio',x,y,1.038,flag);
   return {key:key as keyof typeof innDefaults,on:variant(true),off:variant(false)};
 });
 let alive=true,open=false,cut=false;
 const show=()=>{
   for(const m of house.children)if(m.name==='roof'||m.name==='front')m.visible=!cut;
   room.visible=cut&&!rooms.floor.visible;
   canvas.dataset.innFloor=rooms.floor.visible?'2':'1';
   canvas.dataset.innView=cut?'inside':'outside';
 };
 (source??=decode()).then(template=>{
   if(!alive)return;
   for(const mesh of template.children){
     if(mesh.userData.surface==='wooden-floor')rooms.texture((mesh as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>).material.map!);
     if(['Trestle','Chair','Stool','Settle'].includes(mesh.name)){
       for(const {x,y} of innTables.slice(0,2)){
         const m=mesh.clone();
         const seat=mesh.name==='Chair'||mesh.name==='Stool';
         const dx=mesh.name==='Chair'?-.39:mesh.name==='Stool'?.39:0;
         const dz=mesh.name==='Settle'?-.76:seat?.76:0;
         m.position.set((x+dx)/2-15,deck+.022,(y+dz)/2-15);
         m.rotation.y=seat?0:Math.PI;
         m.scale.setScalar(.5);
         room.add(m);
       }
       continue;
     }
     const m=mesh.clone();
     if(m.name==='leaf'){m.position.copy(hinge.position).negate();hinge.add(m)}
     else house.add(m);
   }
   show();canvas.dataset.innModel='dusk';refresh();
 }).catch(()=>{
   source=undefined;
   if(alive){canvas.dataset.innModel='fallback';refresh()}
 });
 return {
   change(door:boolean,inside:boolean,state=innDefaults,upper=false){
     rooms.floor.visible=upper;
     open=door;cut=inside;show();
     lamps[0].visible=state.hearth;lamps[1].visible=state.candles;
     for(const pair of pairs){pair.on.visible=state[pair.key];pair.off.visible=!pair.on.visible}
   },
   tick(dt:number,time:number){
     hinge.rotation.y+=((open?1.57:0)-hinge.rotation.y)*Math.min(1,dt*11);
     lamps[0].intensity=1.36+.09*Math.sin(time*8)+.06*Math.sin(time*12);
   },
   dispose(){alive=false;rooms.dispose();delete canvas.dataset.innFloor;room.removeFromParent();house.removeFromParent();delete canvas.dataset.innModel}
 };
}
