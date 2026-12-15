import * as T from 'three';
import { barkMap } from './surfaces';
import { Kit } from './art';
import { attachSight, sightline } from './sight';
import type { Piece } from './world';

const bark = new T.MeshStandardMaterial({
  map: barkMap,
  bumpMap: barkMap,
  bumpScale: 0.042,
  color: new T.Color(7, 7, 7),
  roughness: 0.92,
  flatShading: false,
});
attachSight(bark);
sightline(bark);

// Paint a spray of leaflets on a curved branch. Many sprays point outwards in a crown.
const twig = new T.CylinderGeometry(0.27, 0.53, 1, 10, 1, true);
const spray = new T.PlaneGeometry(1, 1, 2, 2);
const positions = spray.attributes.position;
for (let i = 0; i < positions.count; i++) {
  const x = positions.getX(i),
    y = positions.getY(i);
  positions.setZ(i, 0.17 - 0.48 * x * x - 0.38 * y * y);
}
spray.computeVertexNormals();
function foliage(needle: boolean) {
  const c = document.createElement('canvas');
  c.width = c.height = 768;
  const g = c.getContext('2d')!,
    k = new Kit();
  g.scale(3, 3);
  for (let n = 0; n < (needle?460:286); n++) {
    const a = k.rand() * Math.PI * 2,
      r = Math.sqrt(k.rand()),
      x = 128 + 106 * r * Math.cos(a) * (0.91 + 0.14 * Math.sin(5 * a)),
      y = 128 + 105 * r * Math.sin(a) * (0.92 + 0.14 * Math.cos(3 * a));
    if (needle && Math.abs(x - 128) > (240 - y) * 0.57) continue;
    const l = needle?5+9*k.rand():6+9*k.rand();
    g.save();
    g.translate(x, y);
    g.rotate(needle ? Math.sign(128 - x) * 0.85 : a + k.rand());
    g.fillStyle = k.pick(['#657151', '#485237', '#96a47c', '#404933']);
    g.beginPath();
    g.ellipse(0, 2, needle ? 2 : 6, l + 1, 0, 0, 7);
    g.fill();
    g.fillStyle = k.pick(['#b9bd87', '#edebb9', '#ffffff', '#b0c499', '#e5ebc5']);
    g.beginPath();
    g.moveTo(-1, -l);
    const breadth = needle ? 2.3 : 7.5;
    g.quadraticCurveTo(breadth, -0.28 * l, 0, l);
    g.quadraticCurveTo(-breadth * 1.35, 0.17 * l, -1, -l);
    g.fill();
    if (!needle) {
      g.fillStyle = '#455a3057';
      g.beginPath();
      g.moveTo(-1, -l);
      g.quadraticCurveTo(breadth, -0.28 * l, 0, l);
      g.fill();
      g.lineWidth = 0.25;
      g.strokeStyle = '#e2df98ac';
      for (let j = -2; j <= 2; j++) {
        g.beginPath();
        g.moveTo(-0.5, j * l * 0.23);
        g.lineTo(1.8, j * l * 0.23 - 1.6);
        g.stroke();
      }
    }
    g.strokeStyle = '#657153a6';
    g.lineWidth = 0.85;
    g.beginPath();
    g.moveTo(-1, -l);
    g.lineTo(0, l * 0.72);
    g.stroke();
    g.restore();
  }
  const map = new T.CanvasTexture(c);
  map.anisotropy = 4;
  map.colorSpace = T.SRGBColorSpace;
  const m = new T.MeshBasicMaterial({ map, alphaTest: 0.37, side: T.DoubleSide });
  attachSight(m);
  // One lighting direction per crown. Leaves on the far side retain transmitted skylight.
  const sight = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    sight.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      `
    #include <color_vertex>
    #ifdef USE_INSTANCING_COLOR
      vec3 branch=instanceMatrix[3].xyz-vec3(0.,.61,0.);
      vec3 direction=normalize(mat3(modelMatrix)*branch+vec3(0.,.001,0.));
      float key=dot(direction,normalize(vec3(-19.,14.,14.)));
      float crown=smoothstep(.22,1.,instanceMatrix[3].y);
      float tip=clamp(.65+position.y*.7,0.,1.);
      vColor.rgb*=mix(vec3(.24,.38,.48),vec3(1.88,1.57,1.14),
        smoothstep(-.36,.96,key)*(.44+.56*crown))*(.48+.92*tip);
    #endif`,
    );
  };
  sightline(m);
  return m;
}
const broad = foliage(false),
  needles = foliage(true);
export function foliageLight(night: boolean, dusk: boolean, wet: boolean) {
  for (const mat of [broad, needles])
    mat.color.set(night ? '#657ab2' : dusk ? '#ffbc78' : wet ? '#bdc9df' : '#fff8df');
}
const fruit = new T.IcosahedronGeometry(0.5);
export function grove(p: Piece, size: number) {
  const pine = p.kind === 'pine',
    willow = p.kind === 'willow',
    apple = p.kind === 'apple';
  const wood = new Kit(),
    leaves = new Kit();
  wood.seed = 1 + Math.abs(7919 * p.x + 1931 * p.z + 13);
  const rand = () => wood.rand();
  rand();
  const palette = pine
    ? ['#40643e', '#58784b', '#305139', '#788543']
    : willow
      ? ['#96964d', '#798243', '#527037']
      : apple
        ? ['#879435', '#90a349', '#547333']
        : rand() > 0.32
          ? ['#ac8846', '#9c793a', '#8b5a2c', '#797339']
          : ['#88913a', '#608044', '#435a2a', '#acb257'];
  const limb = (a: T.Vector3, b: T.Vector3, width: number) => {
    const d = b.clone().sub(a),
      center = a.clone().lerp(b, 0.5),
      e = new T.Euler().setFromQuaternion(
        new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize()),
      );
    wood.add(
      ...center.toArray(),
      width,
      a.distanceTo(b) * 1.07,
      width,
      wood.pick(['#533723', '#765033', '#49301f']),
      twig,
      e.x,
      e.y,
      e.z,
    );
  };
  const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
  const trunk = v(0.018, 0.38, 0);
  limb(v(0, -0.02, 0), trunk, pine ? 0.075 : 0.125);
  limb(trunk, v(-0.016, pine ? 0.99 : 0.83, 0.01), 0.067);
  for (let j = 0; j < 7; j++)
    limb(v(0, 0.15, 0), v(Math.sin(j * 2.4) * 0.13, -0.023, Math.cos(j * 2.4) * 0.13), 0.054);
  const count = pine ? 34 : 20;
  const lean = (rand() - 0.5) * 0.24,
    spread = 0.84 + rand() * 0.32;
  for (let j = 0; j < count; j++) {
    const t = j / count,
      a = j * 2.4 + rand() * 0.45,
      s = Math.sin(a),
      c = Math.cos(a),
      r = pine ? 0.28 * (1 - t) + 0.014 : (0.174 + rand() * 0.224) * Math.sqrt(1 - t) * spread,
      y = (pine ? 0.24 : 0.43) + t * (pine ? 0.75 : 0.51);
    const tip = v(s * r + lean * t, y + 0.036 * Math.sin(a * 3), c * r);
    limb(v(0, pine ? y + 0.067 : y - 0.21, 0), tip, pine ? 0.021 : 0.033);
    for (let m = 0; m < (pine ? 2 : 4); m++) {
      const angle = a + (m - 1) * 1.19;
      const w = pine ? 0.32 * (1 - t) + 0.065 : 0.154 + rand() * 0.137;
      const shoot = tip
        .clone()
        .add(v(0.096 * Math.sin(angle), 0.058 + 0.037 * Math.cos(j + m), 0.096 * Math.cos(angle)));
      if (!pine || m === 0) limb(tip, shoot, pine ? 0.009 : 0.013);
      const color =
        '#' +
        new T.Color(wood.pick(palette))
          .multiplyScalar(0.47 + 1.08 * t + 0.35 * rand() + 0.13 * Math.cos(angle))
          .getHexString();
      leaves.add(
        shoot.x,
        shoot.y + 0.066 * (rand() - 0.5),
        shoot.z,
        w,
        pine ? w * 1.35 : w,
        w,
        color,
        spray,
        0.47 * Math.cos(angle + j),
        angle,
        rand() - 0.5,
      );
      leaves.add(tip.x, tip.y, tip.z, w, w, w, color, spray, -1.17, angle, rand() * 3);
    }
    if (willow && r > 0.18)
      for (let m = 0; m < 4; m++)
        leaves.add(
          tip.x + s * (0.09+.018*m),
          tip.y - m * 0.083,
          tip.z + c * (0.09+.018*m),
          0.147,
          0.245,
          0.147,
          wood.pick(palette),
          spray,
          0,
          a+.18*m,
          .18*Math.cos(a*2),
        );
    if (apple)
      wood.add(tip.x + s * 0.08, tip.y - 0.058, tip.z + c * 0.08, 0.017, 0.019, 0.017, '#c7411d', fruit);
  }
  // Low growing fern whorls share the crown material and the tree's draw calls.
  for (let n = 0; n < 12; n++) {
    const a = 2.4 * n,
      r = 0.088 + 0.068 * rand();
    leaves.add(
      r * Math.sin(a),
      0.045,
      r * Math.cos(a),
      0.097,
      0.142,
      0.118,
      wood.pick(['#899433', '#546929', '#758430']),
      spray,
      -0.91,
      a,
      0.27 * rand(),
    );
  }
  const root = wood.build(),
    crown = leaves.build();
  crown.traverse((o) => {
    if (o instanceof T.InstancedMesh) {
      o.userData.crownSpray = true;
      o.material = pine ? needles : broad;
      o.receiveShadow = false;
    }
  });
  root.traverse((o) => {
    if (o instanceof T.InstancedMesh) o.material = bark;
  });
  root.add(crown);
  root.userData.crown = crown;
  root.scale.setScalar(size * (pine ? 0.97 : 0.82));
  if (pine) root.scale.x = root.scale.z = root.scale.y * 0.62;
  root.position.set(p.x + 0.5 + (p.dx ?? 0), 0, p.z + 0.5 + (p.dz ?? 0));
  root.rotation.y = p.flip ? Math.PI : 0;
  return root;
}
