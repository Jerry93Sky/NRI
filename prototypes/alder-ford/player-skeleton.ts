import { reachSolver } from './player-reach';
import * as T from 'three';
import { landmarks, type Segment } from './player-hands';

type Limb = { side: number; arm: T.Bone; fore: T.Bone; thigh: T.Bone; shin: T.Bone; foot: T.Bone };
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const smooth = T.MathUtils.smoothstep;
function child(parent: T.Bone, name: string, p: T.Vector3) {
  const b = new T.Bone();
  b.name = name;
  b.position.copy(p);
  parent.add(b);
  return b;
}
function mount(parent: T.Bone, bone: T.Bone, name: string) {
  parent.updateWorldMatrix(true, false);
  parent.attach(bone);
  bone.name = name;
  return bone;
}
// An authored segment is measured in the coordinate system of its base
// (skull or foot). Resolve parents first, even when the file is alphabetical.
function branches(base: T.Bone, records: Segment[], parents = new Map<string, T.Bone>()) {
  const nodes = new Map([[base.name, base]]);
  const rest = new Map([[base.name, vec()]]);
  const source = new Map(records.map((row) => [row[0], row]));
  function visit(name: string): T.Bone {
    const b = nodes.get(name);
    if (b) return b;
    const [, up, x, y, z, tx, ty, tz] = source.get(name)!;
    const parent = parents.get(name) ?? visit(up);
    const p = vec(x, y, z);
    const parentPos = rest.get(parent.name) ?? parent.position;
    const node = child(parent, name, p.clone().sub(parentPos));
    node.userData.tip = vec(tx, ty, tz).sub(p).toArray();
    nodes.set(name, node);
    rest.set(name, p);
    return node;
  }
  for (const [name] of records) visit(name);
  return nodes;
}

// A skinning tree has one parent per transform. Use the load-bearing
// routes through the carpus and tarsus; the other contacts remain coupled.
// Local offsets are a fit to these two meshes, not clinical measurements.
function extremities(wrist: T.Bone, foot: T.Bone, side: number, male: boolean) {
  const tag = side > 0 ? '.L' : '.R';
  const hand = (name: string) => wrist.getObjectByName(name + tag) as T.Bone;
  const unit = male ? 1 : 0.94;
  const carpal = (parent: T.Bone, name: string, x: number, y: number, z: number) =>
    child(parent, name + tag, vec(side * x, y, z).multiplyScalar(unit));
  const scaphoid = carpal(wrist, 'scaphoid', 0, -0.008, 0.021);
  const lunate = carpal(wrist, 'lunate', 0, -0.008, 0.002);
  const triquetrum = carpal(wrist, 'triquetrum', 0, -0.008, -0.015);
  carpal(triquetrum, 'pisiform', -0.012, 0, -0.003);
  const trapezium = carpal(scaphoid, 'trapezium', -0.003, -0.014, 0.006);
  const trapezoid = carpal(scaphoid, 'trapezoid', 0.001, -0.014, -0.006);
  const capitate = carpal(lunate, 'capitate', 0.001, -0.014, 0);
  const hamate = carpal(triquetrum, 'hamate', 0, -0.014, -0.004);
  mount(trapezium, hand('finger1-1'), 'finger1-1' + tag);
  for (const [i, b] of [trapezoid, capitate, hamate, hamate].entries()) {
    const name = 'metacarpal' + (i + 1);
    mount(b, hand(name), name + tag);
  }
  foot.userData.region = 'talus';
  const heel = child(foot, 'calcaneus' + tag, vec(0.013 * side, -0.037, -0.026));
  const navicular = child(foot, 'navicular' + tag, vec(-0.004 * side, -0.022, 0.032));
  const cuboid = child(heel, 'cuboid' + tag, vec(0.029 * side, 0.006, 0.072));
  const rays = ['medial', 'intermediate', 'lateral'].map((name, i) =>
    child(navicular, name + 'Cuneiform' + tag, vec((i * 0.017 - 0.005) * side, -0.005, 0.028)),
  );
  for (const [i, parent] of [...rays, cuboid, cuboid].entries()) {
    const name = 'metatarsal' + (i + 1) + tag;
    mount(parent, foot.getObjectByName(name) as T.Bone, name);
  }
  return (swing: number, roll: number, grasp: number) => {
    const bend = 0.024 * swing + 0.055 * grasp;
    for (const b of [scaphoid, lunate, triquetrum]) b.rotation.z = -side * bend;
    for (const b of [trapezium, trapezoid, capitate, hamate]) b.rotation.z = -side * bend * 0.6;
    navicular.rotation.x = cuboid.rotation.x = -0.043 * roll;
  };
}

// The original five spine and three neck controls are retained along
// an expanded lumbar, thoracic and cervical chain. Intermediate pivots
// follow the fitted sagittal curve. These are animation landmarks.
const vertebrae = [
  'L5',
  'L4',
  'L3',
  'L2',
  'L1',
  'T12',
  'T11',
  'T10',
  'T9',
  'T8',
  'T7',
  'T6',
  'T5',
  'T4',
  'T3',
  'T2',
  'T1',
  'C7',
  'C6',
  'C5',
  'C4',
  'C3',
  'C2',
  'C1',
];
const named = new Map([
  [0, 'spine05'],
  [3, 'spine04'],
  [5, 'spine03'],
  [8, 'spine02'],
  [11, 'spine01'],
  [17, 'neck01'],
  [20, 'neck02'],
  [22, 'neck03'],
]);
function axial(i: number) {
  return named.get(i) ?? vertebrae[i];
}
function height(i: number) {
  return i <= 14 ? 0.895 + i * 0.0215 : i < 17 ? 1.196 + (i - 14) * 0.029 : 1.283 + (i - 17) * 0.021;
}
function level(y: number) {
  return y <= 1.196 ? (y - 0.895) / 0.0215 : 14 + (y - 1.196) / 0.029;
}

export function skeleton(body: T.Bone, limbs: Limb[], male: boolean) {
  const pelvis = body.parent as T.Bone;
  const head = body.children.find((c) => c instanceof T.Bone && c.position.y > 0.51) as T.Bone;
  const data = landmarks(male);
  pelvis.name = 'root';
  body.name = axial(0);
  const chain = [body];
  let previous = vec(0, height(0), 0);
  const ribs: T.Bone[] = [];
  for (let i = 1; i < vertebrae.length; i++) {
    const y = height(i),
      p = vec(0, y, -0.021 + 0.025 * Math.sin(i * 0.34) - 0.016 * Math.sin(i * 0.09));
    if (i >= 17) p.z = T.MathUtils.lerp(-0.04, 0.002, (i - 17) / 6);
    const bone = child(chain[i - 1], axial(i), p.clone().sub(previous));
    chain.push(bone);
    if (i >= 5 && i <= 16) {
      for (const s of [-1, 1]) {
        const rib = child(bone, 'rib' + (17 - i) + (s === 1 ? '.L' : '.R'), vec(0.021 * s, 0, 0));
        const number = 17 - i;
        const width = 0.063 + 0.08 * Math.sin(((i - 4) / 13) * Math.PI);
        // Fitted arc from vertebra to the anterior rib margin. The last
        // two pairs terminate laterally, without a sternal connection.
        const arc: number[][] = [];
        const length = number > 10 ? 1.31 : number > 7 ? 2.45 : Math.PI;
        for (let k = 1; k <= 10; k++) {
          const a = (k * length) / 10;
          arc.push([
            width * Math.sin(a) * s,
            -0.048 * (a / Math.PI) - 0.017 * Math.sin(a),
            0.082 * (1 - Math.cos(a)),
          ]);
        }
        rib.userData.arc = arc;
        ribs.push(rib);
      }
    }
    previous = p;
  }
  for (let i = 0; i < chain.length; i++) chain[i].userData.level = vertebrae[i];
  const chest = chain[14];
  child(chest, 'sternum', vec(0, 0.02, 0.162)).userData.tip = [0, -0.183, 0];
  for (const s of [-1, 1])
    child(chain[11], 'breast' + (s === 1 ? '.L' : '.R'), vec(0.083 * s, -0.013, 0.105));
  mount(chain[23], head, 'head');
  head.userData.bindHeight = head.position.y;
  // Props attached above the clavicles follow the thorax, not the waist.
  for (const b of [...body.children])
    if (b !== chain[1] && b !== head && b.position.y > 0.33)
      mount(chest, b as T.Bone, b.position.z < 0 ? 'cape' : 'pendant');
  const face = branches(head, data.face);
  const arms = limbs.map(({ side, arm, fore, thigh, shin, foot }, i) => {
    const tag = side > 0 ? '.L' : '.R';
    const clavicle = child(chest, 'clavicle' + tag, vec(side * 0.03, 0.042, 0.08));
    const shoulder = child(clavicle, 'shoulder01' + tag, vec(side * 0.116, 0.012, -0.056));
    const scapula = child(shoulder, 'scapula' + tag, vec(-side * 0.006, -0.022, -0.047));
    scapula.userData.tip = [-side * 0.04, -0.118, -0.012];
    mount(shoulder, arm, 'upperarm01' + tag);
    const humerus = child(arm, 'upperarm02' + tag, vec(0, -0.122, 0));
    mount(humerus, fore, 'lowerarm01' + tag);
    const radius = child(fore, 'lowerarm02' + tag, vec(0, -0.065, 0));
    const wrist = fore.getObjectByName('wrist' + tag) as T.Bone;
    mount(radius, wrist, wrist.name);
    const hip = child(pelvis, 'pelvis' + tag, vec(side * 0.035, 0.079, -0.027));
    mount(hip, thigh, 'upperleg01' + tag);
    const femur = child(thigh, 'upperleg02' + tag, vec(0, shin.position.y * 0.5, 0));
    mount(femur, shin, 'lowerleg01' + tag);
    const knee = child(shin, 'patella' + tag, vec(0, 0.006, 0.064));
    knee.userData.tip = [0, -0.036, 0];
    const tibia = child(shin, 'lowerleg02' + tag, vec(0, foot.position.y * 0.5, 0));
    mount(tibia, foot, 'foot' + tag);
    const toes = data.hands[i].toes;
    const parents = new Map<string, T.Bone>();
    for (const [n, , x, y] of toes)
      if (n.includes('-1.')) {
        const meta = child(foot, 'metatarsal' + n[3] + tag, vec(x * 0.68, y * 0.61, 0.064));
        parents.set(n, meta);
      }
    const digits = branches(foot, toes, parents);
    const coupling = extremities(wrist, foot, side, male);
    const ulna = child(fore, 'ulna' + tag, vec(0, 0, -0.016));
    ulna.userData.tip = [0, radius.position.y + wrist.position.y, 0];
    const fibula = child(shin, 'fibula' + tag, vec(side * 0.03, -0.015, -0.012));
    fibula.userData.tip = [0, foot.position.y + 0.015, 0];
    radius.userData.region = 'radius';
    tibia.userData.region = 'tibia';
    return {
      side,
      reach: reachSolver(arm, humerus, fore, radius, wrist, side),
      coupling,
      arm,
      fore,
      thigh,
      clavicle,
      shoulder,
      scapula,
      radius,
      humerus,
      wrist,
      shin,
      knee,
      foot,
      digits,
    };
  });
  const root = pelvis.parent!;
  root.updateMatrixWorld(true);
  for (const label of data.names) if (!root.getObjectByName(label)) throw Error('Missing joint ' + label);
  const target = vec();
  const identity = new T.Quaternion(),
    turn = new T.Quaternion();
  return {
    chest,
    pose: (
      walk: number,
      phase: number,
      breath: number,
      effort: number,
      down: number,
      cast: number,
      guard: number,
    ) => {
      const drive = 1 - down;
      turn.copy(body.quaternion);
      for (let i = 0; i < 17; i++)
        chain[i].quaternion.slerpQuaternions(identity, turn, i < 5 ? 0.084 : 0.58 / 12);
      for (let i = 17; i < 24; i++)
        chain[i].rotation.set(-0.002 * breath * drive, -0.009 * walk * Math.cos(phase) * drive, 0);
      for (let i = 0; i < ribs.length; i++) ribs[i].rotation.z = (i % 2 ? 1 : -1) * 0.025 * breath * drive;
      face.get('jaw')!.rotation.x = 0.045 * effort * drive;
      for (const a of arms) {
        // Guard against additive layers forcing a hinge backwards. These are
        // local animation limits in radians for these meshes.
        const clamp = T.MathUtils.clamp;
        a.arm.rotation.x = clamp(a.arm.rotation.x, -2.81, 0.94);
        a.arm.rotation.z = a.side * clamp(a.side * a.arm.rotation.z, -0.24, 2.52);
        a.fore.rotation.set(clamp(a.fore.rotation.x, -2.53, 0), 0, 0);
        a.thigh.rotation.x = clamp(a.thigh.rotation.x, -2.21, 0.56);
        a.thigh.rotation.z = a.side * clamp(a.side * a.thigh.rotation.z, -0.35, 0.86);
        a.shin.rotation.set(clamp(a.shin.rotation.x, 0, 2.45), 0, 0);
        a.foot.rotation.x = clamp(a.foot.rotation.x, -0.62, 0.92);
        a.foot.rotation.z = clamp(a.foot.rotation.z, -0.42, 0.42);
        const elevation = smooth(-a.arm.rotation.x, 0.3, 1.9) * drive;
        const swing = a.side * walk * Math.cos(phase);
        a.clavicle.rotation.z = a.side * (0.18 * elevation + 0.014 * breath * drive);
        a.shoulder.rotation.y = -a.side * (0.11 * elevation + 0.072 * swing);
        a.scapula.rotation.z = a.side * 0.24 * elevation;
        a.humerus.rotation.y = a.side * (0.04 * walk + 0.08 * elevation);
        const amount = clamp(Math.max(cast, guard) * drive, 0, 1);
        if (amount > 0) {
          if (guard > cast) target.set(-a.side * 0.056, 0.054, 0.21);
          else target.set(a.side * 0.028, 0.022 + 0.042 * a.side, 0.336 + 0.034 * a.side);
          a.reach(target, amount);
        }
        const twist = 0.56 * a.wrist.rotation.y;
        a.radius.rotation.y = twist;
        a.wrist.rotation.y -= twist;
        a.knee.position.z = 0.063 + 0.018 * Math.sin(a.shin.rotation.x);
        a.knee.position.y = 0.008 + 0.019 * Math.sin(a.shin.rotation.x);
        const roll = walk * drive * Math.max(0, Math.sin(phase + (a.side > 0 ? 0 : Math.PI) - 0.72));
        a.coupling(swing, roll, effort * drive);
        for (const [name, b] of a.digits)
          if (b !== a.foot) b.rotation.x = -roll * (name.includes('-1.') ? 0.22 : 0.042);
      }
    },
  };
}

// Preserve at most four normalized influences per vertex, including the
// existing two-leg robe and centre seam. All lookups are bind-space only.
export function bindAnatomy(mesh: T.SkinnedMesh, male: boolean) {
  const { bones } = mesh.skeleton,
    data = landmarks(male);
  const ids = new Map(bones.map((b, i) => [b.name, i]));
  function id(name: string) {
    const index = ids.get(name);
    if (index === undefined) throw Error('Missing influence ' + name);
    return index;
  }
  const { skinIndex, skinWeight, position, complexion } = mesh.geometry.attributes;
  const weights = new Map<number, number>();
  const add = (slot: number, w: number) => {
    if (w > 1e-6) weights.set(slot, (weights.get(slot) ?? 0) + w);
  };
  function apply(i: number) {
    const chosen = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = chosen.reduce((n, p) => n + p[1], 0);
    if (!sum) throw Error('Unbound vertex ' + i);
    for (let j = 0; j < 4; j++) {
      skinIndex.setComponent(i, j, chosen[j]?.[0] ?? 0);
      skinWeight.setComponent(i, j, (chosen[j]?.[1] ?? 0) / sum);
    }
    weights.clear();
  }
  function mix(a: string, b: string, t: number, w: number) {
    add(id(a), (1 - t) * w);
    add(id(b), t * w);
  }
  function spine(y: number, w: number, neck = false) {
    const t = neck ? 17 + (y - height(17)) / 0.021 : level(y);
    const k = T.MathUtils.clamp(t, 0, neck ? 23 : 16);
    const j = Math.floor(k);
    mix(axial(j), axial(Math.min(23, j + 1)), k - j, w);
  }
  const knee = male ? 0.472 : 0.481;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const tag = x > 0 ? '.L' : '.R';
    if (complexion.getX(i) === 2) {
      add(id('eye' + tag), 1);
      apply(i);
      continue;
    }
    if (complexion.getX(i) === 1) {
      if (y > 1.27 && y < 1.38) {
        const skull = Math.max(smooth(y, 1.31, 1.379), smooth(z, 0.04, 0.064));
        add(id('head'), skull);
        spine(y, 1 - skull, true);
        apply(i);
      }
      continue;
    }
    for (let j = 0; j < 4; j++) {
      const w = skinWeight.getComponent(i, j);
      if (!w) continue;
      const slot = skinIndex.getComponent(i, j),
        name = bones[slot].name;
      if (name === 'spine05') {
        const shoulder = smooth(y, 1.14, 1.23) * smooth(Math.abs(x), 0.086, 0.199);
        if (shoulder > 0) {
          mix(
            'clavicle' + tag,
            (z < -0.03 ? 'scapula' : 'shoulder01') + tag,
            smooth(Math.abs(x), 0.115, 0.2),
            w * shoulder,
          );
        }
        const chest = w * (1 - shoulder);
        if (y > 0.936 && y < 1.267) {
          const rib = T.MathUtils.clamp(Math.round(17 - level(y)), 1, 12);
          const fraction = 0.38 * Math.min(smooth(y, 0.936, 1.04), 1 - smooth(y, 1.17, 1.267));
          add(id('rib' + rib + tag), fraction * chest);
          spine(y, chest * (1 - fraction));
        } else spine(y, chest);
      } else if (name.startsWith('upperarm01')) mix(name, 'upperarm02' + tag, 1 - smooth(y, 1.05, 1.19), w);
      else if (name.startsWith('lowerarm01')) {
        const fraction = 0.38 * (1 - smooth(z, -0.04, 0.02));
        add(id('ulna' + tag), w * fraction);
        mix(name, 'lowerarm02' + tag, 1 - smooth(y, 0.86, 1.016), w * (1 - fraction));
      } else if (name.startsWith('upperleg01'))
        mix(name, 'upperleg02' + name.slice(-2), 1 - smooth(y, 0.55, 0.72), w);
      else if (name.startsWith('lowerleg01')) {
        const front = smooth(z, 0.024, 0.094) * Math.exp(-(((y - knee) / 0.049) ** 2)) * 0.41;
        add(id('patella' + tag), front * w);
        const outer = 0.3 * smooth(Math.abs(x), 0.127, 0.18);
        add(id('fibula' + tag), w * outer);
        mix(name, 'lowerleg02' + tag, 1 - smooth(y, 0.197, 0.395), w * (1 - front - outer));
      } else if (name.startsWith('foot.') && z < 0.035) {
        mix('calcaneus' + tag, name, smooth(z, -0.048, 0.035), w);
      } else if (name.startsWith('foot.') && z > 0.073) {
        const local = Math.abs(x) - 0.107 - (male ? 0.024 : 0.016);
        const toe = T.MathUtils.clamp(Math.round((local + 0.031) / 0.022) + 1, 1, 5);
        const meta = 'metatarsal' + toe + tag;
        const shaft = 'toe' + toe + '-';
        const influence = smooth(z, 0.073, 0.133);
        add(slot, w * (1 - influence));
        const start = smooth(z, 0.136, 0.178);
        add(id(meta), w * influence * (1 - start));
        const end = smooth(z, 0.18, 0.21);
        add(id(shaft + '1' + tag), w * influence * start * (1 - end));
        mix(
          shaft + '2' + tag,
          shaft + (toe === 1 ? 2 : 3) + tag,
          smooth(z, 0.208, 0.231),
          w * influence * start * end,
        );
      } else add(slot, w);
    }
    apply(i);
  }
  for (const [i, ...rest] of data.skin) {
    for (let j = 0; j < rest.length; j += 2) add(id(data.names[rest[j]]), rest[j + 1]);
    apply(i);
  }
}
