import * as T from 'three';
import { Kit } from './art';

// Open hood. The rim follows a continuous arch from one clavicle to the
// other. Successive sections narrow into a folded point behind the skull.
export function hood(face: Kit) {
  const positions: number[] = [],
    triangles: number[] = [],
    colors: number[] = [],
    uv: number[] = [];
  const slices = 32,
    steps = 80;
  const rim: T.Vector3[] = [];
  for (let j = 0; j <= slices; j++) {
    const t = j / slices;
    const arch = new T.CatmullRomCurve3([
      new T.Vector3(0, -0.297, 0.183),
      new T.Vector3(0.115, -0.262, 0.169),
      new T.Vector3(0.168, -0.198, 0.112),
      new T.Vector3(0.144, -0.107, 0.125),
      new T.Vector3(0.133, -0.018, 0.129),
      new T.Vector3(0.127, 0.086, 0.147),
      new T.Vector3(0.096, 0.149, 0.174),
      new T.Vector3(0.048, 0.173, 0.181),
      new T.Vector3(0, 0.187, 0.191),
    ]);
    for (let i = 0; i <= steps; i++) {
      const a = (2 * i) / steps - 1,
        u = 1 - Math.abs(a);
      const v = arch.getPoint(u);
      const gather = 1 - T.MathUtils.smoothstep(t, 0.61, 1);
      const dome = Math.sin(t * Math.PI);
      const ripples = Math.sin(23 * a + 5 * t) * 0.009 + 0.006 * Math.cos(31 * a - 7 * t);
      const fall = 1 - T.MathUtils.smoothstep(u, 0.13, 0.8);
      const width = 1 + 0.09 * dome + fall * 0.31 * dome;
      const x = Math.sign(a) * (v.x * width + ripples * Math.abs(a) * 1.5) * gather;
      const y =
        T.MathUtils.lerp(v.y, -0.031, 1 - gather) +
        gather * (dome * (0.086 - 0.064 * fall) + 0.008 * Math.cos(14 * a - 4 * t));
      const z = T.MathUtils.lerp(v.z, -0.258, 1 - (1 - t) ** 1.39) + 0.026 * dome * fall + ripples * gather;
      positions.push(x, y, z);
      if (!j) rim.push(new T.Vector3(x, y, z));
      const shade = 0.68 + 0.12 * Math.sin(a * 21 + 5 * t) + 0.21 * u - 0.29 * t;
      colors.push(...new T.Color('#69222a').multiplyScalar(shade).toArray());
      uv.push(13.02 + (0.96 * i) / steps, t);
      if (j && i) {
        const n = j * (steps + 1) + i;
        triangles.push(n - steps - 2, n - 1, n, n - steps - 2, n, n - steps - 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(triangles);
  g.computeVertexNormals();
  face.add(0, 0, 0, 1, 1, 1, '#ffffff', g);
  const edge = new T.CatmullRomCurve3(rim);
  face.add(0, 0, 0.001, 1, 1, 1, '#372720', new T.TubeGeometry(edge, 96, 0.009, 8));
  face.add(0, 0, 0.009, 1, 1, 1, '#d8a963', new T.TubeGeometry(edge, 96, 0.0023, 6));
  return face;
}
