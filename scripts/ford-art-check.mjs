import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { furnitureBounds } from '../packages/contracts/src/furnitureBounds.ts';

function decode(path){
  const bytes=readFileSync(path);
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const end=20+bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.subarray(20,end)),bin=bytes.subarray(end+8);
  assert.equal(doc.buffers[0].byteLength,bin.length);
  for(const view of doc.bufferViews)assert.ok((view.byteOffset??0)+view.byteLength<=bin.length);
  return {doc,bin};
}

const bank=decode('prototypes/alder-ford/riverbank.glb').doc;
assert.deepEqual(bank.meshes.map(m=>m.name).sort(),['Fern','Loosestrife','Schist0','Schist1','Schist2']);
for(const {primitives} of bank.meshes){
  assert.equal(primitives.length,1);
  const {attributes,indices}=primitives[0];
  const count=bank.accessors[attributes.POSITION].count;
  assert.equal(bank.accessors[attributes.COLOR_0].count,count);
  assert.equal(bank.accessors[attributes.NORMAL].count,count);
  assert.ok(bank.accessors[indices].count <= 3*2400);
}

const dir='apps/web/public/ford/';
const catalog=Object.entries(furnitureBounds).flatMap(([name,b])=>b.light?[name+'On',name+'Off']:[name]);
assert.deepEqual(readdirSync(dir).filter(f=>f.endsWith('.glb')).sort(),catalog.map(n=>n+'.glb').sort());
for(const name of catalog){
  const {doc}=decode(dir+name+'.glb');
  assert.equal(readFileSync(dir+name+'.webp').toString('ascii',8,12),'WEBP');
  for(const image of doc.images??[]){
    assert.match(image.uri,/^[a-f0-9]{20}\.(png|jpg)$/);
    assert.ok(createHash('sha256').update(readFileSync(dir+image.uri)).digest('hex').startsWith(image.uri.slice(0,20)));
  }
}

const {doc,bin}=decode('prototypes/alder-ford/raider-v8.glb');
assert.equal(doc.skins[0].joints.length,16);
for(const hand of ['Hand.L','Hand.R']){
  const node=doc.nodes.find(n=>n.name===hand+' | Hand');
  assert.equal(node.skin,0);
  const part=doc.meshes[node.mesh].primitives[0];
  const a=doc.accessors[part.attributes.COLOR_0],view=doc.bufferViews[a.bufferView];
  assert.equal(a.componentType,5126);
  const red=new Set();
  for(let i=0;i<a.count;i++){
    const offset=(view.byteOffset??0)+(a.byteOffset??0)+i*(view.byteStride??(a.type==='VEC4'?16:12));
    red.add(bin.readFloatLE(offset).toFixed(3));
  }
  assert.ok(red.size>2,hand+' has lost its nail and skin colours');
}
console.log(catalog.length+' variants, five bank meshes, previews, shared textures and both skinned V8 hands passed');

// A readable inn mesh alone cannot catch a silently flattened Blender material.
const inn='prototypes/alder-ford/inn/';
const stream=gunzipSync(readFileSync(inn+'dusk.bin'));
const groups=new Set();
let cursor=0;
while(cursor<stream.length){
  const key=stream.toString('ascii',cursor,cursor+24).split('\x00')[0];
  const vertices=stream.readUInt32LE(cursor+24);
  assert.ok(vertices>0&&vertices%3===0&&!groups.has(key),key);
  groups.add(key);
  cursor+=28+vertices*13;
}
assert.equal(cursor,stream.length);
for(const key of ['roof:slate','roof:weathered','front:mossy-masonry','leaf:aged-oak','base:flagstone','base:wooden-floor','shell:lime-plaster']){
  assert.ok(groups.has(key),key);
  const texture=key.split(':')[1];
  if(texture!=='weathered')assert.equal(readFileSync(inn+texture+'.png').readUInt32BE(),0x89504e47);
}
console.log('Inn roof, stone, floor and door batches present');
