import * as T from 'three';
import { attachSight, sightline } from './sight';
import { Kit } from './art';

// Fine surface variation on the repeated stonework and timbers, independent of atlas UVs.
const data = new Uint8Array(128 * 128 * 4),
  noise = new Kit();
for (let i = 0; i < data.length; i += 4) {
  const v = 216 + Math.floor(noise.rand() * 39);
  data.set([v, v, v, 255], i);
}
const grain = new T.DataTexture(data, 128, 128);
grain.wrapS = grain.wrapT = T.RepeatWrapping;
grain.magFilter = T.LinearFilter;
grain.minFilter = T.LinearMipmapLinearFilter;
grain.generateMipmaps = true;
grain.needsUpdate = true;
const finish = new T.MeshStandardMaterial({
  map: grain,
  bumpMap: grain,
  bumpScale: 0.018,
  roughness: 0.8,
  flatShading: false,
});
attachSight(finish);
sightline(finish);
export function dressed(k: Kit) {
  const g = k.build();
  g.traverse((o) => {
    if (
      o instanceof T.InstancedMesh &&
      o.geometry.attributes.uv &&
      !(o.material instanceof T.MeshBasicMaterial)
    )
      o.material = finish;
  });
  return g;
}
export function stonework(source: T.MeshStandardMaterial) {
  const mat = source.clone();
  attachSight(mat);
  const sight = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    sight.call(mat, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
 #ifdef USE_INSTANCING
 vec3 localStone=(instanceMatrix*vec4(position,1.)).xyz;
 vec3 n=abs(mat3(instanceMatrix)*normal);
 vec2 tile=n.y>max(n.x,n.z)?localStone.xz:(n.x>n.z?localStone.zy:localStone.xy);
 vMapUv=tile*.21;
 vBumpMapUv=vMapUv;
 #endif`,
    );
  };
  sightline(mat);
  return mat;
}
