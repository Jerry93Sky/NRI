import { eyelids } from './player-lids';
import { playerMaterial } from './player-finishes';
import * as T from 'three';
import { anatomy } from './anatomy';
import { traveller } from './actors';
import { tailor } from './player-costume';
import { groom } from './player-hair';
import type { HeroLook } from '../../packages/contracts/src/spatial';
export const tones = ['#23616a', '#324988', '#704987', '#8b3042', '#b5622e', '#516435', '#404445'];
export const hairs = ['#928272', '#e5bc7b', '#73442e', '#be562d', '#292329', '#dce1e8', '#773957'];
export type Look = {
  gender: number;
  race: number;
  outfit: number;
  hair: number;
  skin: number;
  eyes: number;
  cut: number;
  face: number;
  circlet: number;
};
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
function ancestry(head: T.Bone, race: number, skin: T.Color, circlet: number) {
  const accents = new T.Group();
  head.add(accents);
  const gold = new T.MeshStandardMaterial({ color: '#e4b66b', roughness: 0.36, metalness: 0.48 });
  for (const s of [-1, 1]) {
    if (race !== 1) {
      // A folded pinna tapers from the jaw to the tip.
      const surface = new T.BufferGeometry();
      const p: number[] = [],
        ix: number[] = [],
        colors: number[] = [];
      const rings = 28,
        steps = 18;
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        for (let i = 0; i < rings; i++) {
          const a = (i * 2 * Math.PI) / rings;
          const radius = Math.pow(1 - t, 0.87);
          p.push(
            s * (0.083 + 0.15 * t),
            0.013 + 0.113 * t * t + 0.052 * radius * Math.sin(a),
            -0.034 - 0.05 * t + 0.019 * radius * Math.cos(a) - 0.023 * radius * Math.max(0, Math.cos(a)) ** 4,
          );
          colors.push(
            ...skin
              .clone()
              .multiplyScalar(0.53 + 0.47 * Math.sin(a) ** 2)
              .toArray(),
          );
          if (j) {
            const k = j * rings + i,
              n = j * rings + ((i + 1) % rings);
            ix.push(k - rings, n - rings, k, k, n - rings, n);
          }
        }
      }
      surface.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      surface.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      surface.setIndex(ix);
      surface.computeVertexNormals();
      accents.add(
        new T.Mesh(surface, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide })),
      );
      const hoop = new T.Mesh(new T.TorusGeometry(0.023, 0.003, 8, 24), gold);
      hoop.position.set(0.125 * s, -0.023, -0.039);
      accents.add(hoop);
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
export function fitBoots(mesh:T.SkinnedMesh,s:Look){
  mesh.geometry = mesh.geometry.clone();
  // Remove covered feet below the boot cuffs. Retain the ankles and the separate garment.
  const triangles = mesh.geometry.index!.array,
    pos = mesh.geometry.attributes.position;
  const keep: number[] = [],
    bodyCount = anatomy(!!s.gender).body.triangles.length;
  for (let j = 0; j < triangles.length; j += 3) {
    if (
      j < bodyCount &&
      Math.max(pos.getY(triangles[j]), pos.getY(triangles[j + 1]), pos.getY(triangles[j + 2])) < 0.22
    )
      continue;
    keep.push(triangles[j], triangles[j + 1], triangles[j + 2]);
  }
  mesh.geometry.setIndex(keep);
}
export function pigmentHero(s:Look, actor:ReturnType<typeof traveller>,mesh:T.SkinnedMesh,
  original:T.BufferAttribute | T.InterleavedBufferAttribute, dye:string,hair:string){
  const skin = new T.Color(s.race === 2 ? '#bd4750' : s.race === 1 ? '#ab7158' : '#f6d5bd');
  const pigment = new T.Color(s.race === 2 ? '#d77686' : s.race === 1 ? '#bc8b73' : '#fff5ee');
  const shade = new T.Color(['#ffeadb', '#ffffff', '#e9b18f', '#b77f63', '#83523e'][s.skin]);
  skin.multiply(shade).multiplyScalar(0.69);

  pigment.multiply(shade);
  const details = ancestry(actor.head, s.race, skin, s.circlet);
  actor.head.scale.set([0.88, 0.96, 0.81][s.face], [0.7, 0.69, 0.74][s.face], 0.779);
  const iris = new T.Color(['#477961', '#4891ac', '#875b35', '#bc8938', '#865ba7'][s.eyes]);

  const attrs = mesh.geometry.attributes,
    colors = attrs.color;
  const cloth = new T.Color(dye),
    locks = new T.Color(s.hair ? hair : s.race === 0 ? '#ddc6a6' : '#34252d');

  const c=new T.Color();
  for (let i = 0; i < colors.count; i++) {
    c.setRGB(original.getX(i), original.getY(i), original.getZ(i));
    const mask = attrs.complexion.getX(i);
    if (mask === 1) c.multiply(pigment);
    if (mask === 2 && c.r < 0.24 && c.r + c.g + c.b > 0.035)
      c.copy(iris).multiplyScalar(0.5 + 2 * c.g);
    if (mask === -1) c.copy(locks).multiplyScalar(0.15 + Math.min(1, c.r * 5));
    if (
      mask === 0 &&
      ((c.r > c.g * 4 && c.g < c.b * 1.1) ||
        (c.b > c.r * 1.48 && c.g > c.r * 1.3) ||
        (s.outfit && c.g > c.r * 1.28 && c.g > c.b * 1.6))
    ) {
      c.copy(cloth).multiplyScalar(Math.min(1.6, 0.33 + (c.r + c.g + c.b) * 2.5));
    }
    colors.setXYZ(i, c.r, c.g, c.b);
  }
  colors.needsUpdate = true;
  return {skin,iris,locks,details};
}

// Vertex buffers from the template cache are immutable. Each instance owns its colours.
const hairTemplates=new Map<number,ReturnType<typeof groom>>();
export function heroRig(s:HeroLook) {
  const rig=traveller(s.outfit?2:s.gender,undefined,false,{male:!!s.gender,cut:s.cut,costume:tailor});
  const mesh=rig.root.children.find(n=>n instanceof T.SkinnedMesh) as T.SkinnedMesh;
  const original=mesh.geometry.attributes.color;
  fitBoots(mesh,s);
  mesh.userData.unique=true;
  const {details,locks,iris,skin}=pigmentHero(s,rig,mesh,original,tones[s.cloth],hairs[s.hair]);
  // Match the creation portrait, retaining the shared skinned base and its visibility shader.
  const finish=playerMaterial(mesh.material as T.MeshStandardMaterial);
  finish.iris.copy(iris);
  const lids=eyelids(!!s.gender);
  lids.mesh.userData.unique=lids.mesh.userData.ownMaterial=true;
  lids.mesh.material.color.copy(skin);
  rig.head.add(lids.mesh);
  const update=rig.update;
  let lastBlink=0;
  const phase=s.race*.93+s.eyes*.38+s.face*1.14;
  rig.update=(time,dt,distance,dir)=>{
    update(time,dt,distance,dir);
    const alive=1-(rig.root.userData.down??0);
    const t=time+phase;
    const blink=1-alive*Math.min(1,Math.abs((t%4.91)-3.4)/.125);
    if(blink!==lastBlink){lids.blink(blink);lastBlink=blink}
    finish.gaze.set(alive*.0012*Math.sin(t*.83),alive*.0004*Math.sin(t*1.47));
    rig.head.rotation.z=0;
    if(!rig.root.userData.combat && distance<.001){
      rig.head.rotation.y+=alive*.073*Math.sin(t*.92);
      rig.head.rotation.z+=alive*.017*Math.sin(t*1.3);
    }
  };
  mesh.material=finish.mat;
  mesh.userData.ownMaterial=true;
  details.traverse(n=>{if(n instanceof T.Mesh){n.userData.unique=true;n.userData.ownMaterial=true}});
  if(s.cut!==2){
    let template=hairTemplates.get(s.cut);
    if(!template){template=groom(s.cut===1,true);hairTemplates.set(s.cut,template)}
    const hair=template.clone();
    hair.material=template.material.clone();
    hair.material.onBeforeCompile=template.material.onBeforeCompile;
    hair.material.customProgramCacheKey=template.material.customProgramCacheKey;
    hair.material.color.copy(locks);
    hair.userData.ownMaterial=true;
    rig.head.add(hair);
  }
  return rig;
}
