import * as T from 'three';
import { attachSight, sightline } from './sight';
import { wood } from './surfaces';
import { Kit } from './art';

// Fine surface variation on the repeated stonework and timbers, independent of atlas UVs.
const data = new Uint8Array(128 * 128 * 4),
  noise = new Kit();
for (let i = 0; i < data.length; i += 4) {
  const x = (((i / 4) % 128) * Math.PI) / 64,
    y = (Math.floor(i / 512) * Math.PI) / 64;
  const pores = Math.sin(6 * x + 4 * y) + 0.62 * Math.cos(17 * x + 12 * y) + 0.4 * Math.sin(21 * y - 32 * x);
  const v = Math.min(255, Math.round(214 + noise.rand() * 34 + pores * 12));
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
const visibility = finish.onBeforeCompile;
finish.onBeforeCompile = (shader, renderer) => {
  visibility.call(finish, shader, renderer);
  shader.uniforms.board = { value: wood };
  shader.fragmentShader =
    'uniform sampler2D board;\n' +
    shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
    float knots=texture2D(board,vMapUv*vec2(.65,1.9)).g;
    diffuseColor.rgb*=clamp(.24+3.68*knots,.49,1.53);`,
    );
  shader.vertexShader = shader.vertexShader.replace(
    '#include <uv_vertex>',
    `#include <uv_vertex>
    #ifdef USE_INSTANCING
      vec3 extent=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vec3 grainAxis=step(vec3(max(extent.x,max(extent.y,extent.z))),extent);
      float lengthwise=dot(position,grainAxis);
      float across=dot(position,vec3(1.)-grainAxis);
      float phase=dot(instanceMatrix[3].xyz,vec3(17.,13.,31.));
      float beam=step(2.6*max(.001,min(extent.x,min(extent.y,extent.z))),max(extent.x,max(extent.y,extent.z)));
      vMapUv=mix(uv,vec2(across, lengthwise*.143)+phase,beam);
      vBumpMapUv=vMapUv;
    #endif`,
  );
};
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
