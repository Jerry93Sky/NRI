import * as T from 'three';
const { sin, cos, PI } = Math;
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// Store coverage and fibre-to-fibre colour separately. The fine paths diverge
// naturally towards the ends. One shared mip chain for all hair colours.
function fibreMap() {
  const rand = seeded(71);
  const width = 512,
    height = 1024,
    data = new Uint8Array(width * height * 4);
  for (let i = 0; i < 359; i++) {
    const u = (rand() + rand() - 1) * 0.39;
    const shade = 28 + rand() * 210;
    const reach = 1 - 0.36 * rand() ** 2 - 0.42 * Math.abs(u);
    const root = rand() ** 2 * 0.105;
    const phase = rand() * 6.28,
      stray = rand() ** 6,
      freq = 5 + rand() * 7;
    const drift = (rand() - 0.5) * 0.11;
    for (let j = 0; j < height; j++) {
      const t = j / height;
      if (t < root || t >= reach) continue;
      const s = t / reach;
      const x =
        width *
        (0.5 +
          u * (0.64 + 0.46 * sin(s * PI) - 0.53 * s ** 4) +
          drift * s +
          (0.008 + 0.084 * stray) * sin(phase + t * freq) * (0.3 + s) +
          0.012 * sin(t * 16 + u * 24));
      const radius = (0.72 + 0.92 * (1 - s ** 4)) * Math.min(1, (reach - t) * 22, (t - root) * 130);
      for (let k = Math.floor(x) - 2; k <= Math.ceil(x) + 2; k++) {
        if (k < 0 || k >= width) continue;
        const alpha = Math.max(0, Math.min(1, radius - Math.abs(x - k)));
        const offset = 4 * (j * width + k);
        data[offset] = shade * alpha + data[offset] * (1 - alpha);
        data[offset + 3] = 255 * alpha + data[offset + 3] * (1 - alpha);
      }
    }
  }
  const map = new T.DataTexture(data, width, height);
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}
let sharedMap: T.DataTexture | undefined;

// Curved ribbons with a comb tangent, smoothed scalp normal and variable curl.
// Root, mid-length and tip widths are independent of screen resolution.
export function groom(short: boolean, tabletop = false, bun = false) {
  const rand = seeded(short ? 571 : 931);
  const position: number[] = [],
    normal: number[] = [],
    uv: number[] = [],
    flow: number[] = [],
    colors: number[] = [],
    ix: number[] = [];
  function card(path: T.Vector3[], width: number, tone: number, twist: number, base = false) {
    const curve = new T.CatmullRomCurve3(path);
    const steps = path.length * (tabletop ? 1 : 5),
      columns = tabletop ? 2 : 5;
    const start = position.length / 3,
      flip = rand() > 0.5;
    const previous = new T.Vector3();
    const seed = rand() * PI;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        p = curve.getPointAt(t),
        tangent = curve.getTangentAt(t);
      const radial = v(p.x * 1.35, Math.max(0, p.y - 0.06), p.z - 0.011).normalize();
      const across = v(0, 0, 0).crossVectors(tangent, radial);
      if (across.lengthSq() < 0.002) across.copy(previous);
      across.normalize();
      if (across.dot(previous) < 0) across.negate();
      if (j) across.lerp(previous, 0.34).normalize();
      previous.copy(across);
      across.applyAxisAngle(tangent, twist * sin(seed + t * 5));
      const light = tone * (0.43 + 0.58 * T.MathUtils.smoothstep(t, 0, 0.39)) * (1 - 0.18 * t ** 3);
      const radius = width * (0.06 + 0.94 * T.MathUtils.smoothstep(t, 0, 0.26)) * (1 - 0.84 * t ** 4);
      for (let k = 0; k <= columns; k++) {
        const f = k / columns,
          u = 2 * f - 1;
        const point = p
          .clone()
          .addScaledVector(across, u * radius)
          .addScaledVector(radial, -u * u * radius * 0.32);
        // Keep the crest close to the fitted scalp. Compress stray card edges
        // progressively, retaining a soft irregular silhouette around the part.
        if (short && !bun) {
          const y = point.y - 0.064,
            z = point.z - 0.007;
          const shell = Math.hypot(point.x / 0.123, y / 0.167, z / 0.155);
          const limit = 1.108 + 0.027 * sin(seed * 3 + t * 4) + (width < 0.002 ? 0.04 : 0);
          const ratio = 1 - (0.55 * Math.max(0, shell - limit)) / Math.max(shell, 0.01);
          point.set(point.x * ratio, 0.064 + y * ratio, 0.007 + z * ratio);
        }
        position.push(...point.toArray());
        normal.push(
          ...radial
            .clone()
            .addScaledVector(across, u * 0.4)
            .normalize()
            .toArray(),
        );
        flow.push(...tangent.toArray());
        colors.push(light, light, light);
        uv.push(flip ? 1 - f : f, width < 0.002 ? -2 : base ? 0.018 + t * 0.84 : t);
        if (k && j) {
          const i = start + j * (columns + 1) + k;
          ix.push(i - columns - 2, i - columns - 1, i, i - columns - 2, i, i - 1);
        }
      }
    }
  }
  // Fitted opaque root volume. At grazing angles a gap between ribbons must
  // reveal the deeper layer of hair, never the sky behind the head.
  const rings = 20,
    sections = 96;
  for (let j = 0; j <= rings; j++)
    for (let k = 0; k <= sections; k++) {
      const a = (2 * PI * k) / sections,
        f = cos(a),
        s = sin(a),
        u = j / rings;
      const edge =
        0.046 + 0.105 * f - 0.018 * s * s + 0.004 * sin(7 * a) + 0.038 * Math.exp(-((f + 0.12) ** 2) / 0.049);
      const angle = T.MathUtils.lerp(Math.asin((edge - 0.064) / 0.163), PI / 2, u);
      const rx = (short ? 0.126 : 0.13) * cos(angle);
      const rz = (f > 0 ? 0.136 : 0.174) * cos(angle);
      position.push(rx * s, 0.064 + 0.176 * sin(angle), 0.007 + rz * f);
      normal.push(s * cos(angle), sin(angle), f * cos(angle));
      flow.push(-s * sin(angle), cos(angle), -f * sin(angle));
      const value = (0.19 + 0.23 * u) * (0.9 + 0.12 * sin(43 * a));
      colors.push(value, value, value);
      uv.push(0.5, -1);
      if (k && j) {
        const i = j * (sections + 1) + k;
        ix.push(i - sections - 2, i - sections - 1, i, i - sections - 2, i, i - 1);
      }
    }
  // Dense undercoat from the hairline, curving back over the crown.
  for (let i = 0; i < 38; i++) {
    const t = (i / 37) * 2 - 1,
      x = 0.107 * t,
      a = Math.abs(t);
    const y = 0.145 - 0.075 * a ** 3 + 0.005 * sin(12 * t),
      z = 0.109 - 0.076 * a ** 3;
    card(
      [
        v(x * 0.8, y - 0.009, z - 0.047),
        v(x, y, z + 0.012),
        v(x * 1.07, 0.197 - 0.1 * a ** 3, 0.104 - 0.061 * a),
        v(x * 1.1, 0.234 - 0.093 * a ** 2, 0.036 - 0.043 * a),
        v(x * 1.15, 0.206 - 0.108 * a ** 2, -0.07),
        v(x * 1.11, 0.126 - 0.066 * a, -0.14 + 0.054 * a),
        v(x, 0.027, -0.156 + 0.033 * a),
        v(x * 0.81, -0.041, -0.104),
        v(x * 0.58, -0.079, -0.067),
      ],
      0.031,
      0.31 + 0.19 * rand(),
      0.16,
      true,
    );
  }
  if (bun) {
    // Underlying mass remains opaque between the fine curved fibres.
    const ball = new T.SphereGeometry(1, 28, 20);
    const start = position.length / 3;
    for (let i = 0; i < ball.attributes.position.count; i++) {
      const n = v(0, 0, 0).fromBufferAttribute(ball.attributes.position, i);
      position.push(0.073 * n.x, 0.003 + 0.069 * n.y, -0.186 + 0.057 * n.z);
      normal.push(...n.toArray());
      flow.push(-n.y, n.x, 0.1);
      colors.push(0.23, 0.23, 0.23);
      uv.push(0.5, -1);
    }
    for (const i of ball.index!.array) ix.push(start + i);
    ball.dispose();
    // Brush hair back from a central part. Each twist loops around the
    // low bun with a varying minor radius so its silhouette is braided.
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 52; j++) {
        const f = j / 51,
          a = f * Math.PI * 0.85;
        const x = sign * (0.128 + 0.006 * sin(18 * f) + 0.006 * rand());
        const z = 0.129 * cos(a);
        card(
          [
            v(0, 0.162 + 0.055 * sin(a), 0.84 * z),
            v(sign * 0.035, 0.195 + 0.038 * sin(a), z),
            v(sign * 0.084, 0.173 + 0.032 * sin(a), z * 0.89),
            v(x * 0.93, 0.128 + 0.027 * sin(a), z * 0.63),
            v(x, 0.085 + 0.015 * sin(19 * f), 0.057 - 0.149 * f),
            v(x * 0.93, 0.055 - 0.049 * f, -0.098),
            v(x * 0.57, 0.031 - 0.075 * f, -0.161),
            v(sign * 0.027, 0.012, -0.184),
          ],
          0.023,
          0.39 + 0.55 * rand(),
          0.35,
        );
      }
      for (let j = 0; j < 9; j++) {
        const x = sign * (0.115 + rand() * 0.015);
        card(
          [
            v(x * 0.76, 0.134, 0.082),
            v(x, 0.081, 0.071),
            v(x + 0.004, 0.016, 0.079),
            v(x * 0.99, -0.036, 0.082),
            v(x * 1.08, -0.077, 0.066),
            v(x * 0.96, -0.131 + j * 0.008, 0.061),
          ],
          0.003,
          0.46 + 0.43 * rand(),
          0.19,
        );
      }
    }
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const path = Array.from({ length: 11 }, (_, n) => {
        const t = n / 10,
          turn = a + t * 2.35;
        const d = 0.089 * Math.sin(t * PI) ** 0.68 * (0.94 + 0.076 * cos(6 * a));
        return v(
          d * cos(turn),
          0.002 + d * 0.89 * sin(turn),
          -0.129 - 0.122 * t - 0.011 * cos(turn * 5) * sin(t * PI),
        );
      });
      card(path, 0.021, 0.42 + 0.45 * rand(), 0.48);
    }
  } else if (short) {
    for (const side of [-1, 1])
      for (let i = 0; i < 40; i++) {
        const f = i / 40,
          q = rand(),
          x = side * (0.018 + f * 0.092);
        const h = 0.022 * Math.cos(8 * f + side * 0.58) + 0.014 * q;
        card(
          [
            v(x * 0.6, 0.115, 0.077),
            v(x * 0.77, 0.15 - 0.035 * f, 0.122 - 0.034 * f),
            v(x * 0.91, 0.216 - 0.05 * f + 0.41 * h, 0.138 - 0.046 * f),
            v(x * 1.24, 0.246 - 0.06 * f + h, 0.081 - 0.043 * f),
            v(x * 1.27, 0.232 - 0.071 * f + 0.63 * h, -0.006),
            v(x * 1.24, 0.186 - 0.063 * f, -0.096),
            v(x * 1.1, 0.105 - 0.051 * f, -0.142 + 0.035 * f),
            v(x, 0.012, -0.135 + 0.021 * f),
          ],
          0.017 + 0.008 * q,
          0.44 + 0.49 * rand(),
          0.39,
        );
      }
    // Temple hairs sweep in front of the ear and converge beneath the occiput.
    for (const side of [-1, 1])
      for (let i = 0; i < 42; i++) {
        const t = i / 41,
          x = side * (0.064 + 0.057 * t),
          q = rand();
        card(
          [
            v(x * 0.8, 0.102, -0.036),
            v(x, 0.117, -0.131 + 0.071 * t * t),
            v(x, 0.054, -0.168 + 0.093 * t * t),
            v(x * 0.97, 0.006, -0.149 + 0.074 * t * t),
            v(x * 0.84, -0.034, -0.131 + 0.065 * t * t),
            v(x * 0.59, -0.079 - 0.026 * q, -0.077 + 0.015 * t),
          ],
          0.018 + 0.009 * q,
          0.32 + 0.33 * rand(),
          0.22,
        );
      }
    // A close nape and brushed back forelock, with smaller isolated wisps.
    for (const side of [-1, 1])
      for (let i = 0; i < (tabletop ? 42 : 78); i++) {
        const n = tabletop ? 42 : 78;
        const t = (i + rand()) / n,
          q = rand(),
          rise = 0.015 * sin(14 * t + side) * t;
        const x = side * 0.116 * sin(1.57 * t),
          y = 0.142 - 0.104 * t ** 2.5;
        const z = 0.113 - 0.088 * t ** 2;
        const wave = sin(14 * t + side);
        const arc = [
          v(x * 0.75, y - 0.006, z - 0.053),
          v(x, y + 0.004, z + 0.008),
          v(x + 0.007, y + 0.036 + 0.017 * q, z + 0.033 - 0.035 * t),
          v(x * 0.97 + 0.018 * (1 - t), 0.223 - 0.114 * t * t + rise + 0.011 * q, 0.071 - 0.102 * t * t),
          v(x * 1.05 + 0.004, 0.233 - 0.134 * t * t + 0.012 * q, -0.014 - 0.087 * t),
          v(x * 1.08, 0.171 - 0.109 * t * t + 0.01 * q, -0.109 + 0.058 * t),
          v(x * 0.98, 0.071 - 0.063 * t * t, -0.16 + 0.095 * t * t),
          v(x * 0.75, -0.029 - 0.021 * t, -0.104 + 0.051 * t * t),
          v(x * 0.54, -0.068 - 0.014 * q, -0.071 + 0.009 * wave),
        ];
        card(arc, i % 3 === 0 ? 0.009 : 0.027 + 0.007 * q, 0.45 + 0.37 * rand(), 0.21 + 0.19 * q);
      }
    for (const side of [-1, 1])
      for (let i = 0; i < 32; i++) {
        const t = i / 32,
          x = side * (0.107 + 0.012 * rand());
        card(
          [
            v(x * 0.76, 0.066 + 0.047 * t, 0.065),
            v(x, 0.081 + 0.044 * t, 0.058),
            v(x * 1.01, 0.066 + 0.042 * t, 0.021),
            v(x * 1.03, 0.044 + 0.042 * t, -0.027),
            v(x, 0.026 + 0.017 * t, -0.079),
            v(x * 0.83, -0.022, -0.107),
            v(x * 0.65, -0.069 - 0.024 * rand(), -0.096),
          ],
          0.009 + 0.011 * rand(),
          0.31 + 0.35 * rand(),
          0.17,
        );
      }
  } else {
    for (let i = 0; i < 55; i++) {
      const t = i / 54,
        x = 0.277 * t - 0.138,
        q = rand();
      const z = -0.158 + 0.086 * (x / 0.138) ** 2;
      card(
        [
          v(x * 0.72, 0.112, z + 0.04),
          v(x, 0.062, z),
          v(x, 0.012, z - 0.02),
          v(x * 1.21, -0.117, z - 0.067),
          v(x * 1.42 + 0.015 * sin(16 * t), -0.268, z - 0.144),
          v(x * 1.31, -0.444, z - 0.185),
          v(x * 1.46, -0.57 - 0.06 * q, z - 0.206),
        ],
        0.048,
        0.25 + 0.28 * q,
        0.13,
        true,
      );
    }
    // Sweep from an offset part to the two temples, then drape behind the ears.
    for (const side of [-1, 1]) {
      for (let layer = 0; layer < (tabletop ? 2 : 3); layer++) {
        const count = layer === 0 ? 19 : layer === 1 ? 15 : 23;
        for (let i = 0; i < count; i++) {
          const t = (i + rand() * 0.52) / count,
            lift = 0.008 * layer + 0.011 * rand();
          const a = t * PI * 0.93,
            b = (0.51 + 0.5 * t) * PI;
          const cx = -0.032 * (1 - t),
            z = 0.012 + 0.125 * cos(a);
          const y = 0.063 + 0.085 * sin(a) + 0.057 * (1 - t);
          const ox = side * (0.132 + 0.005 * layer + 0.007 * rand() + 0.005 * sin(15 * t));
          const wave = sin(9 * t + side),
            q = rand();
          const outer = t < 0.22;
          const path = [
            v(cx, y - 0.042, z - 0.032 * cos(a)),
            v(cx + side * 0.024, y - 0.002 + lift, z + 0.006 * cos(a)),
            v(cx * 0.44 + side * 0.073, y + 0.013 + lift + 0.009 * wave, z * 0.93 + 0.012 * cos(a)),
            v(ox * 0.89, 0.103 + 0.068 * sin(a) + lift, z * 0.83),
            v(ox * (1 - 0.42 * t ** 3), 0.076 + 0.038 * sin(a), 0.089 - 0.245 * t + 0.014 * wave),
            v(ox * sin(b), 0.012, 0.025 + 0.178 * cos(b) + 0.01 * wave),
          ];
          if (outer) {
            path[5] = v(ox + 0.011 * wave, 0.01, 0.101 - 0.112 * t);
            path.push(
              v(ox * 1.04 + wave * 0.009, -0.088, 0.123 - 0.095 * t),
              v(ox * (1.39 + 0.17 * wave), -0.185, 0.177 - 0.12 * t),
              v(ox * 1.31 + wave * 0.032, -0.307, 0.207 - 0.12 * t),
              v(ox * 1.64, -0.4 - q * 0.055, 0.224),
              v(ox * 1.43, -0.54 - 0.09 * q, 0.251),
            );
          } else {
            for (let k = 1; k <= 6; k++) {
              const f = k / 6;
              path.push(
                v(
                  (ox + 0.066 * side * f) * sin(b) + 0.023 * sin(10 * f + t * 7) * f,
                  0.012 - f * (0.49 + 0.125 * q),
                  0.026 + 0.178 * cos(b) - 0.228 * f + 0.023 * sin(10 * t + 9 * f),
                ),
              );
            }
          }
          card(
            path,
            layer === 0 ? 0.049 : layer === 1 ? 0.036 : 0.008 + 0.014 * q,
            0.27 + 0.21 * layer + 0.26 * rand(),
            0.12 + 0.2 * layer,
            layer === 0,
          );
        }
      }
      // Face framing locks curve away from the brow and taper above the cheek.
      for (let i = 0; i < (tabletop ? 12 : 32); i++) {
        const t = i / (tabletop ? 12 : 32),
          q = rand(),
          x = side * 0.13;
        const h = 0.012 * sin(9 * t + side),
          y = 0.142 + 0.036 * t;
        const path = [
          v(-0.031, 0.109 + 0.065 * t, 0.099 - 0.026 * t),
          v(-0.034 + 0.018 * side, y + 0.011 * q, 0.138 - 0.044 * t),
          v(x * 0.39 - 0.026, y + 0.028 + 0.011 * q, 0.158 - 0.054 * t),
          v(x * 0.79 - 0.019, y + 0.018 + h, 0.139 - 0.085 * t),
          v(x * 0.976, 0.111 + 0.048 * t + h, 0.107 - 0.086 * t),
          v(x * 1.04, 0.065 + 0.031 * t, 0.072 - 0.104 * t),
        ];
        if (i % 4 === 0)
          path.push(
            v(x * 0.96 + 0.014 * sin(t * 14), 0.026, 0.097),
            v(x + 0.013 * sin(t * 15), -0.063, 0.104),
            v(x * 1.23, -0.145 - 0.12 * q, 0.127),
          );
        else
          path.push(
            v(x * 1.06, 0.029, 0.009 - 0.093 * t),
            v(x * 0.92, -0.034 - 0.014 * q, -0.051 - 0.057 * t),
          );
        card(path, i % 4 === 0 ? 0.008 : 0.017 + 0.011 * q, 0.42 + 0.54 * rand(), 0.32);
      }
    }
  }
  // Soft baby hairs follow the scalp under the main part.
  for (const side of [-1, 1])
    for (let i = 0; i < (tabletop ? 16 : 37); i++) {
      const t = i / (tabletop ? 16 : 37),
        q = rand(),
        x = side * 0.108 * t;
      const y = 0.146 - 0.082 * t ** 3 + 0.006 * sin(11 * t + side),
        z = 0.115 - 0.077 * t ** 3;
      card(
        [
          v(x * 0.77, y - 0.007, z - 0.043),
          v(x, y, z + 0.009),
          v(x + side * 0.016, y + 0.018 + 0.009 * q, z + 0.015),
          v(x + side * 0.028, y + 0.044, z),
          v(x + side * 0.032, y + 0.046, z - 0.048),
        ],
        0.006 + 0.011 * q,
        0.34 + 0.21 * rand(),
        0.28,
      );
    }
  if (!tabletop)
    for (const side of [-1, 1])
      for (let i = 0; i < 60; i++) {
        const t = i / 60,
          q = rand(),
          x = 0.11 * side * t;
        const bounce = sin(14 * t + side);
        const strand = short
          ? [
              v(x * 0.75, 0.121 - 0.029 * t, 0.076),
              v(x, 0.151 - 0.055 * t, 0.139 - 0.061 * t),
              v(x + 0.009, 0.199 - 0.063 * t + 0.009 * q, 0.099 - 0.103 * t),
              v(x + 0.007, 0.234 - 0.106 * t + 0.005 * bounce, -0.028 - 0.061 * t),
              v(x, 0.16 - 0.081 * t, -0.138 + 0.036 * t),
              v(x * 0.72, 0.014 - 0.057 * t, -0.127 + 0.06 * t),
              v(x * 0.53, -0.093, -0.064),
            ]
          : [
              v(-0.021, 0.151, 0.078),
              v(0.017 * side, 0.191 + 0.024 * t, 0.136 - 0.072 * t),
              v(0.068 * side, 0.185 + 0.033 * t + 0.01 * q, 0.134 - 0.125 * t),
              v(0.122 * side, 0.141 + 0.014 * bounce, 0.126 - 0.169 * t),
              v(0.149 * side, 0.069, 0.096 - 0.178 * t),
              v((0.121 + 0.032 * q) * side, -0.013, 0.115 - 0.242 * t),
              v((0.145 + 0.028 * bounce) * side, -0.121, 0.127 - 0.291 * t),
              v((0.168 + 0.026 * sin(14 * t)) * side, -0.186 - 0.144 * q, 0.147 - 0.378 * t),
            ];
        card(strand, 0.001 + 0.003 * q, 0.59 + 0.45 * q, 0.3);
      }
  if (!tabletop)
    for (const side of [-1, 1])
      for (let i = 0; i < 115; i++) {
        const t = i / 115,
          q = rand(),
          phase = 18 * t;
        const x = side * 0.11 * t;
        const r = sin(phase),
          d = cos(17 * t + side);
        const path = short
          ? [
              v(x * 0.8, 0.135 - 0.044 * t, 0.092 - 0.036 * t),
              v(x, 0.162 - 0.059 * t, 0.14 - 0.067 * t),
              v(x + 0.012 * r, 0.205 - 0.078 * t + 0.012 * q, 0.102 - 0.101 * t),
              v(x * 0.95 + 0.015 * d, 0.234 - 0.087 * t * t + 0.009 * q, 0.04 - 0.139 * t),
              v(x + 0.009 * r, 0.206 - 0.109 * t * t, -0.092 - 0.022 * t),
              v(x, 0.124 - 0.068 * t, -0.162 + 0.069 * t * t),
              v(x * 0.95, 0.023 - 0.041 * t, -0.142 + 0.04 * t * t),
              v(x * 0.69, -0.074 - 0.021 * d, -0.064),
            ]
          : [
              v(-0.026, 0.144, 0.101),
              v(-0.021 + 0.025 * side, 0.17 + 0.037 * t, 0.143 - 0.057 * t),
              v(0.044 * side, 0.205 + 0.016 * d, 0.163 - 0.094 * t),
              v(0.112 * side, 0.16 + 0.025 * r, 0.136 - 0.099 * t),
              v((0.154 + 0.011 * d) * side, 0.084, 0.112 - 0.123 * t),
              v((0.143 + 0.019 * r) * side, 0.014, 0.101 - 0.168 * t),
              v((0.139 + 0.021 * d) * side, -0.068, 0.119 - 0.191 * t),
              v((0.21 + 0.034 * r) * side, -0.192, 0.153 - 0.231 * t),
              v((0.174 + 0.037 * d) * side, -0.281 - 0.069 * q, 0.177 - 0.285 * t),
            ];
        card(path, 0.00055 + 0.0009 * q, 0.42 + 0.48 * q, 0.15);
      }
  const g = new T.BufferGeometry();
  for (const [name, values] of Object.entries({ position, normal, uv, flow, color: colors })) {
    g.setAttribute(name, new T.Float32BufferAttribute(values, name === 'uv' ? 2 : 3));
  }
  g.setIndex(ix);
  const mat = new T.MeshStandardMaterial({
    roughness: 0.72,
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.09,
    transparent: true,
    forceSinglePass: true,
    map: (sharedMap ??= fibreMap()),
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec3 flow; varying vec3 strandDir;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n strandDir=normalMatrix*flow;',
      );
    shader.fragmentShader =
      'varying vec3 strandDir;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec4 fibers=texture2D(map,vMapUv);
        if(vMapUv.y<0.)fibers=vec4(.54,0.,0.,1.);
        if(vMapUv.y< -1.5)fibers=vec4(.59,0.,0.,.49);
        diffuseColor.a*=fibers.a*(1.-smoothstep(.19,.42,abs(vMapUv.x-.5)));
        diffuseColor.rgb*=.19+1.32*fibers.r;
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
        vec3 strand=normalize(strandDir);
        vec3 halfHair=normalize(normalize(vViewPosition)+vec3(-.5,.75,.47));
        float a=dot(strand,halfHair);
        float gloss=pow(max(0.,1.-a*a),22.);
        outgoingLight+=gloss*(.26*diffuseColor.rgb+.042*sqrt(diffuseColor.rgb));
        #include <opaque_fragment>
      `,
        );
  };
  mat.customProgramCacheKey = () => 'card-hair-v1';
  return new T.Mesh(g, mat);
}
