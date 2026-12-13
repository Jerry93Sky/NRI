import * as T from 'three';
import { Kit } from './art';
import { attachSight, sightline } from './sight';

type Animal = 'wolf' | 'horse' | 'sheep';
const studies: Record<Animal, [number[], number[]]> = await (
  await fetch(new URL('./materials/herd.json', import.meta.url))
).json();
const ball = new T.SphereGeometry(0.5, 14, 10),
  hoof = new T.CylinderGeometry(0.37, 0.5, 1, 14);
const smooth = T.MathUtils.smoothstep;
function fibres(curly: boolean) {
  const paper = document.createElement('canvas');
  paper.width = paper.height = 512;
  const c = paper.getContext('2d')!,
    k = new Kit();
  c.fillStyle = '#b9b9b9';
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 25500; i++) {
    const x = k.rand() * 512,
      y = k.rand() * 512,
      t = k.rand();
    c.strokeStyle = k.rand() < 0.52 ? '#35353567' : '#ffffff88';
    const length = 6 + 14 * t;
    for (const u of [x, ...(x < 18 ? [x + 512] : x > 494 ? [x - 512] : [])])
      for (const v of [y, ...(y < 24 ? [y + 512] : y > 488 ? [y - 512] : [])]) {
        c.beginPath();
        if (curly) c.arc(u, v, 1.1 + t * 4, t * 6, t * 6 + 4);
        else {
          c.moveTo(u, v);
          c.quadraticCurveTo(
            u + length * 0.6,
            v + 3,
            u + length,
            v + length * (0.23 + 0.28 * Math.sin(y * 0.049) + 0.3 * t),
          );
        }
        c.stroke();
      }
  }
  const tex = new T.CanvasTexture(paper);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  const mat = new T.MeshStandardMaterial({
    map: tex,
    bumpMap: tex,
    bumpScale: curly ? 0.012 : 0.003,
    vertexColors: true,
    roughness: 0.88,
  });
  attachSight(mat);
  sightline(mat);
  return mat;
}
let fleece: T.Material | undefined, coat: T.Material | undefined;
export function pelt(kind: Animal) {
  const [coords, indices] = studies[kind],
    g = new T.BufferGeometry(),
    rgb: number[] = [],
    uv: number[] = [];
  const a = new T.Float32BufferAttribute(
    coords.map((x) => x * 0.0001),
    3,
  );
  g.setAttribute('position', a);
  g.userData.herd = true;
  g.setIndex(indices);
  g.computeVertexNormals();
  const wool = kind === 'sheep',
    horse = kind === 'horse',
    ink = new T.Color(),
    paint = new T.Color();
  for (let j = 0; j < a.count; j++) {
    const x = Math.abs(a.getX(j)),
      y = a.getY(j),
      z = a.getZ(j);
    const mark = (tone: string, f: number) => ink.lerp(paint.set(tone), f);
    if (horse) {
      ink.set('#a15530');
      mark('#49251c', 1 - smooth(y, 0.39, 0.87));
      mark('#502820', 0.5 * smooth(y, 1.2, 1.64));
      mark('#373031', smooth(z - y * 0.38, 0.48, 0.68));
      mark(
        '#ffe1ba',
        (1 - smooth(x, 0.009, 0.039 + 0.012 * Math.sin(32 * y))) *
          smooth(z, 0.99, 1.15) *
          smooth(y, 1.61, 1.82),
      );
      if (a.getX(j) < 0 && z < 0) mark('#eadac2', 1 - smooth(y, 0.29, 0.34));
    } else if (wool) {
      ink.set('#eee0c2');
      mark('#ae9779', 0.64 * (1 - smooth(y, 0.34, 0.65)));
      mark('#55443a', Math.max(1 - smooth(y, 0.295, 0.375), smooth(z, 0.46, 0.566)));
      mark('#edd5ae', smooth(y, 0.82, 0.92) * (1 - smooth(x, 0.03, 0.096)));
    } else {
      ink.set('#9a8974');
      mark('#373639', smooth(y - 0.12 * Math.sin(z * 6), 0.54, 0.755) * 0.91);
      mark(
        '#e5d7ba',
        Math.max(1 - smooth(y, 0.39, 0.57), smooth(z, 0.49, 0.665) * (1 - smooth(y, 0.769, 0.837))),
      );
      mark('#413b36', smooth(y, 0.8, 0.93) * (1 - smooth(x, 0.015, 0.082)));
      mark('#211f20', 1 - smooth(z, -0.93, -0.781));
      mark('#d0b998', 1 - smooth(y, 0.09, 0.21));
    }
    const grain = 0.92 + 0.07 * Math.sin(43 * z + Math.sin(29 * y) * 2) * Math.cos(48 * x + 33 * y);
    rgb.push(...ink.multiplyScalar(grain * (0.81 + 0.22 * g.attributes.normal.getY(j))).toArray());
    uv.push((z + 0.76 * x) * 2.1, (y - 0.36 * x + 0.074 * Math.sin(z * 5)) * 2.1);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  const m = new T.Mesh(g, wool ? (fleece ??= fibres(true)) : (coat ??= fibres(false)));
  m.castShadow = m.receiveShadow = true;
  return m;
}
export function details(k: Kit, kind: Animal) {
  const b = k.add.bind(k),
    horse = kind === 'horse',
    sheep = kind === 'sheep';
  const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
  const black = '#201a19',
    walnut = '#40271c';
  function lock(points: T.Vector3[], w: number, col: string, flat = 0.52) {
    const path = new T.CatmullRomCurve3(points);
    const geo = new T.TubeGeometry(path, 9, w, 5),
      p = geo.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const t = Math.floor(j / 6) / 9,
        center = path.getPointAt(t);
      const d = v(p.getX(j), p.getY(j), p.getZ(j))
        .sub(center)
        .multiplyScalar(1 - 0.98 * t * t);
      d.z *= flat;
      d.add(center);
      p.setXYZ(j, d.x, d.y, d.z);
    }
    geo.computeVertexNormals();
    b(0, 0, 0, 1, 1, 1, col, geo);
  }
  for (const s of [-1, 1]) {
    const [x, y, z, r] = horse
      ? [0.122, 1.93, 1.054, 0.043]
      : sheep
        ? [0.096, 0.835, 0.61, 0.031]
        : [0.073, 0.852, 0.645, 0.027];
    b(x * s, y, z, r * 1.14, r * 0.93, r * 1.41, black, ball);
    b((x + r * 0.23) * s, y, z + r * 0.32, r * 0.74, r * 0.64, r * 0.81, horse ? '#5e3922' : '#c39248', ball);
    b((x + r * 0.39) * s, y, z + r * 0.49, r * 0.48, r * 0.57, r * 0.54, black, ball);
    b((x + r * 0.51) * s, y + r * 0.13, z + r * 0.67, r * 0.16, r * 0.16, r * 0.16, '#fffada', ball);
    if (horse) {
      lock(
        [v(0.077 * s, 2.01, 0.964), v(0.093 * s, 2.124, 0.98), v(0.118 * s, 2.221, 1.027)],
        0.048,
        walnut,
        0.93,
      );
      b(0.095 * s, 2.126, 1.012, 0.052, 0.125, 0.024, '#764539', ball, 0.26, 0, -s * 0.2);
      b(0.076 * s, 1.617, 1.357, 0.049, 0.043, 0.027, black, ball, 0, s * 0.628, 0.35 * s);
      for (const front of [true, false]) {
        const z0 = (front ? 0.508 + s * 0.052 : -0.642 - s * 0.081) + 0.06;
        b(0.182 * s, 0.053, z0, 0.139, 0.103, 0.172, '#382e2a', hoof, -0.085);
      }
    } else if (sheep) {
      b(0.154 * s, 0.849, 0.498, 0.205, 0.064, 0.084, '#524537', ball, 0, 0.29 * s, -0.32 * s);
      b(0.166 * s, 0.846, 0.521, 0.141, 0.029, 0.052, '#ab7560', ball, 0, 0.29 * s, -0.32 * s);
      for (const front of [true, false])
        for (const toe of [-1, 1])
          b(
            0.139 * s + 0.016 * toe,
            0.032,
            (front ? 0.314 : -0.383) + s * 0.049 + 0.028,
            0.039,
            0.059,
            0.084,
            black,
            hoof,
            -0.17,
          );
    } else {
      lock(
        [v(0.062 * s, 0.887, 0.531), v(0.083 * s, 0.974, 0.536), v(0.113 * s, 1.056, 0.55)],
        0.055,
        '#3f3933',
        0.69,
      );
      lock(
        [v(0.068 * s, 0.919, 0.567), v(0.081 * s, 0.959, 0.568), v(0.104 * s, 1.028, 0.571)],
        0.035,
        '#ad8d7b',
        0.45,
      );
      for (let j = 0; j < 20; j++) {
        const t = j / 20;
        lock(
          [
            v(0.097 * s, 0.862 - t * 0.037, 0.557),
            v(0.118 * s, 0.797 - t * 0.05, 0.535 - 0.11 * t),
            v(s * (0.154 + 0.024 * k.rand()), 0.741 - 0.127 * t - 0.044 * k.rand(), 0.478 - 0.154 * t),
          ],
          0.012,
          k.pick(['#84755e', '#6b6053', '#978971']),
        );
      }
    }
  }
  if (!horse)
    b(0, sheep ? 0.674 : 0.795, sheep ? 0.771 : 0.824, sheep ? 0.071 : 0.084, 0.048, 0.048, black, ball);
  if (horse) {
    // Saddle blanket wraps around the barrel. Stitching and tack share the detail mesh.
    const pad = new T.BufferGeometry(),
      pts: number[] = [],
      tri: number[] = [];
    for (let i = 0; i <= 22; i++)
      for (let j = 0; j <= 16; j++) {
        const u = (i - 11) * 0.134,
          z = (j - 8) * 0.047 - 0.038;
        pts.push(
          0.338 * Math.sin(u) * (1 - 0.13 * z * z),
          1.237 + 0.405 * Math.cos(u) + 0.126 * z * z - 0.043 * z,
          z,
        );
        const idx = i * 17 + j;
        if (i && j) tri.push(idx - 18, idx - 1, idx, idx - 18, idx, idx - 17);
      }
    pad.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    pad.setIndex(tri);
    pad.computeVertexNormals();
    b(0, 0, 0, 1, 1, 1, '#28414a', pad);
    b(0, 1.646, -0.07, 0.536, 0.139, 0.608, '#422519', ball);
    for (const side of [-1, 1]) {
      b(0, 1.692, side * 0.244 - 0.061, 0.453, 0.145, 0.116, '#63351e', ball, side * 0.415);
      b(side * 0.315, 1.376, -0.047, 0.106, 0.424, 0.433, '#68371e', ball, 0, 0, side * 0.266);
      b(side * 0.361, 1.237, -0.04, 0.031, 0.555, 0.057, walnut, ball);
      b(side * 0.361, 1.265, -0.04, 0.044, 0.051, 0.07, '#b58747', hoof);
      b(
        side * 0.36,
        0.992,
        -0.04,
        0.125,
        0.178,
        0.14,
        '#89775a',
        new T.TorusGeometry(0.44, 0.065, 5, 14),
        0,
        Math.PI / 2,
      );
    }
    for (let j = 0; j < 66; j++) {
      const t = j / 66,
        off = 0.025 * k.rand(),
        tone = k.pick(['#301b14', '#4b3023', '#231918', '#513328']);
      const y = 2.052 - 0.448 * t,
        z = 0.908 - 0.561 * t;
      lock(
        [
          v(0, y, z),
          v(-0.057, y + 0.036, z - 0.064),
          v(-0.189 - 0.087 * t, y - 0.121, z + 0.036),
          v(-0.204 - 0.094 * t, y - 0.248 - off, z + 0.097 * k.rand()),
        ],
        0.024,
        tone,
      );
      const x = (k.rand() - 0.5) * 0.167;
      lock(
        [
          v(x, 1.449, -0.804),
          v(x * 1.22, 1.246, -0.941),
          v(x * 1.55, 0.737, -0.982),
          v(x * 1.54 - 0.105, 0.278 + k.rand() * 0.312, -1.092 + 0.125 * k.rand()),
        ],
        0.021,
        tone,
      );
    }
    for (let j = 0; j < 19; j++) {
      const x = (j - 9) * 0.007;
      lock(
        [
          v(x, 2.061, 0.94),
          v(x, 2.067, 1.062),
          v(x - 0.039, 1.984, 1.167),
          v(x - 0.054, 1.918 + 0.048 * k.rand(), 1.183),
        ],
        0.013,
        black,
      );
    }
  }
}
