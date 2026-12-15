import * as T from 'three';
import { Kit } from './art';
import { form } from './skin';
import { attachSight } from './sight';

// Order follows the creator. Style zero retains an unadorned manual outfit.
export const styles = [
  { name: 'Астролябия', outfit: 4, cloth: 1, cut: 1, trim: 0, width: 0.96 },
  { name: 'Стальной авангард', outfit: 2, cloth: 3, cut: 1, trim: 1, width: 1.1 },
  { name: 'Лесной дозор', outfit: 3, cloth: 5, cut: 0, trim: 2, width: 0.98 },
  { name: 'Ночной дозор', outfit: 3, cloth: 6, cut: 2, trim: 1, width: 0.92 },
  { name: 'Странствующий музыкант', outfit: 0, cloth: 3, cut: 1, trim: 0, width: 1 },
  { name: 'Хранитель святыни', outfit: 1, cloth: 1, cut: 1, trim: 0, width: 1.02 },
  { name: 'Солнечная клятва', outfit: 2, cloth: 1, cut: 1, trim: 0, width: 1.08 },
  { name: 'Лесная мантия', outfit: 1, cloth: 5, cut: 0, trim: 3, width: 0.99 },
  { name: 'Меха севера', outfit: 5, cloth: 3, cut: 1, trim: 2, width: 1.19 },
  { name: 'Кристаллы бури', outfit: 1, cloth: 2, cut: 0, trim: 4, width: 0.97 },
  { name: 'Янтарные чётки', outfit: 0, cloth: 4, cut: 3, trim: 2, width: 1 },
  { name: 'Печать сумерек', outfit: 4, cloth: 6, cut: 2, trim: 4, width: 1.03 },
];

const bead = new T.SphereGeometry(1, 10, 7),
  crystal = new T.OctahedronGeometry(1, 0);
const ring = new T.TorusGeometry(1, 0.085, 6, 40);
const gold = '#ecc171',
  steel = '#8697a1',
  ink = '#241d24',
  hide = '#593522',
  cream = '#eee1b9';
type P = [number, number, number];
export function insignia(style: number) {
  if (!style) return;
  const k = new Kit();
  const cord = (path: P[], r: number, color: string) => {
    const line = new T.CatmullRomCurve3(path.map((p) => new T.Vector3(...p)));
    k.add(0, 0, 0, 1, 1, 1, color, new T.TubeGeometry(line, 18, r, 6));
  };
  function strand(y: number, d: number, r: number, color: string) {
    for (let i = 0; i < 27; i++) {
      const a = (i / 26) * Math.PI;
      k.add(
        0.207 * Math.cos(a),
        y - d * Math.sin(a),
        0.128 + 0.124 * Math.sin(a),
        r,
        r,
        r,
        i % 6 === 0 ? gold : color,
        bead,
      );
    }
  }
  function sun(y: number, size: number) {
    k.add(0, y, 0.264, size, size, size, gold, ring);
    k.add(0, y, 0.267, size * 0.58, size * 0.58, 0.017, '#4ab6bc', crystal);
    for (let j = 0; j < 12; j++) {
      const a = (j * Math.PI) / 6;
      k.add(
        size * Math.sin(a),
        y + size * Math.cos(a),
        0.264,
        0.011,
        size * (j % 2 ? 0.31 : 0.57),
        0.009,
        gold,
        crystal,
        0,
        0,
        -a,
      );
    }
  }
  if (style === 1 || style === 10 || style === 12) {
    strand(0.45, 0.108, 0.009, style === 1 ? gold : '#9872ce');
    if (style === 1) {
      sun(0.327, 0.067);
      k.add(0, 0.327, 0.265, 0.097, 0.097, 0.097, gold, ring, 0.63, -0.44);
      // Bound folio with a projecting gilt edge and two leather covers.
      for (const z of [0.181, 0.215])
        k.add(-0.205, 0.034, z, 0.173, 0.219, 0.017, hide, undefined, 0, 0.24, -0.26);
      k.add(-0.205, 0.034, 0.198, 0.164, 0.205, 0.03, cream, undefined, 0, 0.24, -0.26);
      k.add(-0.201, 0.036, 0.232, 0.053, 0.053, 0.053, gold, ring, 0, 0.24);
    } else {
      const curse = style === 12;
      for (const sign of [-1, 1])
        for (let i = 0; i < 6; i++) {
          const f = i / 5;
          k.add(
            sign * (0.176 + 0.172 * f),
            0.476 - 0.047 * f,
            0.113 - 0.077 * f,
            0.049,
            0.156 - 0.073 * f,
            0.048,
            curse ? ink : ['#baadf2', '#7359bc', '#83d5e0'][i % 3],
            crystal,
            0.12,
            0,
            -sign * (0.39 + 0.74 * f),
          );
        }
      k.add(0, 0.307, 0.266, 0.051, 0.081, 0.026, curse ? '#9d3463' : '#86daf5', crystal);
      k.add(0, 0.307, 0.266, 0.07, 0.098, 0.06, curse ? gold : steel, ring);
    }
  }
  if (style === 2 || style === 7) {
    const oath = style === 7;
    for (const sign of [-1, 1]) {
      const x = sign * 0.293;
      for (let i = 0; i < (oath ? 4 : 3); i++) {
        const h = 0.432 + i * 0.016;
        k.add(
          x + sign * i * 0.009,
          h,
          0,
          0.122 - i * 0.008,
          0.061 + i * 0.006,
          0.16 - i * 0.012,
          oath ? gold : steel,
          bead,
          0,
          0,
          sign * (oath ? 0.54 : -0.23),
        );
        k.add(
          x + sign * i * 0.012,
          h - 0.021,
          0,
          0.126 - i * 0.008,
          0.057 + i * 0.006,
          0.161 - i * 0.012,
          ink,
          bead,
          0,
          0,
          sign * (oath ? 0.54 : -0.23),
        );
      }
      if (oath)
        for (let i = 0; i < 4; i++)
          k.add(
            x + sign * 0.026 * i,
            0.551 - i * 0.012,
            0.102,
            0.03,
            0.089,
            0.024,
            gold,
            crystal,
            0,
            0,
            -sign * (0.25 + 0.17 * i),
          );
    }
    if (oath) {
      strand(0.488, 0.123, 0.012, gold);
      sun(0.377, 0.074);
      for (const side of [-1, 1])
        cord(
          [
            [side * 0.108, 0.09, 0.232],
            [side * 0.111, -0.07, 0.221],
            [side * 0.126, -0.28, 0.197],
          ],
          0.011,
          gold,
        );
      k.add(0, -0.093, 0.211, 0.221, 0.378, 0.013, '#203861');
      for (const s of [-1, 1])
        cord(
          [
            [s * 0.102, 0.079, 0.226],
            [s * 0.101, -0.213, 0.226],
            [0, -0.259, 0.227],
          ],
          0.005,
          gold,
        );
      k.add(0, -0.129, 0.224, 0.056, 0.084, 0.015, gold, crystal);
    } else {
      cord(
        [
          [-0.207, 0.472, 0.193],
          [-0.091, 0.318, 0.24],
          [0.054, 0.182, 0.224],
          [0.172, 0.092, 0.183],
        ],
        0.028,
        hide,
      );
      for (let i = 0; i < 4; i++)
        k.add(-0.153 + 0.068 * i, 0.392 - 0.073 * i, 0.252, 0.017, 0.017, 0.009, steel, bead);
    }
  }
  if (style === 3 || style === 4) {
    const stealth = style === 4;
    if (stealth) {
      k.add(
        0,
        0,
        0,
        1,
        1,
        1,
        ink,
        form(
          [
            [0.349, 0.274, 0.228],
            [0.414, 0.312, 0.229],
            [0.502, 0.238, 0.181],
            [0.534, 0.124, 0.139],
          ],
          0.021,
          36,
        ),
      );
      for (let j = 0; j < 4; j++)
        cord(
          [
            [-0.22, 0.434 + 0.017 * j, 0.101],
            [0.018, 0.344 + 0.017 * j, 0.233],
            [0.219, 0.473 + 0.012 * j, 0.116],
          ],
          0.011,
          j === 0 ? steel : '#3a3038',
        );
    } else {
      k.add(0, 0.466, -0.218, 0.441, 0.104, 0.097, '#81724b', bead);
      for (const s of [-1, 1])
        k.add(s * 0.294, 0.467, -0.219, 0.102, 0.102, 0.102, hide, ring, 0, Math.PI / 2);
    }
    for (let i = 0; i < 4; i++) {
      const x = 0.153 - 0.076 * i;
      k.add(x, 0.296 - 0.046 * i, 0.199, 0.063, 0.071, 0.053, stealth ? ink : hide, bead, 0, 0, -0.61);
      k.add(x, 0.311 - 0.046 * i, 0.251, 0.012, 0.014, 0.006, stealth ? steel : gold, bead);
    }
  }
  if (style === 5) {
    // Lute bowl, spruce soundboard, fretted neck and strings.
    const add = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      c: string,
      g?: T.BufferGeometry,
    ) => {
      k.add(-0.206 + 0.79 * y + 0.612 * x, 0.063 + 0.612 * y - 0.79 * x, z, w, h, d, c, g, 0, 0, -0.912);
    };
    add(0, 0, 0.234, 0.155, 0.194, 0.069, hide, bead);
    add(0, 0, 0.285, 0.147, 0.179, 0.025, '#cb8c49', bead);
    add(0, 0.041, 0.312, 0.05, 0.05, 0.005, ink, bead);
    add(0, 0.041, 0.319, 0.058, 0.058, 0.058, gold, ring);
    add(0, 0.397, 0.296, 0.071, 0.563, 0.034, '#482a1d');
    for (let i = 0; i < 9; i++) add(0, 0.145 + 0.049 * i, 0.318, 0.073, 0.006, 0.003, cream);
    for (let i = -2; i <= 2; i++) add(i * 0.009, 0.286, 0.324, 0.002, 0.713, 0.003, cream);
    for (const side of [-1, 1])
      for (let i = 0; i < 3; i++) add(side * 0.049, 0.596 + 0.032 * i, 0.298, 0.02, 0.014, 0.014, gold, bead);
    strand(0.47, 0.1, 0.011, cream);
  }
  if (style === 6) {
    for (const side of [-1, 1]) {
      const x = side * 0.128;
      for (let j = -5; j <= 5; j++) {
        const w = x + 0.009 * j;
        cord(
          [
            [w, 0.487, 0.182],
            [w, 0.366, 0.229],
            [w, 0.13, 0.218],
            [w, -0.15, 0.235],
            [w, -0.51, 0.267],
          ],
          0.007,
          Math.abs(j) === 5 ? gold : cream,
        );
      }
    }
    sun(0.29, 0.089);
    strand(0.474, 0.19, 0.012, cream);
  }
  if (style === 8 || style === 9) {
    const wild = style === 9;
    // Layer short, tapered tufts or leaves along the clavicles.
    const leaf = new T.SphereGeometry(1, 6, 5);
    for (let i = 0; i < (wild ? 970 : 390); i++) {
      const a = k.rand() * Math.PI * 2,
        f = k.rand(),
        side = Math.cos(a);
      const x = (0.188 + 0.187 * f) * side;
      const y = 0.505 - 0.107 * f - 0.044 * Math.sin(a);
      const z = (0.174 + 0.073 * f) * Math.sin(a);
      k.add(
        x,
        y,
        z,
        wild ? 0.012 : 0.028,
        (wild ? 0.049 : 0.044) + k.rand() * 0.039,
        wild ? 0.012 : 0.017,
        k.pick(
          wild ? ['#442a20', '#765238', '#a0815c', '#523c2a'] : ['#263f2b', '#798340', '#526337', '#35482b'],
        ),
        wild ? crystal : leaf,
        k.rand() * 0.83,
        0.2,
        side * (0.3 + k.rand() * 0.63),
      );
    }
    if (wild)
      for (let i = -3; i <= 3; i++)
        k.add(
          i * 0.036,
          0.318 + 0.017 * Math.abs(i),
          0.248,
          0.015,
          0.037 + 0.017 * k.rand(),
          0.022,
          cream,
          crystal,
          0,
          0,
          i * 0.16,
        );
    else strand(0.392, 0.149, 0.016, '#b5762b');
  }
  if (style === 11) {
    for (let i = 0; i < 3; i++)
      strand(0.48 - 0.013 * i, 0.13 + 0.088 * i, 0.023, i === 1 ? '#e1a637' : '#723915');
    for (let j = 0; j < 4; j++) k.add(0, 0.1 - 0.033 * j, 0.229, 0.018, 0.026, 0.016, gold, bead);
    k.add(0, -0.091, 0.23, 0.034, 0.113, 0.025, '#aa4125', bead);
  }
  // One render batch for the whole ensemble, attached to the chest joint.
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const point = new T.Vector3();
  for (const [geo, batches] of k.batches)
    for (const parts of batches.values())
      for (const [m, c] of parts) {
        const start = positions.length / 3,
          pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          point.fromBufferAttribute(pos, i).applyMatrix4(m);
          positions.push(point.x, point.y, point.z);
          colors.push(c.r, c.g, c.b);
        }
        if (geo.index) for (const i of geo.index.array) indices.push(start + i);
        else for (let i = 0; i < pos.count; i++) indices.push(start + i);
      }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.58,
    metalness: 0.1,
    side: T.DoubleSide,
  });
  attachSight(mat);
  const mesh = new T.Mesh(geo, mat);
  mesh.userData.unique = mesh.userData.ownMaterial = true;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
