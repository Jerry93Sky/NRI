import * as T from 'three';
import {catalogScene} from './ford-catalog';
import { extensionModules,buildingScale, type House, type HousePart, type ModuleName } from '../../packages/contracts/src/spatial';

const pending=new Map<string,Promise<Map<string,T.Object3D>>>();
function library(file:string){
  const job=pending.get(file)??templates(file).catch(e=>{pending.delete(file);throw e});
  pending.set(file,job);
  return job;
}
async function templates(file:string){
  const scene=await catalogScene('/ford/kit/'+file+'.glb');
  const result=new Map<string,T.Object3D>();
  for(const node of scene.children){
    // Ignore the display positions in the kit. Keep each mesh's authored pivot.
    node.position.set(0,0,0);
    node.updateMatrixWorld(true);
    result.set(node.name.slice(4),node);
  }
  return result;
}

export async function assemble(house:House,alive:()=>boolean){
  const files=new Set(house.parts.map(p=>p.module in extensionModules?'Wings':'Modules'));
  const libraries=await Promise.all([...files].map(library));
  if(!alive())return;
  const root=new T.Group();
  root.scale.setScalar(buildingScale*.5);
  const groups=new Map<ModuleName,T.Matrix4[]>();
  for(const p of house.parts){
    if(p.layer==='Roof'&&house.view!=='full'||p.layer==='Upper'&&house.view==='ground')continue;
    const matrices=groups.get(p.module)??[];
    matrices.push(transform(p));
    groups.set(p.module,matrices);
  }
  let count=0;
  for(const [key,matrices] of groups){
    const base=libraries.find(kit=>kit.has(key))?.get(key);
    if(!base)throw Error(key);
    count+=matrices.length;
    base.traverse(o=>{
      if(!(o instanceof T.Mesh))return;
      const batch=new T.InstancedMesh(o.geometry,o.material,matrices.length);
      batch.castShadow=batch.receiveShadow=true;
      const local=new T.Matrix4();
      matrices.forEach((m,i)=>batch.setMatrixAt(i,local.multiplyMatrices(m,o.matrixWorld)));
      batch.computeBoundingSphere();
      root.add(batch);
    });
  }
  root.userData.components=count;
  return root;
}
function transform(p:HousePart){
  const [x,y,z]=p.xyz,[sx,sy,sz]=p.scale??[1,1,1];
  return new T.Matrix4().makeRotationY(p.yaw*Math.PI/180)
    .scale(new T.Vector3(sx,sz,sy)).setPosition(x,z,-y);
}
