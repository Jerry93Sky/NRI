import * as T from 'three';

// Order follows the stored appearance indices. Lengths are proportions of the
// bind mesh. Each region changes independently of the player's build slider.
export const lineage = [
  {
    height: 1.04,
    width: 0.93,
    depth: 0.944,
    head: 0.93,
    shoulder: -0.032,
    waist: -0.104,
    hip: 0.016,
    arm: -0.13,
    leg: -0.09,
    throat: -0.06,
    cheek: 0.008,
    jaw: -0.012,
    chin: -0.005,
    nose: -0.005,
    brow: 0.003,
    lip: 0.002,
    ear: [0.082, 0.071, -0.033],
    cant: 0.14,
  },
  {
    height: 1,
    width: 1,
    depth: 1,
    head: 0.947,
    shoulder: 0,
    waist: 0,
    hip: 0,
    arm: 0,
    leg: 0,
    throat: 0,
    cheek: 0,
    jaw: 0,
    chin: 0,
    nose: 0,
    brow: 0,
    lip: 0,
    ear: [0, 0, 0],
    cant: 0,
  },
  {
    height: 1.01,
    width: 1.016,
    depth: 0.99,
    head: 0.954,
    shoulder: 0.045,
    waist: -0.105,
    hip: 0.042,
    arm: 0.035,
    leg: 0.03,
    throat: 0.012,
    cheek: 0.011,
    jaw: -0.006,
    chin: 0.004,
    nose: 0.005,
    brow: 0.012,
    lip: 0.003,
    ear: [0.063, 0.032, -0.062],
    cant: 0.1,
  },
  {
    height: 0.785,
    width: 1.117,
    depth: 1.104,
    head: 1.025,
    shoulder: 0.053,
    waist: 0.112,
    hip: 0.037,
    arm: 0.135,
    leg: 0.076,
    throat: 0.18,
    cheek: 0.012,
    jaw: 0.019,
    chin: 0.008,
    nose: 0.015,
    brow: 0.014,
    lip: 0.005,
    ear: [0, 0, 0],
    cant: -0.04,
  },
  {
    height: 0.968,
    width: 0.916,
    depth: 0.928,
    head: 0.927,
    shoulder: 0.005,
    waist: -0.12,
    hip: -0.024,
    arm: -0.083,
    leg: -0.075,
    throat: -0.046,
    cheek: 0.012,
    jaw: -0.008,
    chin: 0.002,
    nose: 0.002,
    brow: 0.007,
    lip: -0.005,
    ear: [0.057, 0.095, -0.083],
    cant: 0.2,
  },
  {
    height: 1.084,
    width: 1.153,
    depth: 1.124,
    head: 1.038,
    shoulder: 0.053,
    waist: -0.024,
    hip: 0.009,
    arm: 0.164,
    leg: 0.118,
    throat: 0.235,
    cheek: 0.011,
    jaw: 0.024,
    chin: 0.014,
    nose: 0.012,
    brow: 0.022,
    lip: 0.014,
    ear: [0.052, 0.024, -0.024],
    cant: -0.06,
  },
];

const smooth = T.MathUtils.smoothstep;
const bases = new WeakMap<
  T.BufferGeometry,
  { pos: T.BufferAttribute; norm: T.BufferAttribute; race: number }
>();
// Refit sleeves, shirt, trousers, belt and armour from the immutable neutral
// fit. Use bone membership rather than cutting at an arbitrary X position.
export function fitBuild(mesh: T.SkinnedMesh, race: number, first: number, male: boolean) {
  const g = mesh.geometry;
  const { position, normal, skinIndex, skinWeight } = g.attributes;
  let base = bases.get(g);
  if (!base) {
    base = {
      pos: position.clone() as T.BufferAttribute,
      norm: normal.clone() as T.BufferAttribute,
      race: -1,
    };
    bases.set(g, base);
  }
  if (base.race === race) return;
  base.race = race;
  const { pos, norm } = base;
  const shape = lineage[race];
  const arm = mesh.skeleton.bones.map((b) => /^(upperarm|lowerarm|ulna)/.test(b.name));
  const dir = new T.Vector3();
  for (let i = first; i < position.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i),
      side = Math.sign(x);
    let sleeve = 0;
    for (let j = 0; j < 4; j++)
      if (arm[skinIndex.getComponent(i, j)]) sleeve += skinWeight.getComponent(i, j);
    const taper = smooth(y, 0.158, 0.39) * (1 - smooth(y, 0.72, 0.86));
    const shoulder = smooth(y, 1.055, 1.206) * (1 - smooth(y, 1.241, 1.325));
    const waist = smooth(y, 0.864, 0.963) * (1 - smooth(y, 0.98, 1.148));
    const hip = smooth(y, 0.71, 0.829) * (1 - smooth(y, 0.86, 0.948));
    const bicep = smooth(y, 0.849, 0.95) * (1 - smooth(y, 1.225, 1.295));
    const trunk = shoulder * shape.shoulder + waist * shape.waist + hip * shape.hip;
    const bulk = shape.arm * bicep * sleeve + trunk * (1 - sleeve) + taper * shape.leg;
    const centre =
      side *
      ((male ? 0.238 : 0.217) * sleeve +
        0.107 * (1 - sleeve) * (1 - smooth(y, 0.67, 0.82)) * smooth(Math.abs(x), 0.008, 0.076));
    const offset = side * sleeve * shape.shoulder * 0.082 * shoulder;
    position.setXYZ(i, x + (x - centre) * bulk + offset, y, z * (1 + bulk * 0.91));
    dir.set(norm.getX(i) / (1 + bulk), norm.getY(i), norm.getZ(i) / (1 + bulk * 0.91)).normalize();
    normal.setXYZ(i, dir.x, dir.y, dir.z);
  }
  position.needsUpdate = normal.needsUpdate = true;
}
