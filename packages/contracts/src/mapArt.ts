import { paintedBoulder } from '#map-art/Boulder';
import { paintedTravelKit } from '#map-art/TravelKit';
import { paintedWildwood } from '#map-art/Wildwood';
import { paintedVillage } from '#map-art/Village';
import { paintedCrypt } from '#map-art/Crypt';
import { paintedCamp } from '#map-art/Camp';
import { paintedInteriors } from '#map-art/Interiors';
import { isPaintedTravelProp, mapProjectPoint, mapRouteSamples, mapRouteWidths, mapRouteRibbon, rectangularRoof, type MapBuilding, projectedMapBounds, type MapAppearanceOptions, type MapDocument, type MapElement, type MapFinish, type MapImageAnchor, type MapMaterial, type MapPoint, type MapRoofAppearance, type MapProjection, type MapProp, type MapSceneAppearance } from '@nri/contracts/map-studio';

// Shadow, body and highlight for each authored surface treatment.
export const finishArt: Record<MapFinish, [string, string, string]> = {
  autumn: ['#683d29', '#bb6936', '#edb955'], frost: ['#53666b', '#93acac', '#e2e8de'],
  timber: ['#523529', '#a16a42', '#ddaa70'], masonry: ['#49464a', '#777579', '#c1b6ab'],
  thatch: ['#6b4c29', '#ac884f', '#dfc582'], terracotta: ['#703c32', '#b66b4c', '#e4a77d'],
  iron: ['#343f48', '#697987', '#bbcad0'],
  painted: ['#4e4c40', '#79765d', '#a8a78d'],
};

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
  mossStump: { category: 'nature', width: 45, depth: 42, rise: 23, palette: ['#55442c','#947849','#a8a253'] },
  crankWell: { category: 'construction', width: 59, depth: 54, rise: 46, palette: ['#414547','#848279','#b2976c'] },
  supplyCrate: { category: 'interior', width: 40, depth: 40, rise: 33, palette: ['#483b2d','#967a51','#c4a981'] },
  ochreTent: { category: 'camp', width: 96, depth: 84, rise: 68, palette: ['#85513a','#c18b48','#edc883'] },
  berryBush: { category: 'nature', width: 51, depth: 48, rise: 29, palette: ['#495130','#85874a','#c9b986'] },
  bronzeChest: { category: 'interior', width: 53, depth: 34, rise: 29, palette: ['#4e392d','#9d784a','#c5a363'] },
  deadSnag: { category: 'nature', width: 48, depth: 45, rise: 62, palette: ['#4d4936','#85844e','#b9ac76'] },
  fernClump: { category: 'nature', width: 55, depth: 53, rise: 24, palette: ['#4d4936','#85844e','#b9ac76'] },
  mossLog: { category: 'nature', width: 91, depth: 48, rise: 20, palette: ['#4d4936','#85844e','#b9ac76'] },
  flyAgaric: { category: 'nature', width: 27, depth: 28, rise: 16, palette: ['#4d4936','#85844e','#b9ac76'] },
  thornBramble: { category: 'nature', width: 75, depth: 61, rise: 34, palette: ['#4d4936','#85844e','#b9ac76'] },
  rockCairn: { category: 'nature', width: 40, depth: 37, rise: 44, palette: ['#4d4936','#85844e','#b9ac76'] },
  grainSacks: { category: 'interior', width: 31, depth: 30, rise: 39, palette: ['#4c3a2f','#957750','#c8ae7b'] },
  rainBarrel: { category: 'interior', width: 38, depth: 39, rise: 43, palette: ['#4c3a2f','#957750','#c8ae7b'] },
  marketAwning: { category: 'construction', width: 89, depth: 67, rise: 69, palette: ['#504940','#8e8170','#ccbc96'] },
  handcart: { category: 'camp', width: 86, depth: 53, rise: 35, palette: ['#554237','#997b56','#ccac7e'] },
  washingLine: { category: 'construction', width: 86, depth: 20, rise: 51, palette: ['#504940','#8e8170','#ccbc96'] },
  beeSkep: { category: 'construction', width: 30, depth: 29, rise: 30, palette: ['#504940','#8e8170','#ccbc96'] },
  stoneSarcophagus: { category: 'construction', width: 83, depth: 39, rise: 34, palette: ['#504940','#8e8170','#ccbc96'] },
  offeringAltar: { category: 'construction', width: 66, depth: 38, rise: 38, palette: ['#504940','#8e8170','#ccbc96'] },
  brazier: { category: 'light', width: 43, depth: 40, rise: 28, palette: ['#41372d','#a8643d','#ebaf68'] },
  brokenPillar: { category: 'construction', width: 40, depth: 38, rise: 49, palette: ['#504940','#8e8170','#ccbc96'] },
  runeStone: { category: 'construction', width: 41, depth: 23, rise: 95, palette: ['#504940','#8e8170','#ccbc96'] },
  ironGrate: { category: 'construction', width: 60, depth: 60, rise: 8, palette: ['#504940','#8e8170','#ccbc96'] },
  rolledBedroll: { category: 'camp', width: 42, depth: 24, rise: 17, palette: ['#554237','#997b56','#ccac7e'] },
  cookpot: { category: 'camp', width: 50, depth: 47, rise: 45, palette: ['#554237','#997b56','#ccac7e'] },
  firewoodStack: { category: 'camp', width: 59, depth: 40, rise: 34, palette: ['#554237','#997b56','#ccac7e'] },
  packBasket: { category: 'camp', width: 35, depth: 33, rise: 38, palette: ['#554237','#997b56','#ccac7e'] },
  leatherPavilion: { category: 'camp', width: 114, depth: 108, rise: 86, palette: ['#554237','#997b56','#ccac7e'] },
  campBench: { category: 'camp', width: 71, depth: 24, rise: 27, palette: ['#554237','#997b56','#ccac7e'] },
  scribeDesk: { category: 'interior', width: 69, depth: 45, rise: 36, palette: ['#4c3a2f','#957750','#c8ae7b'] },
  apothecaryShelf: { category: 'interior', width: 63, depth: 20, rise: 52, palette: ['#4c3a2f','#957750','#c8ae7b'] },
  loom: { category: 'interior', width: 52, depth: 48, rise: 62, palette: ['#4c3a2f','#957750','#c8ae7b'] },
  ironAnvil: { category: 'interior', width: 51, depth: 30, rise: 32, palette: ['#4c3a2f','#957750','#c8ae7b'] },
  bakingOven: { category: 'construction', width: 61, depth: 59, rise: 48, palette: ['#504940','#8e8170','#ccbc96'] },
  waterTrough: { category: 'construction', width: 81, depth: 34, rise: 27, palette: ['#504940','#8e8170','#ccbc96'] },
};

export type BuildingPreview = { buildings: MapBuilding[]; levelId?: string | undefined; cutaway: boolean };
type RenderOptions = { structure?: BuildingPreview; projection: MapProjection; studio?: boolean; grid?: boolean; roofs?: boolean; lighting?: boolean; standalone?: boolean; props?: boolean; overlay?: boolean };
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

function patterns(seed: number, used: ReadonlySet<string>) {
  return Object.entries(materialArt).map(([id, [base, light, dark]], i) => {
    if (!used.has(id)) return '';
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

const paintedCatalog = { ...paintedTravelKit, ...paintedWildwood, ...paintedVillage, ...paintedCrypt, ...paintedCamp, ...paintedInteriors };
export function mapDecorationImage(asset: MapSceneAppearance['asset'], finish: MapFinish | undefined, projection: MapProjection) {
  if (isPaintedTravelProp(asset)) return paintedCatalog[asset][projection];
  return asset === 'boulder' && finish === 'painted' ? paintedBoulder[projection] : undefined;
}

// Paired side views are billboards. Their orientation is fixed while the ground footprint stays logical.
export function mapImageFrame(projection: MapProjection, width: number, depth: number, elevation: number, rotation: number, anchor: MapImageAnchor = {}) {
  const iso = projection === 'DIMETRIC';
  return { width: iso ? .8 * (width + depth) : width, height: iso ? elevation + depth / 2 : depth,
    centerY: iso && anchor.anchorY === undefined ? -elevation / 2 : 0, rotation: iso ? 0 : rotation,
    anchorX: anchor.anchorX ?? .5, anchorY: anchor.anchorY ?? .5 };
}

function rasterShape(id: string, value: Extract<MapElement, {kind: 'PROP'}>, projection: MapProjection, anchor?: MapImageAnchor) {
  const at = mapProjectPoint(value.at, projection);
  const frame = mapImageFrame(projection, value.width, value.depth, value.elevation, value.rotation, anchor);
  return '<g transform="translate(' + at.x + ' ' + at.y + ') rotate(' + frame.rotation + ') translate(0 ' + frame.centerY +
    ') scale(' + (value.flipX ? -1 : 1) + ' ' + (value.flipY ? -1 : 1) + ')"><use href="#' + id + '" xlink:href="#' + id +
    '" x="' + (-frame.width * frame.anchorX) + '" y="' + (-frame.height * frame.anchorY) + '" width="' + frame.width + '" height="' + frame.height + '"/></g>';
}

function rasterDefinition(id: string, source: string) {
  return '<symbol id="' + id + '" viewBox="0 0 1 1" preserveAspectRatio="none"><image width="1" height="1" preserveAspectRatio="none" xlink:href="' + source + '"/></symbol>';
}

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
  const [dark, middle, light] = value.finish ? finishArt[value.finish] : art.palette;
  const iso = projection === 'DIMETRIC';
  const radians = rotation * Math.PI / 180;
  const rise = iso ? elevation : 0;
  const to: Transform = (point, z = 0) => {
    const x = value.flipX ? -point.x : point.x, y = value.flipY ? -point.y : point.y;
    return mapProjectPoint({ x: at.x + Math.cos(radians) * x - Math.sin(radians) * y, y: at.y + Math.sin(radians) * x + Math.cos(radians) * y }, projection, z);
  };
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
      const crown = to({ x: Math.cos(a) * width * r * .32, y: Math.sin(a) * depth * r * .32 }, rise);
      const rx = width * (.1 + random() * .17), ry = depth * (.12 + random() * .14);
      return ellipse(crown, rx, ry, i % 4 === 0 ? light : middle, i % 4 === 0 ? .43 : .86) +
        ellipse({x: crown.x - rx * .33, y: crown.y - ry * .42}, rx * .35, ry * .22, light, .5);
    }).join('');
  }
  if (asset === 'flowers' || asset === 'mushrooms' || asset === 'campfire' || asset === 'lantern') {
    const random = mapNoise(asset.length * 218);
    return shadow + ellipse(anchor, width * .42, depth * .29, dark) + Array.from({ length: 9 }, (_, i) => {
      const p = to({ x: (random() - .5) * width * .7, y: (random() - .5) * depth * .7 }, rise * random());
      return ellipse(p, width * (.05 + random() * .11), depth * (.045 + random() * .09), i % 3 ? middle : light, .9);
    }).join('') + (art.category === 'light' ? ellipse(head, width * .13, depth * .2, light, .8) : '');
  }
  const mirrored = Boolean(value.flipX) !== Boolean(value.flipY);
  const visibleSides = iso ? [0, 1, 2, 3].filter(i => mirrored ? ground[(i + 1) % 4]!.x > ground[i]!.x : ground[(i + 1) % 4]!.x < ground[i]!.x) : [];
  const walls = visibleSides.map(i => polygon([ground[i]!, ground[(i + 1) % 4]!, top[(i + 1) % 4]!, top[i]!], i % 2 ? dark : middle, 'stroke="' + dark + '" stroke-width="1"')).join('');
  if (asset === 'wall') return walls + polygon(top, light, 'stroke="' + dark + '" stroke-width="1"');
  if (asset === 'tent' || asset === 'roof') {
    const eaves = footprint.map(p => to(p, rise * .57));
    const ridgeA = to({ x: -width / 2, y: 0 }, rise), ridgeB = to({ x: width / 2, y: 0 }, rise);
    const roofRows = (side: number) => [1, 2, 3].map(row => {
      const y = side * depth * row / 8, z = rise * (1 - .43 * row / 4);
      return line(to({ x: -width / 2, y }, z), to({ x: width / 2, y }, z), side > 0 ? middle : light, .85);
    }).join('');
    return shadow + walls + polygon([eaves[0]!, eaves[1]!, ridgeB, ridgeA], middle) + polygon([ridgeA, ridgeB, eaves[2]!, eaves[3]!], dark) +
      (asset === 'roof' && value.finish !== 'thatch' ? roofRows(1) + roofRows(-1) : '') +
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

function barrier(value: Extract<MapElement, { kind: 'BARRIER' }>, projection: MapProjection, studio: boolean, texture?: string) {
  const { start, end, kind, doorState, visibility } = value.obstacle;
  if (!studio && visibility === 'SECRET' && kind !== 'DOOR') return '';
  const opening = kind !== 'WALL' && (studio || visibility === 'STANDARD');
  const projectionPoint: Transform = (p, z) => mapProjectPoint(p, projection, z);
  const a = projectionPoint(start), b = projectionPoint(end);
  const palette = value.finish && (studio || visibility === 'STANDARD') ? finishArt[value.finish] : undefined;
  const tint = studio && visibility === 'SECRET' ? '#b979a0' : texture ?? palette?.[2] ?? (opening ? '#d0ae74' : '#9d9a83');
  if (opening && !studio) return line(a, b, texture ?? palette?.[0] ?? '#625642', 3);
  const rise = projection === 'DIMETRIC' ? value.elevation * (opening && doorState === 'OPEN' ? .06 : 1) : 0;
  const atop = projectionPoint(start, rise), btop = projectionPoint(end, rise);
  return (rise ? polygon([a, b, btop, atop], texture ?? palette?.[1] ?? (opening ? '#715238' : '#626258'), 'stroke="#383e36" stroke-width="2"') : line(a, b, palette?.[0] ?? '#41453b', value.thickness + 4)) +
    line(atop, btop, tint, rise ? 3 : value.thickness) +
    (rise > 20 ? line(projectionPoint(start, rise * .54), projectionPoint(end, rise * .54), '#4a4b41', 1) : '');
}

export function orderedMapFigures(items: MapElement[], layers: MapDocument['layers'], projection: MapProjection) {
  const ranks = new Map(layers.map((layer,index) => [layer.id,index]));
  const sortDepth = (item: MapElement) => item.kind === 'PROP' ? item.at.x + item.at.y + item.order :
    item.kind === 'BARRIER' ? Math.max(item.obstacle.start.x + item.obstacle.start.y, item.obstacle.end.x + item.obstacle.end.y) : 0;
  return items.sort((a,b) => (projection === 'DIMETRIC' ? sortDepth(a) - sortDepth(b) : 0)
    || (ranks.get(a.layer) ?? 0) - (ranks.get(b.layer) ?? 0));
}

const roofPalette = {
  slate: ['#656d70', '#454e50', '#292e30'],
  terracotta: ['#985844', '#674032', '#4b3029'],
  shingle: ['#827457', '#5a4b35', '#3e3326'],
} as const;

export function buildingRoofArt(building: MapBuilding, projection: MapProjection) {
  const roof = building.roof;
  if (!roof?.visible) return '';
  return mapRoofArtwork(buildingRoofAppearance(building, roof), projection);
}

export function buildingRoofAppearance(building: MapBuilding, style: MapRoofAppearance['style']): MapRoofAppearance {
  let height = 0;
  const walls = building.floors.flatMap((floor, index) => {
    const base = height;
    height += floor.height;
    return index ? [{ contour: floor.contour, base, height: floor.height }] : [];
  });
  return { contour: building.floors.at(-1)!.contour, footprint: building.floors[0]!.contour, walls, height, style };
}

export function mapRoofArtwork({ contour, height, walls = [], style: roof }:  MapRoofAppearance, projection: MapProjection) {
  const corners = rectangularRoof(contour);
  const [light, shade, border] = roofPalette[roof.material];
  type SurfacePoint = MapPoint & { z: number };
  const screen = (p: SurfacePoint) => mapProjectPoint(p, projection, p.z);
  const between = (a: SurfacePoint, b: SurfacePoint, t: number) => ({
    x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
  });
  const face = (points: SurfacePoint[], color: string) =>
    polygon(points.map(screen), color, 'stroke="' + border + '" stroke-width="2"');
  const tiledFace = (points: SurfacePoint[], color: string) => {
    const [a, b, d, c = d] = points as [SurfacePoint, SurfacePoint, SurfacePoint, SurfacePoint?];
    const rows = Math.max(2, Math.min(20, Math.round(Math.hypot(d.x - b.x, d.y - b.y, d.z - b.z) / 17)));
    const columns = Math.max(2, Math.min(28, Math.round(Math.hypot(a.x - b.x, a.y - b.y) / 27)));
    let detail = '';
    for (let i = 1; i < rows; i++) {
      const t = i / rows;
      const left = between(a, c, t), right = between(b, d, t);
      const nextLeft = between(a, c, (i + 1) / rows), nextRight = between(b, d, (i + 1) / rows);
      detail += line(screen(left), screen(right), border, 1.15);
      for (let j = 0; j < columns; j++) {
        const shift = (j + (i % 2 ? .72 : .25)) / columns;
        detail += line(screen(between(left, right, shift)), screen(between(nextLeft, nextRight, shift)), border, .85);
      }
    }
    return face(points, color) + '<g opacity=".54">' + detail + '</g>';
  };
  const facade = projection === 'TOP_DOWN' ? '' : walls.flatMap(wall =>
    wall.contour.map((start, i) => ({ start, end: wall.contour[(i + 1) % wall.contour.length]! }))
      .sort((a,b) => a.start.x + a.start.y + a.end.x + a.end.y - b.start.x - b.start.y - b.end.x - b.end.y)
      .map(({ start, end }, i) => {
        const lo = wall.base, hi = wall.base + wall.height;
        const span = (ratio: number) => [start, end].map(p => mapProjectPoint(p, projection, lo + ratio * wall.height));
        const boards = [.15, .55, .91].map(ratio => {
          const [a,b] = span(ratio);
          return line(a!, b!, '#42382b', ratio === .91 ? 7 : 4);
        }).join('');
        return face([{ ...start, z: lo }, { ...end, z: lo }, { ...end, z: hi }, { ...start, z: hi }],
          i % 2 ? '#a99977' : '#c1ad88') + boards;
      })).join('');
  if (!corners) return facade + face(contour.map(p => ({ ...p, z: height })), light);
  const left = corners.left - roof.overhang, right = corners.right + roof.overhang;
  const top = corners.top - roof.overhang, bottom = corners.bottom + roof.overhang;
  const u = { x: left, y: top, z: height }, v = { x: right, y: top, z: height };
  const w = { x: right, y: bottom, z: height }, k = { x: left, y: bottom, z: height };
  if (roof.profile === 'FLAT') return facade + tiledFace([u,v,w,k], light);
  if (roof.profile === 'SHED') return facade + tiledFace([{ ...u, z: height + roof.rise }, { ...v, z: height + roof.rise }, w, k], shade);
  const ridgeY = (top + bottom) / 2;
  const inset = roof.profile === 'HIP' ? Math.min((right - left) * .32, (bottom - top) / 2) : 0;
  const a = { x: left + inset, y: ridgeY, z: height + roof.rise };
  const b = { x: right - inset, y: ridgeY, z: height + roof.rise };
  return facade + tiledFace([u, v, b, a], light) + face([v, w, b], shade) + tiledFace([w, k, a, b], shade) + face([k, u, a], light);
}

function buildingOverlay(structure: BuildingPreview, projection: MapProjection, roofs: boolean) {
  const roofMarkup = roofs && (!structure.levelId || !structure.cutaway) ?
    structure.buildings.map(building => buildingRoofArt(building, projection)).join('') : '';
  if (roofMarkup) return roofMarkup;
  return structure.buildings.flatMap(building => building.stairs.flatMap(link => {
    const point = [link.fromLevelId, link.toLevelId].includes(structure.levelId ?? building.floors[0]!.id)
      ? (structure.levelId === link.toLevelId ? link.to : link.from) : undefined;
    if (!point) return [];
    const p = mapProjectPoint(point, projection);
    const color = link.open ? '#dec683' : '#97958b';
    return '<g><circle cx="' + p.x + '" cy="' + p.y + '" r="12" fill="#263128" stroke="' + color +
      '"/><path d="M' + (p.x-6) + ' ' + (p.y+4) + 'h4v-4h4v-4h4" fill="none" stroke="' + color + '" stroke-width="2"/></g>';
  })).join('');
}

export function mapArtworkPadding(projection: MapProjection, structure?: BuildingPreview) {
  if (projection !== 'DIMETRIC') return 0;
  return Math.max(120, ...(structure?.buildings ?? []).map(building =>
    building.floors.reduce((sum, floor) => sum + floor.height, 0) + (building.roof?.rise ?? 0) + 32));
}

export function renderMapSvg(doc: MapDocument, options: RenderOptions): string {
  const { projection, studio = false, lighting = false, grid = false, roofs = true, standalone = false, props = true } = options;
  const bounds = projectedMapBounds(doc.width, doc.height, projection);
  const pad = mapArtworkPadding(projection, options.structure);
  const layers = new Map(doc.layers.map((item, index) => [item.id, { ...item, index }]));
  const resources = new Map(doc.resources?.map(resource => [resource.id, resource]));
  const definitions = new Map<string, string>();
  const texture = (item: MapElement) => {
    const resource = item.resourceId && resources.get(item.resourceId);
    if (!resource || resource.kind !== 'MATERIAL' || item.kind === 'BARRIER' && !studio && item.obstacle.visibility === 'SECRET') return;
    const id = 'import-' + resource.id;
    if (!definitions.has(id)) definitions.set(id, '<pattern id="' + id + '" patternUnits="userSpaceOnUse" width="' + resource.width + '" height="' + resource.depth + '"><image xlink:href="' + resource.top + '" width="' + resource.width + '" height="' + resource.depth + '" preserveAspectRatio="none"/></pattern>');
    return 'url(#' + id + ')';
  };
  const flat = '<g transform="' + flatMatrix(projection) + '">';
  const surfacePaint = (item: Extract<MapElement,{kind:'STROKE'|'AREA'|'PATH'}>) => {
    const source = texture(item) ?? fillMaterial(item.material);
    if ((item.textureScale ?? 1) === 1 && !(item.textureRotation ?? 0)) return source;
    const id = 'surface-' + item.id;
    definitions.set(id,'<pattern id="' + id + '" xlink:href="' + source.slice(4,-1) + '" patternTransform="rotate(' +
      (item.textureRotation ?? 0) + ') scale(' + (item.textureScale ?? 1) + ')"/>');
    return 'url(#' + id + ')';
  };
  const surface = (item: MapElement) => {
    if (item.kind === 'AREA') return flat + polygon(item.points, surfacePaint(item)) + '</g>';
    if (item.kind !== 'PATH' && item.kind !== 'STROKE') return '';
    const { points, material, width } = item;
    if (item.kind === 'PATH' && item.edge) {
      const { shoulder, widthEnd, feather } = item.edge;
      const samples = mapRouteSamples(points, item.smooth);
      const widths = mapRouteWidths(samples, width, widthEnd);
      const painted = (addition: number, fill: string, alpha: number) => {
        const ribbon = polygon(mapRouteRibbon(samples, widths, addition), fill);
        const caps = (item.cap ?? 'round') === 'round'
          ? [0, samples.length - 1].map(i => {
            const p = samples[i]!, radius = widths[i]! / 2 + addition;
            return ellipse(p, radius, radius, fill);
          }).join('') : '';
        return '<g opacity="' + alpha + '">' + ribbon + caps + '</g>';
      };
      return flat + (feather ? painted(feather, fillMaterial(shoulder), .26) +
        painted(feather * .72, fillMaterial(shoulder), .45) + painted(feather * .44, fillMaterial(shoulder), .75) : '') +
        painted(Math.min(5, feather * .25), materialArt[material][2], .67) + painted(0, surfacePaint(item), 1) + '</g>';
    }
    const soft = item.kind === 'STROKE' && item.soft;
    const shape = item.kind === 'PATH' ? item.cap ?? 'round' : item.square ? 'square' : 'round';
    const alpha = item.kind === 'STROKE' ? item.opacity : 1;
    const stroke = (paint: string, wide: number, opacity: number) => '<path d="' + path(points.length > 1 ? points : [points[0]!, { x: points[0]!.x + .01, y: points[0]!.y }], item.kind === 'PATH' && item.smooth) +
      '" fill="none" stroke="' + paint + '" stroke-width="' + wide + '" opacity="' + opacity + '" stroke-linecap="' + shape + '" stroke-linejoin="round"/>';
    return flat + (soft ? stroke(materialArt[material][0], width, .2 * alpha) : '') +
      (item.kind === 'PATH' ? stroke(materialArt[material][2], width + 5, .61) : '') + stroke(surfacePaint(item), soft ? width * .86 : width, alpha) + '</g>';
  };
  const eligible = doc.elements.filter(item => {
    if (item.floorId || item.hidden) return false;
    const layer = layers.get(item.layer);
    return layer?.visible && (studio || (!layer.private && !item.gmOnly)) && (item.kind !== 'PROP' || props && (roofs || item.asset !== 'roof'));
  });
  const drawable = (item: MapElement) => item.kind === 'PROP' || item.kind === 'BARRIER';
  const sorted = (items: MapElement[]) => items.sort((a, b) => (layers.get(a.layer)?.index ?? 0) - (layers.get(b.layer)?.index ?? 0));
  const vertical = orderedMapFigures(eligible.filter(drawable), doc.layers, projection);
  const paint = (item: MapElement, svg: string) => '<g opacity="' + (layers.get(item.layer)?.opacity ?? 1) * (item.kind === 'PROP' ? item.opacity ?? 1 : 1) + '">' + svg + '</g>';
  const floor = options.overlay ? '' : flat + '<rect width="' + doc.width + '" height="' + doc.height + '" fill="' + fillMaterial(doc.ground) + '"/></g>';
  const clip = '<clipPath id="map-frame">' + polygon(rect(doc.width, doc.height).map(p => mapProjectPoint(p, projection)), '#fff') + '</clipPath>';
  const grids = grid ? flat + '<rect width="' + doc.width + '" height="' + doc.height + '" fill="url(#map-grid)"/></g>' : '';
  const night = !options.overlay && studio && lighting && doc.lighting.ambient === 'NIGHT' ? flat + '<rect width="' + doc.width + '" height="' + doc.height + '" fill="#182042" opacity=".53"/></g>' : '';
  const lights = studio && lighting && layers.get('LIGHTING')?.visible ? doc.lighting.lights.filter(light=>!light.floorId && light.enabled !== false).map(({ position, radius, tint, intensity }, i) => {
    const p = mapProjectPoint(position, projection);
    return '<radialGradient id="light-' + i + '"><stop stop-color="' + tint + '" stop-opacity="' + intensity * .7 + '"/><stop offset="1" stop-color="' + tint + '" stop-opacity="0"/></radialGradient>' +
      ellipse(p, radius, radius * (projection === 'DIMETRIC' ? .52 : 1), 'url(#light-' + i + ')');
  }).join('') : '';
  const terrain = sorted(eligible.filter(item => !drawable(item)));
  const patternIds = new Set<string>(options.overlay ? [] : [doc.ground]);
  for (const item of terrain) {
    if ('material' in item && !item.resourceId) patternIds.add(item.material);
    if (item.kind === 'PATH' && item.edge) patternIds.add(item.edge.shoulder);
  }
  const surfaces = terrain.map(item => paint(item, surface(item))).join('');
  const figures = vertical.map(item => {
    if (item.kind === 'BARRIER') return paint(item, barrier(item, projection, studio, texture(item)));
    if (item.kind !== 'PROP') return '';
    const resource = item.resourceId ? resources.get(item.resourceId) : undefined;
    const image = resource ? (projection === 'DIMETRIC' ? resource.dimetric ?? resource.top : resource.top) : mapDecorationImage(item.asset, item.finish, projection);
    if (!image) return paint(item, prop(item, projection));
    const id = 'figure-' + (resource?.id ?? item.asset);
    if (!definitions.has(id)) definitions.set(id, rasterDefinition(id, image));
    return paint(item, rasterShape(id, item, projection, resource));
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + (bounds.width + pad * 2) + '" height="' + (bounds.height + pad * 2) +
    '" viewBox="' + [bounds.x - pad, bounds.y - pad, bounds.width + pad * 2, bounds.height + pad * 2].join(' ') + '"><defs>' +
    patterns(doc.seed, patternIds) + [...definitions.values()].join('') + clip + '<pattern id="map-grid" width="' + doc.grid.size + '" height="' + doc.grid.size +
    '" patternUnits="userSpaceOnUse"><path d="M' + doc.grid.size + ' 0H0V' + doc.grid.size + '" stroke="#e9ddc7" stroke-opacity=".35" fill="none"/></pattern></defs>' +
    '<g clip-path="url(#map-frame)">' + floor + surfaces + grids +
    (projection === 'TOP_DOWN' || !standalone ? figures + night + lights + '</g>' : night + lights + '</g>' + figures) +
    (!options.overlay && options.structure ? buildingOverlay(options.structure, projection, roofs) : '') + '</svg>';
}

export function mapPropThumbnail(asset: MapProp, projection: MapProjection, options: MapAppearanceOptions = {}) {
  const art = mapPropArt[asset];
  const image = mapDecorationImage(asset, options.finish, projection);
  if (image) return '<svg xmlns="http://www.w3.org/2000/svg" width="104" height="88"><image href="' + image + '" width="104" height="88"/></svg>';
  const zoom = Math.min(1, 66 / Math.max(art.width, art.depth, art.rise));
  return '<svg xmlns="http://www.w3.org/2000/svg" width="104" height="88" viewBox="-52 -70 104 88"><g transform="scale(' + zoom + ')">' +
    prop({ ...options, id: '', layer: 'NATURE', kind: 'PROP', at: { x: 0, y: 0 }, asset, width: art.width, depth: art.depth, elevation: art.rise, rotation: 0, order: 0 }, projection) + '</g></svg>';
}

export function mapPropArtwork(asset: MapSceneAppearance['asset'], projection: MapProjection, width: number, depth: number, elevation: number, rotation: number, options: MapAppearanceOptions = {}) {
  const safe = (value: number, min: number, max: number) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
  const artwork = prop({ ...options, id: '', layer: 'NATURE', kind: 'PROP', at: { x: 0, y: 0 }, asset,
    width: safe(width, 1, 4096), depth: safe(depth, 1, 4096), elevation: safe(elevation, 0, 512), rotation: safe(rotation, -360, 360), order: 0 }, projection);
  return '<svg xmlns="http://www.w3.org/2000/svg">' + artwork + '</svg>';
}
