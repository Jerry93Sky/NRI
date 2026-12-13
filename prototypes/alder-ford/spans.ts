import * as T from 'three';
import { dressed } from './finish';
import { Kit } from './art';
import { cell, groundMap, type Piece } from './world';

export const deckHeight = 0.55,
  waterHeight = -0.58;
const box = new T.BoxGeometry();
// Each uninterrupted river-facing edge is divided into equal bays. The void under the vault is open.
export function crossing(pieces: Piece[], paving: T.Material, stone: T.Material, fieldstone: T.Material) {
  const map = groundMap(pieces);
  const group = new T.Group(),
    k = new Kit();
  const decks: T.Matrix4[] = [];
  for (const p of pieces) {
    if (p.kind !== 'bridge') continue;
    const id = cell(p);
    decks.push(new T.Matrix4().makeScale(1, 0.119, 1).setPosition(p.x + 0.5, deckHeight - 0.06, p.z + 0.5));
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const out = a + 32 * b,
        across = b + 32 * a;
      const adjacent = map.get(id + out);
      if (adjacent === 'bridge') continue;
      if (adjacent !== 'water') {
        for (let j = 0; j < 3; j++) {
          const h = (deckHeight * (3 - j)) / 4;
          const offset = 0.6 + j * 0.193;
          k.add(
            p.x + 0.5 + a * offset,
            h / 2 - 0.02,
            p.z + 0.5 + b * offset,
            a ? 0.203 : 0.999,
            h + 0.04,
            b ? 0.203 : 0.999,
            j % 2 ? '#998673' : '#b1987d',
          );
        }
        continue;
      }
      const rim = (i: number) => map.get(i) === 'bridge' && map.get(i + out) === 'water';
      if (rim(id - across)) continue;
      let length = 1;
      while (rim(id + length * across)) length++;
      const count = Math.ceil(length / 1.85),
        w = length / count;
      const ox = p.x + 0.5 + 0.47 * a - 0.5 * b,
        oz = p.z + 0.5 + 0.47 * b - 0.5 * a;
      const along = (
        x: number,
        y: number,
        width: number,
        h: number,
        depth: number,
        color: string,
        angle = 0,
      ) => {
        k.add(
          ox + x * b,
          y,
          oz + x * a,
          a ? depth : width,
          h,
          b ? depth : width,
          color,
          undefined,
          a ? -angle : 0,
          0,
          b ? angle : 0,
        );
      };
      for (let j = 0; j <= count; j++) {
        const u = j * w;
        for (let row = 0; row < 9; row++)
          along(
            u,
            -0.76 + row * 0.144,
            row % 2 ? 0.294 : 0.273,
            0.14,
            0.347,
            k.pick(['#866c52', '#b19979', '#927e69']),
          );
        along(u, -0.461, 0.407, 0.28, 0.46, '#675d53');
        along(u, -0.196, 0.354, 0.112, 0.419, '#b09a79');
        if (j === count) break;
        const r = w * 0.5 - 0.13,
          rise = Math.min(0.57, r);
        const shape = new T.Shape();
        shape.moveTo(-w * 0.5, 0.485);
        shape.lineTo(-w * 0.5, -0.203);
        shape.lineTo(-r, -0.203);
        for (let t = 0; t <= 20; t++) {
          const phi = (Math.PI * t) / 20;
          shape.lineTo(-r * Math.cos(phi), -0.203 + rise * Math.sin(phi));
        }
        shape.lineTo(w * 0.5, -0.203);
        shape.lineTo(w * 0.5, 0.485);
        shape.closePath();
        const vault = new T.ExtrudeGeometry(shape, { depth: 0.38, bevelEnabled: false });
        vault.translate(0, 0, -0.19);
        const mesh = new T.Mesh(vault, stone);
        mesh.userData.unique = true;
        mesh.receiveShadow = mesh.castShadow = true;
        mesh.position.set(ox + b * (u + w / 2) - a * 0.105, 0, oz + a * (u + w / 2) - b * 0.105);
        if (a) mesh.rotation.y = -Math.PI * 0.5;
        group.add(mesh);
        for (let n = 0; n < 13; n++) {
          const phi = (Math.PI * (n + 0.5)) / 13;
          const x = (r + 0.069) * Math.cos(phi),
            y = (rise + 0.064) * Math.sin(phi);
          const theta = Math.atan2(-rise * Math.cos(phi), r * Math.sin(phi));
          const width = Math.hypot((r + 0.069) * Math.sin(phi), (rise + 0.064) * Math.cos(phi)) * 0.237;
          along(
            u + w * 0.5 + x,
            y - 0.203,
            width,
            n === 6 ? 0.199 : 0.147,
            0.354,
            k.pick(['#b9a58b', '#d5ba95', '#ae9479']),
            theta,
          );
        }
      }
    }
  }
  if (decks.length) {
    const top = new T.InstancedMesh(box, paving, decks.length);
    decks.forEach((m, i) => top.setMatrixAt(i, m));
    top.receiveShadow = top.castShadow = true;
    const piers = dressed(k);
    for (const child of piers.children) if (child instanceof T.InstancedMesh) child.material = fieldstone;
    group.add(top, piers);
    group.userData.deck = top;
  }
  return group;
}
