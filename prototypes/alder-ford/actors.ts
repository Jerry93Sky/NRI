import { portraitKit } from './portraits';
import { contact } from './furniture';
import { form, mantle, bindFigure } from './skin';
import * as T from 'three';
import { Kit } from './art';

// Small articulated figures. Local +Z is forward. Phase advances by travelled distance.
const oval = new T.SphereGeometry(0.5, 12, 9),
  tube = new T.CylinderGeometry(0.5, 0.5, 1, 20),
  coat = new T.CylinderGeometry(0.29, 0.5, 1, 18);
const leather = '#502d20',
  gold = '#b68852',
  boot = '#392521',
  skin = '#d69b72';
export function traveller(i: number) {
  const cloak = ['#69222a', '#293945', '#495636'][i],
    hair = ['#89341c', '#392417', '#983d18'][i],
    linen = i === 2 ? '#f8ddaf' : '#826747';
  const root = new T.Group();
  const parts = new Map<T.Bone, Kit>();
  const joint = (parent: T.Object3D, x: number, y: number, z: number) => {
    const g = new T.Bone();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const pelvis = joint(root, 0, 0.79, 0),
    body = joint(pelvis, 0, 0, 0),
    head = joint(body, 0, 0.636, 0.009);
  const cape = joint(body, 0, 0.5, -0.14);
  const dress = new Kit();
  dress.add(
    0,
    0,
    0,
    i === 1 ? 1.09 : 1,
    1,
    1,
    i === 2 ? linen : leather,
    form(
      [
        [-0.145, 0.233, 0.176],
        [-0.056, 0.226, 0.159],
        [0.055, 0.213, 0.14],
        [0.145, 0.18, 0.138],
        [0.24, 0.185, 0.146],
        [0.37, 0.225, 0.164],
        [0.43, 0.234, 0.147],
        [0.48, 0.175, 0.1],
        [0.51, 0.086, 0.084],
      ],
      0.034,
      24,
    ),
  );
  dress.add(0, 0.13, 0, 0.397, 0.085, 0.31, boot, tube);
  for (const s of [-1, 1]) {
    dress.add(0.042 * s, 0.13, 0.159, 0.009, 0.067, 0.017, gold);
    dress.add(0, 0.13 + 0.03 * s, 0.159, 0.086, 0.009, 0.017, gold);
  }
  dress.add(0.012, 0.13, 0.166, 0.064, 0.007, 0.01, gold);
  dress.add(-0.21, 0.094, 0.07, 0.117, 0.17, 0.13, '#986035', oval);
  dress.add(0, 0.51, 0, 0.151, 0.2, 0.14, skin, tube);
  if (i === 2) {
    dress.add(0, -0.3, 0, 0.59, 0.78, 0.45, cloak, coat);
    dress.add(0, -0.245, 0.164, 0.34, 0.68, 0.092, linen, coat, -0.15);
  }
  // Overlapping doublet panels, tied sash and a travelling satchel.
  const metal = i === 1 ? '#98a9af' : '#a15e35',
    trim = i === 0 ? '#cc995e' : i === 1 ? '#b49565' : '#c6b499';
  dress.add(
    0,
    0,
    0,
    1,
    1,
    1,
    i === 1 ? '#354353' : i === 2 ? linen : '#783822',
    form([
      [0.164, 0.202, 0.152],
      [0.193, 0.196, 0.16],
      [0.291, 0.221, 0.169],
      [0.39, 0.242, 0.177],
      [0.424, 0.218, 0.14],
    ]),
  );
  for (let n = 0; n < 4; n++) {
    const y = 0.215 + n * 0.059;
    for (const s of [-1, 1]) dress.add(s * 0.088, y, 0.158, 0.019, 0.018, 0.021, trim, oval);
    dress.add(0, y, 0.17, 0.169, 0.012, 0.014, boot, undefined, 0, 0, 0.14 * (n % 2 ? 1 : -1));
  }

  for (const s of [-1, 1]) {
    dress.add(s * 0.155, 0.125, 0.11, 0.056, 0.084, 0.049, metal, tube);
  }
  dress.add(0.214, 0.107, 0.041, 0.134, 0.139, 0.142, '#8e4d27', oval);
  dress.add(0.214, 0.136, 0.047, 0.142, 0.054, 0.157, boot, oval);
  dress.add(0.21, 0.117, 0.117, 0.036, 0.047, 0.015, trim);
  dress.add(0, 0.433, 0.196, 0.065, 0.061, 0.029, trim, oval);
  dress.add(0, 0.432, 0.21, 0.039, 0.036, 0.02, i === 1 ? '#6bbabb' : '#72ac91', oval);
  if (i === 1) {
    dress.add(0, 0.34, -0.245, 0.49, 0.59, 0.22, leather, oval);
    for (const s of [-1, 1]) dress.add(s * 0.126, 0.34, -0.333, 0.047, 0.54, 0.055, boot, oval);
    dress.add(0, 0.555, -0.27, 0.112, 0.535, 0.121, '#76684d', tube, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) {
      dress.add(0.267 * s, 0.555, -0.27, 0.101, 0.008, 0.102, '#504637', tube, 0, 0, Math.PI / 2);
      dress.add(0.273 * s, 0.555, -0.27, 0.066, 0.008, 0.068, '#a79172', tube, 0, 0, Math.PI / 2);
    }
    for (const s of [-1, 1])
      dress.add(0.184 * s, 0.555, -0.27, 0.118, 0.033, 0.13, leather, tube, 0, 0, Math.PI / 2);
  }
  // Draped wool gathers around the collarbone and dips below the fastening.
  const cowl = form(
    [
      [0.403, 0.25, 0.19],
      [0.417, 0.257, 0.202],
      [0.432, 0.238, 0.162],
      [0.453, 0.238, 0.2],
      [0.477, 0.199, 0.147],
      [0.49, 0.195, 0.18],
      [0.502, 0.172, 0.143],
      [0.532, 0.15, 0.135],
      [0.568, 0.09, 0.097],
    ],
    0.022,
    64,
  );
  const v = cowl.attributes.position;
  for (let n = 0; n < v.count; n++) {
    const x = v.getX(n),
      z = v.getZ(n);
    v.setY(
      n,
      v.getY(n) + 0.036 * Math.sin(x * 11 + 0.5) * z * 4 + 0.021 * Math.sin(x * 8 - 1.6) * Math.max(0, z * 5),
    );
  }
  cowl.computeVertexNormals();
  dress.add(0, 0, 0, 1, 1, 1, cloak, cowl);
  if (i === 2) {
    dress.add(0, 0.141, 0, 0.419, 0.107, 0.342, '#823523', tube);
    dress.add(0.084, -0.095, 0.203, 0.121, 0.511, 0.047, '#a0452d', oval, -0.16, 0, 0.17);
  }
  // Overlapping padded skirt with leather binding follows the hips.
  if (i !== 2) {
    dress.add(
      0,
      0,
      0,
      1,
      1,
      1,
      i === 1 ? '#354552' : '#572d27',
      form(
        [
          [-0.17, 0.251, 0.19],
          [-0.13, 0.249, 0.184],
          [0.04, 0.218, 0.173],
          [0.1, 0.207, 0.158],
        ],
        0.038,
      ),
    );
    dress.add(
      0,
      0,
      0,
      1,
      1,
      1,
      '#36261e',
      form(
        [
          [-0.174, 0.254, 0.192],
          [-0.151, 0.255, 0.193],
        ],
        0.038,
      ),
    );
    for (const s of [-1, 1])
      dress.add(0.089 * s, -0.034, 0.176, 0.022, 0.253, 0.023, boot, undefined, -0.06, 0, s * 0.14);
  }
  // Leather baldric, shoulder fastening and a heavier drape at the left shoulder.
  if (i !== 2) {
    // A continuous strip of leather instead of overlapping discs.
    for (const side of [-1, 1]) {
      dress.add(
        0.018 + side * 0.014,
        0.314 - side * 0.016,
        0.195,
        0.002,
        0.401,
        0.003,
        '#ae8057',
        undefined,
        0,
        0,
        -0.856,
      );
    }
    dress.add(0.018, 0.314, 0.187, 0.051, 0.417, 0.014, '#492719', undefined, 0, 0, -0.856);
    dress.add(0.169, 0.429, 0.186, 0.063, 0.063, 0.026, trim, oval);
    dress.add(0.169, 0.429, 0.203, 0.045, 0.045, 0.02, boot, oval);
    dress.add(0.169, 0.429, 0.213, 0.023, 0.023, 0.018, trim, oval);
  }
  parts.set(body, dress);
  head.scale.set(0.804, 0.712, 0.779);
  function innkeeper() {
    const face = new Kit();
    const lock = form(
      [
        [-0.5, 0.025, 0.02, 0.08],
        [-0.27, 0.28, 0.32, 0.115],
        [0.04, 0.47, 0.48, 0.07],
        [0.28, 0.45, 0.44, -0.04],
        [0.49, 0.12, 0.17, -0.22],
      ],
      0.056,
      10,
    );

    const jaw = 0.077;
    const portrait = form(
      [
        [-0.103, 0.034, 0.046, 0.069],
        [-0.092, 0.056, 0.068, 0.063],
        [-0.071, jaw, 0.088, 0.047],
        [-0.05, jaw + 0.012, 0.098, 0.039],
        [-0.035, 0.101, 0.105, 0.034],
        [-0.023, 0.108, 0.11, 0.028],
        [-0.011, 0.113, 0.113, 0.026],
        [0, 0.117, 0.117, 0.025],
        [0.012, 0.12, 0.12, 0.024],
        [0.025, 0.124, 0.122, 0.022],
        [0.044, 0.123, 0.123, 0.02],
        [0.056, 0.122, 0.123, 0.02],
        [0.073, 0.124, 0.128, 0.018],
        [0.09, 0.125, 0.129, 0.016],
        [0.13, 0.124, 0.134, 0.009],
        [0.18, 0.106, 0.112],
        [0.214, 0.062, 0.083],
      ],
      0,
      64,
    );
    // Shape the bridge, orbits and cheekbones directly in the facial surface.
    const a = portrait.attributes.position;
    for (let n = 0; n < a.count; n++) {
      const x = Math.abs(a.getX(n)),
        y = a.getY(n),
        z = a.getZ(n);
      if (z < 0.065) continue;
      const mound = (u: number, v: number, w: number, h: number) =>
        Math.exp(-(((x - u) / w) ** 2 + ((y - v) / h) ** 2));
      a.setZ(
        n,
        z +
          0.028 * mound(0, 0.01, 0.021, 0.054) +
          0.013 * mound(0.012, 0.003, 0.026, 0.012) +
          0.014 * mound(0.074, 0.012, 0.043, 0.028) -
          0.009 * mound(0.052, 0.046, 0.029, 0.019) +
          0.008 * mound(0.048, 0.072, 0.052, 0.016) +
          0.006 * mound(0, -0.074, 0.042, 0.016),
      );
    }
    portrait.computeVertexNormals();
    face.add(0, 0, 0, 1, 1, 1, skin, portrait);
    for (const s of [-1, 1]) {
      const iris = '#43627c';
      face.add(0.05 * s, 0.045, 0.128, 0.05, 0.016, 0.012, '#ead2bd', oval, 0, s * 0.39);
      face.add(0.049 * s, 0.046, 0.134, 0.017, 0.017, 0.008, iris, oval, 0, s * 0.39);
      face.add(0.047 * s, 0.047, 0.137, 0.01, 0.012, 0.005, '#241919', oval);
      face.add(0.045 * s, 0.05, 0.14, 0.004, 0.004, 0.004, '#fff6db', oval);
      face.add(0.051 * s, 0.053, 0.13, 0.052, 0.006, 0.009, '#482920', oval, 0, s * 0.39, s * 0.064);
      face.add(0.054 * s, 0.073, 0.136, 0.069, 0.011, 0.015, hair, oval, 0, s * 0.4, 0.116 * s);
      face.add(0.015 * s, -0.004, 0.16, 0.012, 0.005, 0.006, '#8e543e', oval);
      face.add(0.016 * s, -0.029, 0.138, 0.04, 0.011, 0.013, '#944838', oval, 0, s * 0.18, -s * 0.105);
      for (let k = 0; k < 8; k++)
        face.add(
          s * (0.139 + 0.012 * Math.sin(k * 2)),
          0.04 - k * 0.044,
          0.082 + k * 0.012,
          0.065 - k * 0.003,
          0.088,
          0.065,
          k % 2 ? hair : '#b85527',
          oval,
          0,
          0,
          s * (k % 2 ? -0.4 : 0.4),
        );
    }
    face.add(0, -0.037, 0.139, 0.058, 0.013, 0.012, '#b36250', oval);
    face.add(0, 0.128, -0.025, 0.314, 0.252, 0.323, hair, oval);
    for (const side of [-1, 1]) {
      for (let n = 0; n < 4; n++)
        face.add(
          side * (0.117 + 0.011 * Math.sin(n)),
          0.042 - n * 0.018,
          0.08 - n * 0.061,
          0.066,
          0.34,
          0.09,
          hair,
          oval,
          0.19,
        );
      face.add(0.142 * side, -0.036, 0.042, 0.024, 0.044, 0.031, gold, oval);
    }
    for (const s of [-1, 1]) {
      face.add(s * 0.126, 0.003, 0, 0.043, 0.085, 0.064, skin, oval);
      for (let j = 0; j < 7; j++) {
        const a = j * 0.44;
        face.add(
          s * 0.129 * Math.sin(a),
          0.166 + 0.018 * Math.cos(3 * a),
          0.125 * Math.cos(a),
          0.072,
          0.166,
          0.089,
          j % 2 ? hair : '#b95129',
          lock,
          -0.38,
          0.5 * s,
          s * 0.29,
        );
      }
      for (let j = 0; j < 8; j++)
        face.add(
          s * (0.139 + 0.012 * Math.sin(3 * j)),
          0.066 - j * 0.052,
          0.102 + j * 0.009,
          0.062,
          0.083,
          0.061,
          j % 2 ? hair : '#be672f',
          oval,
        );
    }
    // Scale the complete portrait about the jaw, including hair, hood and jewellery.
    const proportion = new T.Matrix4().makeScale(0.77, 0.8, 0.82);
    for (const batch of face.batches.values())
      for (const pieces of batch.values()) for (const [matrix] of pieces) matrix.premultiply(proportion);
    return face;
  }
  parts.set(head, i === 2 ? innkeeper() : portraitKit(i === 1));
  if (i !== 2) parts.set(cape, mantle(cloak, trim));
  const limbs = [-1, 1].map((side) => {
    const thigh = joint(pelvis, 0.107 * side, 0, 0),
      shin = joint(thigh, 0, -0.365, 0);
    const arm = joint(body, side * (i === 1 ? 0.238 : 0.217), 0.434, 0),
      fore = joint(arm, 0, -0.312, 0);
    const a = new Kit(),
      b = new Kit(),
      c = new Kit(),
      d = new Kit();
    a.add(
      0,
      0,
      0,
      1,
      1,
      1,
      '#483532',
      form([
        [-0.404, 0.06, 0.062, 0.015],
        [-0.346, 0.074, 0.08, 0.014],
        [-0.28, 0.071, 0.089],
        [-0.156, 0.098, 0.106],
        [-0.06, 0.107, 0.116],
        [0.04, 0.086, 0.096],
      ]),
    );
    b.add(
      0,
      0,
      0,
      1,
      1,
      1,
      leather,
      form([
        [-0.345, 0.07, 0.095, 0.01],
        [-0.269, 0.058, 0.068],
        [-0.18, 0.073, 0.077, -0.012],
        [-0.112, 0.081, 0.089, -0.014],
        [0, 0.074, 0.077],
        [0.045, 0.055, 0.061],
      ]),
    );
    b.add(0, -0.057, 0, 0.159, 0.081, 0.178, '#805234', tube);
    b.add(
      0,
      0,
      0,
      1,
      1,
      1,
      boot,
      form([
        [-0.416, 0.081, 0.147, 0.056],
        [-0.397, 0.084, 0.152, 0.057],
        [-0.354, 0.08, 0.142, 0.054],
        [-0.302, 0.067, 0.083],
      ]),
    );
    c.add(
      0,
      0,
      0,
      1,
      1,
      1,
      linen,
      form(
        [
          [-0.32, 0.05, 0.058],
          [-0.263, 0.059, 0.067],
          [-0.19, 0.07, 0.069],
          [-0.084, 0.071, 0.073],
          [0.038, 0.074, 0.073],
        ],
        0.039,
      ),
    );
    const sleeve = form(
      [
        [-0.193, 0.076, 0.079],
        [-0.182, 0.087, 0.089],
        [-0.167, 0.085, 0.091],
        [-0.117, 0.089, 0.092],
        [-0.082, 0.083, 0.086],
        [-0.058, 0.09, 0.102],
        [0.008, 0.096, 0.105],
        [0.045, 0.084, 0.093],
        [0.071, 0.058, 0.068],
        [0.078, 0.027, 0.039],
      ],
      0.04,
      32,
    );
    c.add(0, 0, 0, 1, 1, 1, i === 1 ? '#46505a' : cloak, sleeve);
    c.add(0, -0.18, 0, 0.175, 0.012, 0.184, trim, tube);
    d.add(
      0,
      0,
      0,
      1,
      1,
      1,
      leather,
      form([
        [-0.241, 0.045, 0.05],
        [-0.173, 0.05, 0.056],
        [-0.076, 0.066, 0.073],
        [0.014, 0.055, 0.062],
      ]),
    );
    d.add(0, -0.224, 0, 0.106, 0.022, 0.112, trim, tube);
    d.add(0, -0.265, 0.004, 0.079, 0.108, 0.108, skin, oval);
    for (let j = 0; j < 4; j++)
      d.add(
        -side * 0.005,
        -0.322,
        0.043 - j * 0.024,
        0.035,
        0.075 - j * 0.004,
        0.025,
        skin,
        oval,
        0,
        0,
        -side * 0.22,
      );
    d.add(-side * 0.032, -0.28, 0.051, 0.041, 0.077, 0.034, skin, oval, -0.35);
    for (let n = 0; n < 3; n++) {
      c.add(side * 0.086, -0.043 - n * 0.052, 0.024, 0.009, 0.012, 0.012, trim, oval);
      d.add(0, -0.056 - 0.056 * n, 0, 0.127, 0.013, 0.142, n === 1 ? trim : boot, tube);
    }
    b.add(0, -0.326, 0.054, 0.167, 0.043, 0.278, '#241918', oval);
    b.add(0, -0.257, 0.003, 0.15, 0.044, 0.177, boot, tube);
    b.add(side * 0.075, -0.255, 0.02, 0.025, 0.033, 0.036, trim);
    parts.set(thigh, a);
    parts.set(shin, b);
    parts.set(arm, c);
    parts.set(fore, d);
    return { thigh, shin, arm, fore, side };
  });
  bindFigure(root, parts);
  root.scale.set(i === 1 ? 0.815 : 0.721, i === 1 ? 1.134 : 1.069, 0.822);
  root.rotation.y = i === 1 ? -0.65 : -0.17;
  root.add(contact(0.99, 0.74));
  let phase = 0,
    walk = 0,
    heading = root.rotation.y;
  return {
    root,
    update(time: number, dt: number, distance: number, dir: number | undefined) {
      if (dir !== undefined) heading = dir;
      root.rotation.y +=
        Math.atan2(Math.sin(heading - root.rotation.y), Math.cos(heading - root.rotation.y)) *
        (1 - Math.exp(-dt * 17));
      phase += distance * 4.18;
      walk = T.MathUtils.damp(walk, distance > 0 ? 1 : 0, 15, dt);
      const breath = Math.sin(time * 2.35 + i * 2);
      pelvis.position.y = 0.79 + 0.012 * breath + walk * (0.026 * Math.cos(phase * 2) - 0.024);
      body.rotation.x = 0.055 * walk + 0.016 * breath;
      body.rotation.y = 0.097 * Math.sin(phase) * walk;
      body.rotation.z = (1 - walk) * (0.018 * Math.sin(time * 1.12 + i) + 0.021 * (i - 1));
      head.rotation.x = -0.234 + 0.022 * breath;
      head.rotation.y = (i === 1 ? 0.11 : -0.09) + 0.13 * Math.sin(time * 0.85 + i);
      cape.rotation.z = 0.049 * Math.sin(phase) * walk + 0.018 * breath;
      cape.rotation.y = -body.rotation.y * 0.65;
      cape.rotation.x = walk * (0.31 + 0.075 * Math.cos(2 * phase)) + 0.035 * breath;
      for (const { thigh, shin, arm, fore, side } of limbs) {
        const stride = Math.sin(phase) * side * walk;
        const bend = 0.56 * Math.max(0, side * Math.cos(phase)) * walk;
        thigh.rotation.x = -0.52 * stride - bend * 0.42 + side * 0.105 * (1 - walk);
        thigh.rotation.z = side * 0.095 * (1 - walk);
        shin.rotation.x = bend;
        arm.rotation.x = 0.48 * stride + 0.04 * breath + side * 0.105 * (1 - walk);
        arm.rotation.z = side * (0.081 + 0.019 * breath);
        fore.rotation.x = -0.33 - 0.22 * walk - 0.15 * side;
      }
    },
  };
}
