import * as T from 'three';
import { Kit } from './art';

// Small articulated figures. Local +Z is forward. Phase advances by travelled distance.
const oval = new T.SphereGeometry(0.5, 14, 10),
  tube = new T.CylinderGeometry(0.5, 0.5, 1, 16),
  coat = new T.CylinderGeometry(0.29, 0.5, 1, 18);
const leather = '#502d20',
  gold = '#e7ae54',
  boot = '#392521',
  skin = '#d69b72';
export function traveller(i: number) {
  const cloak = ['#ac2930', '#284b53', '#556f43'][i],
    hair = ['#89341c', '#392417', '#983d18'][i],
    linen = i === 2 ? '#f8ddaf' : '#b17f52';
  const root = new T.Group();
  const joint = (parent: T.Group, x: number, y: number, z: number) => {
    const g = new T.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const pelvis = joint(root, 0, 0.79, 0),
    body = joint(pelvis, 0, 0, 0),
    head = joint(body, 0, 0.615, 0);
  const cape = joint(body, 0, 0.5, -0.14);
  const dress = new Kit();
  dress.add(0, 0.27, 0, i === 1 ? 0.49 : 0.405, 0.56, 0.295, i === 2 ? linen : '#7b462b', oval);
  dress.add(0, 0.05, 0, 0.45, 0.285, 0.34, i === 2 ? cloak : leather, coat);
  dress.add(0, 0.13, 0, 0.397, 0.085, 0.31, boot, tube);
  dress.add(0, 0.13, 0.159, 0.094, 0.069, 0.023, gold);
  dress.add(0.036, 0.35, 0.135, 0.064, 0.39, 0.032, leather, undefined, 0, 0, -0.8);
  dress.add(-0.21, 0.094, 0.07, 0.117, 0.17, 0.13, '#986035', oval);
  dress.add(0, 0.51, 0, 0.153, 0.17, 0.14, skin, tube);
  dress.add(0, 0.49, 0, 0.5, 0.15, 0.37, cloak, oval);
  dress.add(0, 0.455, 0.175, 0.064, 0.064, 0.04, gold, oval);
  if (i === 2) {
    dress.add(0, -0.3, 0, 0.59, 0.78, 0.45, cloak, coat);
    dress.add(0, -0.245, 0.164, 0.34, 0.68, 0.092, linen, coat, -0.15);
  }
  body.add(dress.build());
  const face = new Kit();
  face.add(0, 0.045, 0.02, 0.254, 0.33, 0.265, skin, oval);
  face.add(0, 0.014, 0.15, 0.036, 0.063, 0.046, skin, oval);
  face.add(0, 0.128, -0.025, 0.314, 0.252, 0.323, hair, oval);
  if (i === 0) {
    face.add(0, 0.085, -0.055, 0.365, 0.424, 0.37, cloak, oval);
    face.add(0, 0.205, 0.048, 0.347, 0.16, 0.29, '#c73826', oval);
  }
  if (i === 1) face.add(0, -0.056, 0.066, 0.235, 0.164, 0.185, hair, oval);
  for (const side of [-1, 1]) {
    face.add(0.052 * side, 0.043, 0.144, 0.029, 0.016, 0.016, '#2b1c17', oval);
    face.add(0.054 * side, 0.078, 0.139, 0.068, 0.015, 0.015, hair, oval, 0, 0, 0.1 * side);
    for (let n = 0; n < 4; n++)
      face.add(
        side * (0.117 + 0.011 * Math.sin(n)),
        0.042 - n * 0.018,
        0.08 - n * 0.061,
        0.066,
        i === 1 ? 0.15 : 0.34,
        0.09,
        hair,
        oval,
        0.19,
      );
    face.add(0.142 * side, -0.036, 0.042, 0.024, 0.044, 0.031, gold, oval);
  }
  head.add(face.build());
  if (i !== 2) {
    const cloth = new Kit();
    for (let n = -5; n <= 5; n++) {
      const a = n / 5;
      cloth.add(
        a * 0.18,
        -0.422,
        -0.078 + 0.05 * a * a,
        0.082,
        0.85 - 0.09 * a * a,
        0.068,
        n % 2 ? cloak : i === 0 ? '#831928' : '#1c373d',
        tube,
        0.18,
        0,
        0.12 * a,
      );
      cloth.add(a * 0.23, -0.83 + 0.09 * a * a, -0.15 + 0.05 * a * a, 0.057, 0.024, 0.07, gold, oval);
    }
    cape.add(cloth.build());
  }
  const limbs = [-1, 1].map((side) => {
    const thigh = joint(pelvis, 0.107 * side, 0, 0),
      shin = joint(thigh, 0, -0.365, 0);
    const arm = joint(body, side * (i === 1 ? 0.26 : 0.219), 0.434, 0),
      fore = joint(arm, 0, -0.289, 0);
    const a = new Kit(),
      b = new Kit(),
      c = new Kit(),
      d = new Kit();
    a.add(0, -0.182, 0, 0.164, 0.43, 0.185, '#483532', oval);
    b.add(0, -0.159, 0, 0.137, 0.4, 0.153, leather, tube);
    b.add(0, -0.057, 0, 0.159, 0.081, 0.178, '#805234', tube);
    b.add(0, -0.35, 0.052, 0.164, 0.155, 0.281, boot, oval);
    c.add(0, -0.131, 0, 0.139, 0.368, 0.151, linen, oval);
    c.add(0, -0.02, 0, 0.191, 0.19, 0.209, i === 1 ? '#717676' : cloak, oval);
    c.add(0, -0.082, 0, 0.181, 0.027, 0.194, gold, tube);
    d.add(0, -0.122, 0, 0.116, 0.242, 0.131, leather, tube);
    d.add(0, -0.226, 0, 0.123, 0.032, 0.136, gold, tube);
    d.add(0, -0.281, 0.008, 0.099, 0.149, 0.124, skin, oval);
    thigh.add(a.build());
    shin.add(b.build());
    arm.add(c.build());
    fore.add(d.build());
    return { thigh, shin, arm, fore, side };
  });
  root.scale.setScalar(i === 1 ? 1.12 : 1.04);
  root.rotation.y = i === 1 ? -0.3 : 0.7;
  root.traverse((o) => {
    if (o instanceof T.InstancedMesh) o.castShadow = false;
  });
  const shadow = new T.Mesh(
    new T.CircleGeometry(0.29, 24),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.32, color: 0x271706, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.006;
  root.add(shadow);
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
      head.rotation.y = 0.13 * Math.sin(time * 0.85 + i);
      cape.rotation.x = walk * (0.31 + 0.075 * Math.cos(2 * phase)) + 0.035 * breath;
      for (const { thigh, shin, arm, fore, side } of limbs) {
        const stride = Math.sin(phase) * side * walk;
        const bend = 0.56 * Math.max(0, side * Math.cos(phase)) * walk;
        thigh.rotation.x = -0.52 * stride - bend * 0.42;
        shin.rotation.x = bend;
        arm.rotation.x = 0.52 * stride + 0.04 * breath;
        arm.rotation.z = side * 0.095;
        fore.rotation.x = -0.24 - 0.24 * walk;
      }
    },
  };
}
