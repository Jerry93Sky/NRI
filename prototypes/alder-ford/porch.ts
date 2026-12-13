// Dressing for the two-storey inn. The porch belongs to the removable street facade.
import * as T from 'three';
import { Kit } from './art';
import { dressed } from './finish';
import { glass } from './architecture';

const leaf = new T.IcosahedronGeometry(0.5, 1);
const barrel = new T.CylinderGeometry(0.41, 0.44, 1, 16);
export function porch() {
  const kit = new Kit(),
    b = kit.add.bind(kit);
  const oak = '#46281c',
    brass = '#cd9646',
    metal = '#372e27';
  const stone = ['#977965', '#baa486', '#836a54', '#b59774'];
  const lit = new T.InstancedMesh(new T.BoxGeometry(), glass, 2);
  lit.userData.unique = true;
  for (const s of [-1, 1]) {
    const x = s * 0.64;
    for (let n = 0; n < 11; n++)
      b(x, 0.11 + 0.213 * n, 0.137, 0.24 + (n % 2) * 0.037, 0.201, 0.266, kit.pick(stone));
    b(x, 2.38, 0.14, 0.35, 0.135, 0.32, '#c8af87');
    b(x, 1.87, 0.34, 0.038, 0.045, 0.36, metal);
    lit.setMatrixAt(
      s === 1 ? 1 : 0,
      new T.Matrix4().makeScale(0.132, 0.391, 0.12).setPosition(x, 1.59, 0.48),
    );
    for (const a of [-1, 1]) {
      b(x, 1.59 + a * 0.226, 0.48, 0.191, 0.076, 0.191, metal);
      b(x + a * 0.068, 1.59, 0.546, 0.014, 0.417, 0.016, oak);
    }
    b(s * 1.25, 2.34, 0.095, 1.12, 0.14, 0.15, oak);
    b(s * 1.26, 2.92, 0.109, 0.106, 1.47, 0.128, oak, undefined, 0, 0, -s * 0.64);
    for (let n = 0; n < 28; n++) {
      const t = n / 27,
        px = s * (0.88 + 0.23 * Math.sin(t * 5));
      b(
        px,
        0.28 + 2.38 * t,
        0.17,
        0.184,
        0.236,
        0.14,
        kit.pick(['#3a5322', '#587427', '#829237']),
        leaf,
        0,
        t * 12,
        t * 3,
      );
      if (n % 3 === 0)
        b(px, 0.28 + 2.38 * t, 0.247, 0.057, 0.091, 0.063, kit.pick(['#e4ad43', '#df7732', '#e1b4a1']), leaf);
    }
  }
  for (let n = 0; n < 19; n++) {
    const a = ((n + 0.5) * Math.PI) / 19;
    b(
      0.644 * Math.cos(a),
      2.37 + 0.644 * Math.sin(a),
      0.142,
      0.268,
      0.098,
      0.244,
      n === 9 ? '#e4c18b' : kit.pick(stone),
      undefined,
      0,
      0,
      a,
    );
  }
  for (let j = 0; j < 3; j++)
    b(0, 0.034 + j * 0.06, 0.49 - j * 0.12, 1.47 - j * 0.116, 0.065, 0.187, kit.pick(stone));
  // Bracket and carved, round alehouse sign.
  b(-1.32, 2.6, 0.47, 0.075, 0.122, 0.94, oak);
  b(-1.32, 2.38, 0.85, 0.042, 0.46, 0.034, metal);
  for (const [z, d, c] of [
    [0.85, 0.56, oak],
    [0.906, 0.48, brass],
    [0.918, 0.421, '#552a1a'],
  ] as const)
    b(-1.32, 1.78, z, d, 0.09, d, c, barrel, Math.PI / 2);
  b(-1.32, 1.8, 0.977, 0.135, 0.294, 0.034, brass);
  b(-1.32, 1.633, 0.977, 0.211, 0.054, 0.034, brass);
  for (let j = 0; j < 3; j++) {
    const x = 1.19 + j * 0.354,
      z = 0.38 + 0.12 * (j % 2);
    b(x, 0.339, z, 0.376, 0.678, 0.376, '#844925', barrel);
    for (const y of [0.103, 0.32, 0.597]) b(x, y, z, 0.393, 0.056, 0.393, metal, barrel);
  }
  const group = dressed(kit);
  group.add(lit);
  return group;
}
