import * as T from 'three';
import { Kit } from './art';
import { attachSight, sightline } from './sight';
import type { Piece, Kind } from './world';

const orb = new T.SphereGeometry(0.5, 12, 8),
  pole = new T.CylinderGeometry(0.5, 0.5, 1, 16),
  cone = new T.ConeGeometry(0.5, 1, 12),
  ring = new T.TorusGeometry(0.46, 0.04, 6, 24),
  stone = new T.IcosahedronGeometry(0.5, 1),
  bowl = new T.CylinderGeometry(0.5, 0.35, 1, 32);
// Fracture the same coordinates on both sides of UV seams.
const vertices = stone.attributes.position;
for (let i = 0; i < vertices.count; i++) {
  const x = vertices.getX(i),
    y = vertices.getY(i),
    z = vertices.getZ(i);
  const width = 1 + 0.18 * Math.sin(x * 11 + y * 7) * Math.sin(z * 12 - y * 4);
  vertices.setXYZ(
    i,
    x * width + 0.19 * y,
    Math.min(0.33 + y * 0.12, Math.max(-0.36, y - 0.11 * x)),
    z * width,
  );
}
stone.computeVertexNormals();
const dark = '#402719',
  timber = '#84512d',
  pine = '#b58853',
  iron = '#363635',
  gold = '#c99346',
  slate = '#423e3e',
  lime = '#bca784';
const moss = ['#556128', '#758436', '#85973f', '#354927'];
const tau = 2 * Math.PI;
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const surface = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: T.DoubleSide });
const hot = new T.MeshBasicMaterial({ vertexColors: true });
for (const mat of [surface, hot]) {
  attachSight(mat);
  sightline(mat);
}
// Each distinct prop keeps one indexed mesh plus an optional luminous insert.
// Copies share buffers, including when grouped by batchStatic.
function bake(k: Kit, rock: boolean) {
  const group = new T.Group();
  for (const lit of [false, true]) {
    const pos: number[] = [],
      uv: number[] = [],
      norm: number[] = [],
      rgb: number[] = [],
      index: number[] = [];
    const p = v(0, 0, 0),
      n = v(0, 0, 0),
      nm = new T.Matrix3();
    for (const [geo, batches] of k.batches)
      for (const [m, c] of batches.get(lit) ?? []) {
        const start = pos.length / 3,
          a = geo.attributes.position;
        nm.getNormalMatrix(m);
        for (let i = 0; i < a.count; i++) {
          p.fromBufferAttribute(a, i).applyMatrix4(m);
          n.fromBufferAttribute(geo.attributes.normal, i).applyNormalMatrix(nm);
          pos.push(p.x, p.y, p.z);
          norm.push(n.x, n.y, n.z);
          if (rock) uv.push(geo.attributes.uv.getX(i), geo.attributes.uv.getY(i));
          const light = lit
            ? 1
            : (0.83 + 0.14 * n.y + 0.055 * Math.sin(p.x * 19 + p.y * 23 + p.z * 31)) *
              (0.62 + 0.38 * T.MathUtils.smoothstep(p.y, 0, 0.24));
          rgb.push(light * c.r, light * c.g, light * c.b);
        }
        if (geo.index) for (const j of geo.index.array) index.push(start + j);
        else for (let j = 0; j < a.count; j++) index.push(start + j);
      }
    if (!pos.length) continue;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    geo.setIndex(index);
    if (rock) geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    const mesh = new T.Mesh(geo, lit ? hot : surface);
    mesh.castShadow = mesh.receiveShadow = !lit;
    group.add(mesh);
  }
  return group;
}
function build(kind: Kind) {
  const k = new Kit(),
    b = k.add.bind(k);
  const rand = () => k.rand(),
    pick = () => k.pick(['#948678', '#8b7864', '#a69985', '#655d51']);
  const beam = (a: T.Vector3, end: T.Vector3, r: number, color: string, w = r) => {
    const mid = a.clone().lerp(end, 0.5),
      dir = end.clone().sub(a);
    const e = new T.Euler().setFromQuaternion(
      new T.Quaternion().setFromUnitVectors(v(0, 1, 0), dir.clone().normalize()),
    );
    b(mid.x, mid.y, mid.z, r, a.distanceTo(end) + 0.008, w, color, undefined, e.x, e.y, e.z);
  };
  const roof = (x: number, y: number, z: number, width: number, depth: number, rise: number) => {
    for (const s of [-1, 1]) {
      const angle = Math.atan2(rise, width / 2);
      b(
        x + (s * width) / 4,
        y + rise / 2,
        z,
        Math.hypot(width / 2, rise),
        0.095,
        depth,
        '#723a27',
        undefined,
        0,
        0,
        -s * angle,
      );
      for (let i = 0; i < 7; i++) {
        const u = (i + 0.5) / 7;
        b(
          x + ((s * width) / 2) * u,
          y + rise * (1 - u) + 0.06,
          z,
          Math.hypot(width / 2, rise) / 6.7,
          0.063,
          depth + 0.025,
          i % 2 ? '#965138' : '#8c4429',
          undefined,
          0,
          0,
          -s * angle * 0.88,
        );
      }
      for (const face of [-1, 1])
        beam(
          v(x, y + rise, z + face * depth * 0.5),
          v(x + (s * width) / 2, y, z + face * depth * 0.5),
          0.108,
          dark,
        );
    }
    b(x, y + rise + 0.08, z, 0.127, 0.135, depth + 0.14, timber);
  };
  const circle = (count: number, r: number, fn: (x: number, z: number, a: number, i: number) => void) => {
    for (let i = 0; i < count; i++) {
      const a = (i * tau) / count;
      fn(r * Math.sin(a), r * Math.cos(a), a, i);
    }
  };
  const masonry = (n: number, r: number, y: number, d: number, h: number) => {
    for (let row = 0; row < n; row++)
      circle(16, r, (_, __, theta) => {
        const a = theta + (row * Math.PI) / 16;
        b(
          r * Math.sin(a),
          y + (row + 0.5) * h,
          r * Math.cos(a),
          r * 0.397,
          h * 0.974,
          d,
          pick(),
          undefined,
          0,
          a,
        );
      });
  };
  switch (kind) {
    case 'lamp':
      b(0, 1.14, 0, 0.124, 2.28, 0.124, dark);
      b(0, 0.176, 0, 0.33, 0.352, 0.33, slate, bowl);
      for (const h of [0.31, 0.44, 1.73, 2.14]) b(0, h, 0, 0.16, 0.052, 0.16, iron);
      b(-0.156, 2.13, 0, 0.85, 0.087, 0.094, timber);
      beam(v(0, 1.73, 0), v(-0.35, 2.13, 0), 0.067, dark);
      b(-0.44, 1.99, 0, 0.024, 0.274, 0.021, iron);
      b(-0.44, 1.63, 0, 0.245, 0.4, 0.245, '#ffcb71', undefined, 0, 0, 0, true);
      for (const s of [-1, 1])
        for (const t of [-1, 1]) b(-0.44 + 0.124 * s, 1.63, 0.124 * t, 0.024, 0.46, 0.024, iron);
      for (const y of [1.414, 1.846]) b(-0.44, y, 0, 0.356, 0.049, 0.356, iron);
      b(-0.44, 1.943, 0, 0.458, 0.184, 0.458, iron, new T.ConeGeometry(0.5, 1, 4), 0, Math.PI / 4);
      break;
    case 'rock':
    case 'cliff':
    case 'cave': {
      const large = kind !== 'rock',
        arch = kind === 'cave';
      const unit = large ? 4.7 : 0.81;
      for (let j = 0; j < (large ? 27 : 9); j++) {
        const t = j / (large ? 27 : 9),
          s = j % 2 ? 1 : -1;
        const r = unit * (0.26 + rand() * 0.65);
        const x = arch ? s * (2.5 + rand() * 2.2) : unit * s * t;
        const y = large ? (1 - t) * 4 : 0.08;
        b(
          x,
          y,
          unit * (rand() - 0.5),
          r * 1.25,
          r * (large ? 1.86 : 1.04),
          r,
          pick(),
          stone,
          rand() * 0.45,
          rand() * 3,
          rand() * 0.6,
        );
      }
      if (arch) {
        for (let j = 0; j <= 12; j++) {
          const a = (j * Math.PI) / 12;
          b(Math.cos(a) * 2.7, 0.5 + Math.sin(a) * 3.1, 1.22, 1.67, 1.89, 3.54, pick(), stone, 0, 0, a);
        }
        b(0, 1, -1.34, 5.23, 5.02, 1.62, '#191913', orb);
      }
      break;
    }
    case 'flowers':
    case 'reeds': {
      const wet = kind === 'reeds';
      for (let j = 0; j < (wet ? 14 : 23); j++) {
        const a = j * 2.4,
          r = Math.sqrt(rand()) * (wet ? 0.56 : 0.41),
          x = Math.sin(a) * r,
          z = Math.cos(a) * r;
        const h = wet ? 0.023 + j * 0.001 : 0.14 + rand() * 0.43;
        if (wet) b(x, h, z, 0.29, 0.023, 0.24, k.pick(moss), orb, 0, a);
        else {
          beam(v(x * 0.87, 0, z * 0.87), v(x, h, z), 0.009, '#4e612b');
          for (const s of [-1, 1])
            b(x + s * 0.042, h * 0.59, z, 0.044, 0.162, 0.024, k.pick(moss), orb, 0, a, s * 0.85);
        }
        if (wet && j % 4) continue;
        const color = wet ? '#fff5dc' : k.pick(['#c3a5ec', '#ebbb58', '#b26973', '#eedfc3']);
        circle(6, wet ? 0.05 : 0.034, (u, w, t) =>
          b(x + u, h + 0.022, z + w, 0.032, 0.025, wet ? 0.081 : 0.053, color, orb, 0.35, t),
        );
        b(x, h + 0.033, z, 0.043, 0.039, 0.043, gold, orb);
      }
      break;
    }
    case 'sign':
      b(0, 0.89, 0, 0.123, 1.78, 0.112, dark);
      for (const s of [-1, 1]) {
        b(0.16 * s, 1.44 + 0.17 * s, 0, 0.939, 0.215, 0.146, timber, undefined, 0, 0, 0.045 * s);
        b(0.62 * s, 1.44 + 0.19 * s, 0, 0.154, 0.154, 0.135, timber, undefined, 0, 0, 0.785);
        for (let j = 0; j < 4; j++)
          b(
            s * (0.154 + j * 0.097),
            1.44 + 0.18 * s,
            0.079,
            0.049,
            0.082,
            0.009,
            pine,
            undefined,
            0,
            0,
            0.34 - j * 0.14,
          );
      }
      break;
    case 'hay':
      b(0, 0.73, 0, 1.79, 1.54, 1.79, '#a47c34', bowl);
      b(0, 1.59, 0, 2.07, 1.37, 2.07, '#b58736', cone);
      circle(84, 0.88, (x, z, a) =>
        beam(
          v(x * 0.85, 0.055, z * 0.85),
          v(x, 1.48 + rand() * 0.22, z),
          0.043,
          k.pick(['#bc934c', '#d0a952', '#966829']),
        ),
      );
      for (const h of [0.42, 1.22]) b(0, h, 0, 1.82, 0.051, 1.82, dark, pole);
      break;
    case 'fire':
      circle(12, 0.53, (x, z, a) => b(x, 0.09, z, 0.32, 0.23, 0.244, pick(), stone, 0, a));
      circle(7, 0.286, (x, z, a) => {
        beam(v(x, 0.09, z), v(-0.4 * x, 0.44, -0.4 * z), 0.119, dark);
        b(x * 0.55, 0.39, z * 0.55, 0.116, 0.42 + 0.31 * rand(), 0.13, '#ff982d', cone, 0.32, a, 0, true);
      });
      break;
    case 'well':
      masonry(5, 0.69, 0, 0.22, 0.186);
      for (const s of [-1, 1]) b(s * 0.672, 1.427, 0, 0.131, 1.61, 0.145, dark);
      b(0, 1.58, 0, 0.127, 1.64, 0.127, timber, pole, 0, 0, Math.PI / 2);
      b(0, 1.06, 0, 0.023, 1.04, 0.023, pine);
      b(0, 0.721, 0, 1.17, 0.03, 1.17, '#193d3b', pole);
      b(0, 1, 0, 0.365, 0.343, 0.365, timber, bowl);
      roof(0, 2.05, 0, 2.04, 1.74, 0.56);
      break;
    case 'fountain':
      masonry(3, 1.52, 0, 0.24, 0.186);
      b(0, 0.462, 0, 2.89, 0.083, 2.89, '#488887', pole);
      for (const [h, r] of [
        [0.57, 1.1],
        [1.56, 0.655],
        [2.5, 0.394],
      ]) {
        b(0, h + 0.407, 0, r * 0.6, 0.86, r * 0.6, lime, bowl);
        b(0, h + 0.813, 0, r * 1.96, 0.29, r * 1.96, pick(), bowl);
        b(0, h + 0.976, 0, r * 1.72, 0.05, r * 1.72, '#64a4a4', pole);
        circle(8, r * 0.91, (x, z) => b(x, h + 0.394, z, 0.022, 1, 0.022, '#82babe', pole));
      }
      b(0, 3.57, 0, 0.23, 0.33, 0.23, gold, orb);
      break;
    case 'stairs':
      for (let j = 0; j < 12; j++) b(0, 0.113 + j * 0.233, 1.32 - j * 0.24, 1.135, 0.098, 0.254, timber);
      for (const s of [-1, 1]) {
        beam(v(s * 0.494, 0, 1.43), v(s * 0.494, 2.62, -1.32), 0.127, dark);
        beam(v(s * 0.536, 0.84, 1.43), v(s * 0.536, 3.46, -1.32), 0.069, timber);
        for (let i = 0; i < 4; i++)
          b(s * 0.535, 0.422 + 0.88 * i, 1.428 - 0.918 * i, 0.061, 0.874, 0.061, dark);
      }
      break;
    case 'hatch':
      for (let j = -3; j <= 3; j++) b(j * 0.163, 0.051, 0, 0.158, 0.095, 1.3, timber);
      for (const s of [-1, 1]) {
        b(0, 0.112, s * 0.451, 1.218, 0.044, 0.107, iron);
        b(s * 0.601, 0.074, 0, 0.085, 0.141, 1.364, dark);
      }
      b(0, 0.167, 0.246, 0.178, 0.178, 0.17, iron, ring);
      break;

    case 'cart':
      for (const s of [-1, 1]) {
        b(s * 0.482, 0.6, 1.34, 0.103, 0.119, 2.52, dark, undefined, 0.274);
        b(s * 0.717, 0.57, 0, 1.2, 1.2, 1.2, dark, ring, 0, Math.PI / 2);
        b(
          s * 0.717,
          0.57,
          0,
          1.24,
          1.24,
          1.24,
          iron,
          new T.TorusGeometry(0.469, 0.019, 6, 24),
          0,
          Math.PI / 2,
        );
        circle(12, 0.547, (x, z) => beam(v(s * 0.717, 0.57, 0), v(s * 0.717, 0.57 + x, z), 0.046, pine));
        for (let j = 0; j < 4; j++)
          b(s * 0.576, 0.795 + 0.153 * j, 0, 0.068, 0.14, 1.85, j % 2 ? pine : timber);
        for (const t of [-1, 1]) b(s * 0.552, 1, t * 0.84, 0.085, 0.915, 0.082, dark);
      }
      b(0, 0.57, 0, 0.167, 1.68, 0.167, iron, pole, 0, 0, Math.PI / 2);
      for (let j = -3; j <= 3; j++) b(j * 0.163, 0.702, 0, 0.16, 0.098, 1.883, timber);
      for (let j = 0; j < 4; j++) b(0, 0.8 + j * 0.153, -0.892, 1.127, 0.14, 0.07, timber);
      for (const s of [-1, 1]) {
        b(0.25 * s, 1.018, -0.22, 0.475, 0.64, 0.475, '#b89366', orb);
        b(0.236 * s, 1.096, 0.494, 0.446, 0.66, 0.637, pine);
        b(0.236 * s, 1.445, 0.488, 0.467, 0.05, 0.694, dark);
      }
      b(0.117, 1.68, 0.413, 0.556, 0.438, 0.501, timber);
      for (const s of [-1, 1]) b(0.117 + s * 0.184, 1.68, 0.413, 0.036, 0.462, 0.538, iron);
      break;
    case 'stall':
      for (const s of [-1, 1]) {
        for (const t of [-1, 1]) b(s * 1.142, 1.197, t * 0.625, 0.099, 2.424, 0.099, dark);
        b(0, 2.265, 0.61 * s, 2.64, 0.083, 0.086, pine);
        b(0, 1.006, s * 0.63, 2.63, 0.127, 0.161, dark);
      }
      for (let i = -5; i <= 5; i++) {
        const c = i % 2 ? '#8f3227' : '#d7ad77';
        b(0.25 * i, 2.413, 0, 0.251, 0.049, 1.985, c, undefined, 0.176);
        b(0.25 * i, 2.132, 0.96, 0.251, 0.241, 0.05, c);
        b(0.25 * i, 2.016, 0.96, 0.245, 0.178, 0.044, c, orb);
        b(0.226 * i, 0.553, 0.618, 0.221, 0.944, 0.054, timber);
        b(0.226 * i, 1.046, 0, 0.223, 0.097, 1.282, pine);
        for (let j = 0; j < 3; j++)
          b(
            0.226 * i + 0.077 * rand(),
            1.183,
            0.069 + j * 0.156,
            0.182,
            0.172,
            0.165,
            i < -1 ? '#933023' : i > 1 ? '#738033' : '#e5a545',
            orb,
          );
      }
      break;
    case 'tent':
      for (const s of [-1, 1]) {
        beam(v(0, 2.711, s * 1.537), v(0, 0, s * 1.537), 0.087, dark);
        b(s * 0.845, 1.316, 0, 3.126, 0.049, 3.56, '#b79967', undefined, 0, 0, -s * 1);
        beam(v(s * 2.08, 0, 1.96), v(s * 1.146, 0.865, 1.649), 0.02, pine);
        b(s * 0.592, 0.602, 1.56, 1.42, 0.061, 1.37, '#94744c', undefined, Math.PI / 2, 0, s * 0.57);
      }
      b(0, 2.658, 0, 0.09, 0.09, 3.765, dark);
      b(0, 1.28, -1.621, 3.28, 2.56, 0.071, '#ad8e61', new T.CylinderGeometry(0.001, 0.5, 1, 3));
      break;
    case 'shrine':
      for (let j = 0; j < 3; j++) b(0, 0.09 + 0.18 * j, 0, 3.15 - j * 0.32, 0.174, 2.39 - j * 0.26, pick());
      for (const s of [-1, 1])
        for (const t of [-1, 1]) {
          b(s * 1, 1.85, t * 0.716, 0.312, 2.72, 0.312, lime, pole);
          for (const y of [0.65, 2.99]) b(s, y, t * 0.716, 0.42, 0.224, 0.42, slate);
        }
      b(0, 3.21, 0, 2.68, 0.242, 2.046, lime);
      roof(0, 3.365, 0, 3.16, 2.44, 1);
      b(0, 0.94, 0, 1.14, 0.86, 0.667, pick());
      b(0, 1.391, 0, 1.38, 0.107, 0.764, lime);
      b(0, 2.067, 0, 0.855, 0.855, 0.86, gold, ring);
      b(0, 2.067, 0, 0.395, 0.395, 0.395, '#ffb252', orb, 0, 0, 0, true);
      break;
    case 'mill':
      b(0, 4.52, 0, 5.16, 9.04, 5.16, lime, new T.CylinderGeometry(0.355, 0.5, 1, 24));
      for (let i = 0; i < 4; i++)
        b(0, 1.85 + i * 2.35, 0, 5.08 - 0.36 * i, 0.203, 5.08 - 0.36 * i, timber, pole);
      for (let i = 0; i < 3; i++)
        circle(8, 2.421 - 0.203 * i, (x, z, a, j) => {
          if (i === 0 && j === 0) return;
          b(x, 1.23 + i * 2.47, z, 0.747, 1.36, 0.222, dark, undefined, 0, a);
          b(x * 1.043, 1.23 + i * 2.47, z * 1.043, 0.531, 1.09, 0.123, '#d0974b', undefined, 0, a);
        });
      b(0, 1.19, 2.466, 1.43, 2.38, 0.243, dark);
      for (let i = 0; i < 9; i++)
        b(0, 9.26 + 0.316 * i, 0, 5.52 - 0.516 * i, 0.544, 5.52 - 0.516 * i, '#703225', bowl);
      b(0, 7.15, 2.261, 1.112, 1.112, 2.26, timber, orb);
      for (let i = 0; i < 4; i++) {
        const a = 0.528 + (i * Math.PI) / 2;
        const sail = (u: number, h: number, w: number, l: number, d: number, c: string) =>
          b(
            u * Math.cos(a) - h * Math.sin(a),
            7.15 + u * Math.sin(a) + h * Math.cos(a),
            3.124,
            w,
            l,
            d,
            c,
            undefined,
            0,
            0,
            a,
          );
        sail(0, 3.064, 0.238, 6.45, 0.21, dark);
        sail(0.6, 4.151, 1.082, 4.184, 0.033, '#ceb787');
        sail(1.134, 4.151, 0.092, 4.312, 0.086, timber);
        for (let j = 0; j < 10; j++) sail(0.58, 2.045 + j * 0.466, 1.27, 0.065, 0.092, timber);
      }
      b(0, 7.15, 3.233, 0.887, 0.887, 0.483, gold, orb);
      break;
    case 'wolf':
    case 'horse':
    case 'sheep': {
      const horse = kind === 'horse',
        sheep = kind === 'sheep',
        fur = horse ? '#6a3721' : sheep ? '#d8c6a3' : '#796e61',
        mane = horse ? '#2d1f1b' : sheep ? '#9b7954' : '#46423c';
      // Quadruped spine along Z. Offset the hocks and fetlocks from the hip and knee.
      const h = horse ? 1.27 : sheep ? 0.585 : 0.57,
        r = horse ? 0.568 : sheep ? 0.348 : 0.386;
      const ell = (x: number, y: number, z: number, w: number, t: number, d: number, c: string, rx = 0) =>
        b(x, y, z, w, t, d, c, orb, rx);
      ell(0, h, 0, horse ? 0.641 : sheep ? 0.572 : 0.349, horse ? 0.88 : sheep ? 0.62 : 0.436, r * 2.85, fur);
      for (const s of [-1, 1]) {
        const z = r * s,
          x = horse ? 0.205 : 0.12;
        ell(
          0,
          h + 0.062,
          z,
          horse ? 0.59 : sheep ? 0.505 : 0.336,
          horse ? 0.846 : 0.452,
          horse ? 0.637 : 0.448,
          fur,
        );
        for (const t of [-1, 1]) {
          const side = x * t,
            step = 0.107 * t * s;
          const knee = v(side, h * 0.527, z + step - 0.1 * s),
            ankle = v(side, 0.144, z + step + 0.018);
          ell(
            side * 0.78,
            h * 0.86,
            z,
            horse ? 0.282 : 0.141,
            h * 0.68,
            horse ? 0.445 : 0.229,
            fur,
            -s * 0.13,
          );
          beam(v(side, h * 0.84, z), knee, horse ? 0.128 : 0.076, fur);
          beam(knee, ankle, horse ? 0.082 : 0.057, mane);
          ell(side, knee.y, knee.z, horse ? 0.156 : 0.087, horse ? 0.201 : 0.109, horse ? 0.147 : 0.094, fur);
          ell(side, 0.083, ankle.z + 0.032, horse ? 0.164 : 0.093, 0.151, horse ? 0.207 : 0.135, dark);
        }
      }
      const top = h + (horse ? 0.65 : sheep ? 0.16 : 0.232),
        snout = r + (horse ? 0.482 : sheep ? 0.25 : 0.31);
      ell(
        0,
        (h + top) / 2,
        r + 0.146,
        horse ? 0.397 : 0.268,
        horse ? 1.041 : 0.535,
        horse ? 0.518 : 0.338,
        fur,
        0.451,
      );
      ell(0, top, snout, horse ? 0.324 : 0.255, horse ? 0.475 : 0.271, horse ? 0.439 : 0.279, fur);
      ell(
        0,
        top - (horse ? 0.187 : 0.055),
        snout + (horse ? 0.169 : 0.145),
        horse ? 0.235 : 0.158,
        horse ? 0.288 : 0.139,
        horse ? 0.483 : 0.284,
        fur,
        horse ? 0.777 : 0.22,
      );
      ell(
        0,
        top - (horse ? 0.309 : 0.083),
        snout + (horse ? 0.295 : 0.251),
        horse ? 0.217 : 0.141,
        horse ? 0.222 : 0.088,
        horse ? 0.235 : 0.099,
        mane,
      );
      for (const t of [-1, 1]) {
        const dx = t * (horse ? 0.141 : 0.109);
        ell(dx, top + 0.036, snout + 0.093, 0.046, 0.054, 0.047, '#181410');
        b(
          t * 0.093,
          top + (sheep ? 0.048 : horse ? 0.247 : 0.151),
          snout - 0.061,
          0.108,
          sheep ? 0.197 : 0.213,
          0.113,
          mane,
          sheep ? orb : cone,
          -0.253,
          0,
          -t * (sheep ? 1.35 : 0.195),
        );
      }
      if (sheep) {
        for (let j = 0; j < 45; j++) {
          const a = j * 2.4;
          ell(
            0.211 * Math.sin(a),
            h + 0.211 * Math.cos(a),
            0.795 * (rand() - 0.5),
            0.221,
            0.243,
            0.23,
            k.pick(['#d5c6a6', '#f3e7d2', '#bbac8c']),
          );
        }
      } else {
        for (let j = 0; j < 12; j++)
          ell(
            0.022 * Math.sin(j),
            h + 0.215 + j * (horse ? 0.056 : 0.018),
            r - 0.05 + j * 0.021,
            0.147,
            0.212,
            0.201,
            mane,
          );
        ell(
          0,
          h - (horse ? 0.231 : 0.052),
          -r - (horse ? 0.33 : 0.31),
          0.176,
          horse ? 1.22 : 0.73,
          0.22,
          mane,
          horse ? 0.255 : 0.78,
        );
        if (horse) {
          ell(0, h + 0.387, 0, 0.806, 0.334, 0.767, '#542c22');
          for (const t of [-1, 1]) b(0.345 * t, h, 0.017, 0.041, 0.72, 0.167, dark);
        }
      }
      break;
    }
    default:
      throw Error('Missing model ' + kind);
  }
  return bake(k, ['rock', 'cliff', 'cave'].includes(kind));
}
const library = new Map<Kind, T.Group>();
export function prop(p: Piece, mineral?: T.Material) {
  let template = library.get(p.kind);
  if (!template) {
    template = build(p.kind);
    library.set(p.kind, template);
  }
  const g = template.clone();
  if (mineral)
    for (const child of g.children)
      if (child instanceof T.Mesh && child.geometry.attributes.uv) child.material = mineral;
  g.position.set(p.x + 0.5 + (p.dx ?? 0), 0, p.z + 0.5 + (p.dz ?? 0));
  g.rotation.y = (p.flip ? Math.PI : 0) + (['horse', 'wolf', 'sheep'].includes(p.kind) ? 0.83 : 0);
  g.scale.setScalar(p.scale ?? 1);
  return g;
}
