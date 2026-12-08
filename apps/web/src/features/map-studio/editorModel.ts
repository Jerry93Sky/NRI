import { simpleRoom } from '@nri/contracts/map-studio';
import { eraseStroke } from './eraseStroke';
import { fitMapPoint, layerKinds, mapRouteSamples, mapRouteWidths, mapLimits, newMap, splitMapBarrier, type MapBarrier, type MapDocument, type MapElement, type MapMaterial, type MapPoint, type MapProp } from '@nri/contracts/map-studio';
import { mapNoise, mapPropArt } from '@nri/contracts/map-art';

import { moveAttachedOpening, roomSelection } from './openingEditing';

export const tools = ['select', 'pan', 'brush', 'erase', 'fill', 'sample', 'road', 'water', 'wall', 'room', 'polygonRoom', 'door', 'window', 'object', 'scatter', 'light'] as const;
export type MapTool = typeof tools[number] | 'prefab' | 'building' | 'stairs';
export const uid = () => crypto.randomUUID();
export const preferredLayer: Partial<Record<MapTool, typeof layerKinds[number]>> = {
  brush: 'TERRAIN', erase: 'TERRAIN', fill: 'TERRAIN', sample: 'TERRAIN', road: 'ROADS', water: 'WATER',
  wall: 'WALLS', room: 'FLOORS', polygonRoom: 'FLOORS', door: 'OPENINGS', window: 'OPENINGS', object: 'NATURE', scatter: 'NATURE', light: 'LIGHTING',
};
export const dist = (a: MapPoint, b: MapPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const offset = (p: MapPoint, dx: number, dy: number) => ({ x: p.x + dx, y: p.y + dy });
const position = (item: MapElement) => item.kind === 'PROP' ? item.at : item.kind === 'BARRIER'
  ? { x: (item.obstacle.start.x + item.obstacle.end.x) / 2, y: (item.obstacle.start.y + item.obstacle.end.y) / 2 }
  : item.points[0]!;
export { position as itemPosition };

function nearestDistance(p: MapPoint, a: MapPoint, b: MapPoint) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
}

function contains(points: MapPoint[], p: MapPoint) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]!, b = points[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function hitElement(item: MapElement, p: MapPoint, tolerance: number) {
  if (item.kind === 'PROP') {
    const angle = -item.rotation * Math.PI / 180;
    const dx = p.x - item.at.x, dy = p.y - item.at.y;
    return Math.abs(dx * Math.cos(angle) - dy * Math.sin(angle)) <= item.width / 2 + tolerance &&
      Math.abs(dx * Math.sin(angle) + dy * Math.cos(angle)) <= item.depth / 2 + tolerance;
  }
  if (item.kind === 'BARRIER') return nearestDistance(p, item.obstacle.start, item.obstacle.end) <= tolerance + item.thickness / 2;
  if (item.kind === 'AREA') return contains(item.points, p);
  if (item.kind === 'PATH' && item.edge) {
    const samples = mapRouteSamples(item.points, item.smooth);
    const widths = mapRouteWidths(samples, item.width, item.edge.widthEnd);
    return samples.some((a, i) => {
      const b = samples[i + 1] ?? a;
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((p.x-a.x)*dx + (p.y-a.y)*dy) / (dx*dx + dy*dy || 1)));
      return nearestDistance(p, a, b) <= (widths[i]! + ((widths[i+1] ?? widths[i]!) - widths[i]!) * t) / 2 + tolerance;
    });
  }
  return item.points.some((a, i) => nearestDistance(p, a, item.points[i + 1] ?? a) <= item.width / 2 + tolerance);
}

export function moveElements(doc: MapDocument, ids: Set<string>, dx: number, dy: number): MapDocument {
  ids = roomSelection(doc, ids);
  if (ids.size === 1) {
    const opened = moveAttachedOpening(doc, [...ids][0]!, dx, dy);
    if (opened) return opened;
  }
  const locked = new Set(doc.layers.filter(layer => layer.locked).map(layer => layer.id));
  const items = doc.elements.filter(item => ids.has(item.id) && !locked.has(item.layer));
  const lights = doc.lighting.lights.filter(light => ids.has(light.id) && !locked.has('LIGHTING'));
  if (!items.length && !lights.length) return doc;
  const points = items.flatMap(item => item.kind === 'PROP' ? [item.at] : item.kind === 'BARRIER' ? [item.obstacle.start, item.obstacle.end] : item.points);
  points.push(...lights.map(light => light.position));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x); minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x); maxY = Math.max(maxY, point.y);
  }
  const x = Math.max(-minX, Math.min(dx, doc.width - maxX));
  const y = Math.max(-minY, Math.min(dy, doc.height - maxY));
  if (!x && !y) return doc;
  return { ...doc, lighting: { ...doc.lighting, lights: doc.lighting.lights.map(light =>
    !locked.has('LIGHTING') && ids.has(light.id) ? { ...light, position: offset(light.position, x, y) } : light) }, elements: doc.elements.map(item => {
    if (!ids.has(item.id) || locked.has(item.layer)) return item;
    const move = (p: MapPoint) => offset(p, x, y);
    if (item.kind === 'PROP') return { ...item, at: move(item.at) };
    if (item.kind === 'BARRIER') return { ...item, obstacle: { ...item.obstacle, start: move(item.obstacle.start), end: move(item.obstacle.end) } };
    return { ...item, points: item.points.map(move) };
  }) };
}

export function placeProp(asset: MapProp, at: MapPoint, layer: typeof layerKinds[number], scale = 1, rotation = 0): Extract<MapElement, { kind: 'PROP' }> {
  const art = mapPropArt[asset];
  return { id: uid(), kind: 'PROP', asset, at, layer, width: art.width * scale, depth: art.depth * scale, elevation: art.rise * scale, rotation, order: 0 };
}

function wall(start: MapPoint, end: MapPoint, layer: typeof layerKinds[number] = 'WALLS'): MapBarrier {
  return { id: uid(), kind: 'BARRIER', layer, elevation: 52, thickness: 8, obstacle: {
    start, end, kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksMovement: true, blocksVision: true,
  } };
}

function outline(a: MapPoint, b: MapPoint) {
  return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
}

export function addRoom(a: MapPoint, b: MapPoint, floor: MapMaterial, layer: typeof layerKinds[number]) {
  return roomFromPoints(outline(a, b), floor, layer);
}

function roomFromPoints(points: MapPoint[], floor: MapMaterial, layer: typeof layerKinds[number]) {
  const roomId = uid();
  return [{ id: roomId, roomId, kind: 'AREA', material: floor, layer, points } satisfies MapElement,
    ...points.map((p, i) => ({ ...wall(p, points[(i + 1) % points.length]!), roomId }))];
}

type Settings = {
  route?: { widthEnd: number; feather: number; shoulder: MapMaterial } | undefined;
  scatter?: { choices: MapProp[]; spacing: number; scale: number; rotate: boolean; allowed?: (p: MapPoint) => boolean } | undefined;
  tool: MapTool; layer: typeof layerKinds[number]; material: MapMaterial; asset: MapProp; width: number; opacity: number; soft: boolean; square: boolean; smooth: boolean; density: number; lightTint: string; lightIntensity: number };
export function applyMapTool(doc: MapDocument, points: MapPoint[], settings: Settings): MapDocument {
  const [first] = points;
  const last = points.at(-1);
  if (!first || !last) return doc;
  const { tool, layer, material, asset, width, opacity, soft, square, smooth, density, lightTint, lightIntensity } = settings;
  if (doc.layers.find(item => item.id === layer)?.locked) return doc;
  const add = (elements: MapElement[]) => elements.length && doc.elements.length + elements.length <= mapLimits.elements
    ? { ...doc, elements: [...doc.elements, ...elements] } : doc;
  switch (tool) {
    case 'brush':
      return add([{ id: uid(), kind: 'STROKE', layer, points: points.slice(0, 256), material, width, opacity, soft, square }]);
    case 'erase': {
      const elements = doc.elements.flatMap((item): MapElement[] => {
        if (item.kind !== 'STROKE' || item.layer !== layer || item.locked) return [item];
        return eraseStroke(item.points, points, width / 2).map((part, index) => ({ ...item, points: part, id: index ? uid() : item.id }));
      });
      return elements.length <= mapLimits.elements ? { ...doc, elements } : doc;
    }
    case 'fill': {
      if (dist(first, last) >= 8) {
        return add([{ id: uid(), kind: 'AREA', layer, points: outline(first, last), material }]);
      }
      const target = doc.elements.findLast(item => item.layer === layer &&
        (item.kind === 'STROKE' || item.kind === 'PATH' || item.kind === 'AREA') && hitElement(item, first, 0));
      if (!target) return layer === 'TERRAIN' ? { ...doc, ground: material } : doc;
      if (target.locked) return doc;
      const elements = doc.elements.map(item => item === target ? { ...item, material, resourceId: undefined } : item);
      return { ...doc, elements };
    }
    case 'road':
    case 'water':
      return points.length > 1 && dist(first, last) >= 1 ? add([{ id: uid(), kind: 'PATH', layer, points: points.slice(0, 128),
        material: tool === 'water' && material !== 'deepWater' ? 'shallows' : material, width, smooth, ...(settings.route && {edge: settings.route}) }]) : doc;
    case 'wall': {
      const snapped = points.map(p => fitMapPoint(p, doc));
      const vertices = doc.grid.snap ? [snapped[0]!, snapped.at(-1)!] : snapped;
      return add(vertices.slice(1).flatMap((point, i) => dist(vertices[i]!, point) >= 1 ? [wall(vertices[i]!, point, layer)] : []));
    }
    case 'polygonRoom': {
      const corners = points.map(p => fitMapPoint(p, doc));
      if (!simpleRoom(corners) || doc.layers.find(l => l.id === 'WALLS')?.locked) return doc;
      return add(roomFromPoints(corners, material, layer));
    }
    case 'room': {
      const a = fitMapPoint(first, doc), b = fitMapPoint(last, doc);
      return Math.min(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= 8 && !doc.layers.find(item => item.id === 'WALLS')?.locked
        ? add(addRoom(a, b, material, layer)) : doc;
    }
    case 'door':
    case 'window': {
      const locked = new Set(doc.layers.filter(item => item.locked).map(item => item.id));
      const walls = doc.elements.filter((item): item is MapBarrier => item.kind === 'BARRIER' && item.obstacle.kind === 'WALL' && !item.locked && !locked.has(item.layer));
      const nearest = walls.map(item => ({ item, distance: nearestDistance(last, item.obstacle.start, item.obstacle.end) })).sort((a, b) => a.distance - b.distance)[0];
      if (!nearest || nearest.distance > Math.max(12, doc.grid.size / 3) || doc.elements.length + 2 > mapLimits.elements) return doc;
      const opened = splitMapBarrier(nearest.item, last, tool === 'door' ? 'DOOR' : 'WINDOW', Math.min(52, doc.grid.size * .75), uid);
      return opened ? { ...doc, elements: doc.elements.flatMap(item => item.id === nearest.item.id ? opened : [item]) } : doc;
    }
    case 'object': return add([placeProp(asset, fitMapPoint(last, doc), layer)]);
    case 'scatter': {
      const random = mapNoise(doc.seed + Math.round(first.x * 23 + first.y * 41) + doc.elements.length);
      const options = settings.scatter;
      const choices = options?.choices.length ? options.choices : [asset];
      const prior = doc.elements.filter(item => item.kind === 'PROP' && item.layer === layer).map(item => position(item));
      const spacing = options?.spacing ?? Math.max(8, mapPropArt[asset].width * .42);
      const spots: MapPoint[] = [];
      for (let i = 0; i < Math.min(600, density * 15) && spots.length < density; i++) {
        const angle = random() * Math.PI * 2, radius = Math.sqrt(random()) * width / 2;
        const point = offset(last, Math.cos(angle) * radius, Math.sin(angle) * radius);
        if (point.x < 0 || point.x > doc.width || point.y < 0 || point.y > doc.height || options?.allowed && !options.allowed(point)) continue;
        if (spots.every(p => dist(p, point) >= spacing) && prior.every(p => dist(p, point) >= spacing)) spots.push(point);
      }
      return add(spots.map(p => {
        const kind = choices[Math.floor(random() * choices.length)]!;
        const scale = 1 + (random() * 2 - 1) * (options?.scale ?? .28);
        return placeProp(kind, p, layer, scale, options?.rotate === false ? 0 : Math.round(random() * 360));
      }));
    }
    case 'light':
      return doc.lighting.lights.length >= 16 ? doc : { ...doc, lighting: { ...doc.lighting,
        lights: [...doc.lighting.lights, { id: uid(), position: fitMapPoint(last, doc), radius: Math.max(16, Math.round(width)), tint: lightTint, intensity: lightIntensity }] } };
    default: return doc;
  }
}

export const starterMaps = [
  { title: 'The Old Forest Road', ru: 'Старая лесная дорога', description: 'A wooden crossing and a campsite along a forest track.' },
  { title: 'The Forgotten Clearing', ru: 'Забытая поляна', description: 'A trail, stone ruins and a fire at dusk.' },
  { title: 'The Hollow Vault', ru: 'Подземелье Пустого Свода', description: 'Connected rooms, lanterns and doors with different states.' },
  { title: 'Brookhaven Village', ru: 'Деревня Брукхейвен', description: 'Six buildings around a well and riverside square.' },
  { title: 'The Lantern and Trough', ru: 'Таверна «Фонарь и поилка»', description: 'A road inn with a common room, kitchen, storeroom and stable yard.' },
] as const;

export function starterMap(index: number, ru = false): MapDocument {
  const sample = starterMaps[index] ?? starterMaps[0];
  const doc = { ...newMap(ru ? sample.ru : sample.title, 1200, 900), description: sample.description, seed: 319 + index };
  const use = (asset: MapProp, x: number, y: number, layer: typeof layerKinds[number], scale = 1, rotation = 0) => {
    const placed = placeProp(asset, { x, y }, layer, scale, rotation);
    if (placed.kind === 'PROP' && asset === 'boulder') placed.finish = 'painted';
    if (placed.kind === 'PROP' && asset === 'oak' && index === 1) placed.finish = 'autumn';
    doc.elements.push(placed);
  };
  const trail = (material: MapMaterial, width: number, points: number[][], layer: typeof layerKinds[number] = 'ROADS') =>
    doc.elements.push({ kind: 'PATH', material, width, points: points.map(([x, y]) => ({ x: x!, y: y! })), smooth: true, layer, id: uid() });
  const light = (x: number, y: number, radius: number) => doc.lighting.lights.push({ id: uid(), position: { x, y }, tint: '#ffc37d', radius, intensity: .9 });
  const room = (x: number, y: number, w: number, h: number, material: MapMaterial, door: 'CLOSED' | 'LOCKED' | 'SECRET' = 'CLOSED', window = false) => {
    const [floor, north, east, south, west] = addRoom({ x, y }, { x: x + w, y: y + h }, material, 'FLOORS') as [MapElement, MapBarrier, MapBarrier, MapBarrier, MapBarrier];
    const opening = splitMapBarrier(south, { x: x + w / 2, y: y + h }, 'DOOR', 38, uid)!;
    opening[1]!.obstacle.doorState = door === 'LOCKED' ? 'LOCKED' : 'CLOSED';
    if (door === 'SECRET') opening[1]!.obstacle.visibility = 'SECRET';
    doc.elements.push(floor, north, east, ...opening, ...(window ? splitMapBarrier(west, { x, y: y + h / 2 }, 'WINDOW', 31, uid)! : [west]));
    return floor.id;
  };
  if (index < 2) {
    const random = mapNoise(doc.seed);
    doc.ground = index ? 'litter' : 'grass';
    for (let i = 0; i < 145; i++) {
      const x = 25 + random() * 1150, y = 24 + random() * 850;
      if (index ? Math.hypot(x - 600, y - 440) < 305 : Math.abs(y - (660 - x * .38)) < 115 || Math.abs(x - 630) < 75) continue;
      const assets: MapProp[] = ['oak', 'pine', 'oak', 'pine', 'pine', 'fernClump', 'berryBush', 'boulder', 'deadSnag', 'mossLog', 'flyAgaric', 'thornBramble'];
      use(assets[Math.floor(random() * assets.length)]!, x, y, 'NATURE', .65 + random() * .65);
    }
    if (index === 0) {
      trail('shallows', 65, [[725,0],[680,160],[620,345],[645,550],[521,720],[558,900]], 'WATER');
      trail('earth', 56, [[0,704],[274,548],[405,558],[642,436],[819,405],[1200,179]]);
      use('bridge', 639, 440, 'STRUCTURES', .95, -14);
      use('ochreTent', 865, 539, 'DECORATIONS'); use('campfire', 801, 569, 'DECORATIONS'); use('log', 761, 590, 'NATURE', 1, 21);
      use('mossStump', 807, 624, 'NATURE'); use('berryBush', 887, 644, 'NATURE');
      use('rolledBedroll', 886, 590, 'DECORATIONS'); use('cookpot', 802, 555, 'DECORATIONS');
      use('firewoodStack', 766, 617, 'DECORATIONS'); use('packBasket', 868, 565, 'DECORATIONS');
      use('rockCairn', 560, 420, 'NATURE');
      doc.elements.push(wall({ x: 790, y: 680 }, { x: 878, y: 660 }, 'GM_GEOMETRY'));
    } else {
      trail('gravel', 34, [[300,900],[413,675],[520,567],[606,438]]);
      room(459, 265, 256, 150, 'stone'); use('column', 498, 298, 'STRUCTURES'); use('column', 665, 299, 'STRUCTURES');
      use('campfire', 592, 534, 'DECORATIONS'); use('log', 645, 544, 'NATURE'); light(592, 534, 290); doc.lighting.ambient = 'NIGHT';
      use('runeStone', 528, 390, 'STRUCTURES'); use('offeringAltar', 625, 357, 'STRUCTURES');
      use('brokenPillar', 689, 378, 'STRUCTURES'); use('mossLog', 446, 516, 'NATURE');
    }
  } else if (index === 2) {
    doc.ground = 'stone'; doc.fog = true; doc.lighting.ambient = 'NIGHT';
    trail('tile', 125, [[500,80],[500,680],[710,700],[1030,700]]);
    room(132, 115, 278, 235, 'tile'); room(565, 115, 345, 235, 'tile', 'LOCKED'); room(524, 440, 416, 170, 'tile', 'SECRET');
    room(129, 421, 265, 212, 'tile');
    for (const [x, y] of [[182,194],[365,194],[625,191],[848,191],[600,472],[868,472]]) use('column', x!, y!, 'STRUCTURES');
    use('bronzeChest', 744, 502, 'FURNITURE'); use('supplyCrate', 220, 485, 'FURNITURE');
    use('stoneSarcophagus', 267, 261, 'FURNITURE'); use('offeringAltar', 724, 252, 'FURNITURE');
    use('brokenPillar', 353, 578, 'STRUCTURES'); use('ironGrate', 493, 414, 'STRUCTURES');
    use('brazier', 773, 565, 'FURNITURE');
    for (const [x, y] of [[508,220],[502,508],[738,271],[740,722]]) { use('lantern', x!, y!, 'DECORATIONS'); light(x!, y!, 216); }
  } else if (index === 3) {
    doc.ground = 'dryGrass';
    trail('shallows', 90, [[1050,0],[1010,294],[1070,533],[1010,698],[1046,900]], 'WATER');
    trail('gravel', 80, [[0,400],[440,407],[790,400],[1200,408]]);
    trail('earth', 62, [[593,0],[570,360],[560,645],[590,900]]);
    use('bridge', 1041, 413, 'STRUCTURES'); use('crankWell', 725, 487, 'STRUCTURES'); use('cart', 750, 355, 'DECORATIONS', 1, -8);
    use('marketAwning', 703, 341, 'STRUCTURES'); use('grainSacks', 660, 342, 'DECORATIONS');
    use('rainBarrel', 346, 535, 'DECORATIONS'); use('washingLine', 226, 477, 'DECORATIONS');
    use('beeSkep', 924, 533, 'DECORATIONS'); use('waterTrough', 789, 476, 'DECORATIONS');
    use('handcart', 457, 467, 'DECORATIONS'); use('ironAnvil', 413, 631, 'FURNITURE');
    for (const [x, y, w, h] of [[130,126,180,158],[352,126,155,158],[669,94,226,194],[121,527,205,158],[337,579,175,166],[666,572,228,151]]) {
      const roomId = room(x!, y!, w!, h!, 'wood', 'CLOSED', true);
      const roof = placeProp('roof', { x: x! + w! / 2, y: y! + h! / 2 }, 'ROOFS');
      if (roof.kind === 'PROP') doc.elements.push({ ...roof, roomId, width: w! + 12, depth: h! + 12, finish: w! > 200 ? 'terracotta' : 'thatch' });
      use('table', x! + 56, y! + 42, 'FURNITURE'); use('bed', x! + w! - 34, y! + 50, 'FURNITURE');
      use('fence', x! + w! / 2, y! - 25, 'STRUCTURES');
    }
    for (const [x, y] of [[70,100],[64,750],[225,788],[842,795],[922,146],[920,658]]) use('oak', x!, y!, 'NATURE');
  } else {
    doc.ground = 'earth';
    doc.lighting.ambient = 'NIGHT';
    trail('gravel', 88, [[0,728],[416,691],[742,704],[1200,631]]);
    trail('stone', 48, [[490,627],[490,700]], 'FLOORS');
    const mainRoom = room(190, 166, 600, 461, 'wood', 'CLOSED', true);
    room(820, 166, 229, 202, 'tile', 'CLOSED');
    room(820, 404, 229, 223, 'stone', 'CLOSED');
    const east = doc.elements.find((item): item is MapBarrier => item.kind === 'BARRIER' &&
      item.roomId === mainRoom && item.obstacle.start.x === 790 && item.obstacle.end.x === 790);
    if (east) {
      const door = splitMapBarrier(east, { x: 790, y: 536 }, 'DOOR', 38, uid)!;
      doc.elements.splice(doc.elements.indexOf(east), 1, ...door);
    }
    use('bakingOven', 971, 220, 'FURNITURE', 1.15);
    use('cookpot', 912, 230, 'FURNITURE');
    use('firewoodStack', 975, 330, 'FURNITURE');
    use('scribeDesk', 254, 226, 'FURNITURE', 1.12);
    use('campBench', 499, 226, 'FURNITURE', 1.35);
    const tables = [[340,345],[569,335],[380,487],[640,488]] as const;
    for (const [i, [x, y]] of tables.entries()) {
      use('table', x, y, 'FURNITURE', 1.25, i % 2 ? 90 : 0);
      use('chair', x - 47, y, 'FURNITURE', 1, 90);
      use('chair', x + 47, y, 'FURNITURE', 1, -90);
      use('lantern', x, y - 70, 'DECORATIONS', .75);
      light(x, y - 40, 190);
    }
    use('rainBarrel', 964, 442, 'FURNITURE');
    use('supplyCrate', 947, 533, 'FURNITURE');
    use('grainSacks', 850, 496, 'FURNITURE');
    use('waterTrough', 956, 712, 'STRUCTURES', 1.2);
    use('fence', 1084, 755, 'STRUCTURES', 1.4, 90);
    use('handcart', 1121, 657, 'DECORATIONS', .95, -25);
    use('rockCairn', 165, 661, 'NATURE');
    use('crankWell', 110, 737, 'STRUCTURES');
    use('oak', 95, 235, 'NATURE', 1.25);
    use('berryBush', 1069, 534, 'NATURE');
    light(947, 254, 158); light(917, 507, 130); light(486, 655, 168);
  }
  return doc;
}
