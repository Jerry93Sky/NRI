import * as T from 'three';
import type { Kit } from './art';
// Bind-space geometry, joint slots and masked face/hand charts. See materials/README.md.
type Anatomy = { orbit: number; body: [number[], number[], number[], number[], number[]] };
async function decode(url: string) {
  const src: Anatomy = await (await fetch(url)).json();
  const [data, triangles, slots, weights, visible] = src.body;
  const pos: number[] = [],
    uv: number[] = [];
  for (let i = 0; i < data.length; i += 5) {
    pos.push(data[i] / 1e5, data[i + 1] / 1e5, data[i + 2] / 1e5);
    uv.push(data[i + 3] / 1e5, data[i + 4] / 1e5);
  }
  const mesh = new T.BufferGeometry();
  mesh.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  mesh.setIndex(triangles);
  mesh.computeVertexNormals();
  return {
    orbit: src.orbit,
    body: { pos, uv, triangles, slots, weights, visible, normals: mesh.attributes.normal.array },
  };
}
export type Body = Awaited<ReturnType<typeof decode>>['body'];
const [woman, man] = await Promise.all([
  decode(new URL('./materials/female.json', import.meta.url).href),
  decode(new URL('./materials/male.json', import.meta.url).href),
]);
export const anatomy = (male: boolean) => (male ? man : woman);
export function features(face: Kit, male: boolean, keeper: boolean) {
  const { orbit } = anatomy(male);
  const eye = new T.SphereGeometry(1, 36, 24);
  const pigment: number[] = [];
  const a = eye.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i),
      r = Math.hypot(x, y - 0.04);
    const iris = new T.Color(male ? '#583321' : keeper ? '#59768a' : '#476558').multiplyScalar(
      1 + 0.22 * Math.sin(29 * Math.atan2(x, y)),
    );
    const color = new T.Color('#bda693').lerp(iris, 1 - T.MathUtils.smoothstep(r, 0.41, 0.54));
    color.lerp(new T.Color('#160f0c'), 1 - T.MathUtils.smoothstep(r, 0.14, 0.23));
    color.lerp(
      new T.Color('#fff7df'),
      1 - T.MathUtils.smoothstep(Math.hypot(x + 0.13, y - 0.16), 0.055, 0.15),
    );
    pigment.push(...color.toArray());
  }
  eye.setAttribute('color', new T.Float32BufferAttribute(pigment, 3));
  for (const side of [-1, 1]) face.add(side * orbit, 0.044, 0.098, 0.024, 0.024, 0.021, '#ffffff', eye);
}
