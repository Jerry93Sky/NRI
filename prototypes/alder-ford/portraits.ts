import * as T from 'three';
import { Kit } from './art';
import { features } from './anatomy';
export function portraitKit(masculine: boolean, keeper = false, cut?: number) {
  const face = new Kit();
  features(face, masculine, keeper);
  const male = cut === undefined ? masculine : cut !== 2;
  // Swept shell leaves a real opening from brow to jaw.
  const points: number[] = [],
    triangles: number[] = [],
    tints: number[] = [];
  const steps = 48;
  for (let r = 0; r <= 22; r++) {
    const t = r / 22;
    const opening =
      (keeper ? 1.12 : 1.008) * (1 - T.MathUtils.smoothstep(t, male ? 0.52 : 0.577, male ? 0.71 : 0.765));
    for (let j = 0; j <= steps; j++) {
      const u = opening + ((Math.PI * 2 - 2 * opening) * j) / steps;
      const curve = t === 1 ? 0 : Math.sqrt(1 - Math.pow(Math.max(0, (t - 0.58) / 0.42), 2));
      const fold = Math.sin(11 * u + 3 * t) + 0.47 * Math.sin(23 * u - 4 * t);
      const width = (male ? 0.142 : 0.166) * curve * (1 + (male ? 0.065 : 0.038) * fold);
      const h = (male ? -0.036 : -0.187) + (male ? 0.284 : 0.458) * t;
      const edge = (Math.abs(j - steps / 2) * 2) / steps;
      points.push(
        Math.sin(u) * width,
        h +
          (male ? 0.019 * Math.sin(5 * u + 1) * (1 - t) ** 3 - 0.012 * t * t : 0) +
          0.018 * Math.sin(u * 2) * curve,
        (male ? 0.193 : 0.21) * curve * Math.cos(u) -
          0.033 +
          (male ? 0.022 : 0.068) * edge ** 5 * (1 - T.MathUtils.smoothstep(t, 0.69, 0.78)),
      );
      const dye = male
        ? fold > 0.65
          ? '#4b3226'
          : '#281b18'
        : (j === 1 || j === steps - 1) && t < 0.84
          ? '#ba8144'
          : keeper
            ? '#38402b'
            : '#65212a';
      tints.push(...new T.Color(dye).multiplyScalar(0.82 + 0.19 * fold).toArray());
      const i = r * (steps + 1) + j;
      if (j && r) triangles.push(i - steps - 2, i - steps - 1, i, i - steps - 2, i, i - 1);
    }
  }
  const shell = new T.BufferGeometry();
  shell.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  shell.setAttribute('color', new T.Float32BufferAttribute(tints, 3));
  if (male) {
    shell.userData.hair = true;
    const uv = [];
    for (let r = 0; r <= 22; r++) for (let j = 0; j <= steps; j++) uv.push((j / steps) * 2, r / 22);
    shell.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  }
  shell.setIndex(triangles);
  shell.computeVertexNormals();
  face.add(0, 0, 0, 1, 1, 1, '#ffffff', shell);
  if (!male) {
    // Double piping and saddle stitch follow the actual cut edge of the hood.
    const stitch = new T.SphereGeometry(0.5, 6, 4);
    for (const j of [0, steps]) {
      const hem = new T.CatmullRomCurve3(
        Array.from({ length: 18 }, (_, r) =>
          new T.Vector3().fromBufferAttribute(shell.attributes.position, r * (steps + 1) + j),
        ),
      );
      face.add(0, 0, 0.001, 1, 1, 1, keeper ? '#5c4c30' : '#502221', new T.TubeGeometry(hem, 48, 0.006, 6));
      face.add(0, 0, 0.005, 1, 1, 1, '#b2834b', new T.TubeGeometry(hem, 48, 0.0026, 5));
      for (let n = 0; n < 38; n++) {
        const t = (n + 0.5) / 38,
          p = hem.getPointAt(t),
          axis = hem.getTangentAt(t);
        face.add(
          p.x,
          p.y,
          p.z + 0.008,
          0.0023,
          0.005,
          0.002,
          '#f3d9a2',
          stitch,
          0,
          0,
          -Math.atan2(axis.x, axis.y),
        );
      }
    }
  }
  // Swept tapered locks. Fine strands share the head's skinning batch.
  const fibreUV: number[] = [];
  const locks: number[] = [],
    indices: number[] = [],
    colours: number[] = [];
  function strand(path: T.Vector3[], width: number, tone: string) {
    const curve = new T.CatmullRomCurve3(path),
      base = locks.length / 3,
      colour = new T.Color(tone);
    for (let n = 0; n <= 12; n++) {
      const t = n / 12,
        p = curve.getPoint(t),
        tangent = curve.getTangent(t);
      const side = new T.Vector3().crossVectors(tangent, new T.Vector3(0, 0, 1)).normalize();
      const depth = new T.Vector3().crossVectors(side, tangent);
      const radius = width * (0.03 + 0.97 * Math.pow(1 - t, 0.56));
      for (let j = 0; j < 5; j++) {
        const a = j * Math.PI * 0.4;
        fibreUV.push(j / 5, t);
        locks.push(
          ...p
            .clone()
            .addScaledVector(side, Math.cos(a) * radius)
            .addScaledVector(depth, Math.sin(a) * radius * 0.68)
            .toArray(),
        );
        colours.push(
          ...colour
            .clone()
            .multiplyScalar((0.57 + 0.56 * Math.sin(t * 3)) * (0.88 + 0.19 * Math.sin(a)))
            .toArray(),
        );
        const i = base + 5 * n + j,
          k = base + 5 * n + ((j + 1) % 5);
        if (n) indices.push(i - 5, i, k - 5, i, k, k - 5);
      }
    }
  }
  const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
  const tones = male
    ? ['#21150f', '#3c261a', '#51372a', '#301f17']
    : keeper
      ? ['#3c281c', '#63432f', '#947153', '#58351c']
      : ['#612a19', '#783b20', '#a4552b', '#482015'];
  for (const s of [-1, 1]) {
    for (let j = 0; j < 22; j++) {
      const f = j / 21,
        x = 0.074 + 0.056 * f;
      strand(
        [
          v(s * x, 0.16, 0.074 - f * 0.1),
          v(s * (0.112 + 0.03 * f), 0.094, 0.101 - 0.125 * f),
          v(s * (0.105 + 0.035 * f), 0.016, 0.1 - 0.12 * f),
          v(
            s * (0.108 + 0.042 * f + 0.018 * Math.sin(j)),
            (male ? -0.015 : -0.113) - 0.059 * Math.sin(2.4 * j),
            0.069 - 0.12 * f,
          ),
        ],
        j % 3 === 0 ? 0.014 : 0.005,
        tones[j % 4],
      );
    }
  }
  // Loose tapered curls at the temples and finer flyaways over the swept fringe.
  for (const s of [-1, 1])
    for (let j = 0; j < 20; j++) {
      const t = j / 19,
        phase = Math.sin(j * 3.71),
        drop = male ? 0.03 : 0.13;
      strand(
        [
          v(0.068 * s, 0.172, 0.07),
          v(s * (0.108 + 0.013 * t), 0.112, 0.119 - 0.057 * t),
          v(s * (0.122 + 0.009 * phase), 0.041, 0.103 - 0.055 * t),
          v(s * (0.107 + 0.012 * phase), -0.003 - drop * 0.55, 0.094 - 0.053 * t),
          v(s * (0.109 + 0.024 * t), -drop + 0.033 * phase, 0.071 - 0.037 * t),
        ],
        0.0014 + 0.002 * t,
        tones[(j + 1) % 4],
      );
    }
  for (let n = 0; n < 40; n++) {
    const t = n / 39,
      x0 = 0.049 - 0.067 * t,
      h = 0.209 - 0.055 * t;
    strand(
      [
        v(x0, male ? h : 0.149, 0.067),
        v(
          0.008 - 0.071 * t,
          male ? h - 0.012 : 0.138 - 0.045 * t,
          (male ? 0.139 : 0.11) - 0.025 * t + 0.007 * Math.sin(n * 2.7),
        ),
        v(-0.073 - 0.033 * t, (male ? 0.147 : 0.118) - 0.055 * t, (male ? 0.139 : 0.106) - 0.023 * t),
        v(
          -0.123 + 0.014 * Math.sin(n),
          0.102 - 0.084 * t + 0.015 * Math.cos(n),
          (male ? 0.087 : 0.064) + 0.02 * t,
        ),
      ],
      n % 5 === 0 ? 0.011 : 0.003,
      tones[n % 4],
    );
    if (male)
      strand(
        [
          v(x0, h, 0.067),
          v(0.083 - 0.048 * t, h - 0.014, 0.132),
          v(0.117, 0.147 - 0.048 * t, 0.101),
          v(0.139, 0.063 - 0.039 * t, 0.042),
        ],
        n % 4 === 0 ? 0.012 : 0.004,
        tones[n % 4],
      );
  }
  if (male) {
    // Locks radiate from a displaced part and break up the silhouette at the nape.
    for (let j = 0; j < 88; j++) {
      const a = 1.07 + (4.14 * j) / 87,
        dx = Math.sin(a),
        dz = Math.cos(a),
        q = Math.sin(47 * a);
      strand(
        [
          v(0.023, 0.227, -0.055),
          v(dx * 0.109, 0.201, dz * 0.137 - 0.032),
          v(dx * 0.151, 0.12, dz * 0.201 - 0.031),
          v(dx * (0.154 + 0.009 * q), 0.037, dz * 0.201 - 0.033),
          v(dx * (0.143 + 0.016 * q), -0.036 - 0.035 * q + 0.034 * dz, dz * 0.187 - 0.045),
        ],
        j % 4 === 0 ? 0.013 : 0.006,
        tones[j % 4],
      );
    }
    for (let j = 0; j < 36; j++) {
      const t = j / 35;
      strand(
        [
          v(0.024, 0.218, -0.044),
          v(0.049 - 0.123 * t, 0.228, 0.039),
          v(0.068 - 0.171 * t, 0.183, 0.123 - 0.03 * t),
          v(0.109 - 0.227 * t, 0.119 + 0.026 * Math.sin(t * 5), 0.106 - 0.012 * t),
        ],
        0.007,
        tones[j % 4],
      );
    }
  } else {
    for (const s of [-1, 1])
      for (let j = 0; j < 26; j++) {
        const t = j / 25;
        strand(
          [
            v(s * 0.084, 0.129, 0.072),
            v(s * (0.116 + 0.018 * t), 0.046, 0.058 - 0.129 * t),
            v(s * (0.112 + 0.018 * t), -0.065, 0.062 - 0.136 * t),
            v(s * (0.123 + 0.023 * Math.sin(j)), keeper ? -0.156 : -0.21, 0.102 - 0.16 * t),
          ],
          0.009,
          tones[j % 4],
        );
      }
  }
  if (!male)
    for (let n = 0; n < 12; n++) {
      const path = Array.from({ length: 24 }, (_, j) => {
        const t = j / 23,
          a = t * 17 + (n % 3) * 2.094;
        return v(
          -0.138 - 0.046 * Math.sin(t * 2.7) + 0.018 * Math.cos(a) + 0.001 * n,
          0.025 - 0.396 * t,
          0.049 + 0.111 * t + 0.029 * Math.sin(t * 2.87) + 0.013 * Math.sin(a),
        );
      });
      strand(path, n < 3 ? 0.024 : 0.008, tones[n % 4]);
    }
  if (cut === 0 || cut === 1) {
    for (let i = 0; i < 60; i++) {
      const t = i / 59,
        drift = Math.sin(6.6 * i);
      strand(
        [
          v(0.021, 0.23, -0.063),
          v(0.044 - 0.066 * t, 0.231 + 0.012 * drift, 0.032),
          v(0.045 - 0.082 * t, 0.18 + 0.024 * t, 0.137 + 0.009 * drift),
          v(-0.05 - 0.039 * t, 0.14 + 0.03 * t, 0.142 - 0.014 * t),
          v(-0.126 - 0.012 * t, 0.073 + 0.035 * drift, 0.077),
        ],
        i % 4 === 0 ? 0.016 : 0.004,
        tones[i % 4],
      );
    }
  }
  if (cut === 0) {
    // Layered waves wrap behind the pointed ears, tapering down to the shoulders.
    for (let i = 0; i < 148; i++) {
      const u = 1.13 + (i * 4.02) / 147,
        side = Math.sin(u),
        back = Math.cos(u),
        w = Math.sin(i * 12.7);
      const strandPath = [
        v(0.018, 0.23, -0.025),
        v(0.114 * side, 0.19, 0.15 * back - 0.025),
        v(0.145 * side, 0.1, 0.2 * back - 0.036),
      ];
      for (let j = 0; j <= 8; j++) {
        const t = j / 8,
          phase = 5 * u + 6 * t;
        strandPath.push(
          v(
            side * (0.15 + 0.09 * t + 0.023 * Math.sin(phase) + 0.014 * w),
            0.046 - t * (0.44 + 0.085 * w + 0.06 * Math.sin(u * 11)),
            back * (0.208 + 0.075 * t) - 0.037 + 0.034 * Math.cos(phase) + 0.095 * t * side ** 6,
          ),
        );
      }
      strand(strandPath, i % 4 === 0 ? 0.025 : 0.009, tones[i % 4]);
    }
    for (const sign of [-1, 1])
      for (let i = 0; i < 36; i++) {
        const q = i / 35,
          f = Math.sin(3.62 * i);
        strand(
          [
            v(0.021, 0.22, -0.03),
            v(0.078 * sign, 0.182, 0.109),
            v(sign * (0.112 + 0.03 * q), 0.07, 0.108 - 0.055 * q),
            v(sign * (0.129 + 0.03 * q), -0.06, 0.109 + 0.02 * f),
            v(sign * (0.165 + 0.022 * f), -0.185, 0.172 + 0.015 * f),
            v(sign * (0.14 + 0.025 * q), -0.31, 0.25 + 0.012 * f),
            v(sign * (0.189 + 0.02 * f), -0.41 + 0.1 * f, 0.256),
          ],
          i % 4 === 0 ? 0.017 : 0.006,
          tones[i % 4],
        );
      }
  }
  const strands = new T.BufferGeometry();
  strands.setAttribute('position', new T.Float32BufferAttribute(locks, 3));
  strands.setAttribute('color', new T.Float32BufferAttribute(colours, 3));
  strands.userData.hair = true;
  strands.setAttribute('uv', new T.Float32BufferAttribute(fibreUV, 2));
  strands.setIndex(indices);
  strands.computeVertexNormals();
  face.add(0, 0, 0, 1, 1, 1, '#ffffff', strands);
  return face;
}
