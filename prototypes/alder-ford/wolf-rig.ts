import { contact } from './furniture';
import { crown } from './creature-finery';
import { groundDelta } from './footing';
import type { CreatureLook } from './powers';
import * as T from 'three';

// Skin only the encounter copies. Scenery uses the original static meshes.
const coats = new Map<string, WeakMap<T.BufferGeometry, T.BufferGeometry>>();
function skin(source: T.BufferGeometry, look?: CreatureLook) {
  const id = look ?? 'base',
    skins = coats.get(id) ?? new WeakMap<T.BufferGeometry, T.BufferGeometry>();
  coats.set(id, skins);
  const cached = skins.get(source);
  if (cached) return cached;
  const geo = source.clone(),
    a = geo.attributes.position,
    indices: number[] = [],
    weights: number[] = [];
  const smooth = T.MathUtils.smoothstep;
  const color = geo.attributes.color;
  const fur = new T.Color(),
    ember = new T.Color('#ee5e18');
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i),
      z = a.getZ(i);
    if (look === 'ash' || look === 'thorn') {
      const mane = smooth(y, 0.42, 0.76) * (1 - smooth(z, 0.28, 0.49)) * smooth(z, -0.35, 0.2);
      a.setX(i, x * (1 + (look === 'thorn' ? 0.34 : -0.14) * mane));
      a.setY(i, y + mane * (look === 'thorn' ? 0.102 : -0.039));
      if (color) {
        fur.fromBufferAttribute(color, i);
        if (look === 'ash') {
          fur.multiplyScalar(0.19);
          const vein = 0.5 + 0.5 * Math.sin(74 * z + 13 * Math.cos(y * 13) + 18 * x);
          fur.lerp(ember, 0.74 * mane * smooth(vein, 0.94, 1));
        } else {
          fur.r *= 0.76;
          fur.g *= 0.94;
          fur.b *= 0.67;
        }
        color.setXYZ(i, fur.r, fur.g, fur.b);
      }
    }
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
export function wolfRig(root: T.Group, look?: CreatureLook) {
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
      const actor = new T.SkinnedMesh(skin(m.geometry, look), m.material);
      actor.castShadow = m.castShadow;
      actor.receiveShadow = m.receiveShadow;
      actor.frustumCulled = false;
      root.remove(m);
      root.add(actor);
      actor.bind(skeleton, root.matrixWorld);
    }
  if (look) crown(look, neck, body);
  root.add(contact(0.8, 1.56));
  if (look === 'thorn') root.scale.multiplyScalar(1.13);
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
    const ember = look === 'ash',
      thorn = look === 'thorn';
    phase += step * (ember ? 5.3 : thorn ? 3.9 : 4.6);
    run = T.MathUtils.damp(run, step ? 1 : 0, 18, dt);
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
    // Briefly scent the air between strides. Yield to action poses immediately.
    const watch=alive*(1-run)*(1-Math.max(swing,windup,cast,recoil));
    const sniff=Math.pow(Math.max(0,Math.sin(time*1.12+style*7)),6)*watch;
    neck.rotation.x-=.22*sniff;
    neck.rotation.z+=.13*sniff*Math.sin(time*2.7);
    tail.rotation.set(
      0.25 * run - 0.32 * windup + 0.4 * Number(thorn),
      (ember ? 0.49 : 0.32) * Math.sin(time * (ember ? 6 : thorn ? 2 : 4) + style) * alive,
      0.14 * down,
    );
    if (thorn) {
      neck.rotation.y += 0.21 * Math.sin(time * 1.35) * alive;
      neck.rotation.x -= 0.33 * cast;
      body.rotation.x += 0.105 * windup;
      body.position.y -= 0.046 * windup;
    }
    if (ember) {
      body.position.y += 0.095 * pounce + 0.031 * run;
      neck.rotation.x += 0.14 * alive - 0.28 * pounce;
      body.rotation.y = 0.27 * cast + 0.08 * run * Math.sin(phase);
    }
    const ground =
      root.parent instanceof T.Group && root.parent.userData === root.userData ? root.parent : root;
    const offset = ground === root ? 1 : 1 / root.scale.y;
    const sample = (x: number, z: number) => groundDelta(ground, x / offset, z / offset) * offset;
    const fore = sample(0, 0.29),
      rear = sample(0, -0.32);
    body.position.y += (fore + rear) / 2;
    body.rotation.x += Math.atan2(rear - fore, 0.61) * alive;
    body.rotation.z += 0.17 * Math.sin(Math.PI * down);
    body.position.y -= 0.056 * Math.sin(Math.PI * down);

    legs.forEach((leg, i) => {
      const stride = Math.sin(
        phase + (ember ? (i < 2 ? 0.37 * i : Math.PI + 0.37 * i) : i === 0 || i === 3 ? 0 : Math.PI),
      );
      leg.position.y = -0.07 + (sample(leg.position.x, leg.position.z) - (i < 2 ? rear : fore)) * alive;
      leg.position.y+=run*alive*.054*Math.max(0,Math.cos(phase+(i===0||i===3?0:Math.PI)));
      leg.rotation.x =
        alive * (stride * run * 0.76 + (i < 2 ? 0.55 : -0.9) * pounce - 0.16 * windup) +
        down * (i < 2 ? 0.55 : -0.42);
      leg.rotation.z = (i % 2 ? 1 : -1) * (0.18 * windup + 0.07 * down);
    });
  };
}
