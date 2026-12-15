import * as T from 'three';
import { furnitureBounds } from '../../packages/contracts/src/furnitureBounds';
type Asset = keyof typeof furnitureBounds;

const cache = new Map<string,Promise<T.Group>>();
const textures = new Map<string,T.Texture>();

async function load(file:string,asset:Asset){
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const { scene } = await new GLTFLoader().loadAsync('/ford/'+file+'.glb');
  const b=furnitureBounds[asset];
  // Every prop pivots around the centre of its footprint, with its lowest point on the deck.
  scene.position.set(-b.centerX,-b.bottom,-b.centerZ);
  scene.traverse(n=>{
    if(!(n instanceof T.Mesh)) return;
    n.castShadow=n.receiveShadow=true;
    const m=n.material;
    if(!(m instanceof T.MeshStandardMaterial))return;
    for(const key of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap'] as const){
      const texture=m[key];
      if(!texture)continue;
      const image=texture.image;
      const uri=image?.currentSrc||image?.src;
      if(!uri)continue;
      const id=[uri,texture.colorSpace,texture.wrapS,texture.wrapT,texture.channel,texture.repeat.toArray(),texture.offset.toArray()].join('|');
      const shared=textures.get(id);
      if(shared)m[key]=shared;
      else {texture.anisotropy=4;textures.set(id,texture)}
    }
  });
  const result=new T.Group();
  result.scale.setScalar(.5);
  result.add(scene);
  return result;
}

export async function furnishing(asset:Asset,lit=true){
  const file=asset+(furnitureBounds[asset].light?(lit?'On':'Off'):'');
  let ready=cache.get(file);
  if(!ready){
    ready=load(file,asset).catch(error=>{cache.delete(file);throw error});
    cache.set(file,ready);
  }
  return (await ready).clone();
}
