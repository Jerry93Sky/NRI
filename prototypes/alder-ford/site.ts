import * as T from 'three';
import { foundation, type Piece } from './world';
import { bounds } from './interior';
import { floorShading } from './hall';
import { Kit } from './art';
import { dressed } from './finish';
import { metre, sill, storeyHeight } from './units';

// Interior edits and navigation use metres. The surrounding terrain remains in map coordinates.
export class Site extends T.Group {
  private canvas = document.createElement('canvas');
  private texture = new T.CanvasTexture(this.canvas);
  private floor = new T.Mesh(
    new T.PlaneGeometry(),
    new T.MeshStandardMaterial({ map: this.texture, roughness: 0.88 }),
  );
  private base = new T.Group();
  private panels: { mesh: T.InstancedMesh; rest: Float32Array; ranges: number[][] }[] = [];
  private shell?: T.Object3D;

  private cut = 0;
  private goal = 0;
  private building?: Piece;
  private ground = 0;
  private direction = 1;
  private storey = -1;
  private street?: T.Group;
  private nearby: T.Object3D[] = [];
  private source?: T.Group;
  constructor() {
    super();
    this.texture.colorSpace = T.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.floor.receiveShadow = true;
    this.floor.rotation.x = -Math.PI / 2;
    this.add(this.floor, this.base);
    this.visible = false;
  }
  get yaw() {
    return this.direction < 0 ? Math.PI : 0;
  }
  toMap(v: T.Vector3) {
    return this.localToWorld(v.clone());
  }
  toPlan(v: T.Vector3) {
    return this.worldToLocal(v.clone());
  }
  start(h: Piece, ground: number, street: T.Group, source: T.Group) {
    this.building = h;
    this.ground = ground;
    this.direction = h.flip ? -1 : 1;
    this.visible = true;
    this.street = street;
    this.source = source;
    // The street batches include trunks from multiple tiles. Restore originals for independent occlusion.
    source.visible = false;
    street.traverse((o) => {
      if (o instanceof T.Mesh) o.visible = true;
    });

    const shell = street.children.find((o) => o.userData.p === h);
    this.shell = shell;
    // House components are instanced, with independent transforms in each clone.
    // Slice only the selected facade. This avoids compiling more material and shadow variants on entry.
    shell?.traverse((o) => {
      if (!(o instanceof T.InstancedMesh)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const m = new T.Matrix4(),
        box = new T.Box3();
      const ranges = Array.from({ length: o.count }, (_, j) => {
        o.getMatrixAt(j, m);
        box.copy(o.geometry.boundingBox!).applyMatrix4(m);
        return [box.min.y, box.max.y];
      });
      this.panels.push({ mesh: o, rest: new Float32Array(o.instanceMatrix.array), ranges });
    });
    this.cut = ground + 4;
  }
  animate(dt: number, motion: boolean) {
    if (!this.building || this.cut === this.goal) return false;
    const d = this.goal - this.cut;
    this.cut += Math.sign(d) * Math.min(Math.abs(d), motion ? dt * 10 : Math.abs(d));
    if (Math.abs(this.goal - this.cut) < 0.001) this.cut = this.goal;
    if (this.shell) {
      const limit = (this.cut - this.shell.position.y) / this.shell.scale.y;
      for (const { mesh, rest, ranges } of this.panels) {
        const a = mesh.instanceMatrix.array;
        a.set(rest);
        for (let j = 0; j < ranges.length; j++) {
          const [bottom, top] = ranges[j],
            base = j * 16;
          if (limit >= top) continue;
          if (limit <= bottom) {
            a.fill(0, base, base + 15);
            continue;
          }
          const s = (limit - bottom) / (top - bottom);
          for (const k of [1, 5, 9]) a[base + k] *= s;
          a[base + 13] = bottom + (rest[base + 13] - bottom) * s;
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    return true;
  }
  orient(angle: number) {
    if (!this.building || !this.street) return;
    const f = foundation(this.building)!;
    const a = angle + this.yaw;
    const x = Math.sin(a),
      z = Math.cos(a);
    for (const o of this.nearby) o.visible = true;
    this.nearby = [];
    for (const o of this.street.children) {
      if (o === this.shell) continue;
      const p = o.userData.p as Piece;
      if (
        !p ||
        (!foundation(p) &&
          !o.userData.crown &&
          !['cave', 'cliff', 'tent', 'cart', 'stall', 'mill', 'willow', 'oak', 'pine', 'apple'].includes(
            p.kind,
          ))
      )
        continue;
      const dx = o.position.x - f.x,
        dz = o.position.z - f.z;
      const along = dx * x + dz * z,
        across = dx * z - dz * x;
      const reach = o.userData.crown ? 2.45 : foundation(p) ? 1.35 : 1.75;
      if (
        along > -Math.max(f.w, f.d) - reach &&
        along < 10 &&
        Math.abs(across) < Math.abs(f.w * z) + Math.abs(f.d * x) + reach
      ) {
        this.nearby.push(o);
        o.visible = false;
      }
    }
  }
  draw(pieces: Piece[], i: number, grid: boolean) {
    const h = this.building!,
      f = foundation(h)!,
      b = bounds(h);
    const mid = (b.top + b.bottom + 1) / 2;
    const elevation = this.ground + sill + i * storeyHeight;
    this.scale.setScalar(metre);
    this.rotation.y = this.yaw;
    this.position.set(
      f.x - this.direction * 0.5 * this.scale.x,
      elevation,
      f.z - this.direction * mid * this.scale.z,
    );
    this.updateMatrixWorld(true);
    this.goal = elevation - 0.008;
    if (this.storey !== i) {
      this.storey = i;
      this.clearBase();
      const k = new Kit(),
        add = k.add.bind(k);
      add(0.5, -0.136, mid, b.width + 0.17, 0.246, b.depth + 0.19, '#513424');
      for (const s of [-1, 1]) {
        add(0.5, -0.04, mid + (s * b.depth) / 2, b.width + 0.23, 0.115, 0.188, '#b08659');
        add(0.5 + (s * b.width) / 2, -0.04, mid, 0.188, 0.115, b.depth + 0.23, '#b08659');
      }
      this.base.add(dressed(k));
    }
    this.floor.scale.set(b.width, b.depth, 1);
    this.floor.position.set(0.5, 0.004, mid);
    const c = this.canvas;
    c.width = b.width * 64;
    c.height = b.depth * 64;
    const ctx = c.getContext('2d')!,
      k = new Kit();
    const chapel = h.kind === 'chapel';
    ctx.fillStyle = chapel ? '#75604c' : '#45251b';
    ctx.fillRect(0, 0, c.width, c.height);
    for (let row = 0; row < c.height; row += chapel ? 32 : 13) {
      const len = chapel ? 51 : 127;
      for (let x = -Math.floor(k.rand() * len); x < c.width; x += len) {
        ctx.fillStyle = chapel
          ? k.pick(['#a78e72', '#baa384', '#97836b', '#b89c7c'])
          : k.pick(['#97603b', '#915736', '#a56942', '#855239']);
        ctx.fillRect(x, row, len - 1, chapel ? 31 : 12);
        for (let j = 0; j < 20; j++) {
          ctx.fillStyle = j % 3 ? '#3e24151d' : '#fff7c91c';
          ctx.fillRect(
            x + k.rand() * len,
            row + k.rand() * (chapel ? 31 : 12),
            k.rand() * (chapel ? 5 : 26),
            0.8,
          );
        }
      }
    }
    ctx.translate((b.rx - 15) * 64, (-b.top - 15) * 64);
    floorShading(ctx, pieces);
    ctx.resetTransform();
    if (grid) {
      ctx.strokeStyle = '#ffda8760';
      for (let x = 0; x < c.width; x += 64)
        for (let y = 0; y < c.height; y += 64) ctx.strokeRect(x + 0.5, y + 0.5, 64, 64);
    }
    this.texture.needsUpdate = true;
  }
  private clearBase() {
    this.base.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
    });
    this.base.clear();
  }
  end() {
    for (const { mesh, rest } of this.panels) {
      mesh.instanceMatrix.array.set(rest);
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.panels = [];
    for (const o of this.nearby) o.visible = true;
    this.source!.visible = true;
    this.nearby = [];
    this.storey = -1;
    this.building = undefined;
    this.shell = undefined;
    this.visible = false;
    this.clearBase();
    return { objects: this.street!, staticParts: this.source! };
  }
}
