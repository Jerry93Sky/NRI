import * as T from 'three';
async function sample(url: string, srgb = false) {
  // Geometry-only checks run under Vite SSR with no DOM or renderer.
  if (typeof document === 'undefined') return new T.Texture();
  const t = await new T.TextureLoader().loadAsync(url);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  return t;
}
export const [
  riparian,
  meadow,
  meadowNormals,
  soil,
  soilNormals,
  linen,
  linenNormals,
  barkMap,
  miraSkin,
  yanSkin,
  planks,
  wood,
] = await Promise.all([
  sample(new URL('./materials/riparian.png',import.meta.url).href,true),
  sample(new URL('./materials/grass_ground-Diffuse.jpg', import.meta.url).href, true),
  sample(new URL('./materials/grass_ground-nor_gl.jpg', import.meta.url).href),
  sample(new URL('./materials/grass-Diffuse.jpg', import.meta.url).href, true),
  sample(new URL('./materials/grass-nor_gl.jpg', import.meta.url).href),
  sample(new URL('./materials/rough_linen-Diffuse.jpg', import.meta.url).href),
  sample(new URL('./materials/rough_linen-nor_gl.jpg', import.meta.url).href),
  sample(new URL('./materials/bark_brown_02-Diffuse.jpg', import.meta.url).href, true),
  sample(new URL('./materials/female.jpg', import.meta.url).href, true),
  sample(new URL('./materials/male.jpg', import.meta.url).href, true),
  sample(new URL('./materials/medieval_wood-Diffuse.jpg', import.meta.url).href, true),
  sample(new URL('./materials/fine_grained_wood-Diffuse.jpg', import.meta.url).href),
]);

export const stoneOak=await sample(new URL('./materials/ford-stone-oak.png',import.meta.url).href,true);
stoneOak.flipY=false;stoneOak.needsUpdate=true;
stoneOak.wrapS=stoneOak.wrapT=T.MirroredRepeatWrapping;
