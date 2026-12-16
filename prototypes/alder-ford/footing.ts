import type { Group } from 'three';
import { MathUtils } from 'three';

// Presentation only. Height is sampled in the local coordinates used for walking.
let sample: ((x: number, z: number) => number) | undefined;
export function setFootSurface(read: (x: number, z: number) => number) {
  sample = read;
}
const { clamp, lerp } = MathUtils;
export function groundDelta(root: Group, x: number, z: number) {
  if (!sample) return 0;
  const sx = x * root.scale.x,
    sz = z * root.scale.z,
    a = root.rotation.y,
    c = Math.cos(a),
    s = Math.sin(a);
  const y = sample(root.position.x + c * sx + s * sz, root.position.z + c * sz - s * sx);
  return clamp((y - root.position.y) / root.scale.y, -0.24, 0.19);
}

// Analytic two-link leg. Stance slides backwards in actor space, swing clears the toe.
export function footTarget(
  root: Group,
  side: number,
  phase: number,
  weight: number,
  brace: number,
  cadence: number,
) {
  const cycle = (phase / (Math.PI * 2) + (side > 0 ? 0 : 0.5)) % 1;
  // The feet cover the same distance as the body during ground contact.
  // Match backward ankle speed to the rendered body scale. In the ford
  // distance is measured in world metres but figures are enlarged for play.
  const street=!!root.userData.strideScale;
  const travel=street?.642:.56;
  const stance = (travel * (root.userData.strideScale??0.822) * cadence) / (2 * Math.PI);
  const swing = cycle > stance;
  const f = swing ? (cycle - stance) / (1 - stance) : cycle / stance;
  const depth = lerp(
    -side * (0.04 + brace * 0.073),
    travel*.5 * (swing ? 2 * f * f * (3 - 2 * f) - 1 : 1 - 2 * f),
    weight,
  );
  // Fold the recovering leg early, lower the toe ahead of contact, and
  // bring the running feet in under the hips rather than straddling the road.
  const roll=street&&swing ? Math.sin(f*Math.PI)*weight : 0;
  const lift = swing ? Math.sin(f*Math.PI)*weight*(street?.153+.063*Math.cos(f*Math.PI):.138) : 0;
  const width = side * ((street?.141-.051*weight:.163) + brace * 0.071);
  const heel = groundDelta(root, width, depth - 0.075),
    toe = groundDelta(root, width, depth + 0.19);
  const step = Math.abs(heel - toe) > 0.12;
  const pitch = (step ? 0 : clamp(Math.atan2(heel - toe, 0.265), -0.43, 0.43))
    + roll*(.30+.54*Math.cos(f*Math.PI));
  const y = (step ? Math.max(heel, toe) : lerp(heel, toe, 0.075 / 0.265)) + 0.092 + lift;
  const lateral = width - side * 0.107;
  const maxY = y + Math.sqrt(Math.max(0, 0.694 ** 2 - depth ** 2 - lateral ** 2));
  return { depth, y, pitch, lateral, maxY };
}
export function angles(target: ReturnType<typeof footTarget>, hip: number, upper = 0.365, reach = 0.697) {
  const { depth, y, lateral, pitch } = target;
  const lower = reach - upper;
  const dy = Math.max(0.12, hip - y);
  const len = clamp(Math.hypot(dy, lateral, depth), 0.19, upper + lower - 0.0001);
  const knee = Math.acos(clamp((len ** 2 - upper ** 2 - lower ** 2) / (2 * upper * lower), -1, 1));
  const thigh = -Math.atan2(depth, dy) - Math.atan2(lower * Math.sin(knee), upper + lower * Math.cos(knee));
  return { thigh, knee, ankle: pitch - thigh - knee, roll: Math.atan2(lateral, dy) };
}
