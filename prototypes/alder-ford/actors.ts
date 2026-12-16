import { weightTransfer } from './player-motion';
import { fitHead } from './player-sculpt';
import { footTarget, angles, groundDelta } from './footing';
import { cloth, robes } from './creature-finery';
import type { CreatureLook } from './powers';
import { anatomy } from './anatomy';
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
  boot = '#392521';
const sideBias = (i: number, look?: CreatureLook) =>
  look === 'witch' || look === 'bell' || (!look && i === 0) ? -1 : 1;
// Tailored hood skinned to the head joint. Sweep each ring around the exposed face.
function travellingHood(face:Kit, dye:string) {
  const pos:number[]=[], colors:number[]=[], indices:number[]=[];
  const base=new T.Color(dye).multiplyScalar(.82), edge=new T.Color('#dda856');
  const steps=48;
  for(let row=0;row<=28;row++){
    const t=row/28, gap=1.14*(1-T.MathUtils.smoothstep(t,.59,.78));
    const r=Math.sqrt(Math.max(0,1-Math.max(0,(t-.59)/.41)**2));
    for(let i=0;i<=steps;i++){
      const a=gap+(Math.PI*2-2*gap)*i/steps;
      const fold=1+.046*Math.cos(a*11+t*4)+.036*Math.sin(a*7-t);
      const brim=i===0||i===steps;
      pos.push(Math.sin(a)*(.248-.048*t)*fold*r,-.21+.536*t+.025*Math.cos(2*a)*r,
        -.028+Math.cos(a)*r*(.284+.058*t)*fold+.065*t*t);
      colors.push(...(brim&&gap>.05||row===1?edge:base).clone().multiplyScalar(fold).toArray());
      const n=row*(steps+1)+i;
      if(row&&i)indices.push(n-steps-2,n-steps-1,n,n-steps-2,n,n-1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  face.add(0,0,0,1,1,1,'#ffffff',geo);
}
export function traveller(i:number,look?:CreatureLook,player=false,preview?:{male:boolean;cut:number;outfit?:number;costume:typeof import('./player-costume').tailor}){
  const playerMale=preview?.male,cut=preview?.cut,costume=preview?.costume;
  const male=playerMale??(i===1);
  const dyes:Record<string,string>={bell:'#185344',witch:'#543058',dew:'#286571',reed:'#575737',yan:'#344b61',ruta:'#873d2c',mira:'#503054'};
  const cloak = player ? (dyes[look??['mira','yan','ruta'][i]]??'#185344') : look ? cloth[look] : ['#69222a', '#293945', '#495636'][i],
    figure=anatomy(male),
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
    head = joint(body, 0, 0.648, 0.009);
  const cape = joint(body, 0, 0.5, -0.14);
  const dress = new Kit();
  dress.add(
    0,
    0,
    0,
    i === 1 ? 1.09 : 1,
    1,
    1,
    i === 2 && !player ? linen : leather,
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
  if (i === 2 && !player) {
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
    player ? cloak : look ? cloth[look] : i === 1 ? '#354353' : i === 2 ? linen : '#783822',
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
  if (i === 1 && !look) {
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
  // Inside roll conceals the gap between the moving neck and the draped outer cowl.
  dress.add(0, 0.542, -0.012, 0.272, 0.125, 0.239, cloak, oval);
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
  // Sewn border follows the drape, including the dip below the brooch.
  const seam = new T.CatmullRomCurve3(
    Array.from({ length: 64 }, (_, j) => {
      const p = new T.Vector3().fromBufferAttribute(v, 128 + j);
      return p.set(p.x * 1.013, p.y, p.z * 1.013);
    }),
    true,
  );
  dress.add(0, 0, 0, 1, 1, 1, i === 1 ? '#182932' : '#42201b', new T.TubeGeometry(seam, 96, 0.005, 6, true));
  const stitch = new T.SphereGeometry(0.5, 6, 4);
  for (let j = 0; j < 90; j++) {
    const t = j / 90,
      p = seam.getPointAt(t),
      axis = seam.getTangentAt(t);
    dress.add(
      p.x * 1.022,
      p.y,
      p.z * 1.028,
      0.009,
      0.002,
      0.002,
      trim,
      stitch,
      0,
      -Math.atan2(axis.z, axis.x),
      Math.asin(axis.y),
    );
  }
  dress.add(0, 0, 0, 1, 1, 1, cloak, cowl);
  if (i === 2 && !player) {
    dress.add(0, 0.141, 0, 0.419, 0.107, 0.342, '#823523', tube);
    dress.add(0.084, -0.095, 0.203, 0.121, 0.511, 0.047, '#a0452d', oval, -0.16, 0, 0.17);
  }
  // Overlapping padded skirt with leather binding follows the hips.
  if (i !== 2 || player) {
    dress.add(
      0,
      0,
      0,
      1,
      1,
      1,
      player?cloak:i === 1 ? '#354552' : '#572d27',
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
  if (i !== 2 || player) {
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
  for (const s of [-1, 1]) {
    dress.add(0.158 * s, 0.433, 0, 0.235, 0.149, 0.242, cloak, oval, 0, 0, -0.13 * s);
    if (i !== 2 || player) {
      for (let n = 0; n < 19; n++) {
        const d = (n - 9) * 0.019;
        dress.add(
          0.018 + s * 0.014 + d * 0.755,
          0.314 - s * 0.016 + d * 0.655,
          0.196,
          0.0026,
          0.009,
          0.0025,
          '#c29b6d',
          oval,
          0,
          0,
          -0.856,
        );
      }
      if (s === 1)
        for (let n = 0; n < 12; n++) {
          const a = (n * Math.PI) / 6;
          dress.add(
            0.169 + 0.025 * Math.cos(a),
            0.429 + 0.025 * Math.sin(a),
            0.197,
            0.0045,
            0.0045,
            0.0045,
            trim,
            oval,
          );
        }
    }
  }
  parts.set(body, dress);
  head.scale.set(0.88, 0.7, 0.779);
  const faceKit = portraitKit(male, playerMale === undefined && i === 2, cut);
  const sway = joint(body, 0, 0.446, 0.14);
  if (look && !player) {
    const charms = new Kit();
    robes(look, faceKit, dress, charms);
    for (const byType of charms.batches.values())
      for (const batch of byType.values())
        for (const [m] of batch) {
          m.elements[13] -= 0.446;
          m.elements[14] -= 0.14;
        }
    parts.set(sway, charms);
  }
  if(player){
    travellingHood(faceKit,cloak);
    // Graduated folds of the hood over the collar, bound in ochre piping.
    for(let n=0;n<3;n++){
      const y=.385+n*.047, radius=.273-n*.031;
      const shape=(d:number)=>new T.CatmullRomCurve3(Array.from({length:48},(_,j)=>{
        const a=Math.PI*j/24;
        return new T.Vector3((radius+d)*Math.sin(a),y-.062*Math.cos(a)+.018*Math.sin(a*2+n*.78),(.212+d)*Math.cos(a));
      }),true);
      dress.add(0,0,0,1,1,1,n===0?boot:cloak,new T.TubeGeometry(shape(0),64,.033,9,true));
      dress.add(0,-.013,0,1,1,1,'#e6b458',new T.TubeGeometry(shape(.031),64,.005,6,true));
    }
    for(const s of [-1,1]){
      dress.add(.114*s,-.12,.154,1,1,1,cloak,form([
        [-.229,.089,.022],[-.196,.115,.033],[-.107,.11,.041],[.16,.072,.036],[.199,.05,.024]
      ],.071),-.16,0,.12*s);
      dress.add(.044*s,-.12,.205,.009,.388,.011,'#d4a554',tube,-.146,0,.12*s);
      dress.add(.113*s,.095,.173,.033,.036,.023,'#ffcb71',oval);
      dress.add(.113*s,.095,.189,.018,.02,.012,'#168e80',oval);
    }
    dress.add(.097,.345,.248,.085,.085,.03,'#e8c271',oval);
    dress.add(.097,.345,.265,.054,.054,.022,'#408578',oval);
  }
  parts.set(head, faceKit);
  if (preview?.outfit !== 6 && (i !== 2 || player || costume)) parts.set(cape, mantle(costume?'#742338':cloak, player||costume?'#ffcd70':trim,!!costume||player));
  // Place the knee at the sculpted patella, preserving ankle height and IK reach.
  const hipOffset = costume ? .065 : 0;
  const reach = .697 + hipOffset;
  const upperLeg = costume ? hipOffset + (male ? .318 : .309) : .365;
  const limbs = [-1, 1].map((side) => {
    const thigh = joint(pelvis, 0.107 * side, hipOffset, 0),
      shin = joint(thigh, 0, -upperLeg, 0),
      foot = joint(shin, 0, upperLeg - reach, 0);
    const arm = joint(body, side * (male ? 0.238 : 0.217), 0.434, 0),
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
    const shoe = new Kit();
    shoe.add(
      0,
      0.332,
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
    c.add(0, 0, 0, 1, 1, 1, player?cloak:i === 1 ? '#46505a' : cloak, sleeve);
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
    for (let n = 0; n < 3; n++) {
      c.add(side * 0.086, -0.043 - n * 0.052, 0.024, 0.009, 0.012, 0.012, trim, oval);
      d.add(0, -0.056 - 0.056 * n, 0, 0.127, 0.013, 0.142, n === 1 ? trim : boot, tube);
    }
    b.add(0, -0.326, 0.054, 0.167, 0.043, 0.278, '#241918', oval);
    b.add(0, -0.257, 0.003, 0.15, 0.044, 0.177, boot, tube);
    b.add(side * 0.075, -0.255, 0.02, 0.025, 0.033, 0.036, trim);
    if(player || !look){
      // Three overlapping leather lames, with a bright outer edge and rivets.
      for(let j=0;j<3;j++){
        const radius=.107+j*.006,y=.048-j*.055;
        c.add(.016*side,y,0,1,1,1,j===0?'#986440':'#5d3525',form([
          [-.075,radius,radius*1.07],[-.046,radius*1.03,radius*1.12],[.006,radius*.92,radius],[.042,radius*.57,radius*.58],
        ]),0,0,-side*.19);
        c.add(.009*side,y-.067,0,radius*2.08,.012,radius*2.21,'#c6a066',tube,0,0,-side*.19);
        for(const z of [-1,1])c.add(.111*side,y-.071,z*.063,.017,.017,.017,'#e7bd77',oval);
      }
      for(let j=0;j<4;j++){
        b.add(0,-.098-j*.043,-.004,.162-j*.008,.013,.19-j*.008,j===0?trim:boot,tube,.1,0,side*.19);
        b.add(side*.07,-.103-j*.043,.042,.016,.018,.018,'#ba8752',oval);
      }
      shoe.add(0,-.071,.058,.176,.027,.311,'#201713',oval);
    }
    parts.set(thigh, a);
    parts.set(shin, b);
    parts.set(foot, shoe);
    parts.set(arm, c);
    parts.set(fore, d);
    return { thigh, shin, foot, arm, fore, side };
  });
  const articulation=costume?.(parts, body, limbs, male, i === 2,preview?.outfit,cut===2);
  bindFigure(
    root,
    parts,
    male,
    figure.body,
    [
      pelvis,
      body,
      head,
      ...limbs
        .slice()
        .reverse()
        .flatMap(({ thigh, shin, arm, fore }) => [thigh, shin, arm, fore]),
    ],
    playerMale === undefined && i === 2,
    i +
      ':' +
      (look ?? 'base') +
      (player?':traveller':playerMale === undefined ? '' : ':player:' + Number(!!costume) + ':' + male + ':' + cut + ':' + preview?.outfit),
  );
  root.scale.set(male ? 0.815 : 0.721, male ? 1.134 : 1.069, 0.822);
  if (player || playerMale !== undefined) fitHead(head,root,male);
  if (!player && look === 'bell') {
    root.scale.x *= 1.13;
    root.scale.z *= 1.07;
  }
  if (look === 'reed') root.scale.y *= 0.95;
  root.rotation.y = i === 1 ? -0.65 : -0.17;
  root.add(contact(0.99, 0.74));
  const soles=limbs.map(()=>{
    const shade=contact(.39,.55);
    root.add(shade);
    return shade;
  });
  const balance = costume || player ? weightTransfer() : undefined;
  let drape=0, twist=0, banking=0, lookAhead=0;
  let phase = 0,
    walk = 0,
    heading = root.rotation.y;
  return {
    root,
    head,
    chest: articulation?.chest ?? body,
    limbs,
    update(time: number, dt: number, distance: number, dir: number | undefined) {
      const {
        down = 0,
        style = 0,
        combat = false,
        windup = 0,
        evade = 0,
        healing = 0,
        ranged = 0,
        swing = 0,
        recoil = 0,
        cast = 0,
        block = 0,
        face,
      } = root.userData;
      if (dir !== undefined) heading = dir;
      else if (face !== undefined) heading = face;
      const street=!!root.userData.strideScale&&!combat&&!down&&!root.userData.seat;
      const yaw=Math.atan2(Math.sin(heading-root.rotation.y),Math.cos(heading-root.rotation.y));
      root.rotation.y+=yaw*(1-Math.exp(-dt*(street?10:17)));
      // Turn the gaze first and bank towards the new heading, then settle.
      const turn=street&&distance>0?T.MathUtils.clamp(yaw,-1.2,1.2):0;
      banking=T.MathUtils.damp(banking,turn,8,dt);
      lookAhead=T.MathUtils.damp(lookAhead,turn,23,dt);
      root.userData.lookAhead=lookAhead;
      // Angular advance per metre. At cruising speed the enlarged rigs
      // take just over four steps a second, with a short running flight.
      const cadence = root.userData.strideScale ? 2.06 : look === 'bell' ? 3.69 : look === 'reed' ? 4.15 : 4.02;
      phase += distance * cadence;
      const pace=street?T.MathUtils.smoothstep(distance/Math.max(.001,dt),0,4.6):Number(distance>0);
      walk=T.MathUtils.damp(walk,pace,street?(pace>walk?18:12):15,dt);
      const breath = (1 - down) * Math.sin(time * (2.35 + style * 0.45) + i * 2 + style * 4);
      const guard = combat && root.userData.signature === 'heal',
        heavy = combat && root.userData.signature === 'blast';
      const brace = combat ? (i === 1 ? 0.92 : 0.46) * (1 - down) * (1 - walk) : 0;
      const bendKnee = Math.sin(Math.PI * down);
      const lunge = swing * (i === 1 ? 1 : 0.7) * (1 + style * 0.18);
      const fall = T.MathUtils.smoothstep(down, 0.15, 0.94),
        roll = sideBias(i, look);
      const slope = down ? groundDelta(root, 0, -0.69) - groundDelta(root, 0, 0.58) : 0;
      pelvis.rotation.x = -fall * (1.51 - 0.73 * slope);
      pelvis.rotation.z = roll * (0.17 * down + 0.14 * bendKnee) + 0.31 * evade - 0.1 * windup;
      pelvis.position.x = 0.15 * evade;
      pelvis.position.z = 0.29 * lunge - 0.13 * windup - 0.1 * recoil - 0.12 * down;
      pelvis.position.y = 0.79 + 0.012 * breath + walk * (0.026 * Math.cos(phase * 2) - 0.024);
      body.rotation.x = 0.055 * walk + 0.016 * breath;
      body.rotation.y = 0.097 * Math.sin(phase) * walk;
      body.rotation.z = (1 - walk) * (0.018 * Math.sin(time * 1.12 + i) + 0.021 * (i - 1));
      head.rotation.x = -0.32 + 0.022 * breath;
      head.rotation.y = (i === 1 ? 0.11 : -0.09) + 0.13 * Math.sin(time * 0.85 + i);
      cape.rotation.z = 0.049 * Math.sin(phase) * walk + 0.018 * breath;
      twist=T.MathUtils.damp(twist,-body.rotation.y*.65+.26*swing-.17*block,11,dt);
      cape.rotation.y = twist;
      drape=T.MathUtils.damp(drape,walk*(.35+.09*Math.cos(2*phase))+.17*cast+.14*recoil+.08*swing,walk>.5?14:6,dt);
      cape.rotation.x = drape + .035*breath;
      pelvis.position.y =
        T.MathUtils.lerp(
          pelvis.position.y,
          0.172 + (down ? groundDelta(root, 0, -0.12) : 0),
          T.MathUtils.smoothstep(down, 0, 0.82),
        ) -
        0.044 * bendKnee -
        0.08 * windup -
        (heavy ? 0.076 : 0.05) * brace -
        0.08 * lunge;
      body.rotation.x +=
        0.38 * bendKnee - 0.18 * windup + 0.1 * brace + 0.34 * lunge - 0.26 * recoil - 0.1 * cast;
      body.rotation.y +=
        -0.62 * windup + 0.22 * cast * (1 - healing) + 0.79 * lunge + 0.52 * ranged - 0.24 * block;
      pelvis.position.y -= 0.09 * block + 0.07 * recoil;
      body.rotation.z += cast * (guard ? -0.23 : 0.14) + 0.085 * brace * (style - 0.5);
      body.rotation.y += brace * (i === 1 ? 0.37 : -0.17);
      head.rotation.y -= brace * (i === 1 ? 0.31 : -0.1);
      head.rotation.x += down * 0.4 - 0.19 * recoil - 0.12 * cast + 0.14 * windup;
      cape.rotation.x -= 0.33 * down;
      const idle = (1 - down) * (1 - walk);
      const cycle = time * (look === 'witch' ? 1.7 : look === 'dew' ? 2.1 : look === 'bell' ? 1.3 : 2.5);
      sway.rotation.z = 0.074 * Math.sin(cycle) * idle + 0.27 * walk * Math.sin(phase) + swing * 0.3;
      sway.rotation.x = -0.26 * cast - 0.17 * recoil - 0.1 * walk;
      if (look === 'witch') {
        body.rotation.x += 0.145 * idle;
        head.rotation.z = 0.117 * Math.sin(cycle) * idle;
        body.rotation.y -= 0.53 * cast;
      }
      if (look === 'dew') {
        body.rotation.z += 0.051 * Math.sin(cycle) * idle;
        head.rotation.x -= 0.26 * cast;
      }
      if (look === 'bell') {
        body.rotation.x += 0.16 * windup + 0.083 * idle;
        body.rotation.y -= 0.62 * cast;
        sway.rotation.x -= 0.76 * cast;
      }
      if (look === 'reed') {
        body.rotation.x += 0.16 * walk + 0.12 * brace;
        head.rotation.y += 0.36 * Math.sin(cycle) * idle;
        body.rotation.z += 0.32 * cast;
      }
      body.rotation.x += 0.27 * bendKnee;
      head.rotation.x += 0.31 * bendKnee;
      body.rotation.y += 0.21 * roll * bendKnee;
      const support =
        1 - T.MathUtils.smoothstep(Math.max(down * 2, block, windup, lunge, recoil, evade), 0, 0.76);
      const gaze=(root.userData.glance??0)*idle*support*(combat?0:1);
      body.rotation.y+=.36*gaze;
      head.rotation.y+=.63*gaze;
      head.rotation.x+=.048*Math.abs(gaze)*Math.sin(3.1*time+i);
      if(root.userData.strideScale){
        const air=1-down;
        cape.rotation.z+=air*(.045*Math.sin(time*2.35+i)+.022*Math.cos(4.3*time));
        cape.rotation.x+=air*(.055+.033*Math.sin(time*2.12+i));
        body.rotation.x+=.087*walk*support;
        head.rotation.x-=.06*walk*support;
      }
      if(street){
        body.rotation.z-=banking*.185*walk;
        body.rotation.y+=banking*.18;
        head.rotation.y+=lookAhead*.39-banking*.13;
        head.rotation.z=banking*.087;
        // Stabilise the eyes as the pelvis rises and the chest twists.
        head.rotation.x-=.012*walk*Math.cos(phase*2-.25);
        pelvis.rotation.z+=.039*walk*Math.sin(phase+.18);
        body.rotation.z-=.026*walk*Math.sin(phase+.18);
      }
      const motion=balance?.(dt,phase,walk,support,breath);
      // Transfer weight over one planted foot. Fade out before locomotion,
      // impact, sitting, casting and the combat stance take over.
      const stance=root.userData.rest;
      const ease=stance&&!combat?idle*support*(1-(root.userData.sitting??0))*(1-cast):0;
      const leadSide=stance==='trail'?-1:1;
      const hipShift=leadSide*ease*(.035+.01*Math.sin(.82*time+i));
      if(ease){
        body.rotation.y+=leadSide*ease*(.225+.053*breath);
        body.rotation.z+=hipShift*.92;
        head.rotation.y-=leadSide*ease*.17;
        head.rotation.x-=.09*ease;
      }
      if(motion){
        motion.shift+=hipShift;
        pelvis.position.x+=motion.shift;
        body.rotation.z+=motion.lean;
        body.rotation.y=body.rotation.y-.097*Math.sin(phase)*walk+motion.turn;
        body.rotation.x+=motion.tilt;
        head.rotation.x-=.62*motion.tilt;
        head.rotation.y-=.53*motion.turn;
      }
      const targets = limbs.map(({ side }) => footTarget(root, side, phase, walk, brace+.39*ease, cadence));
      for(let j=0;j<targets.length;j++){
        const sole=soles[j], target=targets[j];
        const x=limbs[j].side*.107+target.lateral,z=target.depth+.044;
        if(motion){
          // Keep the planted ankle at its sampled world point as weight transfers.
          target.lateral-=motion.shift;
          target.maxY=target.y-hipOffset+Math.sqrt(Math.max(0,(reach-.003)**2-target.depth**2-target.lateral**2));
        }
        sole.visible=down<.5;
        sole.position.set(x,groundDelta(root,x,z)+.011,z);
        sole.rotation.x=-Math.PI*.5+target.pitch;
      }
      pelvis.position.y = T.MathUtils.lerp(
        pelvis.position.y,
        Math.min(pelvis.position.y, targets[0].maxY, targets[1].maxY),
        support,
      );
      for (const { thigh, shin, foot, arm, fore, side } of limbs) {
        const stride = Math.sin(phase) * side * walk;
        const bend = 0.56 * Math.max(0, side * Math.cos(phase)) * walk;
        thigh.rotation.x = -0.52 * stride - bend * 0.42 + side * 0.105 * (1 - walk);
        thigh.rotation.z = side * 0.095 * (1 - walk);
        shin.rotation.x = bend;
        if(motion)arm.rotation.y=0;
        arm.rotation.x = motion
          ? side*(.41*motion.arm+.09*idle)+.04*breath+.055*walk
          : .48*stride+.04*breath+side*.105*(1-walk);
        arm.rotation.z = side * ((costume ? .136 : .081) + 0.019 * breath);
        fore.rotation.x = motion ? -.27 - .14*walk -.09*side - .11*side*motion.arm : -.33-.22*walk-.15*side;
        arm.rotation.x -= ranged * (side > 0 ? 1.38 : 0.76);
        fore.rotation.x -= side < 0 ? ranged * 1.6 : 0;
        arm.rotation.x -= cast * 1.52 + block * 0.76 + swing * (side > 0 ? 1.91 : -0.45);
        arm.rotation.z += side * (cast * 0.54 + recoil * 0.35);
        fore.rotation.x -= block * 1.31 + cast * 0.42;
        if(root.userData.strideScale&&motion){
          fore.rotation.x-=.54*walk*support;
          // Opposite arm leads the contacting foot. Delay the wrist slightly.
          arm.rotation.x+=side*(.43*Math.cos(phase-.82)*walk-.22*motion.arm)*support;
          fore.rotation.x-=.135*side*walk*Math.cos(phase-1.11)*support;
          arm.rotation.y-=side*.18*walk*support;
        }
        if(ease && motion){
          if(side===leadSide){
            const strap=stance==='trail';
            arm.rotation.x+=ease*(strap?.055:.12);
            arm.rotation.z+=side*ease*(strap?.13:.21);
            arm.rotation.y-=side*ease*(strap?.53:.54);
            fore.rotation.x-=ease*(strap?.51:.56);
          }else{
            arm.rotation.x-=ease*.15;
            fore.rotation.x-=ease*.17;
          }
        }
        const lead = side > 0;
        thigh.rotation.x -=
          0.62 * bendKnee + 0.34 * windup + brace * (lead ? 0.38 : 0.13) + lunge * (lead ? 0.68 : -0.35);
        shin.rotation.x +=
          0.93 * bendKnee + 0.54 * windup + brace * 0.29 + lunge * (lead ? 0.66 : 0.18) + down * 0.13;
        thigh.rotation.z += side * (0.14 * brace + 0.15 * down);
        arm.rotation.x +=
          windup * (lead ? 0.69 : -0.55) -
          brace * 0.31 +
          down * 0.25 +
          cast * (lead ? -0.5 : 0.44) -
          healing * 0.42;
        arm.rotation.z += side * (down * 0.55 + 0.21 * windup + 0.19 * brace + 0.18 * healing);
        arm.rotation.x -= brace * (lead ? 0.38 : 0.12) + cast * (guard ? 0.28 : 0);
        arm.rotation.z += cast * (heavy ? 0.37 : 0) * side;
        fore.rotation.x -= 0.83 * brace + 0.81 * windup + 0.35 * recoil;
        if (look === 'bell') {
          arm.rotation.x -= 0.29 * idle + cast * (lead ? 0.52 : -0.52);
          fore.rotation.x -= 0.24 * idle;
        }
        if (look === 'witch') {
          arm.rotation.z += side * 0.32 * cast;
          fore.rotation.x -= (lead ? 0.76 : 0.22) * idle;
        }
        if (look === 'dew') {
          arm.rotation.z += side * (0.21 * idle + 0.39 * cast);
          fore.rotation.x -= 0.36 * idle;
        }
        if (look === 'reed') {
          arm.rotation.x += side * (0.28 * idle + 0.52 * cast);
          fore.rotation.x -= lead ? 0.78 * idle : 0.12 * idle;
        }
        const ik = angles(targets[lead ? 1 : 0], pelvis.position.y + hipOffset, upperLeg, reach);
        thigh.rotation.x = T.MathUtils.lerp(
          thigh.rotation.x - 0.22 * down * (side === roll ? 1 : 0.13),
          ik.thigh,
          support,
        );
        thigh.rotation.z = T.MathUtils.lerp(thigh.rotation.z, ik.roll, support);
        shin.rotation.x = T.MathUtils.lerp(
          shin.rotation.x + 0.41 * down * (side === roll ? 1 : 0.13),
          ik.knee,
          support,
        );
        foot.rotation.x = T.MathUtils.lerp(0.27 * down, ik.ankle, support);
        foot.rotation.z = -ik.roll * support;
        if (down) {
          const idealKick = Math.acos(T.MathUtils.clamp((pelvis.position.y + hipOffset - 0.085) / reach, 0, 1));
          const bend = Math.max(0, idealKick + pelvis.rotation.x);
          thigh.rotation.x = Math.min(thigh.rotation.x, -bend - shin.rotation.x * 0.53 - 0.06 * bendKnee);
          arm.rotation.x += 0.45 * fall;
        }
        const sit=root.userData.sitting??0;
        if(sit>0.001){
          thigh.rotation.x=T.MathUtils.lerp(thigh.rotation.x,-1.47,sit);
          thigh.rotation.z=T.MathUtils.lerp(thigh.rotation.z,side*.14,sit);
          shin.rotation.x=T.MathUtils.lerp(shin.rotation.x,1.51,sit);
          foot.rotation.x*=1-sit;
          arm.rotation.x=T.MathUtils.lerp(arm.rotation.x,-.4,sit);
          fore.rotation.x=T.MathUtils.lerp(fore.rotation.x,-.88,sit);
        }
        arm.rotation.x += side * 0.46 * bendKnee;
        arm.rotation.z += side * (0.54 * bendKnee + 0.31 * down * (side === roll ? 1 : 0.25));
      }
      if(root.userData.sitting)pelvis.position.y=T.MathUtils.lerp(pelvis.position.y,.66,root.userData.sitting);
      const effort=Math.max(block,swing,windup,ranged);
      articulation?.fingers(time,walk,phase,effort,cast,down);
      articulation?.pose(walk,phase,breath,Math.max(effort,cast),down,cast,block);
    },
  };
}
