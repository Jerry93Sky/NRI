import * as T from 'three';
const { sin, cos, PI } = Math;
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const smooth = T.MathUtils.smoothstep;
export const hasHair = (cut: number) => cut !== 2 && cut !== 3;

// One tile of strand groups and fine fibres, with prefiltered distant levels.
// The second channel carries highlights under a separate specular lobe.
let fibres: T.DataTexture | undefined;
function fibreMap() {
  if (fibres) return fibres;
  const w = 1024,
    h = 256,
    data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const y = (j / h) * 2 * PI;
      const a = (i / w) * 2 * PI;
      const x = a + 0.024 * sin(y + 3 * a) + 0.011 * sin(2 * y - 5 * a);
      const group =
        0.5 + 0.24 * sin(17 * x + 1.4 * sin(5 * x)) + 0.15 * cos(33 * x - y) + 0.11 * sin(48 * x + sin(y));
      const fibre =
        0.5 +
        0.185 * cos(146 * x + sin(25 * x + y)) +
        0.19 * sin(232 * x + sin(11 * x - y)) +
        0.125 * sin(347 * x + sin(y));
      data.set([255 * (0.49 * group + 0.51 * fibre), 255 * fibre, 255 * group, 255], 4 * (j * w + i));
    }
  fibres = new T.DataTexture(data, w, h);
  fibres.generateMipmaps = true;
  fibres.minFilter = T.LinearMipmapLinearFilter;
  fibres.magFilter = T.LinearFilter;
  fibres.wrapS = fibres.wrapT = T.RepeatWrapping;
  fibres.anisotropy = 4;
  fibres.needsUpdate = true;
  return fibres;
}

export function groom(cut: number, tabletop = false) {
  let seed = 2305 + cut * 71;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pos: number[] = [],
    norm: number[] = [],
    uv: number[] = [],
    color: number[] = [],
    flow: number[] = [],
    indices: number[] = [];
  const waves = cut === 0,
    crop = cut === 1,
    coil = cut === 6,
    bun = cut === 4,
    braid = cut === 5;
  function vertex(p: T.Vector3, n: T.Vector3, tangent: T.Vector3, u: number, t: number, c: number) {
    pos.push(p.x, p.y, p.z);
    norm.push(n.x, n.y, n.z);
    flow.push(tangent.x, tangent.y, tangent.z);
    uv.push(u, t);
    color.push(c, c * 0.965, c * 0.928);
  }
  function quad(i: number, stride: number) {
    indices.push(i - stride - 1, i - 1, i, i - stride - 1, i, i - stride);
  }
  // Closed elliptical locks taper into the hairstyle. Parallel transport prevents
  // sudden flips of the cross-section when the guide bends back on itself.
  function lock(path: T.Vector3[], width: number, depth: number, tone: number, root = 0.12, tip = 0.015) {
    const curve = new T.CatmullRomCurve3(path);
    const thin = width < 0.002;
    const rows = Math.max(9, Math.ceil(path.length * (thin ? 2.3 : tabletop ? 1.25 : 3.3)));
    const sections = thin ? 3 : tabletop ? 5 : 8;
    const forward = curve.getTangent(0);
    const p = path[0];
    let binormal = v(p.x, Math.max(0, p.y - 0.065), p.z - 0.006).normalize();
    let across = forward.clone().cross(binormal);
    if (across.lengthSq() < 1e-6) across = forward.clone().cross(v(1));
    across.normalize();
    const rotation = new T.Quaternion(),
      offset = rand(),
      pitch = rand() * 6.28;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows,
        centre = curve.getPoint(t),
        axis = curve.getTangent(t);
      across.applyQuaternion(rotation.setFromUnitVectors(forward, axis));
      forward.copy(axis);
      binormal.crossVectors(across, axis).normalize();
      const r = (root + (1 - root) * smooth(t, 0, 0.24)) * (1 - (1 - tip) * smooth(t, 0.53, 1));
      const light = tone * (0.61 + 0.39 * smooth(t, 0, 0.28)) * (1 - 0.18 * t ** 3);
      for (let k = 0; k <= sections; k++) {
        const a = (2 * PI * k) / sections + 0.33 * sin(5 * t + pitch);
        const dx = cos(a),
          dy = sin(a);
        const point = centre
          .clone()
          .addScaledVector(across, width * dx * r)
          .addScaledVector(binormal, depth * dy * r);
        // Fit strands around the temples, without a solid, flat rim.
        if (!waves && point.y > -0.088) {
          const h = point.y - 0.063;
          const forward = point.z > 0.0 ? 0.157 : 0.161;
          const r = Math.hypot(point.x / 0.118, h / 0.178, point.z / forward);
          const envelope =
            1 + 0.025 * sin(8 * t + pitch) + 0.096 * smooth(h, 0.041, 0.162) + 0.023 * (thin ? 1 : 0);
          const neckline = smooth(point.y, -0.088, 0.015);
          const back = crop ? 1 : smooth(point.z, -0.17, -0.125);
          const plait = braid ? Math.max(smooth(point.y, 0.035, 0.104), 1 - smooth(point.z, -0.01, 0.04)) : 1;
          const contact =
            1 -
            ((0.94 - 0.63 * smooth(point.z, 0.086, 0.128)) *
              neckline *
              (coil ? 1 - smooth(point.y, 0.07, 0.145) : 1) *
              back *
              plait *
              Math.max(0, r - envelope)) /
              Math.max(r, 0.01);
          point.set(point.x * contact, 0.063 + h * contact, point.z * contact);
        }
        const n = across
          .clone()
          .multiplyScalar((dx * depth) / width)
          .addScaledVector(binormal, dy)
          .normalize();
        const radial = v(point.x, Math.max(0, point.y - 0.064), point.z - 0.006).normalize();
        n.lerp(radial, 0.49 * smooth(point.y, -0.08, 0.1)).normalize();
        vertex(point, n, axis, offset + (k / sections) * Math.max(0.032, width * 19), t, light);
        if (k && j) quad(pos.length / 3 - 1, sections + 1);
      }
    }
  }
  // The root surface ends above the ears and recedes slightly at each temple.
  const sections = 72;
  for (let j = 0; j <= 16; j++)
    for (let k = 0; k <= sections; k++) {
      const a = (k * 2 * PI) / sections,
        f = cos(a),
        s = sin(a),
        t = j / 16;
      const edge = 0.032 + 0.111 * f + 0.011 * sin(6 * a) * s + 0.018 * Math.exp(-((f + 0.12) ** 2) / 0.048);
      const b = T.MathUtils.lerp(Math.asin((edge - 0.064) / 0.174), PI * 0.5, t);
      const n = v(s * cos(b), sin(b), f * cos(b));
      vertex(
        v(0.117 * n.x, 0.064 + 0.172 * n.y, 0.004 + (f > 0 ? 0.141 : 0.15) * n.z),
        n,
        v(-s * sin(b), cos(b), -f * sin(b)),
        (k / sections) * 3,
        t,
        0.33 + 0.15 * t,
      );
      if (j && k) quad(pos.length / 3 - 1, sections + 1);
    }
  // Locks running from the brow to the nape, beneath the parted layers.
  const count = tabletop ? 25 : 52;
  for (let i = 0; i < count; i++) {
    const t = (i / (count - 1)) * 2 - 1,
      m = Math.abs(t),
      x = t * 0.106;
    const guide = [];
    for (let j = 0; j <= 10; j++) {
      const u = j / 10,
        a = 0.49 - 0.36 * m ** 3 + 0.046 * rand() + u * (3.3 + 0.22 * m);
      const shell = Math.sqrt(1 - (x / 0.12) ** 2);
      const inset = j === 0 ? 0.71 : j === 1 ? 0.938 : 1;
      guide.push(
        v(
          (x * (1 - 0.32 * smooth(u, 0.66, 1)) + 0.006 * sin(6 * u + 6 * t)) * inset,
          0.064 + 0.171 * shell * sin(a) - 0.031 * m ** 3,
          0.006 + (cos(a) > 0 ? 0.155 : 0.167) * shell * cos(a) * inset,
        ),
      );
    }
    lock(guide, tabletop ? 0.014 : 0.009, 0.006, 0.42 + 0.45 * rand(), 0.025);
    if (!tabletop)
      for (let f = 0; f < 3; f++) {
        const delta = 0.006 * rand();
        lock(
          guide.map((p, j) => p.clone().add(v(delta, 0.004 + 0.009 * rand(), 0.007 * Math.cos(0.42 * j)))),
          0.00067,
          0.00049,
          0.5 + 0.74 * rand(),
          0.01,
        );
      }
  }
  // An offset part opens into a lifted fringe. Side layers follow the
  // parietal curve before separating over the shoulders or into a tie.
  for (const side of [-1, 1]) {
    const layers = tabletop ? 18 : 32;
    for (let i = 0; i < layers; i++) {
      const t = (i + rand() * 0.32) / layers,
        q = rand(),
        a = t * PI;
      const part = crop ? -0.048 : -0.017;
      const z = 0.116 * cos(a),
        lift = (waves ? 0.018 : 0.009) * (1 - t) ** 3 + 0.012 * q;
      const ox = side * ((waves ? 0.127 : 0.112) + 0.006 * q + 0.005 * sin(15 * t));
      const y = 0.145 + 0.076 * sin(a) - 0.078 * t ** 3;
      const path = [
        v(part * (1 - t), y - 0.016, z * 0.79),
        v(part * (1 - t) + 0.014 * side, y + 0.014 + lift, z * 1.037),
        v(0.068 * side + part * 0.41, y + 0.021 + lift, z * 1.052 + 0.012 * (1 - t)),
        v(ox * (0.83 - 0.49 * t ** 3), 0.128 + 0.052 * sin(a) - 0.068 * t + lift, z * 0.886),
        v(ox * (1 - 0.82 * t ** 3), 0.088 + 0.04 * sin(a) - 0.059 * t, 0.066 - 0.224 * t),
      ];
      if (!waves) {
        // The shorter styles flow backward from temple to nape. Stagger the
        // ends along the skull instead of aligning them into a single edge.
        const u = i / layers;
        const low = 0.138 - 0.171 * u;
        const sweep = (crop ? 0.067 : 0.034) * (1 - u);
        const jitter = 0.004 * sin(23 * t + side);
        path.splice(
          0,
          path.length,
          v(0.08 * side, low + 0.008, 0.075 - 0.156 * u),
          v((0.09 + 0.004 * q) * side, low + 0.023, 0.068 - 0.129 * u),
          v(ox * 0.942, low + 0.037 + jitter, 0.043 - 0.142 * u),
          v(ox * 0.97, low + 0.041 + jitter, -0.026 - 0.105 * u),
          v(ox * 0.73, low + 0.018, -0.113 - 0.013 * u),
          v(ox * 0.49, low - 0.012 - sweep, -0.146 + 0.042 * u),
          v(ox * 0.23, low - 0.043 - sweep, -0.118 + 0.05 * u),
        );
        if (bun || braid)
          path.splice(5, 2, v(ox * 0.62, 0.04 - 0.044 * u, -0.132), v(0.014 * side, 0.016, -0.181));
      } else {
        // Sweep some locks in front of the clavicle. Leave a channel by each ear.
        const front = t < 0.155;
        const phase = 12 * t + q * 1.1;
        for (let j = 0; j <= 9; j++) {
          const f = j / 9;
          const x = front ? 0.128 + 0.045 * f : 0.136 * Math.cos((t - 0.155) * 1.87) * (1 + 0.38 * f);
          const wave = 0.006 + 0.015 * f;
          const ends = front ? 0.226 : -0.252 - 0.092 * t;
          const depth = front ? 0.087 - t * 0.104 : -0.006 - 0.18 * t;
          path.push(
            v(
              side * (x + wave * sin(phase + f * 10 + side)),
              0.021 - 0.079 * t - f * (0.478 + 0.104 * q),
              T.MathUtils.lerp(depth, ends, smooth(f, 0, 0.68)) + 0.018 * cos(10 * f + phase),
            ),
          );
        }
      }
      const w = tabletop ? 0.023 : waves ? 0.016 : 0.013;
      lock(path, w * (0.8 + 0.51 * q), w * (0.33 + 0.31 * rand()), 0.42 + 0.59 * rand(), 0.03);
      if (!tabletop)
        for (let f = 0; f < 5; f++) {
          const shift = (rand() - 0.5) * 0.021;
          lock(
            path.map((p, j) =>
              p
                .clone()
                .add(
                  v(
                    shift + side * 0.006,
                    0.006 * sin(j * 0.64) + 0.004 * rand(),
                    0.006 * cos(j * 0.7) + 0.004 * rand(),
                  ),
                ),
            ),
            f === 0 ? 0.002 : 0.00036,
            f === 0 ? 0.0015 : 0.00031,
            0.55 + 0.85 * rand(),
            0.016,
          );
        }
    }
    if (!crop && !coil) {
      for (let j = 0; j < (tabletop ? 2 : 6); j++) {
        const d = j * 0.002;
        lock(
          [
            v(0.084 * side, 0.147, 0.097),
            v(0.114 * side, 0.11, 0.099),
            v(0.126 * side, 0.057, 0.071 + d),
            v(0.117 * side, 0.006, 0.081 + d),
            v(0.123 * side, -0.056, 0.111 + d),
            v((0.12 + 0.007 * sin(j)) * side, -0.11 - rand() * 0.039, 0.109),
          ],
          j < 2 ? 0.003 : 0.00075,
          j < 2 ? 0.0025 : 0.0008,
          0.91,
          0.2,
        );
      }
    }
  }
  if (!waves) {
    // A diagonal sweep of shorter locks. Each root starts inside the skull.
    const n = tabletop ? 24 : 48;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1),
        x = 0.199 * (t - 0.5),
        m = Math.abs(t - 0.5) * 2,
        q = rand();
      const lift = (crop ? 0.008 : 0.004) * (0.66 + 0.54 * q) * (1 - m * m);
      const shift = crop ? 0.034 * (1 - m * m) : 0.002;
      const path = [
        v(x * 0.81, 0.116 - 0.04 * m, 0.079 - 0.03 * m),
        v(x, 0.151 - 0.047 * m * m + 0.014 * q, 0.114 - 0.051 * m * m),
        v(x + shift * 0.38, 0.184 + lift - 0.046 * m * m, 0.114 - 0.051 * m * m),
        v(x + shift, 0.221 + lift - 0.056 * m * m, 0.054 - 0.036 * m),
        v(x + shift * 0.84, 0.226 + 0.013 * q - 0.064 * m * m, -0.033 - 0.021 * m),
        v(x + shift * 0.55, 0.187 + 0.014 * q - 0.064 * m * m, -0.106 + 0.018 * m),
        v(x * 0.89, 0.116 - 0.046 * m, -0.159 + 0.051 * m * m),
        v(x * 0.46, 0.011 + 0.016 * q, -0.141 + 0.022 * m * m),
      ];
      lock(path, tabletop ? 0.019 : 0.009 + 0.004 * q, 0.007 + 0.003 * q, 0.49 + 0.62 * q, 0.026);
      if (!tabletop)
        for (let f = 0; f < 3; f++) {
          const shift = 0.009 * rand();
          lock(
            path.map((p, j) => p.clone().add(v(shift, 0.009 + 0.011 * rand(), 0.01 * cos(0.62 * j)))),
            0.00048,
            0.00036,
            0.7 + 0.71 * rand(),
            0.01,
          );
        }
    }
  }
  // Wisps along the hairline, with a loose side part and tapered fringe.
  if (!tabletop)
    for (let i = 0; i < 158; i++) {
      const t = (i / 157) * 2 - 1;
      const x = 0.106 * t,
        u = Math.abs(t),
        y = 0.139 - 0.058 * u ** 3 + 0.012 * rand(),
        z = 0.133 - 0.071 * u ** 2.5;
      const d = (crop ? 0.033 : 0.014) * sin(2.4 * t + 1);
      lock(
        [
          v(0.81 * x, y - 0.021, z - 0.038),
          v(x, y + 0.006 * sin(45 * t), z + 0.003),
          v(x + d * 0.34, y + 0.024, z + 0.007),
          v(x + d, y + 0.052, z - 0.019),
          v(x + d * 0.87, y + 0.063, z - 0.063),
        ],
        0.0004 + rand() * 0.0012,
        0.00052,
        0.47 + 0.64 * rand(),
        0.01,
      );
    }
  if (waves) {
    for (let i = 0; i < (tabletop ? 8 : 28); i++) {
      const q = rand(),
        f = i / (tabletop ? 8 : 28);
      const x = -0.041 - 0.006 * q;
      const path = [
        v(x, 0.157, 0.082),
        v(-0.015, 0.19 + 0.013 * f, 0.126),
        v(0.033, 0.177 + 0.031 * f, 0.139 - 0.011 * f),
        v(0.085, 0.146 + 0.049 * f, 0.121 - 0.025 * f),
        v(0.097, 0.115 + 0.061 * f, 0.093 - 0.027 * f),
      ];
      if (i % 4 === 0) path.push(v(0.081 + 0.014 * q, 0.089 + 0.025 * f, 0.117));
      lock(path, 0.002 + 0.006 * q, 0.001 + 0.003 * q, 0.57 + 0.48 * q, 0.18);
    }
  }
  if (crop) {
    // A scattering of soft tips over the forehead creates a broken outline.
    const count = tabletop ? 21 : 53;
    for (let i = 0; i < count; i++) {
      const t = i / count,
        f = rand(),
        drop = 0.027 * (1 - t) ** 2 + 0.014 * sin(21 * t);
      const path = [
        v(-0.079 + 0.013 * t, 0.127 + 0.038 * t, 0.052),
        v(-0.064 + 0.019 * t, 0.162 + 0.032 * t, 0.124 - 0.048 * t),
        v(-0.023 + 0.062 * t, 0.174 + 0.047 * t + 0.023 * f, 0.146 - 0.037 * t),
        v(0.021 + 0.073 * t, 0.148 + 0.049 * t + 0.021 * f, 0.151 - 0.058 * t),
        v(0.066 + 0.042 * t, 0.15 + 0.015 * t - drop + 0.018 * f, 0.127 - 0.037 * t),
        v(0.061 + 0.039 * t + 0.019 * f, 0.115 + 0.025 * t - drop + 0.042 * f, 0.127 - 0.053 * t),
      ];
      lock(path, 0.004 + 0.006 * f, 0.003 + 0.002 * f, 0.48 + 0.62 * rand(), 0.01);
      if (!tabletop)
        for (let k = 0; k < 2; k++) {
          lock(
            path.map((p) => p.clone().add(v(0.011 * rand(), 0.005 * rand(), 0.007 + 0.005 * rand()))),
            0.00041,
            0.00037,
            0.65 + 0.63 * rand(),
            0.01,
          );
        }
    }
  }
  if (bun || braid) {
    for (let i = 0; i < 10; i++) {
      const a = (i * PI) / 5;
      lock(
        [
          v(0.052 * cos(a), 0.053 + 0.043 * sin(a), -0.104),
          v(0.036 * cos(a), 0.032 + 0.032 * sin(a), -0.15),
          v(0.029 * cos(a + 0.65), 0.018 + 0.028 * sin(a + 0.65), -0.19),
        ],
        0.016,
        0.014,
        0.61 + 0.032 * i,
      );
    }
    for (let j = 0; j < (bun ? 19 : 8); j++) {
      const phase = j * 2.4,
        path = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12,
          a = t * PI * 1.95 + phase,
          b = phase + 3 * PI * t;
        const radius = (bun ? 0.05 : 0.031) + 0.012 * cos(b);
        path.push(v(radius * cos(a), 0.019 + radius * sin(a), -0.19 - 0.03 * sin(b) - 0.015 * t));
      }
      lock(path, 0.017, 0.013, 0.59 + 0.49 * rand());
    }
  }
  if (braid)
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const path = [];
        for (let i = 0; i <= 56; i++) {
          const t = i / 56,
            angle = t * PI * 10 + (j * 2 * PI) / 3;
          path.push(
            v(
              side * (0.125 + 0.049 * smooth(t, 0.23, 0.58) + 0.013 * cos(angle) * (1 - 0.38 * t)),
              0.064 - 0.573 * t,
              0.049 + 0.173 * smooth(t, 0.06, 0.55) + 0.009 * sin(angle * 2),
            ),
          );
        }
        path.unshift(v(side * 0.086, 0.092, 0.032), v(side * 0.111, 0.079, 0.049));
        lock(path, 0.013, 0.011, 0.64 + 0.16 * j, 0.38, 0.07);
      }
  if (coil) {
    const curls = tabletop ? 86 : 202;
    for (let j = 0; j < curls; j++) {
      const a = j * 2.4,
        b = 0.07 + (1.38 * j) / curls;
      const n = v(cos(a) * sin(b), cos(b), sin(a) * sin(b));
      const p = v(n.x * 0.124, 0.069 + n.y * 0.172 + 0.051 * n.z, n.z * 0.132);
      const side = v(-sin(a), 0, cos(a)),
        up = n.clone().cross(side);
      const path = [];
      for (let k = 0; k <= 14; k++) {
        const f = k / 14,
          t = f * PI * (1.72 + 0.57 * sin(j * 1.234)) + j;
        path.push(
          p
            .clone()
            .addScaledVector(side, 0.017 * cos(t))
            .addScaledVector(up, 0.014 * sin(t))
            .addScaledVector(n, 0.053 * sin(f * PI) - 0.02),
        );
      }
      const radius = 0.006 + 0.004 * rand();
      lock(path, radius, radius * 0.79, 0.46 + 0.65 * rand(), 0.18);
      if (!tabletop)
        for (const d of [-1, 1]) {
          lock(
            path.map((p, k) =>
              p
                .clone()
                .addScaledVector(side, d * radius * cos(k * 0.24 + j))
                .addScaledVector(up, d * radius * sin(k * 0.24 + j))
                .addScaledVector(n, 0.006),
            ),
            0.00068,
            0.00047,
            0.68 + 0.53 * rand(),
            0.03,
          );
        }
    }
  }
  const g = new T.BufferGeometry();
  for (const [name, data] of Object.entries({ position: pos, normal: norm, color, uv, flow }))
    g.setAttribute(name, new T.Float32BufferAttribute(data, name === 'uv' ? 2 : 3));
  g.setIndex(indices);
  return new T.Mesh(g, hairMaterial());
}

export function hairMaterial() {
  const material = new T.MeshStandardMaterial({
    roughness: 0.93,
    vertexColors: true,
    map: fibreMap(),
    side: T.DoubleSide,
  });
  const sway = new T.Vector2();
  material.userData.sway = sway;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.sway = { value: sway };
    shader.vertexShader =
      'attribute vec3 flow; varying vec3 fibreAxis; uniform vec2 sway;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
   #include <begin_vertex>
   fibreAxis=normalMatrix*flow;
   float tip=1.-smoothstep(-.56,-.076,position.y);
   transformed.xz+=sway*tip*tip;
   `,
      );
    shader.fragmentShader =
      'varying vec3 fibreAxis;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      vec3 detail=texture2D(map,vMapUv).rgb;
      diffuseColor.rgb*=(.076+1.54*detail.x)*(.67+.54*detail.z);
      float root=smoothstep(.03,.25,vMapUv.y);
      if(detail.x+.65*root<.55 || detail.x+5.*(1.-vMapUv.y)<.42)discard;
      diffuseColor.rgb*=.54+.46*root;
     `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
       #include <normal_fragment_maps>
       normal*=faceDirection;
     `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
       vec3 strand=normalize(fibreAxis);
       vec3 h=normalize(normalize(vViewPosition)+vec3(-.48,.78,.49));
       float a=dot(strand,h);
       float k=clamp(dot(h,normal),.0,1.);
       float lobe=pow(max(0.,1.-pow(abs(a+.085),2.)),26.);
       float glint=pow(max(0.,1.-pow(abs(a-.15),2.)),59.);
       outgoingLight+=(lobe*(.18*diffuseColor.rgb+vec3(.013))+
         glint*sqrt(diffuseColor.rgb)*.16)*k*(.19+1.65*detail.y);
       #include <opaque_fragment>
     `,
        );
  };
  material.customProgramCacheKey = () => 'groom-r94';
  return material;
}

export function swayHair(material: T.MeshStandardMaterial, time: number, dt: number, moving: boolean) {
  const sway = material.userData.sway as T.Vector2;
  const amount = moving ? 1 : 0;
  sway.x = T.MathUtils.damp(sway.x, amount * 0.046 * sin(5.43 * time - 0.83), 10, dt);
  sway.y = T.MathUtils.damp(sway.y, amount * 0.028 * sin(10.86 * time + 0.5), 9, dt);
}
