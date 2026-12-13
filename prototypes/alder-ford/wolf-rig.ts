import * as T from 'three';

// Skin only the encounter copies. Scenery uses the original static meshes.
const skins = new WeakMap<T.BufferGeometry, T.BufferGeometry>();
function skin(source: T.BufferGeometry) {
  const cached = skins.get(source);
  if (cached) return cached;
  const geo = source.clone(),
    a = geo.attributes.position,
    indices: number[] = [],
    weights: number[] = [];
  const smooth = T.MathUtils.smoothstep;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i),
      z = a.getZ(i);
    const tail = 1 - smooth(z, -0.62, -0.43);
    const head = smooth(z, 0.28, 0.52) * smooth(y, 0.46, 0.66);
    const leg = (1 - tail - head) * (1 - smooth(y, 0.32, 0.6)) * smooth(Math.abs(z), 0.05, 0.21);
    indices.push(0, 1, 2, 3 + Number(x > 0) + 2 * Number(z > 0));
    weights.push(1 - tail - head - leg, head, tail, leg);
  }
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4));
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  skins.set(source, geo);
  return geo;
}
export function wolfRig(root: T.Group) {
  root.userData.rigged = true;
  const bones = [
    [0, 0.54, 0],
    [0, 0.64, 0.34],
    [0, 0.57, -0.44],
    [-0.12, 0.47, -0.32],
    [0.12, 0.47, -0.32],
    [-0.12, 0.47, 0.29],
    [0.12, 0.47, 0.29],
  ].map(([x, y, z]) => {
    const b = new T.Bone();
    b.position.set(x, y, z);
    return b;
  });
  const [body, neck, tail, ...legs] = bones;
  const meshes = root.children.slice();
  root.add(body);
  for (const b of bones.slice(1)) {
    b.position.sub(body.position);
    body.add(b);
  }
  root.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(bones);
  for (const m of meshes)
    if (m instanceof T.Mesh) {
      const actor = new T.SkinnedMesh(skin(m.geometry), m.material);
      actor.castShadow = m.castShadow;
      actor.receiveShadow = m.receiveShadow;
      actor.frustumCulled = false;
      root.remove(m);
      root.add(actor);
      actor.bind(skeleton, root.matrixWorld);
    }
  let phase = 0,
    run = 0;
  return (time: number, dt: number, step: number) => {
    const {
      swing = 0,
      recoil = 0,
      down = 0,
      cast = 0,
      windup = 0,
      evade = 0,
      style = 0,
      face,
    } = root.userData;
    if (face !== undefined)
      root.rotation.y +=
        Math.atan2(Math.sin(face - root.rotation.y), Math.cos(face - root.rotation.y)) *
        (1 - Math.exp(-dt * 20));
    phase += step * 4.6;
    run = T.MathUtils.damp(run, step ? 1 : 0, 18, dt);
    const ember = root.userData.signature === 'burn';
    const alive = 1 - down,
      breath = alive * Math.sin(time * (2.4 + style) + style * 5),
      pounce = swing * (0.76 + style * 0.45);
    body.position.set(
      0.1 * evade,
      0.54 -
        0.38 * down +
        0.012 * breath +
        0.053 * pounce -
        0.074 * windup +
        0.043 * run * Math.cos(phase * 2),
      (ember ? 0.37 : 0.29) * pounce - 0.12 * windup - 0.09 * recoil,
    );
    body.rotation.set(0.13 * pounce - 0.19 * recoil - 0.18 * cast, 0, down * 1.52 + 0.25 * evade);
    neck.rotation.set(
      0.07 * breath + (ember ? 0.48 : 0.39) * pounce - 0.51 * cast - 0.3 * recoil,
      0.15 * Math.sin(time + style * 7) * alive,
      0.14 * recoil,
    );
    tail.rotation.set(0.25 * run - 0.32 * windup, 0.32 * Math.sin(time * 4 + style) * alive, 0.14 * down);
    legs.forEach((leg, i) => {
      const stride = Math.sin(phase + (i === 0 || i === 3 ? 0 : Math.PI));
      leg.rotation.x =
        alive * (stride * run * 0.76 + (i < 2 ? 0.55 : -0.9) * pounce - 0.16 * windup) +
        down * (i < 2 ? 0.55 : -0.42);
      leg.rotation.z = (i % 2 ? 1 : -1) * (0.18 * windup + 0.07 * down);
    });
  };
}
