import * as T from 'three';
import { cell, groundMap, type Piece } from './world';
import { attachSight } from './sight';

export const weatherNames = ['Ясно', 'Дождь', 'Снег', 'Туман', 'Ветер'];
export const clock = { value: 0 },
  gust = { value: 1 };
const wrap = (v: number, n: number) => v - Math.floor(v / n) * n;
function hazeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!,
    g = c.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, 'white');
  g.addColorStop(0.4, '#ffffff67');
  g.addColorStop(1, '#ffffff00');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(canvas);
}
export const soft = hazeTexture();
const green = new Set(['oak', 'pine', 'willow', 'apple']);
const fireKinds = new Set(['fire', 'hearth', 'lamp', 'candles', 'chandelier']);
export function climate(scene: T.Scene) {
  let air = 0;
  const rainGeo = new T.BufferGeometry(),
    rainArray = new Float32Array(1800 * 6);
  rainGeo.setAttribute('position', new T.BufferAttribute(rainArray, 3).setUsage(T.DynamicDrawUsage));
  const rain = new T.LineSegments(
    rainGeo,
    new T.LineBasicMaterial({ color: '#d2e8ff', transparent: true, opacity: 0.145, depthWrite: false }),
  );
  const snowGeo = new T.BufferGeometry(),
    snowArray = new Float32Array(1800 * 3);
  snowGeo.setAttribute('position', new T.BufferAttribute(snowArray, 3).setUsage(T.DynamicDrawUsage));
  const snow = new T.Points(
    snowGeo,
    new T.PointsMaterial({
      map: soft,
      color: 0xffffff,
      size: 5,
      sizeAttenuation: false,
      transparent: true,
      depthWrite: false,
    }),
  );
  rain.frustumCulled = snow.frustumCulled = false;
  const mistMat = new T.SpriteMaterial({
    map: soft,
    color: '#dbe3da',
    transparent: true,
    opacity: 0.29,
    depthWrite: false,
  });
  const banks = Array.from({ length: 25 }, () => {
    const f = new T.Sprite(mistMat);
    f.scale.set(15, 4, 1);
    scene.add(f);
    return f;
  });
  const blaze = new T.SpriteMaterial({
    color: '#ff9b32',
    map: soft,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  attachSight(blaze);
  const smokeMat = new T.SpriteMaterial({
    color: '#bfc0b6',
    map: soft,
    transparent: true,
    opacity: 0.063,
    depthWrite: false,
  });
  attachSight(smokeMat);
  const sparks = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial({ color: '#ffb538' }),
    900,
  );
  attachSight(sparks.material);
  const leafMat = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.89 });
  attachSight(leafMat);
  const leaves = new T.InstancedMesh(new T.OctahedronGeometry(1), leafMat, 3000);
  leaves.frustumCulled = sparks.frustumCulled = false;
  const effects = new T.Group();
  scene.add(rain, snow, effects, leaves, sparks);
  type Source = { o: T.Object3D; kind: string; light: T.Sprite; plume: T.Sprite[] };
  let flames: Source[] = [],
    trees: T.Object3D[] = [],
    roofs = new Set<number>();
  const dummy = new T.Object3D();
  const seed = Array.from({ length: 1800 }, (_, i) => ({
    x: wrap(Math.sin(i * 28) * 231, 30),
    y: wrap(i * 0.61803, 1),
    z: wrap(Math.cos(i * 29) * 487, 30),
  }));
  function bind(objects: T.Group, map: Piece[], chimneys: T.Object3D[], parent: T.Object3D) {
    if (effects.parent !== parent) parent.add(effects, sparks);
    effects.clear();
    flames = [];
    trees = [];
    roofs = new Set([...groundMap(map)].filter(([, k]) => k === 'wood').map(([id]) => id));
    for (const o of objects.children) {
      const kind = o.userData.p.kind;
      if (green.has(kind)) trees.push(o);
      if (o.userData.unlit) continue;
      if (!fireKinds.has(kind) && kind !== 'house') continue;
      const light = new T.Sprite(blaze);
      light.visible = kind !== 'house';
      effects.add(light);
      const plume = ['house', 'fire'].includes(kind)
        ? Array.from({ length: 6 }, () => new T.Sprite(smokeMat))
        : [];
      for (const s of plume) effects.add(s);
      flames.push({ o, kind, light, plume });
    }
    for (const o of chimneys) {
      const plume = Array.from({ length: 6 }, () => new T.Sprite(smokeMat));
      effects.add(...plume);
      const light = new T.Sprite(blaze);
      light.visible = false;
      flames.push({ o, kind: 'chimney', light, plume });
    }
    for (let j = 0; j < Math.min(trees.length * 14, leaves.instanceMatrix.count); j++)
      leaves.setColorAt(j, new T.Color(['#b2ac31', '#54762e', '#e7c84c', '#88a63b'][j % 4]));
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  }
  function update(
    t: number,
    dt: number,
    weather: number,
    outside: boolean,
    night: boolean,
    cam: T.Camera,
    amount = 1,
    atmosphere = true,
    focus?: T.Vector3,
    range = 64,
  ) {
    const mode = outside ? weather : 0;
    clock.value = t;
    gust.value = mode === 4 ? 2.3 : mode === 1 ? 1.5 : 0.65;
    air += dt * gust.value;
    const wind = gust.value;
    const count = Math.floor(seed.length * amount);
    rainGeo.setDrawRange(0, count * 2);
    snowGeo.setDrawRange(0, count);
    rain.visible = mode === 1 && count > 0;
    snow.visible = mode === 2 && count > 0;
    if (rain.visible || snow.visible) {
      for (let j = 0; j < count; j++) {
        const s = seed[j],
          y = wrap(s.y * 10 - t * (rain.visible ? 12 : 1.55), 10),
          x = wrap(s.x + air * 1.25 + (rain.visible ? 0 : 0.45 * Math.sin(t * 1.7 + j)), 30) - 15,
          z = s.z - 15;
        const h = roofs.has(cell({ x: Math.floor(x), z: Math.floor(z) })) ? -30 : y;
        if (rain.visible) {
          const n = j * 6;
          rainArray[n] = x;
          rainArray[n + 1] = h;
          rainArray[n + 2] = z;
          const streak=.095+.185*((j*73)%127)/127;
          rainArray[n + 3] = x - streak*.18;
          rainArray[n + 4] = h + streak;
          rainArray[n + 5] = z;
        } else {
          const n = j * 3;
          snowArray[n] = x;
          snowArray[n + 1] = h;
          snowArray[n + 2] = z;
        }
      }
      (rain.visible ? rainGeo : snowGeo).attributes.position.needsUpdate = true;
    }
    banks.forEach((s, i) => {
      s.visible = mode === 3 && i < banks.length * amount;
      if (s.visible) s.position.set(wrap(seed[i].x + air * 0.7, 42) - 21, seed[i].y * 2, seed[i].z - 15);
    });
    let n = 0;
    for (const [j, o] of trees.entries()) {
      const a = o.position.x * 0.56 + o.position.z * 0.47,
        sw = Math.sin(air * 1.9 + a) + 0.43 * Math.sin(air * 3.2 + a);
      // A rigid pivot at the roots; the separate leaf canopy responds to gusts.
      const crown = o.userData.crown as T.Group | undefined;
      const size = o.scale.y;
      if (crown) {
        crown.rotation.z = 0.017 * wind * sw;
        crown.rotation.x = 0.014 * wind * Math.cos(air * 1.3 + a);
      }
      if (size < 2 || !atmosphere || !outside || !dt) continue;
      for (let k = 0; k < 14 && n < leaves.instanceMatrix.count; k++) {
        const r = seed[(j * 14 + k) % seed.length],
          f = wrap(t * 0.22 + r.y, 1),
          drift = k < 2 ? f : 0;
        dummy.position.copy(o.position);
        dummy.position.x += size * (0.32 * Math.sin(r.x) + 0.022 * wind * sw + drift * wind * 0.39);
        dummy.position.z += size * (0.24 * Math.cos(r.z));
        dummy.position.y += size * (0.48 + r.y * 0.32) * (1 - drift);
        dummy.rotation.set(air * 2 + r.x, r.z, sw + r.y);
        dummy.scale.set(0.019, 0.004, 0.009);
        dummy.updateMatrix();
        leaves.setMatrixAt(n++, dummy.matrix);
      }
    }
    leaves.visible = n > 0;
    leaves.count = n;
    leaves.instanceMatrix.needsUpdate = true;
    const front = new T.Vector3(0, 0, 1).applyQuaternion(cam.quaternion);
    n = 0;
    for (const [i, { o, kind, light, plume }] of flames.entries()) {
      const f = 0.9 + 0.12 * Math.sin(t * 13 + i) + 0.09 * Math.sin(t * 21 + i);
      const near = !focus || !outside || o.position.distanceToSquared(focus) < range * range;
      const lamp = kind === 'lamp',
        fire = kind === 'fire' || kind === 'hearth';
      const scale = kind === 'house' ? 1 : (o.userData.p?.scale ?? 1) * (o.userData.units ?? 1);
      light.position.copy(o.position);
      if (lamp) light.position.x += (o.userData.p.flip ? 1 : -1) * 0.44 * scale;
      light.position.y +=
        (lamp ? 1.63 : kind === 'chandelier' ? 2.08 : kind === 'candles' ? 1.11 : 0.46) * scale;
      light.position.addScaledVector(front, 0.18 * scale);
      light.scale.setScalar((night ? 1.65 : 1.1) * f * scale * (fire ? 1.1 : 0.67));
      if (fire && near)
        for (let k = 0; k < 13 && n < sparks.instanceMatrix.count; k++) {
          const u = wrap(t * (1.15 + 0.045 * k) + k * 0.619, 1);
          dummy.position.copy(o.position).addScaledVector(front, 0.13 * scale);
          dummy.position.y += (0.24 + u * (kind === 'fire' ? 0.96 : 0.44)) * scale;
          dummy.position.x += Math.sin(t * 4 + k * 6.9) * 0.13 * (1 - u) + 0.06 * u * wind;
          dummy.position.z += 0.09 * Math.cos(k * 11 + t);
          dummy.scale.set(0.068, 0.19, 0.068).multiplyScalar((1 - u) * scale * f);
          dummy.rotation.set(0.16, 0, 0.24 * Math.sin(t * 4 + k));
          dummy.updateMatrix();
          sparks.setMatrixAt(n++, dummy.matrix);
        }
      plume.forEach((s, j) => {
        if (!near || !atmosphere) {
          s.visible = false;
          return;
        }
        const age = wrap(t * 0.32 + j / 6, 1);
        s.position.copy(o.position);
        if (kind === 'house') {
          const side = o.userData.p.flip ? -1 : 1;
          s.position.x -= 0.663 * scale * side;
          s.position.z -= 0.438 * scale * side;
        }
        s.position.y +=
          (kind === 'chimney'
            ? 0
            : kind === 'house'
              ? (3.76 + 1.52 * (o.userData.p.upper?.length ?? 0)) * o.scale.y
              : 0.76) *
            scale +
          age * 1.75;
        s.position.x += age * wind * 0.8 + Math.sin(j + t * 2) * 0.1;
        s.visible = atmosphere && cam instanceof T.OrthographicCamera && cam.right - cam.left > 4.5;
        s.scale.setScalar(0.23 + Math.sin(age * Math.PI) * 0.83);
      });
    }
    sparks.count = n;
    sparks.instanceMatrix.needsUpdate = true;
  }
  return { bind, update, dispose(){
    for(const n of [rain,snow,sparks,leaves]){
      n.removeFromParent();n.geometry.dispose();n.material.dispose();
      if(n instanceof T.InstancedMesh)n.dispose();
    }
    for(const bank of banks)bank.removeFromParent();
    effects.removeFromParent();
    mistMat.dispose();blaze.dispose();smokeMat.dispose();
  }};
}
