import * as T from 'three';
import { anatomy } from './anatomy';

export type Segment = [string, string, number, number, number, number, number, number];
type Hand = { joints: number[][]; vertices: number[][]; meta: number[][]; toes: Segment[] };
type RigData = { hands: Hand[]; names: string[]; face: Segment[]; skin: number[][] };
async function read(url: URL): Promise<RigData> {
  const result = await fetch(url);
  if (!result.ok) throw Error('Missing hand rig');
  return result.json();
}
const [woman, man] = await Promise.all([
  read(new URL('./materials/female-rig.json', import.meta.url)),
  read(new URL('./materials/male-rig.json', import.meta.url)),
]);
export const landmarks = (male: boolean) => (male ? man : woman);
const labels = ['finger1-', 'finger2-', 'finger3-', 'finger4-', 'finger5-'];
const wristY = 0.837;
const suffix = (side: number) => (side > 0 ? '.L' : '.R');
// Work in physical proportions despite the historical non-uniform rig scale.
// The same basis transforms both the rest mesh and joint landmarks.
function basis(male: boolean) {
  const mm = male ? 0.092 : 0.103;
  return new T.Vector3(mm / (male ? 0.815 : 0.721), mm / (male ? 1.134 : 1.069), mm / 0.822).multiplyScalar(
    1e-5,
  );
}
export function articulate(limbs: { fore: T.Bone; side: number }[], male: boolean) {
  const scale = basis(male);
  const hands = limbs.map(({ fore, side }, index) => {
    const { joints, meta } = landmarks(male).hands[index];
    const wrist = new T.Bone();
    wrist.name = 'wrist' + suffix(side);
    fore.add(wrist);
    wrist.position.y = wristY - fore.getWorldPosition(new T.Vector3()).y;
    const digits = labels.map((label, f) => {
      let parent = wrist;
      const previous = new T.Vector3();
      if (f) {
        const metacarpal = new T.Bone();
        metacarpal.name = 'metacarpal' + f + suffix(side);
        previous.fromArray(meta[f - 1]).multiply(scale);
        metacarpal.position.copy(previous);
        wrist.add(metacarpal);
        parent = metacarpal;
      }
      return Array.from({ length: 3 }, (_, k) => {
        const knuckle = new T.Bone();
        knuckle.name = label + (k + 1) + suffix(side);
        const point = new T.Vector3().fromArray(joints[4 * f + k]).multiply(scale);
        knuckle.position.subVectors(point, previous);
        knuckle.userData.tip = new T.Vector3()
          .fromArray(joints[4 * f + k + 1])
          .multiply(scale)
          .sub(point)
          .toArray();
        previous.copy(point);
        parent.add(knuckle);
        parent = knuckle;
        return knuckle;
      });
    });
    return { side, wrist, digits };
  });
  return (time: number, walk: number, phase: number, grasp: number, open: number, down: number) => {
    const grip = T.MathUtils.clamp(grasp, 0, 1) * (1 - down),
      spread = T.MathUtils.clamp(open, 0, 1) * (1 - down);
    for (const { side, wrist, digits } of hands) {
      const swing = side * walk * Math.cos(phase);
      wrist.rotation.set(
        0.02 + 0.046 * swing - 0.14 * spread,
        side * (-0.31 + 0.085 * swing),
        side * (-0.105 + 0.064 * swing + 0.07 * spread),
        'YXZ',
      );
      // Thumb opposition originates at the saddle joint. Its two hinge axes
      // are distinct from the four fingers along the metacarpal arch.
      const [base, mcp, ip] = digits[0];
      base.rotation.set(0.21 + 0.21 * grip - 0.13 * spread, -side * 0.035, side * (0.21 - 0.13 * grip));
      mcp.rotation.x = 0.066 + 0.25 * grip;
      ip.rotation.x = 0.044 + 0.29 * grip;
      for (let f = 1; f < 5; f++) {
        const [root, middle, tip] = digits[f];
        const relax = (0.5 + 0.5 * Math.sin(1.6 * time + 0.31 * f)) * 0.016 * (1 - down);
        const curl = 0.045 * f + relax + 0.073 * walk + 0.44 * grip - 0.14 * spread;
        // The anatomical source already contains slight rest flexion.
        (root.parent as T.Bone).rotation.z = -side * 0.033 * (f - 1) * grip;
        root.rotation.x = [0, 0.131, -0.083, -0.239, -0.35][f] * (1 - 0.72 * spread);
        root.rotation.z = -side * (0.4 * curl - 0.037);
        middle.rotation.z = -side * T.MathUtils.clamp(0.74 * curl + 0.15 * grip, 0, 1.72);
        tip.rotation.z = -side * T.MathUtils.clamp(0.4 * curl + 0.06 * grip, 0, 1.23);
      }
    }
  };
}

// Rebind the UV-split vertices on the actor's private geometry. Older scene
// figures keep the original eleven input slots and need no joint remapping.
export function bindHands(mesh: T.SkinnedMesh, male: boolean) {
  const scale = basis(male),
    geometry = mesh.geometry;
  const { position, normal, skinIndex, skinWeight } = geometry.attributes;
  const point = new T.Vector3(),
    rest = anatomy(male).body;
  const vertices = new Set<number>();
  for (const [h, hand] of landmarks(male).hands.entries()) {
    const side = h === 0 ? -1 : 1,
      tag = suffix(side);
    const bone = (label: string) => {
      const b = mesh.skeleton.getBoneByName(label + tag);
      if (!b) throw Error('Incomplete hand skeleton');
      return b;
    };
    const wrist = bone('wrist');
    const bones = [
      wrist,
      ...labels.flatMap((label) => [1, 2, 3].map((n) => bone(label + n))),
      wrist.parent as T.Bone,
      ...[1, 2, 3, 4].map((n) => bone('metacarpal' + n)),
    ];
    const carpals = [
      'scaphoid',
      'lunate',
      'triquetrum',
      'pisiform',
      'trapezium',
      'trapezoid',
      'capitate',
      'hamate',
    ].map((label) => bone(label));
    const slots = bones.map((b) => mesh.skeleton.bones.indexOf(b));
    for (const [i, x, y, z, ...weights] of hand.vertices) {
      point.set(x, y, z).multiply(scale);
      position.setXYZ(i, side * (male ? 0.238 : 0.217) + point.x, wristY + point.y, point.z);
      let sum = 0;
      for (let j = 1; j < weights.length; j += 2) sum += weights[j];
      for (let j = 0; j < 4; j++) {
        let slot = slots[weights[2 * j] ?? 0];
        if (weights[2 * j] === 0 && point.y < -0.006) {
          const k =
            point.y < -0.021
              ? point.z > 0.022
                ? 4
                : point.z > 0.009
                  ? 5
                  : point.z > -0.009
                    ? 6
                    : 7
              : point.z > 0.012
                ? 0
                : point.z > -0.009
                  ? 1
                  : side * point.x < -0.005
                    ? 3
                    : 2;
          slot = mesh.skeleton.bones.indexOf(carpals[k]);
        }
        skinIndex.setComponent(i, j, slot);
        skinWeight.setComponent(i, j, (weights[2 * j + 1] ?? 0) / sum);
      }
      vertices.add(i);
    }
  }
  const hands = new T.BufferGeometry();
  hands.setAttribute('position', position);
  hands.setIndex(rest.triangles);
  hands.computeVertexNormals();
  for (const i of vertices) {
    point.fromBufferAttribute(hands.attributes.normal, i);
    normal.setXYZ(i, point.x, point.y, point.z);
  }
  hands.dispose();
}
