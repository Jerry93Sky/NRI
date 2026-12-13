import * as T from 'three';
import { Kit } from './art';
import { form } from './skin';

// Sample the broad, unobstructed cheek of each original quarter-view portrait.
// Landmarks are expressed in the 520px reference grid of the party sheet.
const image = new Image();
image.src = new URL('./party.png', import.meta.url).href;
await image.decode();
const canvas = document.createElement('canvas');
canvas.width = canvas.height = 1040;
const ctx = canvas.getContext('2d')!;
ctx.drawImage(image, 0, 0, 1040, 1040);
const pigment = ctx.getImageData(0, 0, 1040, 1040).data;
function read(x: number, y: number) {
  const p = 4 * (Math.round(2 * y) * 1040 + Math.round(2 * x));
  return new T.Color().setRGB(pigment[p] / 255, pigment[p + 1] / 255, pigment[p + 2] / 255, T.SRGBColorSpace);
}
const skull = [
  [-0.112, 0.026, 0.046, 0.069],
  [-0.093, 0.061, 0.071, 0.058],
  [-0.065, 0.082, 0.084, 0.049],
  [-0.027, 0.1, 0.104, 0.033],
  [0.012, 0.115, 0.117, 0.026],
  [0.047, 0.118, 0.121, 0.019],
  [0.082, 0.12, 0.128, 0.018],
  [0.126, 0.119, 0.135, 0.009],
  [0.176, 0.1, 0.112, 0],
  [0.214, 0.062, 0.08, 0],
  [0.228, 0.006, 0.008, 0],
];
function sculpt(male: boolean) {
  const profiles = skull.map(
    ([h, w, d, z]) =>
      new T.Vector3(w + (male && h < -0.03 ? 0.012 : 0) - (!male && h < -0.03 ? 0.006 : 0), d, z),
  );
  const rings = skull.slice(1).flatMap(([y], j) =>
    Array.from({ length: 9 }, (_, k) => {
      const t = k / 9,
        p = profiles[j].clone().lerp(profiles[j + 1], t);
      return [T.MathUtils.lerp(skull[j][0], y, t), p.x, p.y, p.z] as [number, number, number, number];
    }),
  );
  const g = form(rings, 0, 112),
    a = g.attributes.position,
    colors: number[] = [];
  for (let n = 0; n < a.count; n++) {
    const [y, w, d, z0] = rings[Math.floor(n / 112)];
    const angle = (2 * Math.PI * (n % 112)) / 112;
    const u = angle - 0.63 * Math.sin(angle);
    const x = Math.abs(w * Math.sin(u)),
      z = z0 + d * Math.cos(u);
    a.setX(n, w * Math.sin(u));
    const spot = (u: number, v: number, w: number, h: number) =>
      Math.exp(-(((x - u) / w) ** 2 + ((y - v) / h) ** 2));
    const front = T.MathUtils.smoothstep(z, 0.034, 0.103);
    const relief =
      0.029 * spot(0, 0.019, 0.018, 0.052) +
      0.019 * spot(0.007, 0.001, 0.02, 0.014) +
      0.009 * spot(0.021, -0.004, 0.012, 0.008) -
      0.004 * spot(0.049, 0.045, 0.031, 0.019) +
      0.004 * spot(0.05, 0.071, 0.048, 0.014) +
      0.007 * spot(0.071, 0.018, 0.041, 0.023) +
      0.006 * spot(0, -0.027, 0.038, 0.006) +
      0.006 * spot(0, -0.04, 0.031, 0.007) +
      0.007 * spot(0, -0.078, 0.034, 0.02);
    a.setZ(n, z + relief * front);
    const px = male ? 418 - 407 * x : 172 - 428 * x;
    const py = (male ? 70.5 : 82) + (0.045 - y) * (male ? 432 : 486) + 4.7 * spot(0.016, 0.069, 0.028, 0.016);
    const shade = read(px, py + 3 * spot(0.036, -0.03, 0.02, 0.014)).multiplyScalar(male ? 1.62 : 1.18);
    const brow = spot(0.048, 0.067, 0.069, 0.009);
    const eyes = spot(0.049, 0.044, 0.032, 0.011);
    const skinTint = new T.Color(male ? '#c38b65' : '#eab493');
    const soften = T.MathUtils.smoothstep(y, 0.062, 0.083);
    shade.lerp(
      skinTint,
      Math.min(
        0.94,
        (0.21 + 0.68 * soften + 0.61 * spot(0.007, 0.06, 0.02, 0.025)) * (1 - 0.83 * eyes - 0.46 * brow),
      ),
    );
    // Follow the curvature of the sculpt. Keep the iris darker than the eyelids.
    const eyeX = (x - 0.049) / 0.027,
      eyeY = y - 0.044 - 0.002 * eyeX;
    if (Math.abs(eyeX) < 1.15) {
      const top = 0.009 * (1 - eyeX * eyeX);
      const eye = 1 - T.MathUtils.smoothstep(Math.abs(eyeY), top - 0.002, top + 0.001);
      shade.lerp(new T.Color('#bda38b'), eye);
      const iris = 1 - T.MathUtils.smoothstep(Math.hypot(x - 0.05, eyeY - 0.001), 0.009, 0.013);
      shade.lerp(new T.Color(male ? '#23150e' : '#143329'), eye * iris);
      shade.lerp(
        new T.Color('#100c09'),
        eye * (1 - T.MathUtils.smoothstep(Math.hypot(x - 0.05, eyeY), 0.005, 0.007)),
      );
      shade.lerp(new T.Color('#361e18'), Math.max(0, 1 - Math.abs(eyeY - top) / 0.005));
    }
    const base = new T.Color(male && y < -0.014 ? '#41271e' : '#bf805b');
    const blend =
      front * (1 - T.MathUtils.smoothstep(x, 0.082, 0.118)) * (1 - T.MathUtils.smoothstep(y, 0.117, 0.16));
    if (!male) shade.lerp(new T.Color('#a84539'), 0.45 * spot(0.01, -0.032, 0.036, 0.009));
    if (male)
      shade.lerp(
        new T.Color('#36221b'),
        0.79 * (1 - T.MathUtils.smoothstep(y, -0.077, -0.008)) * (1 - spot(0, -0.038, 0.052, 0.016)),
      );
    colors.push(...base.lerp(shade, blend).toArray());
  }
  g.userData.skin = true;
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export function portraitKit(male: boolean) {
  const face = new Kit(),
    hair = male ? '#38251f' : '#78381f',
    oval = new T.SphereGeometry(0.5, 14, 10);
  face.add(0, 0, 0, 1, 1, 1, '#ffffff', sculpt(male));
  for (const side of [-1, 1]) {
    face.add(0.117 * side, 0.012, 0.008, 0.036, 0.078, 0.051, '#bc7855', oval);
    if (!male) face.add(0.12 * side, -0.036, 0.02, 0.014, 0.025, 0.014, '#cc9a52', oval);
  }
  // Swept shell leaves a real opening from brow to jaw.
  const points: number[] = [],
    triangles: number[] = [],
    tints: number[] = [];
  const steps = 48;
  for (let r = 0; r <= 22; r++) {
    const t = r / 22;
    const opening = 1.008 * (1 - T.MathUtils.smoothstep(t, 0.52, 0.71));
    for (let j = 0; j <= steps; j++) {
      const u = opening + ((Math.PI * 2 - 2 * opening) * j) / steps;
      const curve = Math.sqrt(1 - Math.pow(Math.max(0, (t - 0.58) / 0.425), 2));
      const fold = Math.sin(11 * u + 3 * t) + 0.47 * Math.sin(23 * u - 4 * t);
      const width = (male ? 0.155 : 0.187) * curve * (1 + 0.038 * fold);
      const h = (male ? -0.049 : -0.116) + (male ? 0.318 : 0.416) * t;
      const edge = (Math.abs(j - steps / 2) * 2) / steps;
      points.push(
        Math.sin(u) * width,
        h + 0.018 * Math.sin(u * 2) * curve,
        (male ? 0.182 : 0.21) * curve * Math.cos(u) -
          0.033 +
          0.082 * edge ** 5 * (1 - T.MathUtils.smoothstep(t, 0.69, 0.78)),
      );
      const dye = male
        ? fold > 0.65
          ? '#4b3226'
          : '#281b18'
        : (j === 1 || j === steps - 1) && t < 0.84
          ? '#ba8144'
          : '#971f22';
      tints.push(...new T.Color(dye).multiplyScalar(0.82 + 0.19 * fold).toArray());
      const i = r * (steps + 1) + j;
      if (j && r) triangles.push(i - steps - 2, i - steps - 1, i, i - steps - 2, i, i - 1);
    }
  }
  const shell = new T.BufferGeometry();
  shell.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  shell.setAttribute('color', new T.Float32BufferAttribute(tints, 3));
  shell.setIndex(triangles);
  shell.computeVertexNormals();
  face.add(0, 0, 0, 1, 1, 1, '#ffffff', shell);
  const wave = form(
    [
      [-0.5, 0.015, 0.013, 0.01],
      [-0.18, 0.42, 0.46, 0.085],
      [0.14, 0.47, 0.48, 0.01],
      [0.5, 0.07, 0.07, -0.19],
    ],
    0.046,
    12,
  );
  for (const side of [-1, 1]) {
    for (let j = 0; j < 7; j++) {
      const a = 0.88 + j * 0.29;
      face.add(
        side * 0.131 * Math.sin(a),
        male ? 0.074 : 0.007,
        0.132 * Math.cos(a),
        0.048,
        male ? 0.157 : 0.314,
        0.062,
        j % 2 ? hair : male ? '#2a1b14' : '#572718',
        wave,
        0.18,
        0.4 * side,
        0.09 * side,
      );
    }
    if (male)
      for (let j = 0; j < 7; j++) {
        face.add(
          side * (0.015 + 0.015 * j),
          0.173 + 0.014 * Math.cos(j * 0.8),
          0.112 - 0.009 * j,
          0.046,
          0.114,
          0.048,
          j % 2 ? hair : '#251916',
          wave,
          -0.11,
          side * 0.4,
          -0.54,
        );
      }
  }
  if (male) {
    for (const side of [-1, 1])
      for (let n = 0; n < 12; n++) {
        const u = n / 11;
        face.add(
          side * (0.006 + 0.1 * u),
          -0.091 + 0.081 * u * u,
          0.118 - 0.063 * u * u,
          0.031,
          0.067 - u * 0.015,
          0.039,
          n % 2 ? '#492c1d' : '#3e2a21',
          wave,
          -0.17,
          side * 0.33,
          0.18 * side,
        );
      }
  }
  if (!male) {
    for (let j = 0; j < 10; j++) {
      const x = -0.107 + 0.017 * j;
      face.add(
        x,
        0.128 + x * 0.47,
        0.115 - x * 0.18,
        0.032,
        0.128,
        0.045,
        j % 2 ? '#78331c' : '#5c2614',
        wave,
        -0.14,
        0.12,
        -0.93,
      );
    }
    for (let j = 0; j < 11; j++)
      face.add(
        -0.127 + 0.012 * Math.sin(2.4 * j),
        0.063 - j * 0.028,
        0.075 + 0.012 * j,
        0.053,
        0.069,
        0.056,
        j % 2 ? '#582014' : '#863a21',
        oval,
        0,
        0,
        j % 2 ? 0.32 : -0.32,
      );
  } else {
    for (let j = 0; j < 8; j++)
      face.add(
        -0.12 + 0.013 * j,
        0.148 - j * 0.003,
        0.065 + j * 0.007,
        0.04,
        0.124,
        0.038,
        j % 2 ? '#271910' : '#473027',
        wave,
        -0.35,
        0.2,
        -0.52,
      );
  }
  return face;
}
