import * as T from 'three';
import {roomBeds,roomWalls,upstairsFurniture} from '../../packages/contracts/src/inn';
import {model} from './scenery';
import type {Kind} from './world';

export const upperDeck=1.48;
const coord=(v:number)=>v*.5-15;

// One draw per visible batch for stair treads, panelling and exposed oak frames.
function timber(group:T.Group){
 const boxes:{x:number;y:number;z:number;w:number;h:number;d:number;c:number}[]=[];
 const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>boxes.push({x,y,z,w,h,d,c});
 function finish(){
   const material=new T.MeshStandardMaterial({roughness:.88});
   const mesh=new T.InstancedMesh(new T.BoxGeometry(),material,boxes.length);
   // Derive continuous UVs in building space, without stretching grain on long boards.
   material.onBeforeCompile=shader=>{
     shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
       #ifdef USE_MAP
         vec3 plank=(instanceMatrix*vec4(position,1.)).xyz;
         vMapUv=abs(normal.y)>.5 ? plank.xz*.38 : vec2(plank.x+plank.z,plank.y)*.65;
       #endif`);
     shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
       #ifdef USE_MAP
         diffuseColor.rgb*=mix(vec3(.58),texture2D(map,vMapUv).rgb*2.35,.72);
       #endif`);
   };
   boxes.forEach(({x,y,z,w,h,d,c},i)=>{
     mesh.setMatrixAt(i,new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z));
     mesh.setColorAt(i,new T.Color(c));
   });
   mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
   return {material,dispose(){mesh.dispose();mesh.geometry.dispose();mesh.material.dispose()}};
 }
 return {box,finish};
}
export function buildRooms(scene:T.Scene,ground:T.Group){
 const floor=new T.Group();scene.add(floor);
 const upper=timber(floor),lower=timber(ground);
 const oak=0x613a24,edge=0x39251d,brass=0xc38b49;
 for(let i=0;i<14;i++){
   const height=(upperDeck-.178)*(i+1)/14,z=-.76-(i+.5)*.126;
   lower.box(-8.3,.178+height/2,z,.79,height,.125,i%2?oak:0x794729);
   lower.box(-8.3,.178+height,z+.05,.82,.026,.034,0xb47b42);
   if(i%2===0)lower.box(-7.92,.378+height,z,.044,.4,.044,edge);
   lower.box(-7.92,.578+height,z,.065,.065,.13,oak);
   upper.box(-8.3,upperDeck-.04-(13-i)*.078,z,.8,.065,.128,oak);
 }
 for(let i=0;i<32;i++){
   const z=-6+(i+.5)*6/32,left=z> -2.55&&z<-.72?-7.86:-9;
   upper.box((left-2)/2,upperDeck-.054,z,-2-left,.108,.186,[0x805436,0x956644,0x90603c,0x885738,0x885a3f][i%5]!);
 }
 for(const [a,b,c,d] of [[12,18,26,18],[12,18,12,30],[26,18,26,30],[12,30,26,30],...roomWalls]){
   const x=coord((a+c)/2),z=coord((b+d)/2),w=(c-a)/2+.09,l=(d-b)/2+.09;
   const h=b===18?.98:b===30?.18:.47;
   upper.box(x,upperDeck+h/2,z,w,h,l,0xbe9a72);
   for(let j=1;j<Math.max(w,l)/.84;j++){
     const sign=j/Math.ceil(Math.max(w,l)/.84)-.5;
     upper.box(x+sign*(c-a)/2,upperDeck+h/2,z+sign*(d-b)/2,.102,h,.102,oak);
   }
   for(const y of [.07,h])upper.box(x,upperDeck+y,z,w+.015,.064,l+.015,oak);
   for(const s of [-1,1])upper.box(x+s*(c-a)/4,upperDeck+h*.55,z+s*(d-b)/4,.115,h*1.1,.115,edge);
 }
 for(const x of [-7,-3.5]){
   const glow=new T.PointLight(0xffbf79,.85,2.1);glow.position.set(x,upperDeck+.61,-5.46);floor.add(glow);
   upper.box(x,upperDeck+.56,-5.93,.72,.56,.05,0xffcb76);
   for(const offset of [-.36,0,.36])upper.box(x+offset,upperDeck+.56,-5.88,.038,.61,.045,oak);
   for(const offset of [-.28,.28])upper.box(x,upperDeck+.56+offset,-5.88,.81,.05,.08,oak);
 }
 for(const x of [-7,-3.5,-4.5])upper.box(x,upperDeck+.01,x===-4.5?-2:-3.5,.95,.023,.12,brass);
 for(let i=0;i<8;i++)upper.box(-7.87,upperDeck+.19,-2.46+i*.24,.046,.38,.046,oak);
 upper.box(-7.87,upperDeck+.4,-1.62,.067,.067,1.8,edge);
 const put=(kind:Kind,x:number,y:number,scale:number,rot=0)=>{
   const m=model({kind,x:0,z:0,side:false});
   m.position.set(coord(x),upperDeck+.009,coord(y));m.scale.multiplyScalar(scale);m.rotation.y=rot;floor.add(m);
   return m;
 };
 roomBeds.forEach(({x,y},i)=>put('bed',x,y,.46,i===2?Math.PI:0));
 for(const {x,y} of upstairsFurniture.slice(-3))put('closet',x,y,.48,y>24?Math.PI:0);
 for(const [x,y] of [[16.1,20.5],[22.5,20.5],[21,28]])put('rug',x,y,1.1).scale.z*=1.33;
 for(const x of [16.4,18.05,19.7,21.35,23])put('rug',x,24.5,.825);
 for(const [x,y] of [[14.43,19.36],[23.69,19.36],[19.33,28.9]]){
   put('nightstand',x,y,.39,y>24?Math.PI:0);
   put('candles',x,y,.24).position.y+=.263;
 }
 const dispose=[upper.finish(),lower.finish()];
 floor.visible=false;
 return {floor,texture(map:T.Texture){for(const {material} of dispose){material.map=map;material.needsUpdate=true}},dispose(){for(const batch of dispose)batch.dispose();floor.removeFromParent()}};
}
