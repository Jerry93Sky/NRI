import * as T from 'three';
import { Kit, piece } from './art';
import { attachSight } from './sight';
import {
  terrain as terrainType,
  extras,
  cell,
  edge,
  groundMap,
  key,
  type Kind,
  type Piece,
  type Point,
} from './world';

const load = async (url: string) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
};
const [original, tiles, facade, indoor, outdoor] = await Promise.all([
  load(new URL('./village.png', import.meta.url).href),
  load(new URL('./terrain.png', import.meta.url).href),
  load(new URL('./facade.png', import.meta.url).href),
  load(new URL('./indoor.png', import.meta.url).href),
  load(new URL('./outdoor.png', import.meta.url).href),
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
  ...extras,
];
const sizes = [
  3.35, 3.8, 1.42, 1.14, 5, 4, 2.4, 1.94, 1.55, 1.6, 1.46, 1.74, 1.02, 1.05, 1.68, 1.17, 1, 1.35, 1.35, 2.1,
  1.9, 1.85, 1.65, 1, 2.1, 1.4, 1.15, 1.7, 1.92, 1.25, 1.56, 1.35, 3.8, 3.4, 3.7, 3.1, 2.5, 2.4, 1.6, 1.8,
  2.7, 1.4, 1.9, 4.6, 1.85, 1, 1.22, 2.3,
];
const textures = icons.map((_, i) => {
  const atlas = [original, indoor, outdoor][Math.floor(i / 16)];
  const ctx = surface(304),
    s = atlas.width / 4;
  ctx.drawImage(
    atlas,
    (i % 4) * s + 3,
    (Math.floor((i % 16) / 4) * atlas.height) / 4 + 3,
    s - 6,
    atlas.height / 4 - 6,
    0,
    0,
    304,
    304,
  );
  // Suppress the light matte left in the alpha channel by the atlas.
  const pixels = ctx.getImageData(0, 0, 304, 304),
    d = pixels.data;
  if (i < 16)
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
const flipped = spriteMats.map((mat) => {
  const m = mat.clone();
  m.map = mat.map!.clone();
  m.map.repeat.x = -1;
  m.map.offset.x = 1;
  m.map.needsUpdate = true;
  return m;
});
spriteMats.concat(flipped).forEach(attachSight);
export function tint(night: boolean) {
  for (const [i, mat] of spriteMats.entries())
    flipped[i].color.copy(mat.color.set(night ? (i >= 8 && i <= 11 ? '#ffdab1' : '#aabbdf') : '#ffffff'));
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
    s = (p.scale ?? 1) * sizes[index] * (index < 4 ? 1 + 0.13 * Math.sin(p.x * 87 + p.z * 333) : 1);
  const sprite = new T.Sprite(spriteMats[index]);
  sprite.raycast = function (ray, hits) {
    const candidates: T.Intersection[] = [];
    T.Sprite.prototype.raycast.call(this, ray, candidates);
    for (const hit of candidates) {
      const uv = hit.uv;
      if (
        uv &&
        pixelsByIcon[index][
          4 * (Math.floor((p.flip ? 1 - uv.x : uv.x) * 304) + 304 * Math.floor((1 - uv.y) * 304)) + 3
        ] > 170
      )
        hits.push(hit);
    }
  };
  sprite.scale.set(s, s, 1);
  if (p.flip) {
    sprite.material = flipped[index];
  }
  sprite.center.set(0.5, index === 4 || index === 5 ? 0.13 : 0.055);
  sprite.position.y = p.kind === 'chandelier' ? 1.1 : 0.045;
  const sh = new T.Mesh(plane, shadowMat);
  sh.rotation.x = -Math.PI / 2;
  sh.scale.set(s * 0.87, s * 0.62, 1);
  sh.position.y = 0.026;
  sh.raycast = () => {};
  group.add(sprite, sh);
  group.position.set(p.x + 0.5, 0, p.z + 0.5);
  return group;
}

const shoreStone = new T.DodecahedronGeometry(1, 0);
const unit = 64,
  ctx = surface(30 * unit);
const map = new T.CanvasTexture(ctx.canvas);
map.colorSpace = T.SRGBColorSpace;
map.anisotropy = 4;
const material = new T.MeshStandardMaterial({ map, roughness: 1 });
attachSight(material);
const gridOn = { value: 0 };
export function showGrid(on: boolean) {
  gridOn.value = Number(on);
}
const sightHook = material.onBeforeCompile;
material.onBeforeCompile = (shader, renderer) => {
  sightHook.call(material, shader, renderer);
  shader.uniforms.gridOn = gridOn;
  shader.fragmentShader =
    'uniform float gridOn;\n' +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
 vec2 distGrid=abs(fract(worldXZ+.5)-.5)/max(fwidth(worldXZ),vec2(.0001));
 float line=1.-smoothstep(.0,.85,min(distGrid.x,distGrid.y));
 if(diffuseColor.a<.5)outgoingLight=vec3(.012,.018,.032)+.017*exp(-length(worldXZ)*.18);
 outgoingLight=mix(outgoingLight,vec3(.95,.83,.5),line*.34*gridOn);
 #include <opaque_fragment>`,
    );
};
export const field = new T.Mesh(new T.PlaneGeometry(30, 30, 120, 120), material);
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
export function paint(pieces: Piece[], interior = false) {
  const ground = groundMap(pieces);
  const k = new Kit();
  ctx.clearRect(0, 0, 1920, 1920);
  if (!interior) {
    ctx.fillStyle = swatches[0];
    ctx.fillRect(0, 0, 1920, 1920);
  }
  for (const kind of ['road', 'water', 'paving', 'wood', 'bridge'] as const) {
    for (const p of pieces) {
      if (p.kind !== kind) continue;
      const x = (p.x + 15) * unit,
        z = (p.z + 15) * unit;
      ctx.fillStyle = swatches[kind === 'road' ? 1 : kind === 'water' ? 2 : 3];
      if (kind === 'road') {
        ctx.beginPath();
        ctx.roundRect(x - 6, z - 6, 76, 76, 26);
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
              const r = 0.055 + k.rand() * 0.14,
                offset = 0.45 + k.rand() * 0.19;
              k.add(
                p.x + 0.5 + dx * offset + dz * (j - 2) * 0.2,
                -0.085,
                p.z + 0.5 + dz * offset + dx * (j - 2) * 0.2,
                r * 1.35,
                r,
                r,
                k.pick(['#796e60', '#98917d', '#797864', '#a79c83']),
                shoreStone,
                k.rand(),
                k.rand(),
              );
              ctx.fillStyle = k.pick(['#897857', '#878364', '#696956']);
              ctx.beginPath();
              ctx.arc(
                x + 32 + dx * 32 + dz * (j * 13 - 26),
                z + 32 + dz * 32 + dx * (j * 13 - 26),
                2 + k.rand() * 5,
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

// Inspection view only. Render the same authored footprints at separated heights.
export function section(layers: Piece[][], angle: number) {
  const group = new T.Group();
  const marks: Point[] = [];
  for (const [i, layer] of layers.entries()) {
    const deck = new T.Group(),
      kit = new Kit();
    const floor = new Set(
      layer.filter((p) => p.kind === 'wood' || (i !== 1 && p.kind === 'paving')).map(cell),
    );
    for (const p of layer) {
      if (terrainType(p.kind)) {
        if (!floor.has(cell(p))) continue;
        marks.push(p);
        kit.add(p.x + 0.5, -0.13, p.z + 0.5, 1, 0.23, 1, '#563823');
        for (let j = 0; j < 5; j++)
          kit.add(
            p.x + 0.5,
            -0.015,
            p.z + 0.1 + j * 0.2,
            0.996,
            0.035,
            0.194,
            kit.pick(i === 0 ? ['#8f8074', '#76645b'] : ['#a27350', '#815036', '#955c36']),
          );
        continue;
      }
      if (!floor.has(cell(p)) && !(edge(p.kind) && floor.has(cell(p) - (p.side ? 1 : 32)))) continue;
      const front =
        edge(p.kind) && (floor.has(cell(p)) ? -1 : 1) * (p.side ? Math.sin(angle) : Math.cos(angle)) > 0;
      const item = model(p, false, front && p.kind === 'wall');
      if (front && p.kind !== 'wall') item.scale.y = 0.35;
      deck.add(item);
      if (p.kind === 'stairs')
        for (let j = 0; j < 16; j++) kit.add(p.x + 0.5, j * 0.4, p.z + 0.5, 0.045, 0.23, 0.045, '#ffb33a');
    }
    deck.add(kit.build());
    deck.position.y = 0.35 + i * 6.4;
    group.add(deck);
  }
  const center = new T.Vector3(0, 6.6, 0);
  if (marks.length) {
    const xs = marks.map((p) => p.x),
      zs = marks.map((p) => p.z);
    center.x = (Math.min(...xs) + Math.max(...xs) + 1) / 2;
    center.z = (Math.min(...zs) + Math.max(...zs) + 1) / 2;
  }
  return { group, center };
}
