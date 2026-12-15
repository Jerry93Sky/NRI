import { bindAnatomy } from './player-skeleton';
import { bindHands } from './player-hands';
import { insignia, styles } from './player-class';
import { fitHead, shapeFace } from './player-sculpt';
import { eyelids, expression } from './player-lids';
import { playerMaterial } from './player-finishes';
import * as T from 'three';
import { anatomy } from './anatomy';
import { traveller } from './actors';
import { tailor } from './player-costume';
import { groom } from './player-hair';
import type { HeroLook } from '../../packages/contracts/src/spatial';
export const tones = ['#23616a', '#324988', '#704987', '#8b3042', '#b5622e', '#516435', '#404445'];
export const hairs = ['#928272', '#e5bc7b', '#73442e', '#be562d', '#292329', '#dce1e8', '#773957'];
export type Look = HeroLook;
export const trims = ['#ffffff', '#bcf1ff', '#eb9870', '#88e1bc', '#b4a1ea'];
const restScale = new WeakMap<T.Group, T.Vector3>();
function silhouette(actor: ReturnType<typeof traveller>, s: Look) {
  const scale = restScale.get(actor.root) ?? actor.root.scale.clone();
  restScale.set(actor.root, scale);
  const height = [1, 1, 1, 0.79, 0.98, 1.055][s.race] * (1 + ((s.stature ?? 5) - 5) * 0.014);
  const width =
    (styles[(s.style ?? 0) - 1]?.width ?? 1) *
    [1, 1, 1, 1.13, 0.97, 1.12][s.race] *
    (1 + ((s.build ?? 5) - 5) * 0.028);
  actor.head.position.y =
    actor.head.userData.bindHeight + (s.gender ? 0.014 : 0.002) + (s.race === 3 ? 0.029 : 0);
  actor.root.scale.set(scale.x * width, scale.y * height, scale.z * (0.5 + 0.5 * width));
  fitHead(
    actor.head,
    actor.root,
    !!s.gender,
    [0.957, 0.947, 0.957, 0.997, 0.956, 1.02][s.race] * (1 + ((s.stature ?? 5) - 5) * 0.006),
  );
}
export const robeCut = (n: number) => n === 1 || n === 4;

const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
function ancestry(head: T.Bone, race: number, male: boolean, circlet: number) {
  const accents = new T.Group();
  head.add(accents);
  const gold = new T.MeshStandardMaterial({ color: '#e4b66b', roughness: 0.36, metalness: 0.48 });
  for (const s of [-1, 1]) {
    if ([0, 2, 4].includes(race)) {
      const hoop = new T.Mesh(new T.TorusGeometry(0.017, 0.002, 8, 24), gold);
      hoop.position.set((male ? 0.115 : 0.11) * s, -0.032, male ? -0.006 : 0.01);
      hoop.rotation.y = s * 0.52;
      accents.add(hoop);
    }
    if (race === 5) {
      const ivory = new T.MeshStandardMaterial({ color: '#e4cd9d', roughness: 0.43 });
      const tusk = new T.ConeGeometry(0.0068, 0.025, 16);
      const points = tusk.attributes.position;
      for (let j = 0; j < points.count; j++) {
        const tip = (points.getY(j) + 0.0125) / 0.025;
        points.setZ(j, points.getZ(j) + 0.011 * tip - 0.005 * tip * tip);
      }
      tusk.computeVertexNormals();
      const fang = new T.Mesh(tusk, ivory);
      fang.position.set(0.03 * s, male ? -0.062 : -0.049, male ? 0.13 : 0.128);
      fang.rotation.z = -s * 0.18;
      accents.add(fang);
    }
    if (race === 2) {
      const curve = new T.CatmullRomCurve3([
        v(s * 0.084, 0.144, 0.048),
        v(s * 0.16, 0.205, 0.03),
        v(s * 0.202, 0.264, -0.06),
        v(s * 0.179, 0.304, -0.14),
        v(s * 0.134, 0.345, -0.172),
      ]);
      const horn = new T.TubeGeometry(curve, 64, 0.055, 20);
      const points = horn.getAttribute('position');
      for (let j = 0; j <= 64; j++) {
        const center = curve.getPointAt(j / 64),
          scale = (1 - j / 64) ** 0.74 * (1 + 0.07 * Math.sin(j * 1.65));
        for (let i = 0; i <= 20; i++) {
          const k = j * 21 + i;
          const point = new T.Vector3().fromBufferAttribute(points, k).lerp(center, 1 - scale);
          points.setXYZ(k, point.x, point.y, point.z);
        }
      }
      horn.computeVertexNormals();
      accents.add(new T.Mesh(horn, new T.MeshStandardMaterial({ color: '#482934', roughness: 0.48 })));
      const band = new T.Mesh(new T.TorusGeometry(0.04, 0.004, 8, 32), gold);
      band.position.copy(curve.getPointAt(0.35));
      band.quaternion.setFromUnitVectors(v(0, 0, 1), curve.getTangentAt(0.35));
      accents.add(band);
    }
  }
  if (circlet) {
    const jewel = new T.MeshStandardMaterial({ color: '#3ba99e', metalness: 0.28, roughness: 0.13 });
    const chain = (points: T.Vector3[], r: number) =>
      accents.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), 32, r, 8), gold));
    for (const sign of [-1, 1]) {
      chain(
        [
          v(0, 0.098, 0.143),
          v(0.05 * sign, 0.126, 0.132),
          v(0.1 * sign, 0.14, 0.106),
          v(0.155 * sign, 0.117, 0.045),
          v(0.155 * sign, 0.093, -0.055),
        ],
        0.004,
      );
      chain([v(0, 0.12, 0.143), v(0.055 * sign, 0.113, 0.135), v(0.096 * sign, 0.137, 0.106)], 0.0018);
      for (let j = 1; j < 5; j++) {
        const bead = new T.Mesh(new T.SphereGeometry(0.003, 10, 6), gold);
        bead.position.set(sign * 0.016 * j, 0.108 + j * 0.002, 0.145 - j * 0.002);
        accents.add(bead);
      }
    }
    const stone = new T.Mesh(new T.OctahedronGeometry(0.012), jewel);
    stone.scale.y = 1.5;
    stone.position.set(0, 0.104, 0.148);
    accents.add(stone);
  }
  return accents;
}
export function fitFigure(mesh: T.SkinnedMesh, s: Look) {
  mesh.geometry = mesh.geometry.clone();
  // Retain the registered hands and facial landmarks. The continuous clothing
  // mesh now supplies the entire torso and legs, including the bending joints.
  const source = anatomy(!!s.gender).body;
  const triangles = mesh.geometry.index!.array;
  const keep: number[] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i],
      b = triangles[i + 1],
      c = triangles[i + 2];
    if (i < source.triangles.length) {
      if (!source.visible[a] && !source.visible[b] && !source.visible[c]) continue;
    }
    keep.push(a, b, c);
  }
  mesh.geometry.setIndex(keep);
  const { position, skinWeight, skinIndex } = mesh.geometry.attributes;
  const joint = (slot: number) =>
    skinIndex.getX(source.visible.findIndex((_, i) => source.slots[i * 4] === slot));
  const skull = joint(2),
    spine = joint(1);
  for (let i = 0; i < source.visible.length; i++) {
    const y = position.getY(i);
    if (y > 1.27 && y < 1.385) {
      const blend = Math.max(
        T.MathUtils.smoothstep(y, 1.304, 1.382),
        T.MathUtils.smoothstep(position.getZ(i), 0.045, 0.067),
      );
      skinIndex.setXYZW(i, skull, spine, 0, 0);
      skinWeight.setXYZW(i, blend, 1 - blend, 0, 0);
    }
  }
  bindHands(mesh, !!s.gender);
  bindAnatomy(mesh, !!s.gender);
}
export function pigmentHero(
  s: Look,
  actor: ReturnType<typeof traveller>,
  mesh: T.SkinnedMesh,
  original: T.BufferAttribute | T.InterleavedBufferAttribute,
  dye: string,
  hair: string,
) {
  silhouette(actor, s);
  const skin = new T.Color(['#f6d5bd', '#c59078', '#bd4750', '#d2996f', '#736291', '#7c9a63'][s.race]);
  const pigment = new T.Color(['#fff5ee', '#dfb59d', '#d77686', '#edc7a6', '#9a9cdb', '#a5d19e'][s.race]);
  const shade = new T.Color(['#ffeadb', '#ffffff', '#e9b18f', '#b77f63', '#83523e'][s.skin]);
  skin.multiply(shade).multiplyScalar(0.64);

  pigment.multiply(shade);
  // Preserve cool fill in deeper complexions, particularly in the shadow of the hood.
  pigment.g = Math.max(pigment.g, pigment.r * (s.race === 2 ? 0.205 : 0.45));
  pigment.b = Math.max(pigment.b, pigment.r * (s.race === 2 ? 0.26 : 0.315));
  const details = ancestry(actor.head, s.race, !!s.gender, s.circlet);
  shapeFace(mesh.geometry, s);
  const iris = new T.Color(['#477961', '#4891ac', '#875b35', '#bc8938', '#865ba7'][s.eyes]);

  const attrs = mesh.geometry.attributes,
    colors = attrs.color;
  const trim = new T.Color(trims[s.trim ?? 0]);
  const cloth = new T.Color(dye),
    locks = new T.Color(
      s.hair ? hair : ['#ddc6a6', '#34252d', '#34252d', '#7d4227', '#ede7ff', '#252520'][s.race],
    );

  const c = new T.Color();
  for (let i = 0; i < colors.count; i++) {
    c.setRGB(original.getX(i), original.getY(i), original.getZ(i));
    const mask = attrs.complexion.getX(i);
    if (mask === 1) {
      c.multiply(pigment);
      if (attrs.position.getY(i) < 1) c.multiplyScalar(0.82);
    }
    if (mask === 2 && c.r < 0.24 && c.r + c.g + c.b > 0.035) c.copy(iris).multiplyScalar(0.5 + 2 * c.g);
    if (mask === -1) c.copy(locks).multiplyScalar(0.15 + Math.min(1, c.r * 5));
    if (
      mask === 0 &&
      ((c.r > c.g * 4 && c.g < c.b * 1.1) ||
        (c.b > c.r * 1.48 && c.g > c.r * 1.3) ||
        (s.outfit && c.g > c.r * 1.28 && c.g > c.b * 1.6))
    ) {
      c.copy(cloth).multiplyScalar(Math.min(1.6, 0.33 + (c.r + c.g + c.b) * 2.5));
    }
    if (mask === 0 && c.r > c.g * 1.35 && c.g > c.b * 1.7 && c.r > 0.28) c.multiply(trim);
    colors.setXYZ(i, c.r, c.g, c.b);
  }
  colors.needsUpdate = true;
  return { skin, iris, locks, details };
}

// Vertex buffers from the template cache are immutable. Each instance owns its colours.
const hairTemplates = new Map<number, ReturnType<typeof groom>>();
export function heroRig(s: HeroLook) {
  const rig = traveller(robeCut(s.outfit) ? 2 : s.gender, undefined, false, {
    male: !!s.gender,
    cut: s.cut,
    outfit: s.outfit,
    costume: tailor,
  });
  const mesh = rig.root.children.find((n) => n instanceof T.SkinnedMesh) as T.SkinnedMesh;
  const original = mesh.geometry.attributes.color;
  fitFigure(mesh, s);
  mesh.userData.unique = true;
  const { details, locks, iris, skin } = pigmentHero(s, rig, mesh, original, tones[s.cloth], hairs[s.hair]);
  // Match the creation portrait, retaining the shared skinned base and its visibility shader.
  const finish = playerMaterial(mesh.material as T.MeshStandardMaterial);
  finish.pigment.set(tones[s.cloth]);
  const regalia = s.outfit === 6 ? undefined : insignia(s.style ?? 0);
  if (regalia) {
    rig.chest.add(regalia);
    regalia.position.set(0, -0.406, 0);
  }
  finish.iris.copy(iris);
  finish.trim.set(trims[s.trim ?? 0]);
  const lids = eyelids(!!s.gender);
  lids.mesh.userData.unique = lids.mesh.userData.ownMaterial = true;
  lids.mesh.material.color.copy(skin);
  rig.head.add(lids.mesh);
  const update = rig.update;
  let lastBlink = 0;
  const phase = s.race * 0.93 + s.eyes * 0.38 + s.face * 1.14;
  rig.update = (time, dt, distance, dir) => {
    update(time, dt, distance, dir);
    const alive = 1 - (rig.root.userData.down ?? 0);
    const t = time + phase;
    const blink = expression(finish.gaze, t, 0, alive);
    if (blink !== lastBlink) {
      lids.blink(blink);
      lastBlink = blink;
    }
    rig.head.rotation.x += 0.285 * alive;
    rig.head.rotation.z = 0;
    if (!rig.root.userData.combat && distance < 0.001) {
      rig.head.rotation.y += alive * 0.073 * Math.sin(t * 0.92);
      rig.head.rotation.z += alive * 0.017 * Math.sin(t * 1.3);
    }
  };
  mesh.material = finish.mat;
  mesh.userData.ownMaterial = true;
  details.traverse((n) => {
    if (n instanceof T.Mesh) {
      n.userData.unique = true;
      n.userData.ownMaterial = true;
    }
  });
  if (s.cut < 2 || s.cut === 4) {
    let template = hairTemplates.get(s.cut);
    if (!template) {
      template = groom(s.cut !== 0, true, s.cut === 4);
      hairTemplates.set(s.cut, template);
    }
    const hair = template.clone();
    hair.material = template.material.clone();
    hair.material.onBeforeCompile = template.material.onBeforeCompile;
    hair.material.customProgramCacheKey = template.material.customProgramCacheKey;
    hair.material.color.copy(locks);
    hair.userData.ownMaterial = true;
    hair.castShadow = true;
    rig.head.add(hair);
  }
  return rig;
}
