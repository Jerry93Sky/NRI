import * as T from 'three';
import { Kit, piece } from './art';
import { attachSight } from './sight';
import { cell, edge, groundMap, key, type Kind, type Piece, type Point } from './world';

const load = async (url: string) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
};
const [atlas, tiles, facade] = await Promise.all([
  load(new URL('./village.png', import.meta.url).href),
  load(new URL('./terrain.png', import.meta.url).href),
  load(new URL('./facade.png', import.meta.url).href),
]);
function surface(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas.getContext('2d')!;
}
const faces = [0, 1, 2, 3].map((i) => {
  const c = surface(512),
    s = facade.width / 2;
  c.drawImage(facade, (i % 2) * s + 3, Math.floor(i / 2) * s + 3, s - 6, s - 6, 0, 0, 512, 512);
  const tex = new T.CanvasTexture(c.canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  if (i === 3) tex.repeat.set(2, 1);
  const material = new T.MeshStandardMaterial({ map: tex, color: i === 3 ? '#d4c8bd' : '#eeeeee' });
  attachSight(material);
  return material;
});
const box = new T.BoxGeometry();
function pitched(x: number, z: number, w: number, h: number) {
  const group = new T.Group(),
    kit = new Kit();
  for (const sign of [-1, 1]) {
    const panel = new T.Mesh(box, faces[3]);
    panel.scale.set(w, 0.15, h * 0.61);
    panel.position.set(x, 2.38 + h * 0.17, z + sign * h * 0.25);
    panel.rotation.x = sign * Math.atan(0.68) + (sign < 0 ? Math.PI : 0);
    panel.castShadow = true;
    group.add(panel);
  }
  kit.add(x, 2.42 + 0.34 * h, z, w + 0.1, 0.16, 0.22, '#95442e');
  for (const sign of [-1, 1])
    for (let i = 0; i < 16; i++)
      kit.add(
        x + sign * (w / 2 - 0.25),
        2.27 + (0.34 * h * i) / 16,
        z,
        0.12,
        (0.34 * h) / 16 + 0.02,
        h * 0.94 * (1 - i / 16),
        '#794529',
      );
  group.add(kit.build());
  return group;
}
const icons: Kind[] = [
  'oak',
  'pine',
  'rock',
  'flowers',
  'chapel',
  'house',
  'stall',
  'well',
  'mira',
  'yan',
  'ruta',
  'lamp',
  'chest',
  'barrel',
  'table',
  'reeds',
];
const sizes = [3.35, 3.8, 1.42, 1.14, 5, 4, 2.4, 1.94, 1.55, 1.6, 1.46, 1.74, 1.02, 1.05, 1.68, 1.17];
const textures = icons.map((_, i) => {
  const ctx = surface(304),
    s = atlas.width / 4;
  ctx.drawImage(atlas, (i % 4) * s + 3, Math.floor(i / 4) * s + 3, s - 6, s - 6, 0, 0, 304, 304);
  // Suppress the light matte left in the alpha channel by the atlas.
  const pixels = ctx.getImageData(0, 0, 304, 304),
    d = pixels.data;
  for (let j = 0; j < d.length; j += 4) {
    const min = Math.min(d[j], d[j + 1], d[j + 2]);
    const saturation = Math.max(d[j], d[j + 1], d[j + 2]) - min;
    if (min > (i >= 4 && i <= 7 ? 200 : 145) && saturation < 42) d[j + 3] *= Math.max(0, (195 - min) / 50);
    if (d[j + 3] < 225 && min > 143) d[j + 3] = 0;
    if (d[j + 3] < 255)
      for (let k = 0; k < 3; k++) d[j + k] = Math.max(0, d[j + k] - (255 - d[j + 3]) * 0.65);
  }
  ctx.putImageData(pixels, 0, 0);
  const t = new T.CanvasTexture(ctx.canvas);
  t.colorSpace = T.SRGBColorSpace;
  return t;
});
const pixelsByIcon = textures.map(
  (t) => (t.image as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 304, 304).data,
);
const shadow = surface(96),
  grad = shadow.createRadialGradient(48, 48, 0, 48, 48, 48);
grad.addColorStop(0, '#1c1309ab');
grad.addColorStop(1, '#18100500');
shadow.fillStyle = grad;
shadow.fillRect(0, 0, 96, 96);
const shadowMat = new T.MeshBasicMaterial({
  map: new T.CanvasTexture(shadow.canvas),
  transparent: true,
  depthWrite: false,
});
const plane = new T.PlaneGeometry();
const spriteMats = textures.map((map) => new T.SpriteMaterial({ map, alphaTest: 0.67, transparent: false }));
spriteMats.forEach(attachSight);
export function tint(night: boolean) {
  for (const [i, mat] of spriteMats.entries())
    mat.color.set(night ? (i >= 8 && i <= 11 ? '#ffdab1' : '#aabbdf') : '#ffffff');
}
export function icon(kind: Kind) {
  const i = icons.indexOf(kind);
  return i < 0 ? '' : '<img alt="" src="' + thumbs[i] + '">';
}
const thumbs = textures.map((t) => {
  const c = surface(72);
  c.drawImage(t.image as HTMLCanvasElement, 0, 0, 72, 72);
  return c.canvas.toDataURL();
});
export function model(p: Piece, open = false, low = false) {
  if (edge(p.kind) && !low && !open) {
    const group = new T.Group();
    const mesh = new T.Mesh(box, faces[p.kind === 'door' ? 1 : p.kind === 'window' ? 2 : 0]);
    mesh.scale.set(1.002, 2.3, 0.175);
    mesh.position.y = 1.15;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    group.position.set(p.x + (p.side ? 0 : 0.5), 0, p.z + (p.side ? 0.5 : 0));
    group.rotation.y = p.side ? Math.PI / 2 : 0;
    return group;
  }
  const index = icons.indexOf(p.kind);
  if (index < 0 || (p.kind === 'chest' && open)) return piece(p, open, low);
  const group = new T.Group(),
    s = sizes[index] * (index < 4 ? 1 + 0.13 * Math.sin(p.x * 87 + p.z * 333) : 1);
  const sprite = new T.Sprite(spriteMats[index]);
  sprite.raycast = function (ray, hits) {
    const candidates: T.Intersection[] = [];
    T.Sprite.prototype.raycast.call(this, ray, candidates);
    for (const hit of candidates) {
      const uv = hit.uv;
      if (
        uv &&
        pixelsByIcon[index][4 * (Math.floor(uv.x * 304) + 304 * Math.floor((1 - uv.y) * 304)) + 3] > 170
      )
        hits.push(hit);
    }
  };
  sprite.scale.set(s, s, 1);
  sprite.center.set(0.5, index === 4 || index === 5 ? 0.13 : 0.055);
  sprite.position.y = 0.045;
  const sh = new T.Mesh(plane, shadowMat);
  sh.rotation.x = -Math.PI / 2;
  sh.scale.set(s * 0.87, s * 0.62, 1);
  sh.position.y = 0.026;
  sh.raycast = () => {};
  group.add(sprite, sh);
  group.position.set(p.x + 0.5, 0, p.z + 0.5);
  return group;
}

const unit = 64,
  ctx = surface(30 * unit);
const map = new T.CanvasTexture(ctx.canvas);
map.colorSpace = T.SRGBColorSpace;
map.anisotropy = 4;
const material = new T.MeshStandardMaterial({ map, roughness: 1 });
attachSight(material);
export const field = new T.Mesh(new T.PlaneGeometry(30, 30), material);
field.rotation.x = -Math.PI / 2;
field.receiveShadow = true;
const swatches = ['grass', 'road', 'water', 'paving'].map((_, i) => {
  const c = surface(unit * 6),
    s = tiles.width / 2;
  c.drawImage(
    tiles,
    (i % 2) * s + 3,
    Math.floor(i / 2) * s + 3,
    s - 6,
    s - 6,
    0,
    0,
    c.canvas.width,
    c.canvas.height,
  );
  return ctx.createPattern(c.canvas, 'repeat')!;
});
export function paint(pieces: Piece[]) {
  const ground = groundMap(pieces);
  const k = new Kit();
  ctx.fillStyle = swatches[0];
  ctx.fillRect(0, 0, 1920, 1920);
  for (const kind of ['road', 'water', 'paving', 'wood', 'bridge'] as const) {
    for (const p of pieces) {
      if (p.kind !== kind) continue;
      const x = (p.x + 15) * unit,
        z = (p.z + 15) * unit;
      ctx.fillStyle = swatches[kind === 'road' ? 1 : kind === 'water' ? 2 : 3];
      if (kind === 'road') {
        ctx.beginPath();
        ctx.roundRect(x - 5, z - 5, 74, 74, 18);
        ctx.fill();
        for (let n = 0; n < 100; n++) ctx.fillRect(x + k.rand() * 82 - 9, z + k.rand() * 82 - 9, 3, 3);
      } else if (kind === 'wood') {
        for (let j = 0; j < 5; j++) {
          ctx.fillStyle = k.pick(['#845335', '#996342', '#935c3b', '#a77148']);
          ctx.fillRect(x, z + j * 13, 64, 13);
          ctx.fillStyle = '#452b20';
          ctx.fillRect(x, z + j * 13, 64, 1);
          ctx.fillRect(x, z + j * 13, 1, 13);
          for (let b = 0; b < 6; b++) {
            ctx.fillStyle = '#452b2028';
            ctx.fillRect(x + k.rand() * 32, z + j * 13 + k.rand() * 12, k.rand() * 32, 1);
          }
        }
      } else ctx.fillRect(x, z, 64, 64);
      if (kind === 'bridge' || kind === 'water') {
        for (const [dx, dz] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ]) {
          const neighbor = ground.get(cell(p) + dx + dz * 32);
          if (kind === 'bridge' && neighbor === 'water') {
            for (let j = -1; j <= 1; j++)
              k.add(
                p.x + 0.5 + dx * 0.44 + dz * j * 0.33,
                0.15,
                p.z + 0.5 + dz * 0.44 + dx * j * 0.33,
                dx ? 0.16 : 0.32,
                0.3,
                dx ? 0.32 : 0.16,
                k.pick(['#ab9274', '#c7b59d', '#beac91']),
              );
          } else if (kind === 'water' && neighbor !== 'water' && neighbor !== 'bridge') {
            for (let j = 0; j < 5; j++) {
              ctx.fillStyle = k.pick(['#b9aa89', '#988c70', '#696956']);
              ctx.beginPath();
              ctx.arc(
                x + 32 + dx * 32 + dz * (j * 13 - 26),
                z + 32 + dz * 32 + dx * (j * 13 - 26),
                4 + k.rand() * 6,
                0,
                7,
              );
              ctx.fill();
              ctx.strokeStyle = '#48382488';
              ctx.stroke();
            }
          }
        }
      }
    }
  }
  map.needsUpdate = true;
  return k.build();
}

// Connected rectangular plank floors receive a roof only when fully enclosed.
export function rooms(map: Piece[]) {
  const floors = new Set(map.filter((p) => p.kind === 'wood').map(cell));
  const walls = new Set(map.filter((p) => edge(p.kind)).map(key));
  const result: { tiles: Set<number>; border: Set<string>; roof: T.Group }[] = [];
  for (const start of map) {
    if (!floors.delete(cell(start))) continue;
    const q: Point[] = [start];
    for (const p of q)
      for (const d of [
        { x: 1, z: 0 },
        { x: -1, z: 0 },
        { x: 0, z: 1 },
        { x: 0, z: -1 },
      ]) {
        const n = { x: p.x + d.x, z: p.z + d.z };
        if (floors.delete(cell(n))) q.push(n);
      }
    const xs = q.map((p) => p.x),
      zs = q.map((p) => p.z),
      x = Math.min(...xs),
      z = Math.min(...zs),
      w = Math.max(...xs) + 1 - x,
      h = Math.max(...zs) + 1 - z;
    if (w * h !== q.length) continue;
    const border = new Set<string>();
    for (let i = x; i < x + w; i++) for (const a of [z, z + h]) border.add(i + ':' + a + ':h');
    for (let j = z; j < z + h; j++) for (const a of [x, x + w]) border.add(a + ':' + j + ':v');
    if ([...border].some((k) => !walls.has(k))) continue;
    result.push({
      tiles: new Set(q.map(cell)),
      border,
      roof: pitched(x + w / 2, z + h / 2, w + 0.5, h + 0.5),
    });
  }
  return result;
}
