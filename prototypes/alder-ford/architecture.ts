import * as T from 'three';
import { soft } from './weather';
import { Kit } from './art';
import { attachSight, sightline } from './sight';

const oak = '#53301d',
  gold = '#ba7943',
  beam = '#704025';
// Light falls off towards the lead and lintel on each face of the glass.
const paneCanvas = document.createElement('canvas');
paneCanvas.width = paneCanvas.height = 64;
const ctx = paneCanvas.getContext('2d')!;
const lightFalloff = ctx.createRadialGradient(32, 43, 3, 32, 38, 44);
lightFalloff.addColorStop(0, '#fffbe1');
lightFalloff.addColorStop(0.55, '#ffcf84');
lightFalloff.addColorStop(1, '#9b4e23');
ctx.fillStyle = lightFalloff;
ctx.fillRect(0, 0, 64, 64);
const amber = new T.CanvasTexture(paneCanvas);
amber.colorSpace = T.SRGBColorSpace;
export const glass = new T.MeshBasicMaterial({ color: '#fff4bf', map: amber });
attachSight(glass);
sightline(glass);
const halo = new T.SpriteMaterial({
  map: soft,
  color: '#ff9328',
  depthWrite: false,
  transparent: true,
  blending: T.AdditiveBlending,
});
attachSight(halo);
export function windowLight(night: boolean, dusk: boolean) {
  halo.opacity = night ? 0.53 : dusk ? 0.42 : 0.14;
  glass.color.set(night ? '#fff1aa' : dusk ? '#fff4bd' : '#fffadd');
}
const sprig = new T.IcosahedronGeometry(0.5);
const pane = new T.BoxGeometry();
function light(g: T.Group, x: number, y: number, z: number, w: number, h: number) {
  const window = new T.Mesh(pane, glass);
  window.position.set(x, y, z);
  window.scale.set(w, h, 0.026);
  g.add(window);
  const glow = new T.Sprite(halo);
  glow.position.set(x, y, z + (w > 0.6 ? 1 : Math.sign(z)) * 0.079);
  glow.scale.set(1.63, 1.81, 1);
  glow.raycast = () => {};
  g.add(glow);
}
const chimneyStone = ['#92755f', '#826352', '#a48b72', '#b19478'];
export function roofJoinery(
  group: T.Group,
  k: Kit,
  x: number,
  z: number,
  w: number,
  h: number,
  tiles: T.Material,
) {
  const top = 2.42 + 0.34 * h;
  for (const sign of [-1, 1]) {
    k.add(x, 2.32, z + sign * h * 0.5, w + 0.08, 0.16, 0.13, oak);
    k.add(x, 2.42, z + sign * h * 0.5, w + 0.12, 0.045, 0.15, gold);
    for (let j = 0; j < w - 0.42; j += 0.55)
      k.add(
        x + j - w / 2 + 0.24,
        2.23,
        z + sign * (h * 0.5 - 0.16),
        0.09,
        0.12,
        0.43,
        beam,
        undefined,
        sign * 0.52,
      );
    const end = x + sign * (w * 0.5 - 0.061);
    for (const dir of [-1, 1]) {
      k.add(
        end,
        2.39 + h * 0.17,
        z + dir * h * 0.25,
        0.16,
        0.13,
        h * 0.61,
        oak,
        undefined,
        dir * Math.atan(0.68),
      );
      k.add(
        end,
        2.335 + h * 0.116,
        z + dir * h * 0.184,
        0.13,
        0.115,
        h * 0.416,
        gold,
        undefined,
        -dir * 0.552,
      );
    }
    k.add(end, 2.33 + h * 0.17, z, 0.18, h * 0.34, 0.13, oak);
  }
  if (h < 3.25 || w < 3.25) return;
  const chimneyX = x - w * 0.225;
  const outlet = new T.Object3D();
  outlet.position.set(chimneyX, top + 1.29, z - 0.31);
  group.userData.outlet = outlet;
  for (let j = 0; j < 10; j++) {
    const y = top - 0.65 + j * 0.17;
    for (const side of [-1, 1])
      k.add(
        chimneyX + (j % 2 ? 0 : side * 0.155),
        y,
        z - 0.31 + (j % 2 ? side * 0.155 : 0),
        j % 2 ? 0.62 : 0.302,
        0.163,
        j % 2 ? 0.302 : 0.62,
        k.pick(chimneyStone),
      );
  }
  k.add(chimneyX, top + 1, z - 0.31, 0.76, 0.14, 0.76, beam);
  k.add(chimneyX, top + 1.08, z - 0.31, 0.62, 0.045, 0.62, '#312525');
  for (const d of [-1, 1]) k.add(chimneyX + d * 0.157, top + 1.18, z - 0.31, 0.24, 0.21, 0.3, '#894533');
  if (w > 6) {
    for (let i = 0; i < 8; i++)
      k.add(x + w * 0.26, top - 0.12 + i * 0.196, z + 0.32, 0.42, 0.19, 0.47, k.pick(chimneyStone));
    k.add(x + w * 0.26, top + 1.32, z + 0.32, 0.51, 0.114, 0.56, oak);
    k.add(x + w * 0.26, top + 1.4, z + 0.32, 0.37, 0.09, 0.43, '#473930');
  }
  const count = w > 6 ? 2 : 1;
  for (let n = 0; n < count; n++) {
    const a = x + (n - (count - 1) * 0.5) * w * 0.45,
      b = z + h * 0.5 - 0.24;
    const width = Math.min(w * 0.46, 1.98);
    k.add(a, 2.975, b - 0.36, width - 0.18, 1.25, 0.78, '#d7ad75');
    for (let j = 0; j < 10; j++)
      k.add(a, 3.575 + j * 0.072, b - 0.37, (width - 0.18) * (1 - j * 0.098), 0.076, 0.8, beam);
    for (const sign of [-1, 1]) {
      const tile = new T.Mesh(pane, tiles);
      tile.scale.set(width * 0.68, 0.105, 1.94);
      tile.position.set(a + sign * width * 0.26, 3.942, b - 0.79);
      tile.rotation.z = -sign * Math.atan(1.44 / width);
      tile.castShadow = true;
      group.add(tile);
      k.add(
        a + sign * width * 0.26,
        3.926,
        b + 0.197,
        width * 0.68,
        0.13,
        0.13,
        oak,
        undefined,
        0,
        0,
        tile.rotation.z,
      );
      k.add(a + sign * (width * 0.5 - 0.13), 2.96, b + 0.06, 0.106, 1.31, 0.14, beam);
      k.add(a + sign * 0.34, 3, b + 0.099, 0.1, 0.92, 0.16, oak);
    }
    k.add(a, 3.59, b + 0.065, width - 0.16, 0.125, 0.18, oak);
    k.add(a, 3.89, b + 0.07, 0.11, 0.72, 0.15, gold);
    k.add(a, 2.51, b + 0.114, width - 0.1, 0.12, 0.26, oak);
    light(group, a, 3, b + 0.09, 0.66, 0.85);
    for (let j = -1; j <= 1; j++) {
      k.add(a + j * 0.16, 3, b + 0.122, 0.033, 0.88, 0.037, beam);
      k.add(a, 3 + j * 0.208, b + 0.127, 0.675, 0.037, 0.04, beam);
    }
  }
}
export function frontage(group: T.Group, door: boolean) {
  const k = new Kit();
  for (const sign of [-1, 1]) {
    k.add(sign * 0.433, 1.13, 0, 0.112, 2.26, 0.24, oak);
    k.add(sign * 0.432, 0.22, 0, 0.137, 0.44, 0.28, '#78614d');
    k.add(0, 2.17, sign * 0.102, 0.96, 0.13, 0.095, beam);
    if (door) {
      for (let i = -4; i <= 4; i++)
        k.add(
          i * 0.121,
          2.123,
          sign * 0.298,
          0.117,
          0.086,
          0.51,
          k.pick(['#82442b', '#9c492c', '#6d3826']),
          undefined,
          sign * 0.33,
        );
      for (const s of [-1, 1]) {
        for (let n = 0; n < 9; n++)
          k.add(
            s * 0.442,
            0.112 + 0.217 * n,
            sign * 0.107,
            n % 2 ? 0.144 : 0.179,
            0.209,
            0.154,
            k.pick(chimneyStone),
          );
        k.add(s * 0.376, 1.57, sign * 0.24, 0.083, 0.253, 0.086, '#ffb250', undefined, 0, 0, 0, true);
        for (const y of [1.42, 1.72]) k.add(s * 0.376, y, sign * 0.24, 0.129, 0.054, 0.13, oak);
      }
      k.add(0, 2.044, sign * 0.518, 1.14, 0.086, 0.096, oak);
    } else {
      k.add(0, 0.71, sign * 0.123, 0.92, 0.085, 0.23, beam);
      k.add(0, 0.78, sign * 0.187, 0.711, 0.123, 0.14, oak);
      for (let j = 0; j < 20; j++) {
        const u = (k.rand() - 0.5) * 0.695,
          v = 0.83 + k.rand() * 0.087;
        k.add(u, v, sign * 0.214, 0.118, 0.114, 0.145, k.pick(['#78822e', '#4d6726', '#958734']), sprig);
        if (j % 3 === 0)
          k.add(
            u,
            v + 0.04,
            sign * 0.277,
            0.068,
            0.066,
            0.059,
            k.pick(['#ffe296', '#c54939', '#dc7429']),
            sprig,
          );
      }
      light(group, 0, 1.235, sign * 0.103, 0.48, 0.86);
      for (let i = -1; i <= 1; i++) {
        k.add(0.128 * i, 1.235, sign * 0.134, 0.027, 0.875, 0.033, oak);
        k.add(0, 1.235 + i * 0.212, sign * 0.135, 0.5, 0.031, 0.034, oak);
      }
    }
  }
  group.add(k.build());
}

export function terrace(tiles: { x: number; z: number }[], ids: Set<number>, material: T.Material) {
  const pos: number[] = [],
    uv: number[] = [];
  const corner = (x: number, z: number) => {
    pos.push(x, 2.4, z);
    uv.push(x / 1.1, z / 2.65);
  };
  const kit = new Kit();
  for (const { x, z } of tiles) {
    const cx = x + 0.5,
      cz = z + 0.5;
    corner(x, z);
    corner(x, z + 1);
    corner(x + 1, z);
    corner(x + 1, z);
    corner(x, z + 1);
    corner(x + 1, z + 1);
    for (const [a, b] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      if (ids.has(x + a + 32 * (z + b))) continue;
      const px = cx + a * 0.48,
        pz = cz + b * 0.48;
      kit.add(px, 2.42, pz, a ? 0.246 : 1, 0.25, b ? 0.246 : 1, '#725844');
      kit.add(px, 2.57, pz, a ? 0.29 : 1, 0.09, b ? 0.29 : 1, '#c7af86');
      kit.add(px, 2.82, pz, a ? 0.232 : 0.55, 0.426, b ? 0.232 : 0.55, kit.pick(chimneyStone));
      kit.add(px, 3.045, pz, a ? 0.27 : 0.585, 0.075, b ? 0.27 : 0.585, '#c3a781');
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const floor = new T.Mesh(geo, material);
  floor.userData.unique = true;
  floor.receiveShadow = true;
  const g = kit.build();
  g.add(floor);
  return g;
}
