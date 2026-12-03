import type { ObstacleFields, SceneLighting } from '@nri/contracts/geometry';

type Band = [number, number, number, number];
type Barrier = Band | [...Band, 'WINDOW' | 'DOOR' | 'SECRET'];
type SceneArt = {
  title: string;
  floor: string;
  pattern: string;
  furniture: string;
  barriers: Barrier[];
  lighting: SceneLighting;
};

export const alphaAdventureTitle = 'На краю прилива · EVERDOOR';
export const alphaAdventureDescription = 'Ночью сигнальный огонь пропал. Путь от берегового тракта к машинному залу ведёт через затопленную станцию. Верните свет и решите, что делать с тем, кто его погасил.';
export const mapWidth = 1152;
export const mapHeight = 864;
export const cellSize = 48;

const lantern = (id: string, x: number, y: number) => ({
  id, position: { x, y }, radius: 260, tint: '#ffc286', intensity: 0.9,
});
const day: SceneLighting = { ambient: 'DAY', lights: [] };

export const alphaScenes: SceneArt[] = [
  {
    title: '1 · Береговой тракт',
    floor: '#30463b',
    pattern: '<circle cx="7" cy="12" r="2" fill="#91a276"/><ellipse cx="46" cy="55" rx="4" ry="3" fill="#142d2c"/>',
    furniture: '<path d="M-50 610 Q330 305 515 486 T1210 390" fill="none" stroke="#1b312f" stroke-width="234"/><path d="M-50 610 Q330 305 515 486 T1210 390" fill="none" stroke="#968165" stroke-width="180"/><path d="M-60 725 Q320 676 390 812 T745 870" fill="none" stroke="#43797c" stroke-width="134"/><g fill="#203932" stroke="#688076" stroke-width="4"><circle cx="97" cy="188" r="68"/><circle cx="202" cy="122" r="55"/><circle cx="855" cy="677" r="75"/><circle cx="961" cy="742" r="66"/></g>',
    barriers: [[96, 296, 413, 296]],
    lighting: day,
  },
  {
    title: '2 · Смотровая станция',
    floor: '#665042',
    pattern: '<path d="M0 0H72 M0 36H72 M36 0v36" stroke="#302527" stroke-width="2"/><path d="M12 16h23m8 35h15" stroke="#8e7359" stroke-width="2"/>',
    furniture: '<g fill="#8f6c4a" stroke="#351f21" stroke-width="7"><rect x="134" y="146" width="237" height="101" rx="17"/><rect x="725" y="156" width="193" height="87" rx="9"/><rect x="721" y="606" width="279" height="122" rx="28"/></g><path d="M158 196H343M752 198H890M758 655H968" stroke="#d4ae73" stroke-width="5"/>',
    barriers: [[576, 48, 576, 240], [576, 240, 576, 336, 'WINDOW'], [576, 336, 576, 432],
      [576, 432, 576, 528, 'DOOR'], [576, 528, 576, 816]],
    lighting: day,
  },
  {
    title: '3 · Подземный машинный зал',
    floor: '#39424c',
    pattern: '<path d="M0 0H72 M0 36H72 M36 0v36" stroke="#242a32" stroke-width="2"/><path d="M8 16h18m13 38h20" stroke="#55545d" stroke-width="2"/>',
    furniture: '<g fill="#264950" stroke="#101c29" stroke-width="8"><rect x="84" y="78" width="244" height="171" rx="23"/><rect x="841" y="597" width="203" height="170" rx="28"/></g><g fill="none" stroke="#69868a" stroke-width="5"><path d="M111 103q112 39 186 0m-186 47q112 39 186 0m-186 47q112 39 186 0"/><circle cx="876" cy="256" r="109"/><circle cx="876" cy="256" r="80"/></g><path d="M874 177V334M795 256H953" stroke="#aa8c58" stroke-width="11"/>',
    barriers: [[576, 48, 576, 384], [576, 384, 576, 480, 'DOOR'], [576, 480, 576, 672],
      [576, 672, 576, 744, 'SECRET'], [576, 744, 576, 816]],
    lighting: { ambient: 'NIGHT', lights: [
      lantern('7a73b051-3c22-4ec8-8aa2-cdd335d501bb', 460, 412),
      lantern('08dc5841-d61b-4a05-95f5-6d3da9103c27', 815, 403),
    ] },
  },
];

export function alphaObstacles(scene: SceneArt): ObstacleFields[] {
  const bounds: Barrier[] = [[48, 48, 1104, 48], [1104, 48, 1104, 816], [1104, 816, 48, 816], [48, 816, 48, 48]];
  return [...bounds, ...scene.barriers].map(([x, y, endX, endY, variant]) => ({
    start: { x, y }, end: { x: endX, y: endY },
    kind: variant === 'WINDOW' ? 'WINDOW' : variant ? 'DOOR' : 'WALL',
    doorState: variant && variant !== 'WINDOW' ? 'CLOSED' : null,
    visibility: variant === 'SECRET' ? 'SECRET' : 'STANDARD',
    blocksMovement: true, blocksVision: variant !== 'WINDOW',
  }));
}

export function drawAlphaMap(scene: SceneArt) {
  const walls = alphaObstacles(scene).map(({ start, end, kind, visibility }) => {
    const color = kind === 'WINDOW' ? '#85aeb7' : kind === 'DOOR' && visibility === 'STANDARD' ? '#a37b49' : '#24262a';
    return `<path d="M${start.x} ${start.y}L${end.x} ${end.y}" stroke="${color}" stroke-width="13"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${mapWidth}" height="${mapHeight}">
    <defs><pattern id="texture" width="72" height="72" patternUnits="userSpaceOnUse">${scene.pattern}</pattern></defs>
    <rect width="100%" height="100%" fill="${scene.floor}"/><rect width="100%" height="100%" fill="url(#texture)"/>
    ${scene.furniture}${walls}</svg>`;
}
