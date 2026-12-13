import * as T from 'three';
import { Kit } from './art';
import { dressed } from './finish';
import { form } from './skin';
import type { Piece } from './world';

const drum = new T.CylinderGeometry(0.5, 0.5, 1, 10);
const bell = form([
  [-0.17, 0.18, 0.18],
  [-0.132, 0.172, 0.172],
  [-0.025, 0.105, 0.105],
  [0.095, 0.087, 0.087],
  [0.134, 0.05, 0.05],
]);
const medallion = new T.SphereGeometry(0.5, 8, 6);
const stone = '#c3a78a',
  walnut = '#643822',
  brass = '#dfa750';
export function panelDetails(p: Piece, chapel: boolean, low: boolean) {
  const kit = new Kit(),
    b = kit.add.bind(kit);
  if (low) {
    if (p.kind === 'door') {
      for (const x of [-0.424, 0.424]) b(x, 0.198, 0, 0.115, 0.39, 0.273, walnut);
      b(0, 0.046, 0, 0.88, 0.088, 0.36, brass);
    } else b(0, 0.497, 0, 0.997, 0.078, 0.255, chapel ? stone : walnut);
  } else {
    const col = chapel ? stone : walnut;
    b(0, 2.303, 0, 0.998, 0.115, 0.271, col);
    b(0, 0.22, 0, 0.994, 0.251, 0.298, col);
    if (p.kind === 'window') {
      for (const s of [-1, 1]) {
        for (let i = -1; i <= 1; i++)
          for (let j = 0; j < 4; j++)
            b(
              0.143 * i,
              0.927 + j * 0.203,
              s * 0.142,
              0.126,
              0.184,
              0.023,
              chapel ? ['#c34b32', '#2eb3c6', '#fbbe47', '#4c72b4'][(i + j + 4) % 4] : '#ffce82',
              undefined,
              0,
              0,
              0,
              true,
            );
        for (let i = -2; i <= 2; i++) {
          const a = i * 0.57;
          b(
            0.32 * Math.sin(a),
            1.661 + 0.324 * Math.cos(a),
            s * 0.137,
            0.165,
            0.103,
            0.155,
            col,
            undefined,
            0,
            0,
            -a,
          );
        }
      }
    } else if (p.kind === 'wall' && (p.side ? p.z : p.x) % 2 === 0) {
      for (const s of [-1, 1]) {
        b(0, 1.176, s * 0.119, chapel ? 0.224 : 0.132, 2.29, 0.21, col, chapel ? drum : undefined);
        for (const y of [0.23, 0.39, 1.938, 2.1])
          b(0, y, s * 0.117, 0.317, 0.123, 0.305, chapel ? stone : walnut);
        if (chapel)
          for (const dir of [-1, 1])
            b(dir * 0.207, 2.144, s * 0.161, 0.1, 0.521, 0.115, stone, undefined, 0, 0, -dir * 0.87);
      }
    }
    if (chapel && p.z === -4 && !p.side && p.x === 0) {
      b(0, 1.71, 0.26, 1.51, 1.056, 0.109, '#532924');
      b(0, 2.24, 0.473, 1.68, 0.125, 0.391, walnut);
      for (const s of [-1, 1]) {
        b(s * 0.325, 1.793, 0.485, 1.32, 1.32, 1.32, brass, bell);
        b(s * 0.325, 2.041, 0.485, 0.042, 0.318, 0.041, walnut);
        b(s * 0.325, 1.537, 0.485, 0.104, 0.104, 0.104, brass, medallion);
      }
    }
    if (chapel && !p.side && p.z === -4 && Math.abs(p.x) === 1) {
      b(0, 1.576, 0.177, 0.546, 1.29, 0.053, '#882424');
      for (const s of [-1, 1]) b(s * 0.229, 1.586, 0.213, 0.023, 1.294, 0.014, brass);
      b(0, 1.58, 0.22, 0.262, 0.262, 0.033, brass, undefined, 0, 0, 0.785);
      b(0, 1.58, 0.244, 0.162, 0.162, 0.028, '#754133', undefined, 0, 0, 0.785);
    }
  }
  return dressed(kit);
}
export function floorShading(ctx: CanvasRenderingContext2D, pieces: Piece[]) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.scale(64, 64);
  ctx.translate(15, 15);
  for (const p of pieces) {
    const wall = ['door', 'window', 'wall'].includes(p.kind);
    if (!wall && ['wood', 'paving', 'rug', 'chandelier'].includes(p.kind)) continue;
    const x = p.x + (p.side ? 0 : 0.5) + (p.dx ?? 0),
      z = p.z + (wall && !p.side ? 0 : 0.5) + (p.dz ?? 0);
    ctx.save();
    ctx.translate(x, z);
    if (wall) {
      if (p.side) ctx.rotate(Math.PI / 2);
      const shadow = ctx.createLinearGradient(0, -0.806, 0, 0.806);
      shadow.addColorStop(0, '#1c100900');
      shadow.addColorStop(0.5, '#1c1009cc');
      shadow.addColorStop(1, '#1c100900');
      ctx.fillStyle = shadow;
      ctx.fillRect(-0.5, -0.806, 1, 1.612);
      if (p.kind === 'window') {
        ctx.scale(1, 2.2);
        const glow = ctx.createRadialGradient(0, 0, 0.02, 0, 0, 1.1);
        glow.addColorStop(0, '#ffb5456c');
        glow.addColorStop(1, '#ff983300');
        ctx.fillStyle = glow;
        ctx.fillRect(-1.1, -1.1, 2.2, 2.2);
      }
    } else {
      const s = p.scale ?? 1;
      ctx.scale(s * 1.14, s * 0.89);
      const shade = ctx.createRadialGradient(0, 0, 0.11, 0, 0, 0.95);
      shade.addColorStop(0, '#170900d3');
      shade.addColorStop(0.4, '#1a0a0277');
      shade.addColorStop(1, '#17090000');
      ctx.fillStyle = shade;
      ctx.fillRect(-1, -1, 2, 2);
    }
    ctx.restore();
  }
  ctx.restore();
}
