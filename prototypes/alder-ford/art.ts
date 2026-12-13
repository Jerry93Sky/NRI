import * as T from 'three';
import { attachSight } from './sight';
import { type Piece, edge } from './world';
const cube = new T.BoxGeometry(),
  ball = new T.IcosahedronGeometry(1, 0),
  leaf = new T.DodecahedronGeometry(1),
  pole = new T.CylinderGeometry(0.5, 0.5, 1, 10),
  spire = new T.ConeGeometry(0.5, 1, 9),
  ring = new T.TorusGeometry(0.5, 0.025, 6, 40);
const matte = new T.MeshStandardMaterial({ roughness: 0.89, flatShading: true }),
  glow = new T.MeshBasicMaterial();
attachSight(matte);
attachSight(glow);
export class Kit {
  batches = new Map<T.BufferGeometry, Map<boolean, [T.Matrix4, T.Color][]>>();
  seed = 177;
  rand() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  pick(a: string[]) {
    return a[Math.floor(this.rand() * a.length)];
  }
  add(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
    g: T.BufferGeometry = cube,
    rx = 0,
    ry = 0,
    rz = 0,
    lit = false,
  ) {
    if (!this.batches.has(g)) this.batches.set(g, new Map());
    const map = this.batches.get(g)!;
    if (!map.has(lit)) map.set(lit, []);
    map.get(lit)!.push([
      new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(rx, ry, rz))
        .scale(new T.Vector3(w, h, d))
        .setPosition(x, y, z),
      new T.Color(c),
    ]);
  }
  build() {
    const group = new T.Group();
    for (const [geo, map] of this.batches)
      for (const [lit, items] of map) {
        const mesh = new T.InstancedMesh(geo, lit ? glow : matte, items.length);
        items.forEach(([m, c], i) => {
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, c);
        });
        mesh.castShadow = !lit;
        mesh.receiveShadow = !lit;
        group.add(mesh);
      }
    return group;
  }
  tree(x: number, z: number, s: number) {
    const c = this.pick(
      [
        ['#4a6529', '#7e9632', '#a3ac3a'],
        ['#9b4120', '#df7821', '#f6af28'],
        ['#305735', '#448047', '#8caa45'],
      ].map((a) => a.join(',')),
    ).split(',');
    this.add(x, s, z, 0.28 * s, 2 * s, 0.28 * s, '#684025', pole);
    for (let i = 0; i < 8; i++) {
      const a = i * 2.39,
        b = 0.63 * s * Math.sqrt(i / 11);
      this.add(
        x + Math.sin(a) * b,
        (2.75 - i * 0.08) * s,
        z + Math.cos(a) * b,
        0.68 * s,
        0.68 * s,
        0.63 * s,
        c[2 - (i % 3)],
        leaf,
        a,
        i,
      );
    }
  }
  lamp(x: number, z: number, y = 0) {
    this.add(x, y + 0.67, z, 0.09, 1.34, 0.09, '#462d21');
    this.add(x, y + 1.42, z, 0.21, 0.33, 0.21, '#ffcf61', cube, 0, 0, 0, true);
    this.add(x, y + 1.67, z, 0.42, 0.25, 0.42, '#49362c', spire);
  }
  roof(x: number, z: number, w: number, d: number, y: number) {
    for (const a of [-1, 1]) {
      const rows = Math.ceil(d * 1.9);
      for (let j = 0; j < rows; j++) {
        const cols = Math.ceil(w * 2.45);
        for (let i = 0; i < cols; i++)
          this.add(
            x - w / 2 + ((i + 0.5) * w) / cols,
            y + ((0.68 * d) / 2) * (1 - j / rows),
            z + (a * (j + 0.5) * d) / 2 / rows,
            w / cols - 0.007,
            0.13,
            0.43,
            this.pick(['#a8391b', '#c64f28', '#a83d21', '#e5733d', '#b9461c']),
            cube,
            0.6 * a,
          );
      }
    }
    this.add(x, y + 0.34 * d + 0.1, z, w + 0.15, 0.18, 0.24, '#773224');
    for (const a of [-1, 1])
      for (let i = 0; i < 12; i++)
        this.add(x + a * (w / 2 - 0.32), y + 0.08 * i, z, 0.12, 0.19, d * 0.82 * (1 - i / 12), '#8f572f');
  }
  bell(x: number, z: number, y: number) {
    this.add(x, y + 0.1, z, 0.46, 0.54, 0.46, '#e1a239', pole);
    this.add(x, y - 0.18, z, 0.64, 0.12, 0.64, '#ac6619', pole);
    this.add(x, y - 0.3, z, 0.085, 0.1, 0.085, '#ffca65', ball);
  }
}
export function landscape() {
  const k = new Kit(),
    b = k.add.bind(k),
    rnd = () => k.rand();
  const stone = () => k.pick(['#a28a71', '#baa38a', '#998067', '#d2b798', '#887769']);
  b(0, -0.82, 0, 56, 0.3, 48, '#206974');
  for (const x of [-14, 20]) b(x, -0.51, 0, 30, 1, 48, '#718039');
  for (let i = 0; i < 3700; i++) {
    const x = rnd() * 38 - 18,
      z = rnd() * 29 - 14;
    if (x > 1 && x < 5) {
      if (i % 2 === 0)
        b(
          x,
          -0.643,
          z,
          0.05 + rnd() * 0.4,
          0.012,
          0.022,
          k.pick(['#438e92', '#258189', '#64a4a2']),
          cube,
          0,
          rnd() * 0.4,
        );
    } else
      b(
        x,
        -0.005,
        z,
        0.04 + rnd() * 0.25,
        0.014,
        0.1,
        k.pick(['#5f7632', '#929843', '#a3a748', '#505f30']),
        ball,
        0,
        rnd() * 6,
      );
  }
  for (let i = -35; i < 35; i++)
    for (const x of [1, 5])
      b(
        x + rnd() * 0.36 - 0.18,
        -0.34,
        i * 0.4,
        0.34 + rnd() * 0.27,
        0.36 + rnd() * 0.21,
        0.48,
        stone(),
        ball,
        0,
        rnd() * 6,
      );
  for (let i = -35; i < 38; i++)
    for (let j = 0; j < 6; j++) {
      const x = i * 0.5 + 0.25,
        z = j * 0.5 + 1.25;
      b(
        x,
        0.004,
        z,
        0.497,
        0.045,
        0.49,
        x > 1 && x < 5 ? stone() : k.pick(['#bf9661', '#c49b67', '#b4915f', '#c79e69']),
      );
    }
  for (let i = -10; i < 2; i++)
    for (let j = 0; j < 4; j++) b(-5.3 + j * 0.52, 0.012, i * 0.5 + 0.26, 0.515, 0.045, 0.49, stone());
  b(3, -0.24, 2.5, 4.5, 0.48, 3, '#6f5947');
  for (const z of [1, 4])
    for (let i = 0; i < 10; i++) {
      const x = 0.75 + i * 0.5;
      b(x, 0.05, z, 0.49, 0.79, 0.27, stone());
      b(x, 0.46, z, 0.5, 0.1, 0.31, '#dfc39f');
      if (i === 0 || i === 9) {
        b(x, 0.38, z, 0.43, 0.84, 0.43, stone());
        k.lamp(x, z, 0.76);
      }
    }
  for (let i = 0; i < 114; i++) {
    const x = rnd() * 38 - 18,
      z = rnd() * 30 - 15;
    if ((x < 0.5 || x > 5.5) && (x < -12 || x > 12 || z < -8 || z > 8) && Math.abs(z - 2.5) > 2)
      k.tree(x, z, 0.65 + rnd() * 0.85);
  }
  for (const [x, z] of [
    [-10, -5],
    [-10, 0],
    [0.1, -4],
    [0.1, -6],
    [5.7, -4],
    [10, -5],
    [10.5, 5.6],
    [-9, 6.6],
    [-6, 8.5],
    [0.1, 8.7],
  ])
    k.tree(x, z, 1.04);
  for (let i = 0; i < 200; i++) {
    const x = rnd() * 24 - 12,
      z = rnd() * 17 - 8;
    if ((x > 1 && x < 5) || Math.abs(z - 2.5) < 2 || (x < -1 && x > -9.5 && z < 1)) continue;
    for (let j = 0; j < 5; j++)
      b(x + rnd() * 0.3, 0.08, z + rnd() * 0.3, 0.08, 0.115, 0.08, j === 4 ? '#ffd857' : '#49632d', ball);
  }
  for (let i = 0; i < 14; i++)
    for (let j = 0; j < 12; j++)
      b(
        i * 0.5 - 8.75,
        0.026,
        j * 0.5 - 5.75,
        0.494,
        0.055,
        0.49,
        k.pick(['#bb7642', '#96532e', '#af6436', '#aa6030']),
      );
  // Village chapel and open belfry
  b(8, 1.32, -3, 3.8, 2.68, 5.6, '#dbbd8c');
  k.roof(8, -3.6, 4.35, 5, 2.7);
  for (const x of [6.3, 9.7]) b(x, 1.4, -0.14, 0.36, 2.8, 0.4, '#a68663');
  for (const x of [7, 9]) b(x, 2.5, -0.4, 0.22, 5, 0.24, '#805332');
  b(8, 3, -0.38, 2.5, 0.28, 1.5, '#69401f');
  b(8, 4.4, -0.35, 2.3, 0.24, 0.24, '#65371e');
  for (const x of [7.54, 8.46]) k.bell(x, -0.34, 3.82);
  k.roof(8, -0.4, 2.85, 1.58, 4.8);
  b(8, 1, -0.12, 1.4, 2, 0.22, '#77401d');
  b(8, 2, -0.12, 0.7, 0.56, 0.14, '#754022', leaf);
  for (let i = 0; i < 8; i++) b(7.39 + i * 0.175, 1, 0.005, 0.155, 1.92, 0.1, '#975123');
  for (const x of [6.7, 9.3]) k.lamp(x, 0.25);
  // Chapel masonry, arched side windows and a banner over the square
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 8; i++) {
      b(6.08, 0.12 + j * 0.23, -0.52 - i * 0.66, 0.14, 0.218, 0.648, stone());
      b(6.34 + i * 0.475, 0.12 + j * 0.23, -0.18, 0.46, 0.217, 0.14, stone());
    }
  for (const z of [-1.4, -3.1, -4.8]) {
    b(6.06, 1.66, z, 0.16, 1.32, 0.68, '#66412a');
    b(5.96, 1.66, z, 0.08, 1.17, 0.54, '#ffc252', cube, 0, 0, 0, true);
    b(5.91, 1.66, z, 0.08, 1.24, 0.058, '#6f3a18');
    b(5.91, 1.7, z, 0.08, 0.07, 0.63, '#6f3a18');
    b(5.96, 1, z, 0.31, 0.14, 0.86, '#ab865e');
  }
  for (const x of [6.36, 9.64]) {
    b(x, 1.7, 0.16, 0.51, 1.12, 0.06, '#8e1d21');
    b(x, 2.29, 0.16, 0.73, 0.07, 0.08, '#dd9b40');
    b(x, 1.82, 0.21, 0.23, 0.23, 0.05, '#ffc558', cube, 0, 0, 0.785);
  }
  for (const x of [-10.2, -1.25, 5.75])
    for (const z of [0.6, 4.52]) {
      if (x === 5.75 && z < 1) continue;
      for (let i = 0; i < 7; i++)
        b(
          x + rnd() * 0.65,
          0.18,
          z + rnd() * 0.4,
          0.26,
          0.23,
          0.23,
          k.pick(['#3f702e', '#77a43a', '#618c32']),
          leaf,
        );
      for (let i = 0; i < 9; i++)
        b(
          x + rnd() * 0.7,
          0.4,
          z + rnd() * 0.51,
          0.074,
          0.071,
          0.077,
          k.pick(['#fff9e2', '#f8be35', '#c65063']),
          ball,
        );
    }
  for (const x of [-9.5, -1.5]) {
    k.lamp(x, 0.13);
    b(x, 1.86, 0.13, 0.89, 0.09, 0.13, '#5e331c');
    b(x, 1.5, 0.18, 0.55, 0.65, 0.065, '#93281c');
    b(x, 1.51, 0.24, 0.21, 0.21, 0.054, '#ffb432', cube, 0, 0, 0.78);
  }
  // quay
  for (let i = 0; i < 10; i++) b(0.5 + i * 0.2, -0.18, 5.7, 0.19, 0.15, 1.4, '#90552d');
  for (const z of [5.1, 6.3]) b(2.3, -0.35, z, 0.18, 1.3, 0.18, '#553420', pole);
  return k.build();
}
export function piece(p: Piece, open = false, low = false) {
  const k = new Kit(),
    b = k.add.bind(k);
  if (edge(p.kind)) {
    for (const a of [-0.47, 0.47]) b(a, low ? 0.24 : 1.13, 0, 0.09, low ? 0.48 : 2.26, 0.22, '#582e1a');
    if (!low) b(0, 2.21, 0, 1, 0.16, 0.22, '#723b1c');
    if (p.kind === 'wall' || p.kind === 'window') {
      const h = low ? 0.44 : p.kind === 'window' ? 0.75 : 2.12;
      b(0, h / 2, 0, 0.89, h, 0.15, '#efd29a');
      for (let i = 0; i < 3; i++)
        b((i - 1) * 0.31, 0.18, 0, 0.3, 0.36, 0.19, ['#806856', '#988774', '#ae9674'][i]);
      if (!low && p.kind === 'wall') b(0, 1.33, 0, 0.105, 1.55, 0.18, '#754220', cube, 0, 0, 0.58);
      if (p.kind === 'window' && !low) {
        b(0, 1.44, 0, 0.82, 1.24, 0.05, '#549cac');
        b(0, 1.44, 0, 0.06, 1.4, 0.13, '#5d3523');
        for (const y of [0.76, 1.42, 2.07]) b(0, y, 0, 0.93, 0.085, 0.2, '#733919');
      }
    } else if (!open) {
      for (let i = 0; i < 5; i++)
        b(-0.34 + 0.17 * i, 1.06, 0, 0.16, 2.07, 0.15, i % 2 ? '#a25222' : '#be6829');
      for (const y of [0.31, 1.77]) b(0, y, 0, 0.89, 0.11, 0.21, '#392b23');
      for (const a of [-1, 1]) b(0.26, 1, a * 0.14, 0.09, 0.09, 0.09, '#f9c453', leaf);
    } else b(-0.42, 1, -0.45, 0.12, 2, 0.87, '#97461e');
  } else if (p.kind === 'lamp') k.lamp(0, 0);
  else if (p.kind === 'table') {
    for (const [size, y, col] of [
      [1.6, 0.062, '#882c1b'],
      [1.46, 0.065, '#d39243'],
      [1.34, 0.068, '#932c1b'],
    ] as const)
      b(0, y, 0, size, 0.006, size, col);
    b(0, 0.71, 0, 1.07, 0.12, 1.07, '#723516', pole);
    b(0, 0.37, 0, 0.25, 0.7, 0.25, '#61341b', pole);
    b(0.2, 0.8, 0.1, 0.3, 0.045, 0.3, '#fff0c4', pole);
    b(-0.2, 0.9, 0, 0.17, 0.27, 0.17, '#915327', pole);
  } else if (p.kind === 'barrel') {
    b(0, 0.51, 0, 0.85, 1, 0.85, '#9b552c', pole);
    for (const y of [0.24, 0.76]) b(0, y, 0, 0.88, 0.09, 0.88, '#3f3933', pole);
  } else {
    b(0, 0.31, 0, 0.9, 0.51, 0.58, '#97441c');
    b(0, open ? 0.83 : 0.66, open ? -0.25 : 0, 0.93, 0.19, 0.63, '#d7842d', cube, open ? 1.45 : 0);
    for (const x of [-0.32, 0.32]) b(x, 0.32, 0, 0.07, 0.55, 0.63, '#412f23');
    b(0, 0.46, 0.32, 0.15, 0.19, 0.05, '#ffbf35');
  }
  const g = k.build();
  g.position.set(p.x + (p.side ? 0 : 0.5), 0, p.z + (p.side || !edge(p.kind) ? 0.5 : 0));
  g.rotation.y = p.side ? Math.PI / 2 : 0;
  return g;
}
export function figure(i: number) {
  const k = new Kit(),
    b = k.add.bind(k),
    c = ['#c42316', '#254f95', '#39918c'][i];
  for (const a of [-1, 1]) {
    b(a * 0.108, 0.32, 0, 0.17, 0.54, 0.19, '#43281d', pole);
    b(a * 0.12, 0.12, 0.055, 0.18, 0.18, 0.28, '#352623');
    b(a * 0.235, 0.82, 0.035, 0.16, 0.48, 0.16, '#754129', pole, -0.21, 0, a * 0.12);
  }
  b(0, 0.76, 0, 0.48, 0.62, 0.37, i === 2 ? '#e4be85' : '#73432a', pole);
  b(0, 0.72, 0, 0.5, 0.1, 0.38, '#38241c', pole);
  b(0, 0.65, -0.22, 0.84, 1.05, 0.39, c, spire, -0.13);
  b(0, 0.79, -0.245, 0.49, 0.5, 0.14, c, pole, -0.15);
  b(0.13, 1.045, 0.22, 0.05, 0.05, 0.047, '#fbd367', leaf);
  b(0, 1.05, 0, 0.63, 0.24, 0.49, c, pole);
  b(0, 1.32, -0.06, 0.276, 0.3, 0.272, i === 0 ? c : i === 1 ? '#402418' : '#957963', leaf);
  b(0, 1.31, 0.105, 0.18, 0.2, 0.17, '#e8a267', leaf);
  for (const a of [-1, 1]) b(a * 0.067, 1.33, 0.25, 0.018, 0.02, 0.018, '#38211f', ball);
  if (i === 1) b(0.25, 0.78, 0.26, 0.38, 0.38, 0.085, '#be8a42', leaf);
  if (i === 0) b(-0.34, 0.86, 0.12, 0.5, 1.16, 0.5, '#edb251', ring, 0, 1.57);
  return k.build();
}
