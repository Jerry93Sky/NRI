import type { HeroLook } from '../../packages/contracts/src/spatial';
import * as T from 'three';
import { anatomy } from './anatomy';

// Inverse of the source-to-head transform in bake.py. Scale the entire socket,
// eyes, hair and attachments together, compensating for the rig's body proportions.
export function fitHead(head: T.Bone, root: T.Group, male: boolean, multiplier = 1) {
  const size = (male ? 0.114 : 0.11) * multiplier;
  head.scale.set(size / (0.15 * root.scale.x), size / (0.159 * root.scale.y), size / (0.138 * root.scale.z));
}

// Local changes in skull space. Keep the eyes, neck seam, scalp and ear roots fixed.
const profiles = [
  { cheek: 0.004, jaw: 0.002, chin: 0.003, nose: -0.004, arch: 0.002, lips: 0.0015 },
  { cheek: 0.009, jaw: 0.012, chin: 0.007, nose: 0.001, arch: 0.004, lips: 0.003 },
  { cheek: 0.002, jaw: -0.004, chin: -0.001, nose: -0.005, arch: 0.006, lips: -0.001 },
];
const bell = (a: number, b: number) => Math.exp(-a * a - b * b);
const offset = (n?: number) => (n ?? 5) - 5;
function sculpt(s: HeroLook) {
  const male = !!s.gender,
    pointed = [0, 2, 4, 5].includes(s.race);
  const body = anatomy(male).body,
    base = profiles[s.face];
  const p = {
    cheek: base.cheek + 0.0018 * offset(s.cheeks),
    jaw: base.jaw + 0.0021 * offset(s.jaw) + (s.race === 3 || s.race === 5 ? 0.006 : 0),
    chin: base.chin + 0.002 * offset(s.chin),
    nose: base.nose + 0.00195 * offset(s.nose),
    lips: base.lips + 0.0016 * offset(s.lips),
    arch: base.arch + 0.00155 * offset(s.brows),
  };
  const points = new T.Float32BufferAttribute(body.pos, 3);
  const selected: number[] = [];
  for (let i = 0; i < points.count; i++) {
    const baseY = points.getY(i);
    const jawLift = male
      ? 0.016 *
        T.MathUtils.smoothstep(points.getZ(i), 0.043, 0.081) *
        (1 - T.MathUtils.smoothstep(baseY, 1.35, 1.395)) *
        T.MathUtils.smoothstep(baseY, 1.318, 1.335)
      : 0;
    // Keep the entire anatomical throat connected to the jaw, including
    // the original UV seams. Ease its lower edge under the shirt.
    if (baseY > 1.27 && baseY < 1.355) {
      const chin = T.MathUtils.smoothstep(points.getZ(i), 0.04, 0.081);
      const t = (1 - T.MathUtils.smoothstep(baseY, 1.304, 1.355)) * (1 - chin);
      points.setXYZ(
        i,
        points.getX(i) * (1 + 0.12 * t),
        baseY - 0.043 * t + jawLift,
        points.getZ(i) * (1 + 0.15 * t) - 0.008 * t,
      );
      selected.push(i);
      continue;
    }
    if (body.slots[4 * i] !== 2 || !body.visible[i]) continue;
    const x = points.getX(i) / 0.88,
      u = Math.abs(x);
    const y = (points.getY(i) - 1.438) / 0.7,
      z = (points.getZ(i) - 0.009) / 0.779;
    const mask =
      T.MathUtils.smoothstep(z, -0.016, 0.068) *
      T.MathUtils.smoothstep(y, -0.16, -0.1) *
      (1 - T.MathUtils.smoothstep(y, 0.092, 0.134));
    // Ease the nape into the collar as the neck turns. Avoid widening its seam
    // when the skull regains its depth.
    const nape =
      (1 - T.MathUtils.smoothstep(y, -0.16, -0.052)) * 0.32 * (1 - T.MathUtils.smoothstep(z, 0, 0.065));
    // Stretch the existing helix, retaining the ear canal and lobule.
    // Always include the same vertices so switching ancestry restores the base.
    const helix =
      T.MathUtils.smoothstep(u, male ? 0.111 : 0.105, male ? 0.133 : 0.126) *
      bell((y - 0.037) / 0.034, (z + (male ? 0.027 : 0.012)) / 0.036);
    const ear = pointed ? helix * (s.race === 5 ? 0.42 : 1) : 0;
    if (!mask && !nape && !helix && !jawLift) continue;
    const cheek = bell((u - 0.073) / 0.043, (y + 0.011) / 0.036);
    const jaw = bell((u - 0.081) / 0.046, (y + 0.062) / 0.041);
    const chin = bell(u / 0.055, (y + 0.105) / 0.032);
    const nose = bell(u / 0.021, (y + 0.008) / 0.034);
    const brow = bell((u - 0.034) / 0.034, (y - 0.075) / 0.016);
    const mouth = bell((u - 0.035) / 0.021, (y + (male ? 0.064 : 0.051)) / 0.024);
    const dx =
      p.cheek * cheek + (p.jaw + (male ? 0.009 : -0.002)) * jaw + p.lips * mouth + p.nose * 0.52 * nose;
    const dy =
      (p.chin + (male ? 0.005 : 0)) * chin +
      p.arch * brow +
      (0.003 + x * 0.018) * mouth +
      (male ? 0.004 : 0.002) * nose;
    const dz =
      (male ? 0.007 : 0.005) * cheek +
      0.008 * chin +
      0.002 * jaw +
      p.nose * nose -
      0.002 * brow +
      0.001 * mouth;
    points.setXYZ(
      i,
      points.getX(i) * (1 - 0.19 * nape) + Math.sign(x) * 0.067 * ear + 0.88 * mask * dx * Math.tanh(x * 60),
      points.getY(i) + jawLift + 0.039 * ear + 0.7 * mask * dy,
      points.getZ(i) * (1 - 0.32 * nape) + 0.026 * ear + 0.779 * mask * dz,
    );
    selected.push(i);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', points);
  geo.setIndex(body.triangles);
  geo.computeVertexNormals();
  // Weld normals across the UV cuts without merging texture coordinates.
  const sums = new Map<string, T.Vector3>(),
    n = new T.Vector3();
  const normals = selected.map((i) => {
    const key = body.pos.slice(i * 3, i * 3 + 3).join('/');
    const sum = sums.get(key) ?? new T.Vector3();
    sums.set(key, sum);
    return sum.add(n.fromBufferAttribute(geo.attributes.normal, i));
  });
  const result = selected.map((i, k) => ({
    i,
    position: new T.Vector3().fromBufferAttribute(points, i),
    normal: normals[k].normalize(),
  }));
  geo.dispose();
  return result;
}

const activeShape = new WeakMap<T.BufferGeometry, string>();
const shapes = new Map<string, ReturnType<typeof sculpt>>();
export function shapeFace(geometry: T.BufferGeometry, s: HeroLook) {
  const key = [s.gender, s.face, s.race, s.cheeks, s.jaw, s.chin, s.nose, s.lips, s.brows].join('/');
  if (activeShape.get(geometry) === key) return;
  // Preserve the artist's registration of the complexion atlas in the bind pose.
  const { position, normal } = geometry.attributes;
  if (!geometry.hasAttribute('portraitRest')) geometry.setAttribute('portraitRest', position.clone());
  let vertices = shapes.get(key);
  if (!vertices) {
    vertices = sculpt(s);
    if (shapes.size >= 12) shapes.delete(shapes.keys().next().value!);
    shapes.set(key, vertices);
  }
  for (const { i, position: p, normal: n } of vertices) {
    position.setXYZ(i, p.x, p.y, p.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  position.needsUpdate = normal.needsUpdate = true;
  activeShape.set(geometry, key);
}
