import * as T from 'three';
import { type Piece, type Point, key } from './world';

// Presentation only. Never use a client texture to authorize a campaign view.
const size = 160,
  span = 32;
const mask = new Uint8Array(size * size);
const fog = new T.DataTexture(mask, size, size, T.RedFormat);
fog.magFilter = fog.minFilter = T.LinearFilter;
export function memory() {
  return btoa(String.fromCharCode(...mask));
}
export function restoreMemory(value: string) {
  const bytes = atob(value);
  if (bytes.length === mask.length) for (let i = 0; i < bytes.length; i++) mask[i] = bytes.charCodeAt(i);
}
const enabled = { value: 0 };
export function attachSight(material: T.Material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.partyFog = { value: fog };
    shader.uniforms.showFog = enabled;
    shader.vertexShader =
      'varying vec2 worldXZ;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
   #ifdef USE_INSTANCING
   worldXZ=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xz;
   #else
   worldXZ=(modelMatrix*vec4(transformed,1.)).xz;
   #endif
   #include <project_vertex>`,
      );
    if (material instanceof T.SpriteMaterial)
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n worldXZ=modelMatrix[3].xz;',
      );
    shader.fragmentShader =
      'varying vec2 worldXZ; uniform sampler2D partyFog; uniform float showFog;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
   float sight=texture2D(partyFog,worldXZ/32.+.5).r;
   outgoingLight=mix(outgoingLight,mix(vec3(.002,.006,.014),outgoingLight,sight),showFog);
   #include <opaque_fragment>`,
      );
  };
}
export function updateSight(
  heroes: Point[],
  map: Piece[],
  open: Set<string>,
  night: boolean,
  edit: boolean,
  clear = false,
) {
  const walls = map.filter((p) => p.kind === 'wall' || (p.kind === 'door' && !open.has(key(p))));
  enabled.value = edit ? 0 : 1;
  if (edit) {
    if (clear) mask.fill(0);
    return;
  }
  for (let i = 0; i < mask.length; i++) {
    const x = (((i % size) + 0.5) * span) / size - span / 2,
      z = ((Math.floor(i / size) + 0.5) * span) / size - span / 2;
    let value = clear ? 0 : Math.min(mask[i], 64);
    for (const hero of heroes) {
      const a = hero.x + 0.5,
        b = hero.z + 0.5,
        dx = x - a,
        dz = z - b;
      const strength = Math.min(1, ((night ? 6 : 20) - Math.hypot(dx, dz)) / 1.7);
      if (strength <= value / 255) continue;
      const blocked = walls.some((w) => {
        const t = w.side ? (w.x - a) / dx : (w.z - b) / dz;
        if (!(t > 0 && t < 1)) return false;
        const cross = w.side ? b + t * dz - w.z : a + t * dx - w.x;
        return cross >= 0 && cross <= 1;
      });
      if (!blocked) value = Math.round(255 * strength);
      else if (!night) value = Math.max(value, 155);
    }
    mask[i] = value;
  }
  fog.needsUpdate = true;
}

// Camera-space openings through nearby foliage and buildings, in world units at any zoom.
const party = [new T.Vector3(), new T.Vector3()];
export function clearView(camera: T.Camera, models: T.Object3D[], enabled: boolean) {
  for (const [i, center] of party.entries()) {
    if (!enabled || !models[i]?.visible) center.set(1000, 1000, 1000);
    else {
      center.copy(models[i].position);
      center.y += 0.25;
      center.applyMatrix4(camera.matrixWorldInverse);
    }
  }
}
export function sightline(m: T.Material) {
  const base = m.onBeforeCompile;
  const cacheKey = m.customProgramCacheKey();
  m.customProgramCacheKey = () => cacheKey + '-party';
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.fordParty = { value: party };
    shader.vertexShader =
      'varying vec3 obstacleView;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
    #include <project_vertex>
    obstacleView=mvPosition.xyz;`,
      );
    shader.fragmentShader =
      'varying vec3 obstacleView; uniform vec3 fordParty[2];\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
    #include <clipping_planes_fragment>
    for(int i=0;i<2;i++){
      vec3 delta=obstacleView-fordParty[i];
      vec2 oval=delta.xy*vec2(1.09,.86);
      float d=dot(oval,oval);
      if(delta.z>.12 && d<.19){
        float pattern=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        if(pattern>=smoothstep(.082,.19,d)) discard;
      }
    }`,
      );
  };
}
