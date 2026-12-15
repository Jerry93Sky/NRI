import { faceProfile } from './player-faces';
import { lineage } from './player-lineage';
import * as T from 'three';
import { anatomy } from './anatomy';

// Both margins slide over the same cornea, meeting below its centre.
// Parameterise from inner to outer canthus so the two eyes mirror each other.
export function eyelids(male: boolean, race = 1, face = 0) {
  const profile = faceProfile(race, face, male);
  const { orbit } = anatomy(male);
  const g = new T.BufferGeometry(),
    indices: number[] = [],
    colors: number[] = [];
  const steps = [0, 0.026, 0.085, 0.18, 0.28, 0.4, 0.55, 0.72, 1];
  const n = 32,
    stride = n + 1;
  const lidCount = 4 * stride * steps.length,
    hairs = 42;
  const position = new T.BufferAttribute(new Float32Array((lidCount + 2 * hairs * 3) * 3), 3).setUsage(
    T.DynamicDrawUsage,
  );
  const samples: {
    x: number;
    r: number;
    side: number;
    edge: number;
    end: number;
    t: number;
    closed: number;
  }[] = [];
  for (const side of [-1, 1])
    for (const top of [true, false]) {
      for (const [row, t] of steps.entries()) {
        for (let k = 0; k <= n; k++) {
          const i = samples.length;
          if (row && k) {
            const a = i - stride - 1,
              b = i - stride,
              c = i - 1;
            if (top === (side === 1)) indices.push(a, b, i, a, i, c);
            else indices.push(a, i, b, a, c, i);
          }
          const x = (2 * k) / n - 1,
            r = Math.sqrt(1 - x * x);
          const slant = (0.068 + lineage[race].cant + profile.slant) * x - 0.009;
          const edge =
            slant +
            (top
              ? ((male ? 0.253 : 0.229) + profile.arch * 4 + (profile.sheet === 2 ? -0.031 : 0)) *
                  (1 - 0.48 * x * x) -
                0.024 * x
              : -0.232 * (1 - 0.55 * x * x));
          samples.push({ x, r, side, edge, end: top ? 1.32 : -1.32, t, closed: slant - 0.105 });
          const v = top
            ? [0.022, 0.052, 0.32, 0.44, 0.28, 0.46, 0.54, 0.6, 0.6][row]
            : [0.25, 0.51, 0.42, 0.42, 0.46, 0.54, 0.6, 0.6, 0.6][row];
          colors.push(v, v * (top ? 0.69 : 0.64), v * 0.57);
        }
      }
    }
  for (let i = 0; i < 2 * hairs; i++) {
    const start = lidCount + i * 3;
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start);
    colors.push(0.052, 0.031, 0.023, 0.048, 0.024, 0.016, 0.083, 0.05, 0.028);
  }
  g.setIndex(indices);
  g.setAttribute('position', position);
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ roughness: 0.72, vertexColors: true }));
  function blink(amount: number) {
    for (let i = 0; i < samples.length; i++) {
      const { x, r, side, edge, end, t, closed } = samples[i];
      const a = T.MathUtils.lerp(T.MathUtils.lerp(edge, closed, amount), end, t);
      position.setXYZ(
        i,
        side * (orbit + 0.02435 * x),
        0.044 + 0.02465 * r * Math.sin(a),
        0.098 + 0.0217 * r * Math.cos(a),
      );
    }
    // The lash roots follow the moving upper margin, including during blinks.
    for (let i = 0; i < hairs * 2; i++) {
      const side = i < hairs ? -1 : 1;
      const t = (i % hairs) / hairs;
      const k = n * (0.19 + 0.65 * t);
      const j = (side === 1 ? 2 * steps.length * stride : 0) + Math.floor(k);
      const f = k % 1;
      const x = T.MathUtils.lerp(position.getX(j), position.getX(j + 1), f);
      const y = T.MathUtils.lerp(position.getY(j), position.getY(j + 1), f);
      const z = T.MathUtils.lerp(position.getZ(j), position.getZ(j + 1), f);
      const length = (male ? 0.0022 : 0.0038) * (0.56 + 0.36 * t + 0.24 * Math.sin(i * 12.23));
      const first = lidCount + i * 3;
      position.setXYZ(first, x - 0.0004, y, z);
      position.setXYZ(first + 1, x + 0.0004, y, z);
      position.setXYZ(first + 2, x + side * length * t, y + length * (0.78 - amount), z + length);
    }
    position.needsUpdate = true;
    g.computeVertexNormals();
  }
  blink(0);
  return { mesh, blink };
}

// Short changes of fixation with a quiet interval in between. The two eyes
// share a target. Blink closure is faster than release and not tied to yaw.
export function expression(gaze: T.Vector2, time: number, yaw = 0, alive = 1) {
  const phase = time % 11.2;
  const smooth = T.MathUtils.smoothstep;
  const glance = (from: number, to: number) =>
    smooth(phase, from, from + 0.084) - smooth(phase, to, to + 0.115);
  const left = glance(2.06, 2.77),
    right = glance(6.18, 7.36),
    down = glance(9.86, 10.36);
  gaze.set(
    alive * (-0.0023 * Math.sin(yaw) - 0.0018 * left + 0.0021 * right),
    alive * (0.00032 * left - 0.00036 * right - 0.0012 * down),
  );
  const blink = (at: number) => smooth(phase, at - 0.096, at) - smooth(phase, at + 0.025, at + 0.184);
  return 1 - alive * (1 - blink(2.78) - blink(7.43) - blink(9.85));
}
