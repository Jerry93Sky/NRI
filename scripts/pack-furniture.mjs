// Run from the repository root. Keep original GLBs intact and share identical texture bytes.
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {createRequire} from 'node:module';
const T=createRequire(new URL('../apps/web/package.json',import.meta.url))('three');
import assert from 'node:assert/strict';
const dir='docs/design/alder-furniture', out='apps/web/public/ford';
mkdirSync(out,{recursive:true});
const entries={};
mkdirSync(out+'/kit',{recursive:true});
for(const file of [...readdirSync(dir,{recursive:true}).sort().filter(f=>f.endsWith('.glb')),'../alder-houses/Modules.glb','../alder-houses-02/Modules.glb']){
  const name=file.split(/[\\/]/).pop().slice(0,-4);
  const bytes=readFileSync(dir+'/'+file), end=20+bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.subarray(20,end)), bin=bytes.subarray(end+8);
  const kit=name==='Modules';
  // Non-identity nodes in the furnished stalls share local geometry. Transform each instance.
  const box=new T.Box3(),point=new T.Vector3();
  function visit(index,parent){
    const n=doc.nodes[index];
    const m=n.matrix?new T.Matrix4().fromArray(n.matrix):new T.Matrix4().compose(
      new T.Vector3(...(n.translation??[0,0,0])),new T.Quaternion(...(n.rotation??[0,0,0,1])),
      new T.Vector3(...(n.scale??[1,1,1])));
    m.premultiply(parent);
    if(n.mesh!==undefined) for(const p of doc.meshes[n.mesh].primitives){
      const a=doc.accessors[p.attributes.POSITION],v=doc.bufferViews[a.bufferView];
      assert.equal(a.componentType,5126);
      for(let i=0;i<a.count;i++){
        const offset=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??12);
        box.expandByPoint(point.set(bin.readFloatLE(offset),bin.readFloatLE(offset+4),bin.readFloatLE(offset+8)).applyMatrix4(m));
      }
    }
    for(const child of n.children??[])visit(child,m);
  }
  for(const node of doc.scenes[doc.scene??0].nodes)visit(node,new T.Matrix4());
  assert(!box.isEmpty());
  const min=box.min.toArray(),max=box.max.toArray();
  const item=name.replace(/(On|Off)$/,'');
  if(!kit&&!name.endsWith('Off')) entries[item]={
    light:item!==name, width:max[0]-min[0],depth:max[2]-min[2],height:max[1]-min[1],
    centerX:(min[0]+max[0])/2,centerZ:(min[2]+max[2])/2,bottom:min[1],
  };
  const views=doc.bufferViews;
  const data=v=>bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);
  const removed=new Set();
  for(const image of doc.images??[]){
    const raw=data(views[image.bufferView]);
    removed.add(image.bufferView);
    assert(['image/png','image/jpeg'].includes(image.mimeType));
    image.uri=createHash('sha256').update(raw).digest('hex').slice(0,20)+(image.mimeType==='image/png'?'.png':'.jpg');
    const target=out+'/'+image.uri;
    if(!existsSync(target)||!readFileSync(target).equals(raw))writeFileSync(target,raw);
    if(kit)image.uri='../'+image.uri;
    delete image.bufferView;delete image.mimeType;
  }
  const extension=file.includes('houses-02');
  if(extension){
    // Export only extension meshes. Keep shared textures addressed by their content.
    const extra=JSON.parse(readFileSync('docs/design/alder-houses-02/new.json'));
    doc.nodes=doc.nodes.filter(n=>extra.includes(n.name.slice(4)));
    assert.equal(doc.nodes.length,extra.length);
    doc.scenes=[{nodes:doc.nodes.map((_,i)=>i)}];doc.scene=0;
    const accessors=[],meshes=[],indices=new Map();
    const ref=i=>{
      if(!indices.has(i))indices.set(i,accessors.push(doc.accessors[i])-1);
      return indices.get(i);
    };
    for(const n of doc.nodes){
      assert(!n.children);
      const mesh=doc.meshes[n.mesh];
      n.mesh=meshes.push(mesh)-1;
      for(const prim of mesh.primitives){
        prim.indices=ref(prim.indices);
        for(const key in prim.attributes)prim.attributes[key]=ref(prim.attributes[key]);
      }
    }
    doc.meshes=meshes;doc.accessors=accessors;
    const used=new Set(accessors.map(a=>a.bufferView));
    views.forEach((v,i)=>{if(!used.has(i))removed.add(i)});
  }
  const lookup=new Map(),parts=[];
  let length=0;
  doc.bufferViews=[];
  views.forEach((v,i)=>{
    if(removed.has(i))return;
    lookup.set(i,doc.bufferViews.length);
    doc.bufferViews.push({...v,byteOffset:length});
    const pad=(4-v.byteLength%4)%4;
    parts.push(data(v),Buffer.alloc(pad));
    length+=v.byteLength+pad;
  });
  for(const a of doc.accessors){
    assert(!a.sparse&&lookup.has(a.bufferView));
    a.bufferView=lookup.get(a.bufferView);
  }
  doc.buffers[0].byteLength=length;
  const json=Buffer.from(JSON.stringify(doc));
  const pad=Buffer.alloc((4-json.length%4)%4,32);
  const header=Buffer.from(bytes.subarray(0,20)),chunk=Buffer.alloc(8);
  header.writeUInt32LE(28+json.length+pad.length+length,8);
  header.writeUInt32LE(json.length+pad.length,12);
  chunk.writeUInt32LE(length);chunk.write('BIN',4);
  const target=out+(kit?'/kit/':'/')+(extension?'Wings':name)+'.glb',payload=Buffer.concat([header,json,pad,chunk,...parts]);
  if(!existsSync(target)||!readFileSync(target).equals(payload))writeFileSync(target,payload);
}
const lines=Object.entries(entries).map(([k,v])=>'  '+k+': '+JSON.stringify(v,(_,n)=>typeof n==='number'?+n.toFixed(4):n)+',');
writeFileSync('packages/contracts/src/furnitureBounds.ts','// Generated by scripts/pack-furniture.mjs. Dimensions in metres.\nexport const furnitureBounds = {\n'+lines.join('\n')+'\n} as const;\n');
