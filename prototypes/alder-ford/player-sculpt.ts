import { faceProfile } from './player-faces';
import { lineage } from './player-lineage';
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

const bell = (a: number, b: number) => Math.exp(-a * a - b * b);
const offset = (n?: number) => (n ?? 5) - 5;
function sculpt(s: HeroLook) {
  const male = !!s.gender,
    pointed = [0, 2, 4, 5].includes(s.race);
  const body = anatomy(male).body,
    base = faceProfile(s.race, s.face, male);
  const shape = lineage[s.race];
  const p = {
    cheek: base.cheek + shape.cheek * 0.41 + 0.00132 * offset(s.cheeks),
    jaw: base.jaw + 0.0021 * offset(s.jaw) + shape.jaw * 0.39,
    chin: base.chin * 0.8 + shape.chin * 0.52 + 0.002 * offset(s.chin),
    nose: base.nose + shape.nose + 0.00195 * offset(s.nose),
    lips: base.lips + 0.00116 * offset(s.lips),
    arch: base.arch + 0.00155 * offset(s.brows),
  };
  // Saturate extreme combinations of slider and preset smoothly.
  for (const key of Object.keys(p) as (keyof typeof p)[]) {
    const range = key === 'nose' ? 0.029 : 0.022;
    p[key] = range * Math.tanh(p[key] / range);
  }
  const points = new T.Float32BufferAttribute(body.pos, 3);
  const selected=new Set<number>();
  for (let i = 0; i < points.count; i++) {
    const baseY = points.getY(i);
    if(male&&baseY>1.27&&baseY<1.375){
      const throat=bell((baseY-1.323)/.032,0)*(1-T.MathUtils.smoothstep(points.getZ(i),.053,.093));
      points.setX(i,points.getX(i)*(1-.099*throat));
      points.setZ(i,points.getZ(i)-.012*throat*T.MathUtils.smoothstep(points.getZ(i),-.01,.047));
      if(throat>0)selected.add(i);
    }
    // The lower lip sits only a few centimetres above the chin. Leave
    // room for the mandibular plane instead of folding it up into the lip.
    const jawLift = male
      ? 0.006 *
        T.MathUtils.smoothstep(points.getZ(i), 0.043, 0.081) *
        (1 - T.MathUtils.smoothstep(baseY, 1.35, 1.395)) *
        T.MathUtils.smoothstep(baseY, 1.318, 1.335)
      : 0;
    // Keep the entire anatomical throat connected to the jaw, including
    // the original UV seams. Ease its lower edge under the shirt.
    if (baseY > 1.27 && baseY < 1.355 && (points.getZ(i) < 0.044 || baseY < 1.319)) {
      const chin = T.MathUtils.smoothstep(points.getZ(i), 0.04, 0.081);
      const t = (1 - T.MathUtils.smoothstep(baseY, 1.304, 1.355)) * (1 - chin);
      points.setXYZ(
        i,
        points.getX(i) * (1 + (0.12 + shape.throat) * t + (1 - t) * shape.jaw * 4 * chin),
        baseY - 0.043 * t + jawLift + 0.54 * shape.chin * chin,
        points.getZ(i) * (1 + (0.15 + shape.throat) * t) - 0.008 * t + shape.lip * chin,
      );
      selected.add(i);
      continue;
    }
    if (body.slots[4 * i] !== 2 || !body.visible[i]) continue;
    const x = points.getX(i) / 0.88,
      u = Math.abs(x);
    const y = (points.getY(i) - 1.438) / 0.7,
      z = (points.getZ(i) - 0.009) / 0.779;
    const mask =
      T.MathUtils.smoothstep(z, -0.016, 0.068) *
      T.MathUtils.smoothstep(y, -0.18, -0.126) *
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
    const ear = pointed ? helix : 0;
    if (!mask && !nape && !helix && !jawLift) continue;
    const cheek = bell((u - 0.073) / 0.043, (y + 0.011) / 0.036);
    const jaw = bell((u - 0.068) / 0.067, (y + 0.087) / 0.059);
    const chin = bell(u / 0.055, (y + 0.105) / 0.032);
    const nose = bell(u / 0.021, (y + 0.008) / 0.034);
    const brow = bell((u - 0.034) / 0.034, (y - 0.075) / 0.016);
    const mouth = bell((u - 0.035) / 0.021, (y + (male ? 0.064 : 0.051)) / 0.024);
    const muzzle = bell(u / 0.057, (y + 0.064) / 0.046);
    const bridge = bell(u / 0.021, (y - 0.027) / 0.052);
    const ridge = bell((u - 0.048) / 0.054, (y - 0.078) / 0.025);
    const dx =
      shape.lip * muzzle * 0.29 +
      p.cheek * 0.64 * cheek +
      (p.jaw + (male ? 0.004 : -0.002)) * jaw * (0.14 + 0.86 * T.MathUtils.smoothstep(u, 0.042, 0.076)) +
      p.lips * 0.49 * mouth +
      p.nose * 0.37 * nose;
    const dy =
      (p.chin + (male ? 0.005 : 0)) * chin +
      (s.race === 3 ? 0.009 : s.race === 5 ? 0.008 : 0) * nose +
      shape.cant * (u - 0.047) * brow * 2 +
      (p.arch + base.slant * (u - 0.042)) * brow +
      (0.001 + x * 0.012) * mouth +
      (male ? 0.004 : 0.002) * nose;
    const dz =
      (male ? 0.007 : 0.005) * cheek +
      0.008 * chin +
      0.002 * jaw +
      shape.brow * ridge +
      shape.lip * muzzle +
      (shape.nose * 0.46 + base.bridge) * bridge +
      p.nose * nose -
      0.002 * brow +
      (0.001 + base.lips * 0.68) * mouth;
    points.setXYZ(
      i,
      points.getX(i) * (1 - 0.19 * nape) +
        Math.sign(x) * shape.ear[0] * ear +
        0.88 * mask * dx * Math.tanh(x * 60),
      points.getY(i) + jawLift + shape.ear[1] * ear + 0.7 * mask * dy,
      points.getZ(i) * (1 - 0.32 * nape) + shape.ear[2] * ear + 0.779 * mask * dz,
    );
    selected.add(i);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', points);
  geo.setIndex(body.triangles);
  geo.computeVertexNormals();
  // Weld normals across the UV cuts without merging texture coordinates.
  const sums = new Map<string, T.Vector3>(),
    n = new T.Vector3();
  const changed=Array.from(selected);
  const normals = changed.map((i) => {
    const key = body.pos.slice(i * 3, i * 3 + 3).join('/');
    const sum = sums.get(key) ?? new T.Vector3();
    sums.set(key, sum);
    return sum.add(n.fromBufferAttribute(geo.attributes.normal, i));
  });
  const result = changed.map((i, k) => ({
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
