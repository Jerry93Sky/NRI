import * as T from 'three';
import { furnitureBounds } from '../../packages/contracts/src/furnitureBounds';
type Asset = keyof typeof furnitureBounds;

const cache = new Map<string,Promise<T.Group>>();
const textures = new Map<string,T.Texture>();

// GLTFLoader uses ImageBitmap in Chromium. A bitmap has no `src` property.
// Deduplicate only our immutable hash-addressed images, including concurrent GLB loads.
const bitmapKeys=new WeakMap<ImageBitmap,string>();
class CatalogImages extends T.ImageBitmapLoader {
  private images=new Map<string,Promise<ImageBitmap>>();
  override load(url:string,onLoad?:(b:ImageBitmap)=>void,_progress?: (e:ProgressEvent)=>void,onError?:(e:unknown)=>void){
    const key=new URL(url,location.href).href;
    let job=this.images.get(key);
    if(!job){
      job=new Promise<ImageBitmap>((resolve,reject)=>super.load(key,b=>{
        bitmapKeys.set(b,key);resolve(b);
      },undefined,reject));
      this.images.set(key,job);
      job.catch(()=>this.images.delete(key));
    }
    void job.then(onLoad,onError);
  }
}
let manager:T.LoadingManager|undefined;
export async function catalogScene(path:string){
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  if(!manager){
    manager=new T.LoadingManager();
    if(typeof createImageBitmap==='function')
      manager.addHandler(/[a-f0-9]{20}\.(png|jpg)$/,new CatalogImages());
  }
  const {scene}=await new GLTFLoader(manager).loadAsync(path);
  scene.traverse(n=>{
    if(!(n instanceof T.Mesh)) return;
    n.castShadow=n.receiveShadow=true;
    const m=n.material;
    if(!(m instanceof T.MeshStandardMaterial))return;
    for(const key of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap'] as const){
      const texture=m[key];
      if(!texture)continue;
      const image=texture.image;
      const uri=image?.currentSrc||image?.src||bitmapKeys.get(image);
      if(!uri)continue;
      const id=[uri,texture.colorSpace,texture.wrapS,texture.wrapT,texture.channel,texture.repeat.toArray(),texture.offset.toArray()].join('|');
      const shared=textures.get(id);
      if(shared)m[key]=shared;
      else {texture.anisotropy=4;textures.set(id,texture)}
    }
  });
  return scene;
}

async function load(file:string,asset:Asset){
  const scene=await catalogScene('/ford/'+file+'.glb');
  const b=furnitureBounds[asset];
  scene.position.set(-b.centerX,-b.bottom,-b.centerZ);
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
