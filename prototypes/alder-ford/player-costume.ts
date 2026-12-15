import { skeleton } from './player-skeleton';
import { articulate } from './player-hands';
import * as T from 'three';
import { Kit } from './art';

// Measurements on the 1774 × 887 studio sheets. Rows run from crown to sole.
// Width is a half-width. Front/back are the two boundaries of the left-facing profile.
type Section = [row: number, width: number, front: number, back: number, axis?: number];
type Limb = { arm: T.Bone; fore: T.Bone; thigh: T.Bone; shin: T.Bone; foot: T.Bone; side: number };
const maleTorso: Section[] = [
  [129, 30, 678, 744],
  [134, 42, 676, 749],
  [144, 64, 672, 758],
  [154, 86, 668, 765],
  [168, 93, 664, 768],
  [189, 90, 652, 771],
  [210, 88, 643, 771],
  [229, 87, 640, 768],
  [245, 83, 640, 762],
  [266, 77, 640, 755],
  [286, 71, 641, 750],
  [308, 67, 643, 743],
  [320, 68, 642, 740],
  [330, 71, 641, 739],
  [342, 72, 644, 740],
  [360, 70, 645, 742],
  [370, 68, 645, 743],
];
const femaleTorso: Section[] = [
  [132, 23, 682, 737],
  [136, 34, 679, 743],
  [146, 58, 674, 750],
  [161, 81, 669, 754],
  [184, 80, 664, 753],
  [204, 73, 647, 753],
  [225, 70, 632, 750],
  [243, 66, 633, 744],
  [261, 61, 640, 740],
  [282, 55, 641, 735],
  [303, 52, 642, 732],
  [319, 55, 642, 729],
  [330, 60, 639, 729],
  [342, 59, 641, 729],
  [360, 61, 641, 735],
];
const maleLeg: Section[] = [
  [390, 36, 658, 741, 39],
  [415, 43, 645, 752, 42],
  [439, 45, 646, 747, 44],
  [461, 45, 645, 742, 46],
  [485, 44, 644, 740, 51],
  [505, 41, 646, 740, 53],
  [530, 38, 649, 738, 56],
  [553, 34, 656, 736, 57],
  [576, 30, 660, 735, 58],
  [592, 30, 663, 736, 60],
  [605, 29, 667, 737, 62],
  [623, 27, 674, 743, 64],
  [646, 28, 683, 749, 66],
  [672, 31, 686, 754, 68],
  [697, 29, 688, 750, 69],
  [722, 24, 689, 743, 70],
  [752, 20, 691, 738, 71],
  [775, 19, 689, 736, 71],
  [797, 21, 685, 738, 72],
  [811, 20, 684, 736, 72],
];
const femaleLeg: Section[] = [
  [380, 33, 653, 738, 37],
  [406, 41, 642, 751, 41],
  [431, 44, 641, 750, 43],
  [460, 43, 641, 738, 46],
  [484, 42, 642, 736, 48],
  [508, 38, 645, 738, 50],
  [528, 34, 650, 736, 52],
  [553, 30, 659, 733, 52],
  [579, 27, 665, 731, 53],
  [596, 26, 668, 735, 55],
  [613, 25, 675, 741, 57],
  [634, 26, 682, 747, 59],
  [656, 29, 685, 753, 60],
  [680, 29, 686, 754, 61],
  [703, 26, 688, 750, 62],
  [727, 22, 692, 746, 63],
  [756, 18, 692, 738, 64],
  [783, 18, 688, 735, 64],
  [801, 20, 683, 734, 65],
  [812, 19, 681, 735, 65],
];

type Joint = { bone: T.Bone; amount: (row: number, x: number) => number };
type Panel = {
  origin: T.Bone;
  rings: Section[];
  slot: number;
  color: string;
  side?: number;
  curve?: (s: number, c: number, y: number) => number;
  map?: (y: number, r: number, s: number) => number;
  folds?: number;
  shift?: (s: number, c: number, y: number) => number;
  joints?: Joint[];
};
const bell = (n: number) => Math.exp(-n * n);
const smooth = T.MathUtils.smoothstep;
const dye = '#69222a',
  leather = '#523326',
  gold = '#d8a963';

export function tailor(
  parts: Map<T.Bone, Kit>,
  body: T.Bone,
  limbs: Limb[],
  male: boolean,
  robe: boolean,
  outfit = 0,
  hooded = false,
) {
  const sx = male ? 0.00262 : 0.00283,
    sz = male ? 0.00256 : 0.00249;
  const yAt = (row: number) => 0.79 + (437 - row) * 0.00183;
  const baseX = male ? 313 : 303,
    baseBack = 1110;
  const plain = outfit === 6,
    steel = outfit === 2,
    scale = outfit === 5;
  const torso = male ? maleTorso : femaleTorso;
  const waist = male ? 357 : 348;
  const kits = new Map<T.Bone, Kit>();
  function kit(b: T.Bone) {
    if (!kits.has(b)) {
      const k = new Kit();
      kits.set(b, k);
      parts.set(b, k);
    }
    return kits.get(b)!;
  }
  // Keep the head, cloak and jewellery in place while locating L5 above
  // the hip sockets. The sleeve flexion centre is row 311 of the sheets.
  body.position.y = 0.105;
  for (const node of body.children) node.position.y -= body.position.y;
  for (const l of limbs) {
    l.arm.position.y = 0.45 - body.position.y;
    l.fore.position.y = yAt(311) - 1.24;
    for (const joint of [l.arm, l.fore, l.thigh, l.shin, l.foot]) kit(joint);
  }
  // Profiles are fitted in neutral bind space. Local joint origins are removed
  // only once, before the rig packs all parts into its shared skinned mesh.
  body.parent!.updateWorldMatrix(true, true);
  function panel(p: Panel) {
    const pos: number[] = [],
      uv: number[] = [],
      idx: number[] = [],
      weights: number[] = [];
    const { rings, side = 1 } = p;
    const origin = p.origin.getWorldPosition(new T.Vector3());
    const half = p.origin === body ? 28 : 18;
    const steps = rings.length > 2 ? 3 : 1;
    const rows = (rings.length - 1) * steps;
    const stride = 2 * (half + 1);
    for (let j = 0; j <= rows; j++) {
      const k = Math.min(rings.length - 2, Math.floor(j / steps)),
        u = j / steps - k;
      const at = (d: number) => {
        const value = (i: number) => rings[Math.min(rings.length - 1, Math.max(0, i))][d] ?? 0;
        const a = value(k),
          b = value(k + 1);
        return (
          a +
          (b - a) * u * u * (3 - 2 * u) +
          0.5 * u * (1 - u) * ((1 - u) * (b - value(k - 1)) - u * (value(k + 2) - a))
        );
      };
      const y = T.MathUtils.lerp(rings[k][0], rings[k + 1][0], u);
      const radius = at(1),
        depth = (at(3) - at(2)) * 0.5,
        mid = 706 - (at(3) + at(2)) * 0.5;
      for (let h = 0; h < 2; h++)
        for (let i = 0; i <= half; i++) {
          const angle = Math.PI * (h + i / half - 0.5);
          const s = Math.sin(angle),
            c = Math.cos(angle);
          const pleat =
            (p.folds ?? 0) *
            (0.62 * Math.sin(y * 0.18 + 4 * s + Math.sin(y * 0.11 + 3 * c)) +
              0.38 * Math.cos(y * 0.28 - 5 * s + 2 * c));
          const r = 1 + pleat + (p.curve?.(s, c, y) ?? 0);
          const x = (side * at(4) + s * radius * r) * sx;
          const z = (mid + c * depth * r) * sz;
          pos.push(x - origin.x, yAt(y) + (p.shift?.(s, c, y) ?? 0) - origin.y, z - origin.z);
          const st = p.map?.(y, radius, s) ?? s * radius * 0.92;
          if (p.slot === 20 || p.slot === 21) {
            const offset = h ? baseBack - st : baseX + st;
            uv.push(p.slot + offset / 1774, 1 - y / 887);
          } else
            uv.push(
              p.slot + 0.5 + 0.48 * s,
              1 - (y - rings[0][0]) / (rings[rings.length - 1][0] - rings[0][0]),
            );
          for (let b = 0; b < 2; b++) weights.push(p.joints?.[b]?.amount(y, x) ?? 0);
          const a = pos.length / 3 - 1;
          if (j && i) idx.push(a - stride - 1, a - 1, a, a - stride - 1, a, a - stride);
        }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    if (p.joints) {
      g.userData.seam = p.joints[0].bone;
      g.userData.other = p.joints[1]?.bone;
      g.setAttribute('bend', new T.Float32BufferAttribute(weights, 2));
    }
    // Cap the profile; split the UV at the two side seams but share shading normals.
    for (const [a, sign] of [
      [0, 1],
      [rows * stride, -1],
    ]) {
      const loop = Array.from({ length: half * 2 }, (_, q) => a + q + Number(q >= half));
      for (let i = 1; i < loop.length - 1; i++)
        idx.push(a, loop[i + Number(sign < 0)], loop[i + Number(sign > 0)]);
    }
    g.setIndex(idx);
    g.computeVertexNormals();
    const normals = g.attributes.normal,
      v = new T.Vector3(),
      w = new T.Vector3();
    for (let j = 0; j <= rows; j++)
      for (const [l, r] of [
        [0, stride - 1],
        [half, half + 1],
      ]) {
        const a = j * stride + l,
          b = j * stride + r;
        v.fromBufferAttribute(normals, a).add(w.fromBufferAttribute(normals, b)).normalize();
        for (const n of [a, b]) normals.setXYZ(n, v.x, v.y, v.z);
      }
    kit(p.origin).add(0, 0, 0, 1, 1, 1, p.color, g);
  }

  const neckline = (s: number, c: number, row: number) =>
    -0.00183 *
    (1 - smooth(row, 113, 204)) *
    ((male ? 2 : 3) + 12 * Math.max(0, c) + 18 * Math.max(0, 1 - Math.abs(s) * 5) * Math.max(0, c));
  const torsoSlot = steel ? 11 : scale ? 14 : plain || robe ? 20 : 10;
  const shell = steel ? 1.09 : scale ? 1.055 : 1;
  panel({
    origin: body,
    rings: torso,
    shift: neckline,
    slot: torsoSlot,
    color: dye,
    folds: steel ? 0 : 0.012,
    curve: (s, c, y) =>
      shell -
      1 +
      (0.05 * bell((s - 0.46) / 0.32) + 0.05 * bell((s + 0.46) / 0.32) - 0.04 * bell(s / 0.19)) *
        bell((y - 222) / 29) *
        Math.max(0, c) -
      0.07 * bell(s / 0.18) * Math.max(0, -c),
    map: (_, r, s) => s * r * 0.92,
  });

  if(steel||scale){
    // Separate cloth collar and overlapping mantle. The shoulder stays
    // covered as the upper arm swings independently of the chest.
    panel({
      origin:body,slot:13,color:dye,
      rings:[[127,43,660,758],[136,56,650,766],[157,89,637,773],[178,104,632,775]],
      folds:.027,
      shift:(s,c,y)=>-.00183*(Math.max(0,c)**2*27+9*s+4*Math.sin(s*9+y*.05)),
    });
    panel({
      origin:body,slot:18,color:leather,
      rings:[[172,104,631,776],[178,105,630,777],[181,104,631,776]],
      shift:(s,c,y)=>-.00183*(Math.max(0,c)**2*27+9*s+4*Math.sin(s*9+y*.05)),
    });
  }
  if (hooded) {
    for (let j = 0; j < 3; j++) {
      const d = j * 13;
      panel({
        origin: body,
        slot: 13,
        color: dye,
        rings: [
          [115 + d, 40 + 10 * j, 664 - 5 * j, 764 + 4 * j],
          [131 + d, 72 + 8 * j, 649 - 5 * j, 781 + 3 * j],
          [149 + d, 89 + 9 * j, 640 - 5 * j, 785 + 3 * j],
          [163 + d, 87 + 8 * j, 640 - 5 * j, 781 + 3 * j],
        ],
        shift: (s, c, y) => -0.00183 * (Math.max(0, c) ** 2 * 49 + 8 * s + 3 * Math.sin(s * 9 + y * 0.05)),
        folds: 0.024,
      });
    }
  }
  const beltW = male ? 74 : 64;
  // A pair of mirrored panels share the centre seam down to the fork.
  // Below the fork each half closes around a leg. No rigid hip cover or
  // intersecting thigh caps. Seam vertices carry identical pelvic weights.
  function trousers(limb: Limb) {
    const { thigh, shin, side } = limb;
    const samples = 30,
      rows = male ? maleLeg : femaleLeg;
    const sections: Section[] = [
      [waist - 6, beltW - 3, 645, 738, 0],
      [waist + 12, beltW, 643, 744, 0],
      [378, male ? 77 : 74, 642, 750, 0],
      [390, male ? 80 : 79, 642, male ? 753 : 756, 0],
      [402, 83, 641, male ? 755 : 761, 0],
      [414, 85, 641, male ? 756 : 763, 0],
      [426, 87, 642, male ? 754 : 762, 0],
      [438, 89, 643, male ? 750 : 758, 0],
      [448, 90, 644, male ? 746 : 753, 0],
      [454, 90, 645, male ? 745 : 750, 0],
      [462, 45, 644, male ? 743 : 746, 46],
      [473, 44, 643, male ? 741 : 741, 48],
      ...rows.filter(([row]) => row > 475),
    ];
    const xyz: number[] = [],
      uv: number[] = [],
      bend: number[] = [],
      idx: number[] = [];
    const stride = 2 * (samples + 1),
      sub = 3;
    const fork = sections.findIndex((r) => r[0] === 454);
    const last = sub * (sections.length - 1);
    for (let j = 0; j <= last; j++) {
      const i = Math.min(sections.length - 2, Math.floor(j / sub));
      const t = j / sub - i;
      const at = (d: number) => {
        const v = (n: number) => sections[Math.max(0, Math.min(sections.length - 1, n))][d] ?? 0;
        const a = v(i),
          b = v(i + 1);
        return (
          a +
          (b - a) * t * t * (3 - 2 * t) +
          0.5 * t * (1 - t) * ((1 - t) * (b - v(i - 1)) - t * (v(i + 2) - a))
        );
      };
      const y = T.MathUtils.lerp(sections[i][0], sections[i + 1][0], t);
      const split = smooth(y, 397, 454);
      const lower = i >= fork;
      const splay = (0.056 / sx) * smooth(y, 454, 815) + 1.7 * bell((y - 706) / 65);
      // Account for lateral travel already supplied by the hip IK.
      const axis = lower
        ? T.MathUtils.lerp(i === fork ? 45 : sections[i][4]!, sections[i + 1][4]!, t) - splay
        : 0;
      const width = lower
        ? T.MathUtils.lerp(i === fork ? 45 : sections[i][1], sections[i + 1][1], t)
        : T.MathUtils.lerp(sections[i][1], sections[i + 1][1], t);
      const mid = 706 - (at(2) + at(3)) * 0.5 - 4 * bell((y - 603) / 42),
        depth = (at(3) - at(2)) * 0.5;
      for (let h = 0; h < 2; h++)
        for (let n = 0; n <= samples; n++) {
          const q = n / samples;
          const a = q * Math.PI;
          const inner = (1 - Math.cos(a)) * 0.5;
          const b = q * Math.PI * 0.5;
          // Preserve hip width as the central seam separates, easing the
          // adductor and gluteal folds into the two knee axes.
          const hipX = width * T.MathUtils.lerp(Math.sin(b), inner, split);
          const x = lower ? axis - width * Math.cos(a) : hipX;
          const bendKnee = bell((y - 606) / 30);
          const cuff = bell((y - 786) / 20);
          const thighMuscle = bell((y - 521) / 54);
          const knee = bell((y - 607) / 18);
          const calf = bell((y - 677) / 38);
          const drape =
            0.009 * Math.sin(0.163 * y + q * 7) +
            (0.015 * bendKnee + 0.015 * cuff) * Math.sin(y * 0.28 - 5 * q + h * Math.sin(a));
          const hip = male ? 0 : bell((y - 431) / 56);
          const lateral =
            (1 + drape * 0.42 + 0.041 * hip) * x +
            smooth(y, 454, 492) *
              (1.15 * thighMuscle * Math.sin(2 * a) + 1.8 * calf * Math.sin(a) - 1.18 * knee * Math.cos(a));
          // Profile depth is an envelope, not an additive bulge. Slide the
          // crest outwards from the sacrum; roll smoothly into the hamstrings.
          const crest = lower ? axis : width * 0.5 * smooth(y, waist, 454);
          const extent = lower ? width : width - crest;
          const offset = x - crest;
          const outside = Math.sqrt(Math.max(0, 1 - (offset / extent) ** 2));
          // Match the inside surface and its tangent to the circular leg
          // section at the fork to avoid a hard ridge at the final row.
          const round = Math.sqrt(Math.max(0, 1 - (offset / Math.max(crest, 0.001)) ** 2));
          const inside = T.MathUtils.lerp(1, round, 0.23 * smooth(y, 361, 414) + 0.77 * smooth(y, 418, 454));
          const rear = lower ? Math.sin(a) : offset > 0 ? outside : inside;
          const shape = h
            ? rear
            : T.MathUtils.lerp(Math.cos(b), Math.sin(a), split) * (1 + 0.37 * split * (1 - split));
          const fullness =
            1 +
            (male ? 0.016 : 0.035) * thighMuscle -
            0.022 * calf +
            0.014 * Math.sin(y * 0.177 + q * 9) * bendKnee;
          const crease = h ? 0.031 * bell(x / 11) * bell((y - 418) / 22) : 0.018 * bell(x / 3);
          const z =
            mid +
            (h ? -1 : 1) * depth * shape * (fullness + drape * smooth(y, 452, 516) - crease) +
            split * (h ? -2 * calf : 3 * knee) * Math.sin(a);
          xyz.push(side * lateral * sx - thigh.position.x, yAt(y) - 0.79 - thigh.position.y, z * sz);
          const tex = lower ? axis + splay - width * 0.81 * Math.cos(a) : hipX * 0.94;
          const u = (h ? baseBack - side * tex : baseX + side * tex) / 1774;
          uv.push(21 + u, 1 - y / 887);
          bend.push(
            smooth(y, male ? 565 : 560, male ? 650 : 645),
            1 - smooth(y, 382, 480) * smooth(x + Math.max(0, y - 454), 0, 49),
          );
          const id = xyz.length / 3 - 1;
          if (j && n) {
            const l = id - stride - 1,
              r = id - stride;
            if ((h === 0) === (side === 1)) idx.push(l, id - 1, id, l, id, r);
            else idx.push(l, id, id - 1, l, r, id);
          }
        }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute('bend', new T.Float32BufferAttribute(bend, 2));
    geo.userData.seam = shin;
    geo.userData.other = body;
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const normals = geo.attributes.normal,
      v = new T.Vector3(),
      w = new T.Vector3();
    for (let j = 0; j <= last; j++) {
      for (const n of [0, samples]) {
        const a = j * stride + n,
          b = a + samples + 1;
        if (!n && j < sub * fork) {
          for (const z of [a, b]) normals.setX(z, 0);
        } else {
          v.fromBufferAttribute(normals, a).add(w.fromBufferAttribute(normals, b)).normalize();
          for (const z of [a, b]) normals.setXYZ(z, v.x, v.y, v.z);
        }
      }
    }
    kit(thigh).add(0, 0, 0, 1, 1, 1, '#3b3330', geo);
  }
  for (const limb of limbs) trousers(limb);
  if (!plain) {
    const end = robe ? 809 : steel ? 541 : scale ? 522 : 504;
    const tails: Section[] = robe
      ? [
          [550, 113, 619, 798],
          [680, 125, 604, 801],
          [end, 137, 599, 822],
        ]
      : [[end, steel ? 113 : 123, steel ? 620 : 610, 795]];
    panel({
      origin: body,
      slot: robe ? (outfit === 4 ? 15 : 13) : steel ? 11 : 13,
      color: dye,
      rings: [[waist, 80, 640, 749], [391, 91, 629, 772], [430, 100, 624, 781], ...tails],
      curve: (s, c, y) => 0.047 * Math.sin(Math.atan2(s, c) * 16 + y * 0.009) * smooth(y, 350, end),
      joints: limbs.map(({ thigh, side }) => ({
        bone: thigh,
        amount: (y, x) => 0.75 * smooth(y, 358, 510) * smooth(side * x, -0.085, 0.085),
      })),
    });
  }
  const bw = plain ? beltW : beltW + 10;
  panel({
    origin: body,
    slot: 18,
    color: leather,
    rings: [
      [waist - 10, bw, 637, 747],
      [waist - 8, bw + 1, 636, 748],
      [waist + 7, bw + 2, 636, 751],
      [waist + 10, bw + 1, 638, 750],
    ],
  });
  const k = kit(body),
    by = yAt(waist) - 0.79 - body.position.y;
  for (const sign of [-1, 1]) {
    k.add(0, by + sign * 0.015, 0.183, 0.058, 0.004, 0.006, gold);
    k.add(sign * 0.027, by, 0.183, 0.004, 0.034, 0.006, gold);
    for (const d of [1, 2]) {
      const a = sign * d * 0.46;
      k.add(
        Math.sin(a) * bw * sx,
        by,
        0.18 * Math.cos(a) - 0.004,
        0.016,
        0.045,
        0.009,
        leather,
        undefined,
        0,
        a,
      );
    }
  }
  k.add(0.012, by, 0.185, 0.032, 0.003, 0.006, gold);
  for (const { arm, fore, thigh, shin, foot, side } of limbs) {
    const axis = Math.abs(arm.position.x) / sx;
    const bulk = male ? 1 : 0.88;
    const armContour: Section[] = [
      [154, 10, 684, 715, axis - 21],
      [161, 20, 677, 728, axis - 12],
      [173, 25, 675, 735, axis - 4],
      [195, steel ? 33 : 30, steel ? 669 : 673, 740, axis - 2],
      [216, steel ? 33 : 30, steel ? 668 : 672, 741, axis],
      [239, 28, 673, 739, axis - 1],
      [258, 27, 673, 737, axis - 2],
      [280, 24, 676, 735, axis - 1],
      [300, 22, 681, 735, axis],
      [317, 23, 681, 733, axis],
      [333, 25, 677, 732, axis],
      [349, 24, 677, 731, axis],
      [370, 21, 681, 728, axis],
      [396, 18, 686, 726, axis],
      [409, 17, 686, 726, axis],
      [417, 17, 686, 726, axis],
    ];
    const armUV = (y: number, r: number, s: number) =>
      side * ((male ? 94 : 79) + 0.342 * (y - 205)) + s * r * 0.77;
    panel({
      origin: arm,
      color: dye,
      slot: 20,
      side,
      rings: armContour.map(([y, w, f, b, x]) => [
        y,
        w * bulk,
        706 + (f - 706) * bulk,
        706 + (b - 706) * bulk,
        x,
      ]),
      map: armUV,
      folds: 0.021,
      curve: (s, c, y) => 0.043 * Math.sin(0.28 * y + 4 * s - 2 * c) * bell((y - 303) / 35),
      joints: [
        { bone: fore, amount: (y) => smooth(y, 276, 346) },
        {
          bone: body,
          amount: (y, x) => 0.94 * (1 - smooth(y, 167, 229)) * (1 - smooth(Math.abs(x), 0.16, 0.268)),
        },
      ],
    });
    panel({
      origin: fore,
      slot: 20,
      color: dye,
      side,
      map: armUV,
      rings: [
        [402, 17 * bulk, 686, 725, axis],
        [405, 18 * bulk, 686, 725, axis],
        [418, 18 * bulk, 686, 725, axis],
        [420, 17 * bulk, 688, 724, axis],
      ],
    });
    const jointX = 0.107 / sx;
    const ankle = (male ? 72 : 65) - 0.056 / sx;
    const shoeWidth = male ? 1 : 0.92;
    panel({
      origin: shin,
      side,
      slot: 12,
      color: leather,
      rings: [
        [plain ? 801 : 661, plain ? 19 : 34, plain ? 684 : 680, plain ? 736 : 758, ankle],
        [plain ? 816 : 706, plain ? 20 : 32, 681, plain ? 738 : 755, ankle],
        [plain ? 824 : 788, 20, 681, 740, ankle],
        [830, 21, 673, 741, ankle],
      ],
      folds: 0.032,
    });
    // Narrow heel, instep, toe box and separate leather outsole.
    const toe: Section[] = [
      [806, 18, 680, 734, ankle],
      [819, 19, 672, 738, ankle],
      [829, 20, 652, 739, ankle],
      [838, 22, 629, 739, ankle],
      [843, 24, 617, 740, ankle],
      [849, 25, 613, 740, ankle],
      [855, 25, 612, 740, ankle],
      [858, 25, 612, 740, ankle],
    ];
    const box = (s: number, c: number) =>
      shoeWidth - 1 + 0.14 * c * s * s + 0.04 * Math.sin(2 * Math.atan2(s, c)) ** 2;
    panel({ origin: foot, side, slot: 12, color: leather, rings: toe, curve: box });
    panel({
      origin: foot,
      side,
      slot: 18,
      color: '#261913',
      rings: [
        [855, 26, 611, 742, ankle],
        [858, 26, 610, 742, ankle],
        [864, 25, 612, 742, ankle],
      ],
      curve: box,
    });
    if (!plain) {
      panel({
        origin: fore,
        side,
        slot: steel ? 11 : 12,
        color: leather,
        rings: [
          [351, 27, 674, 738, axis],
          [362, 26, 675, 737, axis],
          [412, 18, 684, 729, axis],
          [419, 18, 684, 729, axis],
        ],
      });
      if (steel || scale) {
        panel({
          origin: arm,
          side,
          slot: steel ? 11 : 14,
          color: leather,
          rings: [
            [144, 9, 687, 729, axis - 6],
            [153, 27, 671, 745, axis - 6],
            [174, 41, 659, 755, axis - 5],
            [198, 43, 656, 755, axis - 5],
            [207, 42, 656, 754, axis - 5],
            [210, 41, 657, 753, axis - 5],
            [214, 44, 654, 756, axis - 5],
            [223, 43, 655, 755, axis - 5],
            [226, 40, 658, 751, axis - 5],
          ],
        });
        panel({
          origin: shin,
          side,
          slot: steel ? 11 : 14,
          color: leather,
          rings: [
            [588, 28, 656, 718, jointX + 4],
            [608, 34, 647, 744, jointX + 4],
            [635, 33, 666, 750, ankle],
            [679, 36, 671, 761, ankle],
            [752, 27, 677, 751, ankle],
            [787, 24, 671, 752, ankle],
          ],
        });
      }
    }
  }
  const fingers = articulate(limbs, male);
  return { ...skeleton(body, limbs, male), fingers };
}
