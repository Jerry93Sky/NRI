import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {moduleLabels,houseSchema,studioSchema,furnitureFootprints,housePoint} from '../packages/contracts/src/spatial.ts';
import {houseRecipes} from '../apps/web/src/ui/spatial/houseRecipes.ts';
import {part,surround,roof,leaf,sets} from '../apps/web/src/ui/spatial/houseKit.ts';

const dir='apps/web/public/ford/kit/';
const gltf={nodes:[],images:[]};
for(const file of ['Modules','Wings']){
  const bytes=readFileSync(dir+file+'.glb');
  const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  assert.equal(doc.nodes.length,file==='Modules'?34:15);
  gltf.nodes.push(...doc.nodes);gltf.images.push(...doc.images);
  for(const node of doc.nodes)for(const p of doc.meshes[node.mesh].primitives){
    for(const i of [p.indices,...Object.values(p.attributes)])assert.ok(doc.bufferViews[doc.accessors[i].bufferView]);
  }
}
const keys=Object.keys(moduleLabels).sort();
assert.equal(keys.length,49);
assert.deepEqual(gltf.nodes.map(n=>n.name.slice(4)).sort(),keys);
assert.deepEqual([...new Set(Object.values(sets).flat())].sort(),keys);
assert.equal(JSON.stringify(houseRecipes),JSON.stringify({...JSON.parse(readFileSync('docs/design/alder-houses/recipes.json')),...JSON.parse(readFileSync('docs/design/alder-houses-02/recipes.json'))}));
for(const k of [...keys,...Object.keys(houseRecipes)])assert.equal(readFileSync(dir+k+'.webp').toString('ascii',8,12),'WEBP');
for(const image of gltf.images){
  assert.match(image.uri,/^\.\.\/[a-f0-9]{20}\.png$/);
  assert.ok(createHash('sha256').update(readFileSync(dir+image.uri)).digest('hex').startsWith(image.uri.slice(3,23)));
}
const props=Object.entries(houseRecipes).map(([title,parts])=>({
  house:houseSchema.parse({title,parts,view:'full'}),kind:'house',x:960,y:960,angle:0,scale:1,material:0,id:randomUUID(),group:randomUUID()
}));
const studio={revision:0,props,dusk:false};
assert.ok(!studioSchema.safeParse({...studio,props:[...props,...props.slice(1,3).map(p=>({...p,id:randomUUID()}))]}).success);
assert.ok(studioSchema.safeParse(studio).success);
assert.deepEqual(props.map(p=>p.house.parts.length),[39,73,100,91,100,112]);
assert.ok(!houseSchema.safeParse({title:'Invalid',view:'full',parts:[part('NoSuchPart',0,0,'Ground')]}).success);
assert.ok(!houseSchema.safeParse({title:'Invalid',view:'full',parts:Array(161).fill(part('Floor',0,0,'Ground'))}).success);
const tiles=[-2,0,2].flatMap(x=>[-1,1].map(y=>part('Floor',x,y,'Ground')));
const perimeter=surround(tiles,'Ground');
assert.equal(perimeter.length,20);
assert.equal(surround(perimeter,'Ground').length,20);
assert.equal(roof(perimeter).length,30);
assert.equal(roof(tiles.slice(1)),undefined);
const entry=perimeter.find(p=>p.module==='Entry');
assert.deepEqual(leaf(entry).xyz,[-.64,-2.09,.45]);
for(const angle of [0,90,180,-90,45]){
  const p={...props[0],angle,scale:1.2,house:{...props[0].house,parts:perimeter}};
  const blocked=(x,y)=>{
    const point=housePoint(p,x,y);
    return furnitureFootprints([p],false).some(f=>f.contains(point.x,point.y));
  };
  assert.ok(blocked(2,-2));
  assert.ok(!blocked(0,-2));
  p.house.parts=[...perimeter,leaf(entry)];
  assert.ok(blocked(0,-2.09));
  assert.ok(!blocked(0,0));
}
console.log('49 kit modules, six recipes, palette, roof, wall and entry footprints passed');
