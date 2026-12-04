import { mapProjectPoint, projectedMapBounds, type MapDocument, type MapElement, type MapMaterial, type MapPoint, type MapProjection, type MapProp, type MapSceneAppearance } from '@nri/contracts/map-studio';

export const materialArt: Record<MapMaterial, [string, string, string]> = {
  grass: ['#566342','#68754a','#394b36'], dryGrass: ['#817146','#b29a60','#665d38'],
  earth: ['#725943','#9d7956','#4d3e32'], mud: ['#493e37','#736351','#322f2c'],
  sand: ['#b29a69','#d2b988','#917449'], stone: ['#4c5153','#737777','#303a3d'],
  gravel: ['#777064','#a29882','#534c48'], snow: ['#b6c8c8','#e0e9e2','#889fa6'],
  marsh: ['#47584b','#778364','#2f4944'], litter: ['#68543b','#907553','#493b31'],
  shallows: ['#406e69','#629991','#294e52'], deepWater: ['#254949','#3d716d','#193739'],
  wood: ['#796043','#a88052','#463a31'], tile: ['#55565a','#787a7e','#30323b'],
};

type PropsArt = { category: 'nature' | 'construction' | 'interior' | 'camp' | 'light'; width: number; depth: number; rise: number; palette: [string, string, string] };
export const mapPropArt: Record<MapProp, PropsArt> = {
  oak: { category: 'nature', width: 82, depth: 66, rise: 95, palette: ['#315846','#567652','#afad6c'] },
  pine: { category: 'nature', width: 62, depth: 54, rise: 115, palette: ['#294e48','#426d5a','#7f9872'] },
  shrub: { category: 'nature', width: 45, depth: 36, rise: 25, palette: ['#404e35','#6d8350','#b9ac71'] },
  boulder: { category: 'nature', width: 44, depth: 40, rise: 29, palette: ['#515f5b','#7c8b7b','#9e9d86'] },
  stump: { category: 'nature', width: 25, depth: 21, rise: 18, palette: ['#493b2d','#856744','#b89766'] },
  log: { category: 'nature', width: 70, depth: 25, rise: 18, palette: ['#473b2c','#806847','#9e865d'] },
  flowers: { category: 'nature', width: 32, depth: 29, rise: 9, palette: ['#4a613b','#9186b4','#ead3ae'] },
  mushrooms: { category: 'nature', width: 29, depth: 26, rise: 10, palette: ['#594b35','#ac644f','#e9caaa'] },
  bridge: { category: 'construction', width: 142, depth: 66, rise: 12, palette: ['#493727','#8e6e4a','#c19864'] },
  fence: { category: 'construction', width: 90, depth: 16, rise: 30, palette: ['#493b2d','#846744','#b1a17a'] },
  column: { category: 'construction', width: 34, depth: 34, rise: 84, palette: ['#4c5253','#808585','#b7b0a0'] },
  steps: { category: 'construction', width: 66, depth: 78, rise: 28, palette: ['#464947','#676d69','#9fa49a'] },
  roof: { category: 'construction', width: 144, depth: 108, rise: 72, palette: ['#4d3434','#8d5c4d','#c48462'] },
  table: { category: 'interior', width: 68, depth: 48, rise: 27, palette: ['#4a3628','#84603d','#ab8457'] },
  chair: { category: 'interior', width: 26, depth: 27, rise: 25, palette: ['#463226','#79583c','#aa8256'] },
  bed: { category: 'interior', width: 35, depth: 66, rise: 18, palette: ['#514036','#775759','#c6a9a0'] },
  chest: { category: 'interior', width: 42, depth: 30, rise: 25, palette: ['#412e28','#8d6948','#c7a477'] },
  barrel: { category: 'interior', width: 27, depth: 27, rise: 29, palette: ['#45392b','#866747','#b18e5d'] },
  crate: { category: 'interior', width: 29, depth: 29, rise: 28, palette: ['#4c3b2e','#836a4c','#b49a6c'] },
  tent: { category: 'camp', width: 86, depth: 65, rise: 60, palette: ['#4e4b40','#948968','#d2c19b'] },
  campfire: { category: 'light', width: 39, depth: 34, rise: 18, palette: ['#494039','#e38245','#ffd68a'] },
  well: { category: 'construction', width: 48, depth: 43, rise: 55, palette: ['#424d4d','#73817c','#ada68d'] },
  cart: { category: 'camp', width: 80, depth: 44, rise: 38, palette: ['#3d362e','#80613f','#ad895e'] },
  lantern: { category: 'light', width: 21, depth: 21, rise: 32, palette: ['#564639','#b9884d','#ffdc90'] },
};

type RenderOptions = { projection: MapProjection; studio?: boolean; grid?: boolean; roofs?: boolean; lighting?: boolean; standalone?: boolean; props?: boolean };
type Transform = (p: MapPoint, z?: number) => MapPoint;
const rect = (width: number, height: number) => [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
const coord = (p: MapPoint) => p.x.toFixed(2) + ',' + p.y.toFixed(2);
const coords = (ps: MapPoint[]) => ps.map(coord).join(' ');
const polygon = (ps: MapPoint[], fill: string, extra = '') => '<polygon points="' + coords(ps) + '" fill="' + fill + '" ' + extra + '/>';
const line = (a: MapPoint, b: MapPoint, color: string, width: number) => '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="' + color + '" stroke-width="' + width + '" stroke-linecap="round"/>';
const ellipse = (at: MapPoint, rx: number, ry: number, color: string, alpha = 1) => '<ellipse cx="' + at.x + '" cy="' + at.y + '" rx="' + rx + '" ry="' + ry + '" fill="' + color + '" opacity="' + alpha + '"/>';

export function mapNoise(seed: number) {
  let state = seed | 0;
  return () => {
    state = Math.imul(1664525, state) + 1013904223 | 0;
    return (state >>> 0) / 4294967296;
  };
}

function patterns(seed: number) {
  return Object.entries(materialArt).map(([id, [base, light, dark]], i) => {
    const random = mapNoise(seed + i * 87);
    const marks = Array.from({ length: 72 }, (_, n) => {
      const x = random() * 128, y = random() * 128;
      const tint = n % 3 === 0 ? dark : light;
      if (id === 'shallows' || id === 'deepWater') {
        return '<path d="M' + x + ' ' + y + 'q8 -3 16 0" fill="none" stroke="' + tint + '" opacity=".4"/>';
      }
      if (id === 'wood' || id === 'tile') {
        return '<path d="M' + x + ' ' + y + 'h' + (8 + random() * 25) + '" stroke="' + tint + '" opacity=".3"/>';
      }
      return ellipse({ x, y }, 1 + random() * 4, .45 + random() * 2.6, tint, .28 + random() * .28);
    }).join('');
    const seams = id === 'wood' ? '<path d="M0 16h128M0 48h128M0 80h128M0 112h128M36 16v32m56 0v32M50 80v32" stroke="' + dark + '" fill="none" opacity=".8"/>' :
      id === 'tile' ? '<path d="M0 0h128m0 32H0m0 32h128m0 32H0M32 0v32m64-32v32m-32 0v32M32 64v32m64-32v32m-32 0v32" stroke="' + dark + '" fill="none" opacity=".8"/>' : '';
    return '<pattern id="material-' + id + '" width="128" height="128" patternUnits="userSpaceOnUse"><rect width="128" height="128" fill="' + base + '"/>' + seams + marks + '</pattern>';
  }).join('');
}

const fillMaterial = (material: MapMaterial) => 'url(#material-' + material + ')';
const flatMatrix = (projection: MapProjection) => projection === 'DIMETRIC' ? 'matrix(1 .5 -1 .5 0 0)' : '';

function path(points: MapPoint[], smooth: boolean) {
  const [first, ...rest] = points;
  if (!first) return '';
  if (!smooth || rest.length < 2) return 'M' + points.map(coord).join(' L');
  return 'M' + coord(first) + rest.map((p, i) => {
    const next = rest[i + 1];
    return next ? ' Q' + coord(p) + ' ' + coord({ x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 }) : ' L' + coord(p);
  }).join('');
}

function prop(value: Omit<Extract<MapElement, { kind: 'PROP' }>, 'asset'> & { asset: MapSceneAppearance['asset'] }, projection: MapProjection) {
  const { width, depth, at, elevation, rotation, asset } = value;
  const art = asset === 'wall' ? { palette: ['#45483e', '#69695c', '#a8a18b'], category: 'construction' } as const : mapPropArt[asset];
  const [dark, middle, light] = art.palette;
  const iso = projection === 'DIMETRIC';
  const radians = rotation * Math.PI / 180;
  const rise = iso ? elevation : 0;
  const to: Transform = ({ x, y }, z = 0) => mapProjectPoint({ x: at.x + Math.cos(radians) * x - Math.sin(radians) * y, y: at.y + Math.sin(radians) * x + Math.cos(radians) * y }, projection, z);
  const footprint = rect(width, depth).map(({ x, y }) => ({ x: x - width / 2, y: y - depth / 2 }));
  const ground = footprint.map(p => to(p));
  const top = footprint.map(p => to(p, rise));
  const anchor = to({ x: 0, y: 0 });
  const head = to({ x: 0, y: 0 }, rise);
  const shadow = ellipse({ x: anchor.x + width * .12, y: anchor.y + depth * .13 }, width * .57, depth * (iso ? .24 : .54), '#202523', .34);
  if (asset === 'pine' || asset === 'oak' || asset === 'shrub') {
    const random = mapNoise(Math.round(width) * 17 + asset.length);
    const trunk = iso ? line(anchor, head, '#47372c', Math.max(4, width * .11)) : '';
    if (asset === 'pine' && iso) {
      return shadow + trunk + [0, 1, 2].map(n => {
        const cy = head.y + rise * (.17 + n * .22), spread = width * (.27 + n * .13);
        const tip = { x: head.x, y: cy - width * .42 }, left = { x: head.x - spread, y: cy + 10 }, right = { x: head.x + spread, y: cy + 10 };
        return polygon([tip, left, { x: head.x, y: cy + 16 }, right], dark) + polygon([tip, left, { x: head.x, y: cy + 16 }], middle) + line(tip, left, light, 1.4);
      }).reverse().join('');
    }
    return shadow + trunk + ellipse(head, width * .51, depth * .51, dark) + Array.from({ length: 18 }, (_, i) => {
      const a = i * 2.4, r = Math.sqrt(random());
      const x = head.x + Math.cos(a) * width * r * .34, y = head.y + Math.sin(a) * depth * r * .33;
      return ellipse({ x, y }, width * (.1 + random() * .17), depth * (.12 + random() * .14), i % 4 === 0 ? light : middle, i % 4 === 0 ? .43 : .86);
    }).join('');
  }
  if (asset === 'flowers' || asset === 'mushrooms' || asset === 'campfire' || asset === 'lantern') {
    const random = mapNoise(asset.length * 218);
    return shadow + ellipse(anchor, width * .42, depth * .29, dark) + Array.from({ length: 9 }, (_, i) => {
      const p = to({ x: (random() - .5) * width * .7, y: (random() - .5) * depth * .7 }, rise * random());
      return ellipse(p, width * (.05 + random() * .11), depth * (.045 + random() * .09), i % 3 ? middle : light, .9);
    }).join('') + (art.category === 'light' ? ellipse(head, width * .13, depth * .2, light, .8) : '');
  }
  const visibleSides = iso ? [0, 1, 2, 3].filter(i => ground[(i + 1) % 4]!.x < ground[i]!.x) : [];
  const walls = visibleSides.map(i => polygon([ground[i]!, ground[(i + 1) % 4]!, top[(i + 1) % 4]!, top[i]!], i % 2 ? dark : middle, 'stroke="' + dark + '" stroke-width="1"')).join('');
  if (asset === 'wall') return walls + polygon(top, light, 'stroke="' + dark + '" stroke-width="1"');
  if (asset === 'tent' || asset === 'roof') {
    const eaves = footprint.map(p => to(p, rise * .57));
    const ridgeA = to({ x: -width / 2, y: 0 }, rise), ridgeB = to({ x: width / 2, y: 0 }, rise);
    return shadow + walls + polygon([eaves[0]!, eaves[1]!, ridgeB, ridgeA], middle) + polygon([ridgeA, ridgeB, eaves[2]!, eaves[3]!], dark) +
      line(ridgeA, ridgeB, light, 2) + Array.from({ length: 6 }, (_, i) => {
        const x = width * (i + 1) / 7 - width / 2;
        return line(to({ x, y: 0 }, rise), to({ x, y: depth / 2 }, rise * .57), middle, 1);
      }).join('');
  }
  if (asset === 'boulder' || asset === 'column' || asset === 'stump' || asset === 'barrel' || asset === 'well') {
    return shadow + (iso ? '<path d="M' + coord({ x: anchor.x - width * .46, y: anchor.y }) + 'v-' + rise + 'h' + width * .92 + 'v' + rise + 'q-' + width * .46 + ' ' + depth * .4 + ' -' + width * .92 + ' 0Z" fill="' + dark + '"/>' : '') +
      ellipse(head, width * .48, depth * (iso ? .27 : .48), middle) + ellipse({ x: head.x - width * .09, y: head.y - depth * .06 }, width * .31, depth * (iso ? .16 : .29), light, .52) +
      (asset === 'well' ? ellipse(head, width * .27, depth * (iso ? .14 : .27), '#203e40') : '');
  }
  return shadow + walls + polygon(top, middle, 'stroke="' + dark + '" stroke-width="2"') +
    Array.from({ length: asset === 'bridge' || asset === 'steps' ? 12 : 5 }, (_, i) => {
      const count = asset === 'bridge' || asset === 'steps' ? 12 : 5;
      const x = width * (i + 1) / (count + 1) - width / 2;
      return line(to({ x, y: -depth / 2 }, rise), to({ x, y: depth / 2 }, rise), i % 3 ? dark : light, i % 3 ? 1 : 2);
    }).join('');
}

function barrier(value: Extract<MapElement, { kind: 'BARRIER' }>, projection: MapProjection, studio: boolean) {
  const { start, end, kind, doorState, visibility } = value.obstacle;
  if (!studio && visibility === 'SECRET' && kind !== 'DOOR') return '';
  const opening = kind !== 'WALL' && (studio || visibility === 'STANDARD');
  const projectionPoint: Transform = (p, z) => mapProjectPoint(p, projection, z);
  const a = projectionPoint(start), b = projectionPoint(end);
  const tint = studio && visibility === 'SECRET' ? '#b979a0' : opening ? '#d0ae74' : '#9d9a83';
  if (opening && !studio) return line(a, b, '#625642', 3);
  const rise = projection === 'DIMETRIC' ? value.elevation * (opening && doorState === 'OPEN' ? .06 : 1) : 0;
  const atop = projectionPoint(start, rise), btop = projectionPoint(end, rise);
  return (rise ? polygon([a, b, btop, atop], opening ? '#715238' : '#626258', 'stroke="#383e36" stroke-width="2"') : line(a, b, '#41453b', value.thickness + 4)) +
    line(atop, btop, tint, rise ? 3 : value.thickness) +
    (rise > 20 ? line(projectionPoint(start, rise * .54), projectionPoint(end, rise * .54), '#4a4b41', 1) : '');
}

export function renderMapSvg(doc: MapDocument, options: RenderOptions): string {
  const { projection, studio = false, lighting = false, grid = false, roofs = true, standalone = false, props = true } = options;
  const bounds = projectedMapBounds(doc.width, doc.height, projection);
  const pad = projection === 'DIMETRIC' ? 120 : 0;
  const layers = new Map(doc.layers.map((item, index) => [item.id, { ...item, index }]));
  const flat = '<g transform="' + flatMatrix(projection) + '">';
  const surface = (item: MapElement) => {
    if (item.kind === 'AREA') return flat + polygon(item.points, fillMaterial(item.material)) + '</g>';
    if (item.kind !== 'PATH' && item.kind !== 'STROKE') return '';
    const { points, material, width } = item;
    const soft = item.kind === 'STROKE' && item.soft;
    const shape = item.kind === 'STROKE' && item.square ? 'square' : 'round';
    const alpha = item.kind === 'STROKE' ? item.opacity : 1;
    const stroke = (paint: string, wide: number, opacity: number) => '<path d="' + path(points.length > 1 ? points : [points[0]!, { x: points[0]!.x + .01, y: points[0]!.y }], item.kind === 'PATH' && item.smooth) +
      '" fill="none" stroke="' + paint + '" stroke-width="' + wide + '" opacity="' + opacity + '" stroke-linecap="' + shape + '" stroke-linejoin="round"/>';
    return flat + (soft ? stroke(materialArt[material][0], width, .2 * alpha) : '') +
      (item.kind === 'PATH' ? stroke(materialArt[material][2], width + 5, .61) : '') + stroke(fillMaterial(material), soft ? width * .86 : width, alpha) + '</g>';
  };
  const sortDepth = (item: MapElement) => item.kind === 'PROP' ? item.at.x + item.at.y + item.order :
    item.kind === 'BARRIER' ? Math.max(item.obstacle.start.x + item.obstacle.start.y, item.obstacle.end.x + item.obstacle.end.y) : 0;
  const eligible = doc.elements.filter(item => {
    const layer = layers.get(item.layer);
    return layer?.visible && (studio || !layer.private) && (item.kind !== 'PROP' || props && (roofs || item.asset !== 'roof'));
  });
  const drawable = (item: MapElement) => item.kind === 'PROP' || item.kind === 'BARRIER';
  const sorted = (items: MapElement[]) => items.sort((a, b) => (layers.get(a.layer)?.index ?? 0) - (layers.get(b.layer)?.index ?? 0));
  const vertical = sorted(eligible.filter(drawable));
  if (projection === 'DIMETRIC') vertical.sort((a, b) => sortDepth(a) - sortDepth(b));
  const paint = (item: MapElement, svg: string) => '<g opacity="' + (layers.get(item.layer)?.opacity ?? 1) + '">' + svg + '</g>';
  const floor = flat + '<rect width="' + doc.width + '" height="' + doc.height + '" fill="' + fillMaterial(doc.ground) + '"/></g>';
  const clip = '<clipPath id="map-frame">' + polygon(rect(doc.width, doc.height).map(p => mapProjectPoint(p, projection)), '#fff') + '</clipPath>';
  const grids = grid ? flat + '<rect width="' + doc.width + '" height="' + doc.height + '" fill="url(#map-grid)"/></g>' : '';
  const night = studio && lighting && doc.lighting.ambient === 'NIGHT' ? flat + '<rect width="' + doc.width + '" height="' + doc.height + '" fill="#182042" opacity=".53"/></g>' : '';
  const lights = studio && lighting && layers.get('LIGHTING')?.visible ? doc.lighting.lights.map(({ position, radius, tint, intensity }, i) => {
    const p = mapProjectPoint(position, projection);
    return '<radialGradient id="light-' + i + '"><stop stop-color="' + tint + '" stop-opacity="' + intensity * .7 + '"/><stop offset="1" stop-color="' + tint + '" stop-opacity="0"/></radialGradient>' +
      ellipse(p, radius, radius * (projection === 'DIMETRIC' ? .52 : 1), 'url(#light-' + i + ')');
  }).join('') : '';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + (bounds.width + pad * 2) + '" height="' + (bounds.height + pad * 2) +
    '" viewBox="' + [bounds.x - pad, bounds.y - pad, bounds.width + pad * 2, bounds.height + pad * 2].join(' ') + '"><defs>' +
    patterns(doc.seed) + clip + '<pattern id="map-grid" width="' + doc.grid.size + '" height="' + doc.grid.size +
    '" patternUnits="userSpaceOnUse"><path d="M' + doc.grid.size + ' 0H0V' + doc.grid.size + '" stroke="#e9ddc7" stroke-opacity=".35" fill="none"/></pattern></defs>' +
    '<g clip-path="url(#map-frame)">' + floor + sorted(eligible.filter(item => !drawable(item))).map(item => paint(item, surface(item))).join('') + grids +
    (projection === 'TOP_DOWN' || !standalone ? vertical.map(item => paint(item, item.kind === 'PROP' ? prop(item, projection) : item.kind === 'BARRIER' ? barrier(item, projection, studio) : '')).join('') + night + lights + '</g>' :
      night + lights + '</g>' + vertical.map(item => paint(item, item.kind === 'PROP' ? prop(item, projection) : item.kind === 'BARRIER' ? barrier(item, projection, studio) : '')).join('')) + '</svg>';
}

export function mapPropThumbnail(asset: MapProp, projection: MapProjection) {
  const art = mapPropArt[asset];
  const zoom = Math.min(1, 66 / Math.max(art.width, art.depth, art.rise));
  return '<svg xmlns="http://www.w3.org/2000/svg" width="104" height="88" viewBox="-52 -70 104 88"><g transform="scale(' + zoom + ')">' +
    prop({ id: '', layer: 'NATURE', kind: 'PROP', at: { x: 0, y: 0 }, asset, width: art.width, depth: art.depth, elevation: art.rise, rotation: 0, order: 0 }, projection) + '</g></svg>';
}

export function mapPropArtwork(asset: MapSceneAppearance['asset'], projection: MapProjection, width: number, depth: number, elevation: number, rotation: number) {
  const safe = (value: number, min: number, max: number) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
  const artwork = prop({ id: '', layer: 'NATURE', kind: 'PROP', at: { x: 0, y: 0 }, asset,
    width: safe(width, 1, 4096), depth: safe(depth, 1, 4096), elevation: safe(elevation, 0, 512), rotation: safe(rotation, -360, 360), order: 0 }, projection);
  return '<svg xmlns="http://www.w3.org/2000/svg">' + artwork + '</svg>';
}
