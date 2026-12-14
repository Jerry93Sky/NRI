import * as T from 'three';
import { Kit } from './art';
import { form } from './skin';

type Ring = [number, number, number, number?];
type Limb = { arm: T.Bone; fore: T.Bone; thigh: T.Bone; shin: T.Bone; foot: T.Bone; side: number };
const gold = '#d8a963',
  leather = '#54301d',
  dark = '#331e19',
  cloth = '#69222a';
const bead = new T.SphereGeometry(1, 12, 8),
  gem = new T.OctahedronGeometry(1, 1);
type Pt = [number, number, number];
function cord(k: Kit, points: Pt[], size: number, c = gold) {
  k.add(
    0,
    0,
    0,
    1,
    1,
    1,
    c,
    new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 32, size, 6),
  );
}
function shape(k: Kit, c: string, rings: Ring[], folds = 0) {
  k.add(0, 0, 0, 1, 1, 1, c, form(rings, folds, 48));
}
// Narrow woven bands have their own longitudinal coordinates, even over gathered folds.
function band(k: Kit, h: number, w: number, d: number, depth: number, thickness: number, sag = 0) {
  const points: number[] = [],
    triangles: number[] = [],
    uv: number[] = [];
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * 2 * Math.PI,
      x = Math.sin(a) * w,
      z = depth + Math.cos(a) * d;
    for (let j = 0; j <= 1; j++) {
      points.push(x, h + thickness * j - sag * Math.pow(Math.max(0, Math.cos(a)), 3), z);
      uv.push(3 + j, (i / 96) * 6);
      const n = i * 2 + j;
      if (i && j) triangles.push(n - 3, n - 1, n - 2, n - 2, n - 1, n);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(triangles);
  g.computeVertexNormals();
  k.add(0, 0, 0, 1, 1, 1, gold, g);
}
export function tailor(parts: Map<T.Bone, Kit>, body: T.Bone, limbs: Limb[], male: boolean, robe: boolean) {
  const k = new Kit(),
    waist = male ? 0.183 : 0.163,
    chest = male ? 0.226 : 0.199;
  const fabric = robe ? cloth : leather;
  shape(
    k,
    fabric,
    [
      [0.036, 0.197, 0.15],
      [0.095, 0.185, 0.127, 0.013],
      [0.176, waist, 0.116, 0.017],
      [0.23, waist + 0.006, 0.12, 0.02],
      [0.32, chest, 0.14, 0.026],
      [0.375, chest + 0.009, 0.135, 0.021],
      [0.455, 0.224, 0.111],
      [0.485, 0.197, 0.09],
      [0.513, 0.093, 0.076],
    ],
    0.011,
  );
  if (robe) {
    shape(
      k,
      cloth,
      [
        [-0.7, 0.347, 0.26],
        [-0.66, 0.35, 0.266],
        [-0.51, 0.313, 0.233],
        [-0.22, 0.275, 0.211],
        [-0.032, 0.232, 0.183],
        [0.108, 0.207, 0.155, 0.01],
      ],
      0.018,
    );
    band(k, -0.68, 0.36, 0.274, 0, 0.048);
    // Front fall of the robe with a pair of curved, stitched lapels.
    const panel = new T.BufferGeometry(),
      verts: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    for (let j = 0; j <= 32; j++) {
      const t = j / 32,
        y = 0.075 - 0.79 * t,
        w = 0.064 + 0.067 * t;
      for (let i = 0; i <= 16; i++) {
        const u = (i - 8) / 8;
        verts.push(
          w * u,
          y + 0.057 * t ** 3 * u * u,
          0.183 + 0.112 * t - 0.015 * u * u + 0.005 * Math.cos(u * 10 + t * 3),
        );
        uv.push(5 + i / 16, t * 4);
        const a = j * 17 + i;
        if (j && i) indices.push(a - 18, a - 1, a - 17, a - 17, a - 1, a);
      }
    }
    panel.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
    panel.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    panel.setIndex(indices);
    panel.computeVertexNormals();
    k.add(0, 0, 0, 1, 1, 1, '#e1c49b', panel);
    for (const side of [-1, 1])
      cord(
        k,
        [
          [side * 0.06, 0.074, 0.178],
          [side * 0.084, -0.18, 0.21],
          [side * 0.108, -0.45, 0.249],
          [side * 0.13, -0.657, 0.285],
        ],
        0.005,
      );
  } else {
    shape(
      k,
      dark,
      [
        [-0.119, 0.232, 0.17],
        [-0.1, 0.234, 0.173],
        [0.01, 0.22, 0.173],
        [0.096, 0.195, 0.133, 0.012],
      ],
      0.019,
    );
    band(k, -0.117, 0.243, 0.18, 0, 0.019);
  }
  // Collar and layered shoulder cape, low enough to expose the neck.
  shape(
    k,
    cloth,
    [
      [0.356, 0.221, 0.145, 0.024],
      [0.387, 0.244, 0.154, 0.02],
      [0.434, 0.27, 0.15],
      [0.473, 0.257, 0.134],
      [0.495, 0.213, 0.108],
      [0.515, 0.164, 0.094],
      [0.535, 0.092, 0.084],
    ],
    0.022,
  );
  band(k, 0.419, 0.273, 0.168, 0.014, 0.025, 0.061);
  shape(k, dark, [
    [0.493, 0.158, 0.099],
    [0.532, 0.11, 0.092],
    [0.55, 0.107, 0.091],
  ]);
  band(k, 0.526, 0.111, 0.094, 0, 0.018);
  band(k, 0.484, 0.242, 0.141, 0, 0.012, 0.016);
  for (const side of [-1, 1]) {
    const a = side;
    cord(
      k,
      [
        [0, 0.106, 0.166],
        [a * 0.063, 0.183, 0.137],
        [a * 0.098, 0.296, 0.152],
        [a * 0.108, 0.403, 0.166],
      ],
      0.006,
      dark,
    );
    cord(
      k,
      [
        [0, 0.106, 0.173],
        [a * 0.063, 0.183, 0.144],
        [a * 0.098, 0.296, 0.155],
        [a * 0.108, 0.403, 0.169],
      ],
      0.0027,
    );
    cord(
      k,
      [
        [0, 0.286, 0.179],
        [a * 0.061, 0.305, 0.178],
        [a * 0.125, 0.342, 0.169],
        [a * 0.19, 0.401, 0.143],
      ],
      0.003,
    );
    for (let j = 1; j <= 6; j++)
      k.add(
        a * (0.046 + 0.009 * j),
        0.164 + 0.031 * j,
        0.145 + 0.014 * Math.sin(j * 0.5),
        0.004,
        0.004,
        0.004,
        gold,
        bead,
      );
  }
  for (let j = 0; j < 4; j++) k.add(0, 0.177 + 0.044 * j, 0.145 + j * 0.01, 0.008, 0.008, 0.008, gold, bead);
  // Sunburst brooch
  k.add(0, 0.373, 0.196, 0.044, 0.044, 0.014, dark, bead);
  k.add(0, 0.373, 0.21, 0.03, 0.035, 0.012, gold, bead);
  k.add(0, 0.373, 0.218, 0.019, 0.027, 0.014, '#278a88', gem);
  for (let j = 0; j < 16; j++) {
    const a = (j * Math.PI) / 8;
    k.add(0.036 * Math.sin(a), 0.373 + 0.036 * Math.cos(a), 0.208, 0.005, 0.009, 0.006, gold, gem, 0, 0, -a);
  }
  k.add(0, 0.305, 0.191, 0.012, 0.026, 0.014, gold, gem);
  // Waist belt, inset clasp and secondary hip chain.
  shape(k, dark, [
    [0.063, 0.21, 0.153, 0.01],
    [0.074, 0.211, 0.152, 0.01],
    [0.136, waist + 0.023, 0.137, 0.016],
    [0.149, waist + 0.018, 0.136, 0.016],
  ]);
  band(k, 0.078, 0.216, 0.16, 0.012, 0.044);
  k.add(0, 0.1, 0.18, 0.082, 0.08, 0.019, gold, undefined, 0, 0, Math.PI / 4);
  k.add(0, 0.1, 0.193, 0.064, 0.062, 0.015, dark, undefined, 0, 0, Math.PI / 4);
  k.add(0, 0.1, 0.205, 0.03, 0.034, 0.018, gold, gem);
  cord(
    k,
    [
      [-0.19, 0.114, 0.082],
      [-0.126, 0.04, 0.16],
      [0.029, -0.006, 0.191],
      [0.143, 0.011, 0.158],
      [0.204, 0.084, 0.085],
    ],
    0.006,
  );
  for (const l of limbs) {
    const { side } = l;
    const c = new Kit(),
      f = new Kit(),
      b = new Kit(),
      shoe = new Kit();
    shape(
      c,
      cloth,
      [
        [-0.32, 0.052, 0.059],
        [-0.26, 0.069, 0.069],
        [-0.225, 0.059, 0.067],
        [-0.14, 0.074, 0.081],
        [-0.052, 0.084, 0.089],
        [0.003, 0.091, 0.092],
        [0.047, 0.07, 0.07],
      ],
      0.018,
    );
    for (let j = 0; j < 3; j++) {
      const h = 0.077 - 0.051 * j,
        w = 0.115 - 0.008 * j;
      shape(
        c,
        j === 0 ? cloth : dark,
        [
          [h - 0.082, w, 0.119],
          [h - 0.069, w, 0.12],
          [h - 0.02, w * 0.76, 0.083],
          [h, w * 0.25, 0.03],
        ],
        0.008,
      );
      band(c, h - 0.081, w + 0.004, 0.124, 0, 0.018);
    }
    band(c, -0.213, 0.076, 0.084, 0, 0.02);
    shape(f, leather, [
      [-0.25, 0.046, 0.054],
      [-0.208, 0.051, 0.056],
      [-0.094, 0.067, 0.077],
      [-0.049, 0.069, 0.075],
      [-0.025, 0.062, 0.07],
      [0.036, 0.059, 0.059],
    ]);
    for (const y of [-0.241, -0.213, -0.082, -0.056])
      band(f, y, y < -0.15 ? 0.055 : 0.073, y < -0.15 ? 0.06 : 0.082, 0, 0.016);
    for (let j = 0; j < 4; j++)
      f.add(side * (0.06 - 0.004 * j), -0.1 - 0.029 * j, 0.029, 0.006, 0.007, 0.007, gold, bead);
    shape(
      b,
      dark,
      [
        [-0.323, 0.066, 0.089],
        [-0.282, 0.06, 0.073],
        [-0.218, 0.06, 0.068],
        [-0.12, 0.083, 0.086, -0.013],
        [-0.049, 0.084, 0.091],
        [0.034, 0.073, 0.085],
        [0.056, 0.087, 0.096],
      ],
      0.012,
    );
    band(b, 0.014, 0.09, 0.102, 0, 0.037);
    band(b, -0.268, 0.065, 0.08, 0, 0.016);
    shape(shoe, '#281918', [
      [-0.085, 0.075, 0.164, 0.067],
      [-0.064, 0.079, 0.166, 0.067],
    ]);
    shape(shoe, leather, [
      [-0.065, 0.078, 0.164, 0.069],
      [-0.046, 0.076, 0.163, 0.069],
      [-0.028, 0.072, 0.135, 0.048],
      [0.004, 0.068, 0.096, 0.014],
      [0.062, 0.062, 0.076],
    ]);
    band(shoe, 0.003, 0.072, 0.1, 0.014, 0.027);
    parts.set(l.arm, c);
    parts.set(l.fore, f);
    parts.set(l.shin, b);
    parts.set(l.foot, shoe);
  }
  parts.set(body, k);
}
