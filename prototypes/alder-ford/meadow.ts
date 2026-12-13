import * as T from 'three';
import { Kit } from './art';

// A repeatable 1.5 m patch. Continue strokes through the opposite border so
// bilinear sampling sees a continuous field even at the closest camera setting.
export function grassLayer() {
  const canvas = document.createElement('canvas'),
    size = 1024;
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!,
    k = new Kit();
  const palette = ['#93874b', '#837e44', '#857a37', '#b8a969', '#6c7131', '#5d662c', '#5e703b', '#a19655'];
  for (let n = 0; n < 3700; n++) {
    const x = k.rand() * size,
      y = k.rand() * size,
      a = k.rand() * 6.28;
    const tall = 9 + 42 * k.rand(),
      dry = k.rand() < 0.08;
    for (let j = 0; j < 5; j++) {
      const angle = a + j * 1.35 + 0.6 * k.rand(),
        l = tall * (0.35 + 0.64 * k.rand()),
        w = 1.6 + 3.1 * k.rand();
      const dx = Math.cos(angle) * l,
        dy = Math.sin(angle) * l;
      const curl = (k.rand() - 0.5) * 0.51,
        color = dry ? '#c2af70' : k.pick(palette);
      const mx = x + 0.52 * dx + curl * dy,
        my = y + 0.52 * dy - curl * dx;
      for (const ox of x < 60 ? [0, size] : x > size - 60 ? [0, -size] : [0])
        for (const oy of y < 60 ? [0, size] : y > size - 60 ? [0, -size] : [0]) {
          c.setTransform(1, 0, 0, 1, ox, oy);
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(mx + (dy * w) / l, my - (dx * w) / l, x + dx, y + dy);
          c.quadraticCurveTo(mx - (dy * w) / l, my + (dx * w) / l, x, y);
          c.fillStyle = color;
          c.fill();
          c.strokeStyle = '#39331998';
          c.lineWidth = 0.85;
          c.stroke();
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(mx, my, x + dx, y + dy);
          c.strokeStyle = '#eee4a271';
          c.stroke();
        }
    }
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
