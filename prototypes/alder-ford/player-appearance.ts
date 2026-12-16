import { faceProfile } from './player-faces';
import { readFlexion } from './player-reach';
import { lineage, fitBuild } from './player-lineage';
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
import { groom, hasHair, swayHair, hairMaterial } from './player-hair';
import type { HeroLook } from '../../packages/contracts/src/spatial';
export const tones = ['#23616a', '#324988', '#704987', '#8b3042', '#b5622e', '#516435', '#404445'];
export const hairs = ['#928272', '#e5bc7b', '#73442e', '#be562d', '#292329', '#dce1e8', '#773957'];
export type Look = HeroLook;
export const trims = ['#ffffff', '#bcf1ff', '#eb9870', '#88e1bc', '#b4a1ea'];
const restScale = new WeakMap<T.Group, T.Vector3>();
function silhouette(actor: ReturnType<typeof traveller>, s: Look) {
  const scale = restScale.get(actor.root) ?? actor.root.scale.clone();
  restScale.set(actor.root, scale);
  const proportions = lineage[s.race];
  const height = proportions.height * (1 + ((s.stature ?? 5) - 5) * 0.014);
  const width =
    (styles[(s.style ?? 0) - 1]?.width ?? 1) * proportions.width * (1 + ((s.build ?? 5) - 5) * 0.028);
  actor.head.position.y =
    actor.head.userData.bindHeight + (s.gender ? 0.014 : 0.002) + (s.race === 3 ? 0.029 : 0);
  actor.root.scale.set(
    scale.x * width,
    scale.y * height,
    scale.z * proportions.depth * (0.5 + (0.5 * width) / proportions.width),
  );
  fitHead(actor.head, actor.root, !!s.gender, proportions.head * (1 + ((s.stature ?? 5) - 5) * 0.006));
  const face = faceProfile(s.race, s.face, !!s.gender);
  actor.head.scale.y *= face.height;
  actor.head.scale.x *= face.width * [0.978, 1, 0.989, 1.091, 0.955, 1.1][s.race];
  actor.head.scale.z *= [1, 1, 1.035, 1.04, 1.018, 1.08][s.race];
}
export const robeCut = (n: number) => n === 1 || n === 4;

const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
function ancestry(head: T.Bone, race: number, male: boolean, circlet: number, geometry: T.BufferGeometry) {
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
      // Register each tusk against the sculpted lower lip. Embed its root
      // behind the lip and curve it forward before it turns upwards.
      const surface = geometry.attributes.position;
      let distance = Infinity,
        touch = new T.Vector3();
      const p = new T.Vector3();
      for (let j = 0; j < anatomy(male).body.visible.length; j++) {
        p.fromBufferAttribute(surface, j);
        const x = p.x / 0.88,
          y = (p.y - 1.438) / 0.7,
          z = (p.z - 0.009) / 0.779;
        if (z < 0.085) continue;
        // A vertex inside the mouth can be closer in XY than the outer lip.
        // Prefer the frontmost surface within a narrow band at the lip line.
        const d = (x - 0.029 * s) ** 2 + (y + (male ? 0.067 : 0.056)) ** 2 - 0.003 * z;
        if (d < distance) {
          distance = d;
          touch.set(0.029 * s, male ? -0.067 : -0.056, z);
        }
      }
      const guide = new T.CatmullRomCurve3([
        v(-0.002 * s, -0.006, -0.013),
        v(0, -0.002, 0.002),
        v(0.002 * s, 0.005, 0.009),
        v(0.004 * s, 0.012, 0.011),
        v(0.007 * s, 0.02, 0.009),
      ]);
      const tusk = new T.TubeGeometry(guide, 20, 0.006, 12, false);
      const points = tusk.attributes.position;
      const tones: number[] = [];
      for (let j = 0; j < points.count; j++) {
        const f = Math.floor(j / 13) / 20;
        p.fromBufferAttribute(points, j).lerp(guide.getPointAt(f), Math.pow(f, 1.56));
        points.setXYZ(j, p.x, p.y, p.z);
        const c = new T.Color('#795847').lerp(new T.Color('#ebd6a5'), T.MathUtils.smoothstep(f, 0.15, 0.9));
        tones.push(c.r, c.g, c.b);
      }
      tusk.setAttribute('color', new T.Float32BufferAttribute(tones, 3));
      tusk.computeVertexNormals();
      const fang = new T.Mesh(tusk, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.48 }));
      fang.position.copy(touch);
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
  const pigment = new T.Color(['#f5edec', '#d0ae9c', '#cb727f', '#d7bdad', '#939ada', '#9dc8a1'][s.race]);
  const shade = new T.Color(['#ffeadb', '#ffffff', '#e9b18f', '#b77f63', '#83523e'][s.skin]);
  skin.multiply(shade).multiplyScalar(0.64);

  pigment.multiply(shade);
  const family = faceProfile(s.race, s.face, !!s.gender).sheet;
  if (family === 2 && s.race === 1) {
    const tan = new T.Color('#d7baad');
    pigment.multiply(tan);
    skin.multiply(tan);
  } else if (family === 1 && s.race === 0) {
    const sun = new T.Color('#fce9e0');
    pigment.multiply(sun);
    skin.multiply(sun);
  }
  // Preserve cool fill in deeper complexions, particularly in the shadow of the hood.
  pigment.g = Math.max(pigment.g, pigment.r * (s.race === 2 ? 0.205 : 0.45));
  pigment.b = Math.max(pigment.b, pigment.r * (s.race === 2 ? 0.26 : 0.315));
  shapeFace(mesh.geometry, s);
  const details = ancestry(actor.head, s.race, !!s.gender, s.circlet, mesh.geometry);
  fitBuild(mesh, s.race, anatomy(!!s.gender).body.visible.length, !!s.gender);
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
  // A reserved stance for armour, a higher hand near the pack strap for travel.
  rig.root.userData.rest=s.outfit===2?'armour':s.outfit===3?'trail':'relaxed';
  const mesh = rig.root.children.find((n) => n instanceof T.SkinnedMesh) as T.SkinnedMesh;
  const original = mesh.geometry.attributes.color;
  fitFigure(mesh, s);
  mesh.userData.unique = true;
  const { details, locks, iris, skin } = pigmentHero(s, rig, mesh, original, tones[s.cloth], hairs[s.hair]);
  // Match the creation portrait, retaining the shared skinned base and its visibility shader.
  const finish = playerMaterial(mesh.material as T.MeshStandardMaterial, s.race, s.face, !!s.gender, s.cut);
  finish.hairRoot.copy(locks);
  finish.pigment.set(tones[s.cloth]);
  const regalia = s.outfit === 6 ? undefined : insignia(s.style ?? 0);
  if (regalia) {
    rig.chest.add(regalia);
    regalia.position.set(0, -0.406, 0);
  }
  finish.iris.copy(iris);
  finish.trim.set(trims[s.trim ?? 0]);
  const lids = eyelids(!!s.gender, s.race, s.face);
  lids.mesh.userData.unique = lids.mesh.userData.ownMaterial = true;
  lids.mesh.material.color.copy(skin);
  rig.head.add(lids.mesh);
  const update = rig.update;
  let movingHair: T.MeshStandardMaterial | undefined;
  let lastBlink = 0, effort=0, attention=0, eyeLead=0;
  const phase = s.race * 0.93 + s.eyes * 0.38 + s.face * 1.14;
  rig.update = (time, dt, distance, dir) => {
    update(time, dt, distance, dir);
    // Blend in light reflected off the porch while crossing the street.
    // The independent appearance preview has no street exposure.
    const {x,z}=rig.root.position;
    const edge=Math.min(x+6.3,6.3-x,z-.25,4.55-z);
    const strength=rig.root.userData.strideScale?T.MathUtils.smoothstep(edge,0,.62):0;
    finish.streetKey.set(-.8+.61*Math.sin(1.72*x),.78,-.91,strength);
    readFlexion(rig.limbs, finish.flexion, finish.hipBend);
    if (movingHair) swayHair(movingHair, time, dt, distance > 0.001);
    const alive = 1 - (rig.root.userData.down ?? 0);
    const t = time + phase;
    // A fixation starts before the turn of the head. Let the eyes recenter
    // while the head catches up, instead of holding a permanent side stare.
    const street=!!rig.root.userData.strideScale&&!rig.root.userData.combat&&!rig.root.userData.seat;
    const goal=street?rig.root.userData.glance??0:0;
    attention=T.MathUtils.damp(attention,goal,4.2,dt);
    eyeLead=T.MathUtils.damp(eyeLead,street?rig.root.userData.lookAhead??0:0,26,dt);
    effort=T.MathUtils.damp(effort,street&&distance>.001?1:0,street&&distance>.001?4:1.55,dt);
    const looking=T.MathUtils.clamp((goal-attention)*1.45+eyeLead*.7,-1,1);
    const blink=expression(finish.gaze,t,-looking,alive);
    const breath=.5+.5*Math.sin(t*3.1+effort*1.6);
    const focus=street?alive:0;
    finish.expression.set(focus*(.18+.58*effort)*breath,
      focus*(.41*attention+.34*looking+.14*Math.sin(t*1.4)),
      focus*(.72*blink+.28*effort),focus*attention);
    finish.gaze.y-=focus*(.00035+.00047*effort);
    if (blink !== lastBlink) {
      lids.blink(blink);
      lastBlink = blink;
    }
    rig.head.rotation.x += 0.285 * alive;
    rig.head.rotation.z=focus*(eyeLead*.076-.032*attention);
    rig.head.rotation.x-=focus*(.036+.023*attention+.044*effort);
    rig.head.rotation.y+=focus*(.115*looking-.076*Math.sin(time*.85+(robeCut(s.outfit)?2:s.gender)));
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
  if (hasHair(s.cut)) {
    let template = hairTemplates.get(s.cut);
    if (!template) {
      template = groom(s.cut, true);
      hairTemplates.set(s.cut, template);
    }
    const hair = template.clone();
    hair.material = hairMaterial();
    movingHair = hair.material;
    hair.material.color.copy(locks);
    hair.userData.ownMaterial = true;
    hair.castShadow = true;
    rig.head.add(hair);
  }
  return rig;
}
