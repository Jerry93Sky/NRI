import * as T from 'three';
import { attachSight } from './sight';
import { type Piece, edge } from './world';
const cube = new T.BoxGeometry();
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
}
export function piece(p: Piece, open = false, low = false) {
  const k = new Kit(),
    b = k.add.bind(k);
  if (edge(p.kind)) {
    for (const a of [-0.47, 0.47]) b(a, low ? 0.24 : 1.13, 0, 0.09, low ? 0.48 : 2.26, 0.22, '#582e1a');
    if (low) {
      b(0, 0.22, 0, 0.89, 0.44, 0.15, '#efd29a');
      for (let i = 0; i < 3; i++)
        b((i - 1) * 0.31, 0.18, 0, 0.3, 0.36, 0.19, ['#806856', '#988774', '#ae9674'][i]);
    } else {
      b(0, 2.21, 0, 1, 0.16, 0.22, '#723b1c');
      b(-0.42, 1, -0.45, 0.12, 2, 0.87, '#97461e');
    }
  } else if (p.kind === 'chest') {
    b(0, 0.35, 0, 0.91, 0.65, 0.6, '#854320');
    b(0, open ? 0.83 : 0.66, open ? -0.25 : 0, 0.93, 0.19, 0.63, '#d7842d', cube, open ? 1.45 : 0);
    for (const x of [-0.32, 0.32]) b(x, 0.32, 0, 0.07, 0.55, 0.63, '#412f23');
    b(0, 0.46, 0.32, 0.15, 0.19, 0.05, '#ffbf35');
  }
  const g = k.build();
  g.position.set(p.x + (p.side ? 0 : 0.5), 0, p.z + (p.side || !edge(p.kind) ? 0.5 : 0));
  g.rotation.y = p.side ? Math.PI / 2 : 0;
  return g;
}
