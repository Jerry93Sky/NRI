import * as T from 'three';
import type { Kit } from './art';
// Visible MakeHuman regions only. Source, license and offline conversion in materials/README.md.
type Part = 'head' | 'arml' | 'armr' | 'handl' | 'handr' | 'legl' | 'legr';
type Anatomy = { orbit: number } & Record<Part, [number[], number[]]>;
async function decode(url: string) {
  const src: Anatomy = await (await fetch(url)).json();
  const parts = new Map<Part, T.BufferGeometry>();
  return {
    orbit: src.orbit,
    part: (key: Part) => {
      if (!parts.has(key)) {
        const [data, triangles] = src[key],
          pos: number[] = [],
          uv: number[] = [];
        for (let i = 0; i < data.length; i += 5) {
          pos.push(data[i] / 1e5, data[i + 1] / 1e5, data[i + 2] / 1e5);
          uv.push(data[i + 3] / 1e5, data[i + 4] / 1e5);
        }
        if (key.startsWith('hand')) {
          for (let i = 0; i < pos.length; i += 3) {
            const bend = T.MathUtils.smoothstep(-pos[i + 1], 0.065, 0.169);
            pos[i] += (key === 'handl' ? -1 : 1) * 0.025 * bend * bend;
            pos[i + 1] += 0.011 * bend;
          }
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        g.setIndex(triangles);
        g.computeVertexNormals();
        g.userData.skin = key === 'head' || key.startsWith('hand');
        parts.set(key, g);
      }
      return parts.get(key)!;
    },
  };
}
const [woman, man] = await Promise.all([
  decode(new URL('./materials/female.json', import.meta.url).href),
  decode(new URL('./materials/male.json', import.meta.url).href),
]);
export const anatomy = (male: boolean) => (male ? man : woman);
export function features(face: Kit, male: boolean, keeper: boolean) {
  const { part, orbit } = anatomy(male);
  face.add(0, 0, 0, keeper ? 1.06 : 1, keeper ? 0.97 : 1, 1, keeper ? '#e7c1aa' : '#ffffff', part('head'));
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
  for (const side of [-1, 1])
    face.add(side * orbit * (keeper ? 1.06 : 1), 0.044, 0.098, 0.024, 0.024, 0.021, '#ffffff', eye);
}
