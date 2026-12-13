import * as T from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/meshopt_simplifier.module.js';
import { graphics } from './graphics';
const simplifier =
  MeshoptSimplifier.supported &&
  (await MeshoptSimplifier.ready.then(
    () => true,
    () => false,
  ));
const variants = new WeakMap<T.BufferGeometry, Map<number, T.BufferGeometry>>();
const detail = new WeakMap<T.Mesh, number>();
const visited = new WeakMap<T.Material, number>();
const flatLeaves = new T.PlaneGeometry(1, 1);
const position = new T.Vector3();
const swapped: T.Mesh[] = [],
  original: T.BufferGeometry[] = [];
const settings = graphics.settings;
function filter(material: T.Material, max: number) {
  const quality = Math.min(settings.texture, max);
  if (visited.get(material) === quality) return;
  visited.set(material, quality);
  if (material instanceof T.MeshStandardMaterial || material instanceof T.MeshBasicMaterial) {
    const maps =
      material instanceof T.MeshStandardMaterial
        ? [material.map, material.bumpMap, material.normalMap]
        : [material.map];
    for (const texture of maps)
      if (texture && texture.anisotropy !== quality) {
        texture.anisotropy = quality;
        texture.needsUpdate = true;
      }
  }
}
function simplified(base: T.BufferGeometry, level: number) {
  const cache = variants.get(base) ?? new Map<number, T.BufferGeometry>();
  const match = cache.get(level);
  if (match) return match;
  const indices = base.getIndex()!,
    vertices = base.attributes.position;
  if (!(vertices.array instanceof Float32Array) || vertices.itemSize !== 3) return base;
  const count = base.attributes.complexion ? (level === 0 ? 0.07 : 0.135) : level === 0 ? 0.24 : 0.5;
  const [reduced] = MeshoptSimplifier.simplify(
    new Uint32Array(indices.array),
    vertices.array,
    3,
    3 * Math.floor((indices.count * count) / 3),
    level === 0 ? 0.028 : 0.012,
  );
  const geometry = new T.BufferGeometry();
  for (const [name, attribute] of Object.entries(base.attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(new T.BufferAttribute(reduced, 1));
  geometry.boundingSphere = base.boundingSphere;
  geometry.boundingBox = base.boundingBox;
  cache.set(level, geometry);
  variants.set(base, cache);
  base.addEventListener('dispose', () => geometry.dispose());
  return geometry;
}
function swap(m: T.Mesh, geometry: T.BufferGeometry) {
  if (m.geometry === geometry) return;
  swapped.push(m);
  original.push(m.geometry);
  m.geometry = geometry;
}
// Swap only for the draw. Raycasts and editing always use the source geometry.
export function drawSpatial(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.OrthographicCamera) {
  const pixels = renderer.domElement.height / (camera.top - camera.bottom);
  const anisotropy = renderer.capabilities.getMaxAnisotropy() || 1;
  try {
    scene.traverseVisible((o) => {
      if (!(o instanceof T.Mesh)) return;
      filter(o.material, anisotropy);
      if (o.userData.crownSpray) {
        if (!settings.foliage) swap(o, flatLeaves);
        return;
      }
      if (o.userData.grass) {
        o.geometry.setDrawRange(0, 9 * settings.grass);
        return;
      }
      if (!simplifier || settings.models === 2 || !o.geometry.index || o.geometry.index.count < 5000) return;
      if (!(o instanceof T.SkinnedMesh) && !o.geometry.userData.herd) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const diameter = 2 * o.geometry.boundingSphere.radius * o.getWorldScale(position).y * pixels;
      const previous = detail.get(o);
      const selected =
        diameter < (previous === 0 ? 102 : 86) ? 0 : diameter < (previous === 2 ? 150 : 178) ? 1 : 2;
      detail.set(o, selected);
      const level = Math.max(settings.models, selected);
      if (level !== 2) swap(o, simplified(o.geometry, level));
    });
    renderer.render(scene, camera);
  } finally {
    for (let i = 0; i < swapped.length; i++) swapped[i].geometry = original[i];
    swapped.length = original.length = 0;
  }
}
