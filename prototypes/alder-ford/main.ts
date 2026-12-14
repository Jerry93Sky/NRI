import { frameClock } from './frame-clock';
import {
  type Action,
  type Board,
  type Fight,
  begin,
  clear,
  die,
  lamps,
  recover,
  resolve,
  tracks,
  vitality,
  who,
} from './encounter';
import { graphics, configureGraphics, scale as renderScale, trackFrames } from './graphics';
import { drawSpatial } from './graphics-lod';
import { director } from './battle-stage';
import { wolfRig } from './wolf-rig';
import { posture, resetPose, announce, health, pose } from './combat-view';
import { magic } from './magic';
import { dist } from './world';
import { table } from './table';
import { porch } from './porch';
import { Site } from './site';
import { metre, sill } from './units';
import { gate, panelDetails, stairs } from './hall';
import {
  interiorMap,
  insideName,
  furniture,
  checkFittings,
  plans,
  bounds,
  partition,
  validatePlan,
  landing,
  address,
  entry,
  floorCell,
  lighting,
} from './interior';
import { deckHeight } from './spans';
import { fillOutline, outline } from './outline';
import { clearView } from './sight';
import { batchStatic } from './batches';
import { windowLight } from './architecture';
import { extend, line, wallRun } from './construction';
import * as T from 'three';
import { traveller } from './actors';
import { climate, weatherNames } from './weather';
import { updateSight, memory, restoreMemory } from './sight';
import {
  bridgeModel,
  section,
  showGrid,
  field,
  model,
  rooms,
  paint,
  updateCover,
  tint,
  icon,
} from './scenery';
import { outdoorScale } from './dimensions';
import { demo, flat, readAtlas, revise, delta, floorNames, index, heightSampler, type Atlas } from './atlas';
import { labels, groups, apply } from './editor';
import {
  village,
  foundation,
  footprint,
  cell,
  groundMap,
  role,
  roles,
  terrain,
  outside,
  key,
  edge,
  route,
  solid,
  sides,
  same,
  type Kind,
  type Piece,
  type Point,
} from './world';
const el = (s: string) => document.querySelector<HTMLElement>(s)!;
function createRenderer() {
  try {
    try {
      return new T.WebGLRenderer({ antialias: !!graphics.settings.antialias, preserveDrawingBuffer: true });
    } catch {
      graphics.choose('low');
      return new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: false });
    }
  } catch (error) {
    document.body.innerHTML =
      '<dialog open><h2>WebGL 2 недоступен</h2>Проверьте аппаратное ускорение браузера и перезапустите страницу. Автономная карта требует WebGL 2 даже на минимальном качестве.<p><a style="color:#ffdc91" href="?quality=low">Повторить с 3D Low</a></p>Если установлен сервер EVERDOOR, откройте существующую кампанию в классическом столе.</dialog>';
    throw error;
  }
}
import { lab, performanceTest } from './benchmark';
import { setFootSurface } from './footing';
const renderer = createRenderer();
const canvas = renderer.domElement;
el('main').append(canvas);

let dirty = true;
function invalidate() {
  dirty = true;
  renderer.shadowMap.needsUpdate = true;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const site = new Site();

const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
scene.background = new T.Color('#243846');
const target = new T.Vector3(-0.6, 0, -3.1);
let initialFraming = true;
let elevation = 28;
let width = 28,
  angle = 0.48;
let shownAngle = angle,
  shownWidth = width;
const focus = target.clone();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let motion = !reducedMotion,
  weather = 0,
  gridEnabled = false;
const forecast = document.querySelector<HTMLSelectElement>('#weather')!;
forecast.innerHTML = weatherNames
  .map((name, i) => '<option value="' + i + '">' + name + '</option>')
  .join('');
forecast.onchange = () => {
  weather = Number(forecast.value);
  refresh();
};
const lens = director(),
  cinema = document.querySelector<HTMLButtonElement>('#cinema')!;
let cinematic = true,
  beastMotion: ReturnType<typeof wolfRig> | undefined;
cinema.onclick = () => {
  cinematic = !cinematic;
  cinema.setAttribute('aria-pressed', String(cinematic));
  cinema.textContent = cinematic ? 'Кино' : 'Обзор';
  lens.cancel();
  view();
};
function view() {
  dirty = true;
  const w = site.visible ? shownWidth * metre : shownWidth;

  const half = w / 2;
  camera.near = 0.1;
  camera.left = -half;
  camera.right = half;
  camera.top = (half * innerHeight) / innerWidth;
  camera.bottom = -camera.top;
  const center = site.visible ? site.toMap(focus) : focus;
  const turn = shownAngle + (site.visible ? site.yaw : 0);
  camera.position.set(Math.sin(turn) * 35, site.visible ? 28 : elevation, Math.cos(turn) * 35).add(center);
  camera.lookAt(center);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
function resize() {
  graphics.actualScale = renderScale();
  if (renderer.getPixelRatio() !== graphics.actualScale) renderer.setPixelRatio(graphics.actualScale);
  renderer.setSize(innerWidth, innerHeight);
  view();
}
onresize = resize;
resize();
const rim = new T.DirectionalLight('#b4ccff', 0.38);
rim.position.set(6, 4, -12);
const sun = new T.DirectionalLight('#ffdfaa', 2.45),
  sky = new T.HemisphereLight('#fff5e3', '#9992ac', 1.45);
sun.position.set(-11, 18, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, near: 0.5, far: 60 });
sun.shadow.normalBias = 0.028;
sun.shadow.bias = -0.0002;
const buildings = new T.Group();
function releaseInstance(group: T.Object3D) {
  group.traverse((o) => {
    if (o instanceof T.Mesh && o.userData.unique) o.geometry.dispose();
    if (o instanceof T.InstancedMesh) o.dispose();
  });
}
function dispose(group: T.Group) {
  releaseInstance(group);
  group.clear();
}
const grid = new T.GridHelper(30, 30, 0xffd26d, 0xf5df9a);
grid.position.y = 0.069;
grid.material.transparent = true;
grid.material.opacity = 0.3;
const active = new T.Mesh(
  new T.RingGeometry(0.348, 0.36, 80),
  new T.MeshBasicMaterial({ color: '#efc77a', side: T.DoubleSide, transparent: true, opacity: 0.78 }),
);
active.rotation.x = -Math.PI / 2;
const hint = new T.Mesh(
  new T.BoxGeometry(1, 0.03, 1),
  new T.MeshBasicMaterial({ color: '#ffda56', transparent: true, opacity: 0.6 }),
);
let drafting = false;
const corners: Point[] = [];
const planGhost = new T.InstancedMesh(
  hint.geometry,
  new T.MeshBasicMaterial({ transparent: true, opacity: 0.74, depthTest: false, depthWrite: false }),
  970,
);
planGhost.frustumCulled = false;
planGhost.renderOrder = 40;
planGhost.count = 0;
planGhost.visible = false;
scene.add(planGhost);
function previewOutline(cursor?: Point) {
  const points = cursor ? [...corners, cursor] : corners;
  let count = 0;
  const matrix = new T.Matrix4(),
    color = new T.Color();
  function mark(x: number, z: number, size: number, tint: string) {
    planGhost.setMatrixAt(count, matrix.makeScale(size, 1, size).setPosition(x, height(x, z) + 0.12, z));
    planGhost.setColorAt(count++, color.set(tint));
  }
  for (const p of fillOutline(points)) mark(p.x + 0.5, p.z + 0.5, 0.94, '#569d88');
  points.forEach((p, i) => mark(p.x, p.z, 0.28, i ? '#ffe1a3' : '#ff823a'));
  planGhost.count = count;
  planGhost.visible = count > 0;
  planGhost.instanceMatrix.needsUpdate = true;
  if (planGhost.instanceColor) planGhost.instanceColor.needsUpdate = true;
  dirty = true;
}
function stopOutline() {
  drafting = false;
  tool = 'wall';
  corners.length = 0;
  planGhost.count = 0;
  planGhost.visible = false;
  dirty = true;
}
function buildOutline() {
  try {
    const next = outline(map, corners, stone);
    stopOutline();
    commit(next);
  } catch (e) {
    say((e as Error).message);
  }
}
const cast = roles.map((_, i) => traveller(i));
const air = climate(scene);
const models = cast.map((a) => a.root),
  lights = [0, 1, 2, 3].map(() => new T.PointLight('#ffae52', 0, 6));
const modelScales = models.map((m) => m.scale.clone());
let objects = new T.Group(),
  staticParts = new T.Group();
scene.add(staticParts);
const points = new T.InstancedMesh(
  new T.SphereGeometry(0.081, 6, 6),
  new T.MeshBasicMaterial({ color: '#fff3ae' }),
  900,
);
points.count = 0;
points.frustumCulled = false;
scene.add(points);
scene.add(
  site,
  sun.target,
  field,
  objects,
  sun,
  sky,
  rim,
  buildings,
  grid,
  active,
  hint,
  ...models,
  ...lights,
);
type Blueprint = { floors: Piece[][]; storey: number };
type Interior = Blueprint & {
  framed?: boolean;
  host: Piece;
  outside: Point[];
  levels: number[];
  leader: number;
  arrival?: number;
  past: Blueprint[];
  future: Blueprint[];
  view: T.Vector3;
  width: number;
  angle: number;
};
let inside: Interior | undefined;
let solo = false;
let roomStates = new Map<string, Set<string>>();
const slot = 'everdoor.ford.v3';
let world = demo(),
  level = 1;
try {
  const raw = lab ? null : localStorage.getItem(slot);
  if (raw) world = readAtlas(raw);
  else {
    // Pre-porch runs may have been stored without a separate atlas.
    const run = lab ? null : localStorage.getItem(slot + '.run');
    if (run) {
      const saved = JSON.parse(run);
      if (saved.version !== signature(world)) {
        const legacy = demo(true);
        if (saved.version === signature(legacy)) world = legacy;
      }
    }
  }
} catch {
  console.warn('Ошибка чтения карты');
}
let map = world.layers[level],
  height = heightSampler(world, level);
const altitude = (p: Point) => height(p.x + 0.5, p.z + 0.5);
function walkingSurface(x: number, z: number) {
  const tile = { x: Math.floor(x), z: Math.floor(z) };
  if (ground.get(cell(tile)) === 'bridge') return deckHeight;
  let y = height(x, z);
  for (const building of entrances) {
    const f = foundation(building)!,
      scale = 0.42;
    const offset = (z - f.z) * (building.flip ? -1 : 1) - f.d;
    if (Math.abs(x - f.x) < 0.63 * scale && offset >= 0 && offset < 0.58 * scale)
      y = Math.max(y, height(f.x, f.z) + sill * (offset < 0.13 ? 1 : offset < 0.19 ? 0.667 : 0.333));
  }
  return y;
}
setFootSurface((x, z) => (level === 1 ? walkingSurface(x, z) : 0));
let innDoor: Piece | undefined;
let entrances: Piece[] = [];
// Same topology: the cubic height filter reads a 4x4 neighbourhood.
function deform(previous?: ReturnType<typeof heightSampler>) {
  height = heightSampler(world, level);
  const surface = heightSampler(world, level, true);
  const geo = field.geometry,
    v = geo.attributes.position;
  const dirty = new Set<number>();
  if (previous) {
    for (let z = -15; z < 15; z++)
      for (let x = -15; x < 15; x++) {
        if (previous(x + 0.5, z + 0.5) === height(x + 0.5, z + 0.5)) continue;
        for (let j = z - 2; j <= z + 1; j++) for (let k = x - 2; k <= x + 1; k++) dirty.add(k + 32 * j);
      }
    if (!dirty.size) return;
  }
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      z = -v.getY(i);
    if (!previous || dirty.has(Math.floor(x - 0.5) + 32 * Math.floor(z - 0.5))) v.setZ(i, surface(x, z));
  }
  v.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}
let ground = groundMap(map),
  houses: ReturnType<typeof rooms> = [];
let streetHouses: ReturnType<typeof rooms> = [];
let bridge: T.Group;
function rebuild(previous?: ReturnType<typeof heightSampler>) {
  if (inside) {
    height = () => 0;
    ground = groundMap(map);
    houses = [];
    entrances = [];
    const before = inside.framed ? site.toMap(focus) : focus.clone();
    inside.framed = true;
    site.draw(map, inside.storey, edit && gridEnabled);
    focus.copy(site.toPlan(before));
    view();
    return;
  }
  dispose(buildings);
  deform(previous);
  ground = groundMap(map);
  entrances = map.filter((p) => foundation(p));
  houses = inside ? [] : rooms(map);
  innDoor = undefined;
  if (level === 1) {
    streetHouses = houses;
    const upper = groundMap(world.layers[2]);
    for (const house of houses) {
      house.roof.scale.y = 0.39;
      if (![...house.tiles].every((id) => upper.has(id))) continue;
      const facade = new T.Group();
      for (const p of world.layers[2]) {
        if (edge(p.kind) && house.border.has(key(p))) facade.add(model(p));
      }
      if (!facade.children.length) continue;
      house.roof.position.y = 2.3 * 0.39;
      house.roof.add(facade);
      const entry = map.find(
        (p) =>
          p.kind === 'door' &&
          !p.side &&
          house.border.has(key(p)) &&
          house.tiles.has(cell(p) - 32) &&
          [-1, 1].every((dx) =>
            map.some((o) => o.kind === 'wall' && !o.side && o.x === p.x + dx && o.z === p.z),
          ),
      );
      if (
        entry &&
        entry.x === -5 &&
        entry.z === 0 &&
        map.some((o) => o.kind === 'stairs' && house.tiles.has(cell(o)))
      )
        innDoor = entry;
    }
  }
  bridge = bridgeModel(map);
  buildings.add(bridge, paint(map, level !== 1, height), ...houses.map((h) => h.roof));
}
rebuild();
const land = (p: Point) =>
  !outside(p) && ground.get(cell(p)) !== 'water' && (level === 1 || ground.has(cell(p)));
const exists = (i: number) => world.layers[1].some((p) => p.kind === roles[i]);
const start = (): Point[] =>
  roles.map((kind) => {
    const p = world.layers[1].find((o) => o.kind === kind);
    return p ? { x: p.x, z: p.z } : { x: -40, z: -40 };
  });
let category = 'Земля',
  roomTool = false,
  brushSize = 1;
const names = ['Мира', 'Ян', 'Рута'];
type Snapshot = { world: Atlas; level: number };
const history: Snapshot[] = [],
  redo: Snapshot[] = [];
let actorLevels = [1, 1, 1],
  doors = [new Set<string>(), new Set<string>(), new Set<string>()],
  fogs = ['', '', ''];
function switchTo(to: number) {
  if (level === to) return;
  if (!edit) fogs[level] = memory();
  level = to;
  map = world.layers[level];
  open = doors[level];
  restoreMemory(fogs[level] || btoa('\0'.repeat(160 * 160)));
  rebuild();
  place();
}

let actors = start(),
  hero = exists(0) ? 0 : 1,
  edit = !(exists(0) || exists(1)),
  dusk = false,
  night = false,
  roofBrush = -1,
  tool: Kind | 'erase' = 'road',
  hasKey = false,
  hasBell = false,
  tolls = 0;
let open = doors[1],
  path: Point[] = [],
  finish = () => {},
  timer = 0;
let cut = false;
let fight: Fight | undefined,
  fast = false;
let dark = new Set<string>();
const tried = new Set<string>();
function lockAttempt() {
  if (edit || inside || level !== 1 || !exists(2) || hasKey || fight) return;
  return map.find(
    (o) =>
      o.kind === 'chest' &&
      !open.has(key(o)) &&
      !tried.has(hero + ':' + key(o)) &&
      exposed(o) &&
      approaches(o).some((q) => same(q, actors[hero])),
  );
}
const reachable = new T.InstancedMesh(
  new T.RingGeometry(0.067, 0.08, 24),
  new T.MeshBasicMaterial({
    color: '#ffdc95',
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
  }),
  12,
);
reachable.frustumCulled = false;
reachable.count = 0;
scene.add(reachable);
const beast = new T.Group();
scene.add(beast);
const spot = (p: Point) => new T.Vector3(p.x + 0.5, walkingSurface(p.x + 0.5, p.z + 0.5) + 0.028, p.z + 0.5);
const effects = magic(scene, beast, spot);
const board = (): Board => ({
  map,
  open,
  party: actors,
  dark,
  present: actors.map((_, i) => exists(i) && actorLevels[i] === 1),
  pass: (a, b) => land(b) && exposed(b) && Math.abs(altitude(a) - altitude(b)) <= 0.85,
});
const pace = () => (fast ? 8.4 : 5.2);
const bars = health(camera);
const tactics = table({
  scene,
  heroes: models,
  board,
  spot,
  warn: say,
  draw: invalidate,
  save: saveGame,
  animate: () => motion,
  pace,
  focus(p) {
    initialFraming = false;
    target.copy(spot(p));
    width = 8.4;
    view();
  },
  leave() {
    place();
    refresh();
    select(hero, true);
  },
});
function focusFight() {
  if (!fight) return;
  initialFraming = false;
  target.copy(spot(fight.foe)).lerp(spot(actors[hero]), 0.5);
  width = Math.max(7.5, 2.1 * dist(actors[hero], fight.foe) + 4);
  view();
}
function encounterHud() {
  const panel = el('#encounter'),
    tools = el('#journey');
  const outdoor = !edit && !inside && level === 1;
  tools.hidden = edit;
  if (!edit)
    tools.innerHTML =
      button('pace', fast ? 'Бег' : 'Шаг', fast) +
      button('check', 'd20') +
      (outdoor && !fight ? button('tactics', 'Бой D&D') + button('tracks', 'Следы зверя') : '');
  reachable.count = 0;
  panel.hidden = !fight || !outdoor;
  beast.visible = !!(fight && outdoor && (!fight.result || !fight.life || effects.busy));
  if (!fight || !outdoor) return;
  if (!beast.children.length) {
    const wolf = model({ kind: 'wolf', side: false, x: 0, z: 0 });
    wolf.position.set(0, 0, 0);
    wolf.rotation.y = 0;
    wolf.userData = beast.userData;
    beastMotion = wolfRig(wolf);
    wolf.scale.setScalar(metre * 1.22);
    const mark = new T.Mesh(
      new T.RingGeometry(0.332, 0.361, 64),
      new T.MeshBasicMaterial({ color: '#ff6744', side: T.DoubleSide }),
    );
    mark.rotation.x = -Math.PI / 2;
    beast.add(wolf, mark);
  }
  const f = fight,
    b = board(),
    p = actors[hero],
    range = dist(p, f.foe);
  if (!effects.busy) beast.position.copy(spot(f.foe));
  if (!effects.busy && !f.result && !path.length) {
    const blocked = actors.filter((_, i) => i !== hero && b.present[i]).concat(f.foe);
    for (let x = p.x - f.steps; x <= p.x + f.steps; x++)
      for (let z = p.z - f.steps; z <= p.z + f.steps; z++) {
        const q = { x, z };
        if (same(p, q) || dist(p, q) > f.steps || !land(q)) continue;
        const way = route(p, [q], map, open, blocked, (a, c) => dist(p, c) <= f.steps && b.pass(a, c));
        if (way && way.length <= f.steps)
          reachable.setMatrixAt(
            reachable.count++,
            new T.Matrix4().makeRotationX(-Math.PI / 2).setPosition(spot(q)),
          );
      }
    reachable.instanceMatrix.needsUpdate = true;
  }
  (beast.children[1] as T.Mesh<T.RingGeometry, T.MeshBasicMaterial>).material.color.setHex(
    f.frozen ? 0x6adfff : 0xff6744,
  );
  beast.rotation.y = Math.atan2(p.x - f.foe.x, p.z - f.foe.z);
  const canSee = clear(b, p, f.foe),
    canCast = range <= 4 && canSee;
  panel.innerHTML =
    '<small>РАУНД ' +
    f.round +
    '　/　' +
    (f.result ? 'ИТОГ' : 'ХОД · ' + names[hero]) +
    '</small><strong></strong><div class="life"><i style="width:' +
    (f.life / 16) * 100 +
    '%"></i></div><div class="note"></div><ol></ol>';
  panel.querySelector('strong')!.textContent = f.result || 'Сумрачный волк　' + f.life + '/16';
  panel.querySelector('.note')!.textContent = f.result
    ? 'Встреча окончена'
    : (f.frozen ? 'Скован · ' : '') +
      (canSee ? 'До цели ' + range + ' ш.' : 'Цель за преградой') +
      ' · защита 12';
  for (const line of f.log.slice(-4)) {
    const li = document.createElement('li');
    li.textContent = line;
    panel.querySelector('ol')!.appendChild(li);
  }
  el('#party').innerHTML = who
    .map((name, i) =>
      b.present[i]
        ? button(
            'p' + i,
            '<i class="face f' +
              i +
              '"></i>' +
              name +
              '<span>' +
              f.hp[i] +
              '/' +
              vitality[i] +
              ' ♥</span><em>' +
              f.focus[i] +
              ' ✦</em>',
            hero === i,
          )
        : '',
    )
    .join('');
  const bar = el('footer');
  const act = (id: Action, label: string, hint: string, enabled = true) =>
    '<button data-id="round-' +
    id +
    '" ' +
    (enabled ? '' : 'disabled') +
    '><b>' +
    label +
    '</b><span>' +
    hint +
    '</span></button>';
  bar.innerHTML = f.result
    ? button('resume', 'Продолжить путь') + button('again', 'Повторить встречу')
    : button('focusFoe', 'Шаги · ' + f.steps + '/2') +
      act('strike', 'Удар', 'd20 + ' + (hero ? 6 : 4) + ' · рядом', range === 1 && canSee) +
      act('ice', 'Лёд', '1✦ · 1d6 + 2', canCast && f.focus[hero] > 0) +
      act(
        'heal',
        'Исцелить',
        '1✦ · раненый',
        f.focus[hero] > 0 && f.hp.some((h, i) => b.present[i] && h < vitality[i]),
      ) +
      act('flare', 'Вспышка', 'фонарь · −4', !!lamps(f, b).length) +
      act('calm', 'Успокоить', 'd20 + ' + ((hero ? 2 : 5) + (f.frozen ? 4 : 0)) + ' ≥ 13', canCast) +
      act('guard', 'Защита', '+5 · конец хода') +
      act('flee', 'Отступить', 'выйти из боя');
  if (effects.busy || path.length)
    for (const button of bar.querySelectorAll('button')) button.disabled = true;
}
function encounterAction(id: string, lamp?: Piece) {
  if (effects.busy || path.length) {
    say('Дождись завершения действия');
    return;
  }
  if (id === 'tracks' || id === 'again') {
    const foe = tracks(board(), hero);
    if (!foe) {
      say('Выйди на свободную дорогу и поищи следы снова.');
      return;
    }
    fight = begin(foe, hero);
    focusFight();
    say('Щёлкни по дороге, чтобы пройти до двух шагов. Затем выбери действие.');
  } else if (id === 'resume') {
    fight = undefined;
    models.forEach(resetPose);
    resetPose(beast);
  } else if (fight && id === 'focusFoe') {
    focusFight();
    say('Выбери место на земле. За ход можно пройти до двух шагов.');
    return;
  } else if (fight && id.startsWith('round-')) {
    const previous = fight.log.slice();
    const error = resolve(
      fight,
      board(),
      id.slice(6) as Action,
      (e) => {
        if (motion) effects.push(e);
      },
      lamp,
    );
    if (error) {
      say(error);
      return;
    }
    announce(fight.log, previous);
    say('');
    hero = fight.turn;
    if (!fight.result) focusFight();
  } else return;
  if (id === 'round-flare') refresh();
  else {
    hud();
    saveGame();
    invalidate();
  }
}

function signature(atlas: Atlas = world) {
  return JSON.stringify([
    atlas.heights,
    atlas.layers.map((layer) =>
      layer.map((p) => [
        key(p),
        p.kind,
        p.scale ?? 1,
        p.flip ?? false,
        ...(p.upper?.length || p.bays ? [p.bays, p.fittings, p.upper] : []),
      ]),
    ),
  ]);
}
function saveGame() {
  if (edit || lab) return;
  try {
    localStorage.setItem(
      slot + '.run',
      JSON.stringify({
        version: signature(),
        tactics: tactics.saved,
        fight,
        fast,
        dark: [...dark],
        tried: [...tried],
        actors: inside ? inside.outside : actors,
        visit: inside
          ? {
              address: key(inside.host),
              at: actors[hero],
              positions: actors,
              storey: inside.storey,
              leader: inside.leader,
              solo: actorLevels[1 - inside.leader] !== 3,
            }
          : undefined,
        rooms: [...roomStates].map(([address, values]) => [address, [...values]]),
        hero,
        night,
        dusk,
        weather,
        hasKey,
        hasBell,
        tolls,
        actorLevels: inside ? inside.levels : actorLevels,
        doors: doors.map((set) => [...set]),
        fogs: fogs.map((f, i) => (i === level ? memory() : f)),
      }),
    );
  } catch {
    say('Не удалось сохранить ход');
  }
}
function restoreGame() {
  if (lab) return;
  try {
    const s = JSON.parse(localStorage.getItem(slot + '.run') || 'null');
    if (
      !s ||
      s.version !== signature() ||
      ![0, 1].includes(s.hero) ||
      !Array.isArray(s.actors) ||
      s.actors.length !== 3 ||
      !exists(s.hero) ||
      !Array.isArray(s.actorLevels) ||
      s.actorLevels.length !== 3 ||
      !s.actorLevels.every((i: number) => [0, 1, 2].includes(i)) ||
      !s.actors.every(
        (p: Point, i: number) =>
          p &&
          Number.isInteger(p.x) &&
          Number.isInteger(p.z) &&
          (exists(i)
            ? !outside(p) &&
              (s.actorLevels[i] === 1 ? land(p) : groundMap(world.layers[s.actorLevels[i]]).has(cell(p)))
            : same(p, start()[i])),
      ) ||
      ![s.doors, s.fogs].every((a) => Array.isArray(a) && a.length === 3) ||
      !s.doors.every(Array.isArray) ||
      !s.fogs.every((f: string) => typeof f === 'string' && (!f || atob(f).length === 25600)) ||
      ![0, 1, 2, 3].includes(s.tolls)
    )
      return;
    actorLevels = s.actorLevels;
    fogs = s.fogs;
    doors = world.layers.map(
      (m, i) =>
        new Set(
          m.filter((p) => (p.kind === 'door' || p.kind === 'chest') && s.doors[i].includes(key(p))).map(key),
        ),
    );
    open = doors[level];
    if (fogs[1]) restoreMemory(fogs[1]);
    actors = s.actors;
    hero = s.hero;
    night = !!s.night;
    dusk = !night && s.dusk === true;
    weather = Number.isInteger(s.weather) && weatherNames[s.weather] ? s.weather : 0;
    forecast.value = String(weather);
    hasKey = !!s.hasKey;
    hasBell = !!s.hasBell;
    tolls = s.tolls;
    fast = s.fast === true;
    dark = new Set(
      map.filter((o) => o.kind === 'lamp' && Array.isArray(s.dark) && s.dark.includes(key(o))).map(key),
    );
    for (const chest of world.layers[1].filter((o) => o.kind === 'chest'))
      for (const i of [0, 1]) {
        const id = i + ':' + key(chest);
        if (Array.isArray(s.tried) && s.tried.includes(id)) tried.add(id);
      }
    switchTo(actorLevels[hero]);
    if (level === 1 && !s.visit) fight = recover(s.fight, board(), hero);
    if (fight) focusFight();
    else if (level === 1 && !s.visit) tactics.restore(s.tactics);
    for (const h of world.layers[1].filter((o) => foundation(o)))
      plans(h).forEach((items, i) => {
        const id = address(h, i);
        const values = Array.isArray(s.rooms)
          ? s.rooms.find((v: unknown) => Array.isArray(v) && v[0] === id)?.[1]
          : null;
        if (Array.isArray(values))
          roomStates.set(id, new Set(items.filter((o) => values.includes(key(o))).map(key)));
      });
    const host = world.layers[1].find((o) => foundation(o) && key(o) === s.visit?.address);
    const leader = [0, 1].includes(s.visit?.leader) ? s.visit.leader : hero;
    if (host && level === 1 && approaches(host).some((q) => same(q, actors[leader]))) {
      solo = s.visit.solo === true;
      enterRoom(host, leader, s.visit.storey, s.visit.positions ?? { [hero]: s.visit.at });
      return;
    }
    if (level !== 1) {
      target.set(actors[hero].x + 0.5, 0, actors[hero].z + 0.5);
      const floor = map.filter((p) => terrain(p.kind));
      if (floor.length) {
        const xs = floor.map((p) => p.x),
          zs = floor.map((p) => p.z);
        target.set(
          (Math.min(...xs) + Math.max(...xs) + 1) / 2,
          0.6,
          (Math.min(...zs) + Math.max(...zs) + 1) / 2,
        );
      }
      width = Math.max(14, (innerWidth / innerHeight) * 10);
      view();
    }
  } catch {}
}
function say(s: string) {
  clearTimeout(timer);
  el('#toast').innerText = s;
  timer = window.setTimeout(() => (el('#toast').innerText = ''), 3600);
}
const revealed = (h: (typeof houses)[number]) =>
  edit ||
  level !== 1 ||
  actors.slice(0, 2).some((a, i) => actorLevels[i] === level && h.tiles.has(cell(a))) ||
  [...open].some((k) => h.border.has(k));
const contents = () => houses.some(revealed);
const exposed = (p: Point) => !houses.some((h) => h.tiles.has(cell(p)) && !revealed(h));
function vision(clear = false) {
  if (inside) return;
  updateSight(
    actors.slice(0, 2).filter((_, i) => exists(i) && actorLevels[i] === level),
    map,
    open,
    night,
    edit || !!inside,
    clear,
  );
}
// Match light falloff to the village scale and keep the source above the hood.
function heroLight() {
  return level === 1 ? 6.5 * metre * metre : 6.5;
}
// Standalone documents use occupied slots, not server UUIDs. Track moves across
// history without serializing runtime identities or conflating copies.
const moved = new WeakMap<Piece, object>();
function refresh(reuseEditor = false) {
  objects.visible = true;
  buildings.visible = true;
  vision();
  saveGame();
  invalidate();
  cut = contents();
  tint(night, level === 1 ? weather : 0, dusk);
  windowLight(night, dusk);
  for (const h of houses) h.roof.visible = (edit && roofBrush >= 0 && !overview) || !revealed(h);
  grid.visible = false;
  showGrid(edit && gridEnabled && !overview && !inside);
  if (inside) {
    site.orient(angle);
    for (const h of streetHouses) {
      const f = foundation(inside.host)!;
      const x = Math.sin(angle + site.yaw),
        z = Math.cos(angle + site.yaw);
      h.roof.visible =
        !h.tiles.has(cell(inside.host)) &&
        ![...h.tiles].some((id) => {
          const tx = ((((id + 16) % 32) + 32) % 32) - 16,
            tz = (id - tx) / 32;
          const dx = tx + 0.5 - f.x,
            dz = tz + 0.5 - f.z;
          return (
            dx * x + dz * z > 0 &&
            dx * x + dz * z < 6 &&
            Math.abs(dx * z - dz * x) < Math.abs(f.w * z) + Math.abs(f.d * x) + 1
          );
        });
    }
  }
  models.forEach(
    (g, i) => (g.visible = !overview && exists(i) && actorLevels[i] === level && exposed(actors[i])),
  );
  if (inside)
    for (let i = 0; i < 2; i++) if (actorLevels[i] === 1 && exists(i) && !edit) models[i].visible = true;
  dispose(staticParts);
  // Preserve the tree buffers while moving, changing light or opening a door.
  const reuse = new Map<Piece, T.Object3D>();
  const retained = new Set(map);
  const bySlot = reuseEditor ? new Map(map.map((p) => [key(p), p])) : undefined;
  const byMove = new Map<object, Piece>();
  if (reuseEditor)
    for (const p of map) {
      const id = moved.get(p);
      if (id) byMove.set(id, p);
    }
  for (const branch of [...objects.children]) {
    const prop = branch.userData.p as Piece;
    const id = moved.get(prop);
    // A tree's procedural seed depends on its tile, so regenerate just that tree.
    const candidate = bySlot?.get(key(prop)) ?? (id && !branch.userData.crown ? byMove.get(id) : undefined);
    if (candidate === prop && prop.kind !== 'boat') {
      reuse.set(prop, branch);
      continue;
    }
    if (
      candidate &&
      prop.kind === candidate.kind &&
      !edge(prop.kind) &&
      !foundation(prop) &&
      !furniture.includes(prop.kind) &&
      prop.kind !== 'boat' &&
      !branch.userData.unlit
    ) {
      branch.position.x = candidate.x + 0.5 + (candidate.dx ?? 0);
      branch.position.z = candidate.z + 0.5 + (candidate.dz ?? 0);
      branch.rotation.y += (Number(!!candidate.flip) - Number(!!prop.flip)) * Math.PI;
      branch.scale.multiplyScalar((candidate.scale ?? 1) / (prop.scale ?? 1));
      reuse.set(candidate, branch);
      continue;
    }
    if (
      candidate &&
      prop.kind !== 'boat' &&
      (candidate === prop || JSON.stringify(prop) === JSON.stringify(candidate))
    ) {
      reuse.set(candidate, branch);
      continue;
    }
    if (!branch.userData.crown || !retained.has(prop) || !exposed(prop) || overview) continue;
    if (!reuseEditor) objects.remove(branch);
    branch.traverse((o) => (o.visible = true));
    reuse.set(prop, branch);
  }
  if (reuseEditor) {
    const keep = new Set(reuse.values());
    for (const node of [...objects.children])
      if (!keep.has(node)) {
        node.removeFromParent();
        releaseInstance(node);
      }
  } else dispose(objects);
  lights.forEach((l) => (l.intensity = 0));
  let n = inside ? 0 : 2;
  for (const p of map) {
    if (terrain(p.kind) || role(p.kind) || (!edge(p.kind) && !exposed(p))) continue;
    if (overview && (edge(p.kind) || ground.get(cell(p)) === 'wood')) continue;
    const low = inside
      ? edge(p.kind) &&
        (partition(p, inside.host) || (p.side ? p.x : p.z) * (p.side ? Math.sin(angle) : Math.cos(angle)) > 0)
      : !edit &&
        p.kind === 'wall' &&
        houses.some(
          (h) =>
            revealed(h) &&
            h.border.has(key(p)) &&
            (h.tiles.has(cell(p)) ? -1 : 1) * (p.side ? Math.sin(angle) : Math.cos(angle)) > 0,
        );
    const g = inside && delta(p.kind) ? stairs(p) : (reuse.get(p) ?? model(p, open.has(key(p)), low, ground));
    if (p === innDoor && !reuse.has(p)) g.add(porch());
    if (inside && edge(p.kind)) {
      if (low && p.kind === 'door') {
        g.clear();
        if (partition(p, inside.host)) g.add(gate(open.has(key(p))));
      }
      if (!(partition(p, inside.host) && p.kind === 'door'))
        g.add(panelDetails(p, !inside.storey && inside.host.kind === 'chapel', low, bounds(inside.host).top));
    }
    if (level === 1) {
      if (edge(p.kind)) g.scale.y = 0.39;
      else if (!reuse.has(p)) g.scale.multiplyScalar(outdoorScale(p.kind));
    }
    g.position.y = height(g.position.x, g.position.z) + (foundation(p) ? sill - 0.32 * g.scale.y : 0);
    g.userData.p = p;
    g.userData.units = level === 1 ? outdoorScale(p.kind) : 1;
    g.userData.unlit = lighting.includes(p.kind) && open.has(key(p));
    if (!edit && level === 1 && p.kind === 'lamp' && dark.has(key(p))) {
      g.userData.unlit = true;
      for (const child of [...g.children])
        if (child instanceof T.Mesh && child.material instanceof T.MeshBasicMaterial) g.remove(child);
    }
    if (g.parent !== objects) objects.add(g);
    if (
      !g.userData.unlit &&
      ['lamp', 'hearth', 'fire', 'candles', 'chandelier'].includes(p.kind) &&
      n < lights.length
    ) {
      lights[n].position.copy(g.position);
      const light = lights[n++];
      if (p.kind === 'lamp') light.position.x += (p.flip ? 1 : -1) * 0.44 * (p.scale ?? 1) * g.userData.units;
      light.position.y +=
        (p.kind === 'hearth'
          ? 0.62
          : p.kind === 'chandelier'
            ? 2
            : p.kind === 'lamp'
              ? 1.63
              : p.kind === 'fire'
                ? 0.63
                : 1.28) *
        (p.scale ?? 1) *
        g.userData.units;
      if (p.kind === 'hearth') light.position.z += (p.flip ? -1 : 1) * 0.52 * g.userData.units;
      light.color.set(p.kind === 'hearth' ? '#ff8b38' : '#ffb35a');
      light.userData.power = p.kind === 'hearth' ? 5.4 : inside ? 2.36 : 4.7;
      light.intensity = light.userData.power;
    }
  }
  rim.intensity = inside ? 0.09 : night ? 0.24 : dusk ? 0.46 : 0.34;
  sky.intensity = night ? 0.55 : 1.04;
  sky.color.set(night ? '#789de4' : '#d8e6ff');
  sun.color.set(night ? '#8aaaff' : '#ffe0ae');
  sun.intensity = night ? 0.74 : 3.13;
  sun.position.set(dusk ? -14 : -10, dusk ? 8 : 11, 6);
  if (dusk) {
    sky.color.set('#abb5e7');
    sky.intensity = 1.09;
    sun.color.set('#ff9f4f');
    sun.intensity = 3.12;
  }
  scene.fog = new T.Fog(night ? '#152036' : dusk ? '#c8805f' : '#a4b9b1', 46, night ? 83 : 99);
  document.body.dataset.light = night ? 'night' : dusk ? 'dusk' : 'day';

  if (inside) {
    sky.intensity = night ? 0.48 : dusk ? 0.84 : 1.04;
    sky.color.set(night ? '#95ade4' : '#ffead3');
    sun.intensity = night ? 0.4 : dusk ? 1.27 : 2.06;
    sun.position.set(-11, 9, -7).applyQuaternion(site.quaternion);
  }
  if (level === 1 && weather > 0 && weather < 4) {
    sun.intensity *= 0.54;
    sky.color.set(night ? '#6684b8' : '#dceaff');
    sun.color.set('#ceddfc');
  }
  const chimneys: T.Object3D[] = [];
  for (const h of houses)
    if (h.roof.visible && h.roof.userData.outlet) {
      const source = new T.Object3D();
      source.position.copy(h.roof.userData.outlet.position).multiply(h.roof.scale).add(h.roof.position);
      chimneys.push(source);
    }
  if (inside) {
    sun.target.position.copy(site.toMap(target));
    sun.position.add(sun.target.position);
  } else sun.target.position.set(0, 0, 0);
  if (!edit) batchStatic(objects, staticParts);
  air.bind(objects, map, chimneys, inside ? site : scene);
  for (const light of lights) light.distance = inside ? 6 * metre : 6;
  if (!inside)
    for (const l of lights.slice(0, 2)) {
      l.color.set('#ffbc75');
      l.intensity = night ? heroLight() : 0;
    }
  const extent = inside
    ? metre * Math.max(7, bounds(inside.host).width * 0.78, bounds(inside.host).depth * 0.78)
    : graphics.settings.shadowRange;
  Object.assign(sun.shadow.camera, { left: -extent, right: extent, bottom: -extent, top: extent });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = inside ? 0.002 : 0.007;
  sun.shadow.bias = inside ? -0.0001 : -0.00009;
  hud();
}
function move(goal: Point[], action = () => {}) {
  if (path.length) return;
  if (inside?.arrival !== undefined) {
    inside.arrival = undefined;
    place();
  }
  const trail = route(
    actors[hero],
    goal,
    map,
    open,
    inside
      ? []
      : actors
          .filter((_, i) => i !== hero && (fight || i === 2) && actorLevels[i] === level && exists(i))
          .concat(fight ? [fight.foe] : []),
    (a, b) => land(b) && (!fight || exposed(b)) && Math.abs(altitude(a) - altitude(b)) <= 0.85,
  );
  if (!trail) {
    say('Проход закрыт. Нажми на дверь или выбери другой путь.');
    return;
  }
  if (fight && trail.length > fight.steps) {
    say('Осталось шагов · ' + fight.steps);
    return;
  }
  if (!trail.length) {
    action();
    saveGame();
    return;
  }
  path = trail;
  reachable.count = 0;
  finish = action;
  points.count = path.length;
  path.forEach((v, i) =>
    points.setMatrixAt(
      path.length - i - 1,
      new T.Matrix4().makeTranslation(v.x + 0.5, altitude(v) + 0.14, v.z + 0.5),
    ),
  );
  points.instanceMatrix.needsUpdate = true;
}
function approaches(p: Piece) {
  if (edge(p.kind)) return sides(p);
  const f = foundation(p);
  if (f) {
    const area = footprint(p),
      blocked = new Set(area.map(cell));
    const options = area
      .flatMap((q) => sides({ ...p, ...q }))
      .filter((q) => !blocked.has(cell(q)) && !outside(q));
    const front = options.filter(
      (q) => Math.abs(q.x + 0.5 - f.x) <= 0.56 && (q.z + 0.5 - f.z) * (p.flip ? -1 : 1) > f.d,
    );
    return front.length ? front : options;
  }
  return sides(p).filter(
    (n) =>
      !map.some(
        (w) =>
          edge(w.kind) &&
          !open.has(key(w)) &&
          sides(w).some((a) => same(a, n)) &&
          sides(w).some((a) => same(a, p)),
      ),
  );
}
function interact(p: Piece) {
  if (!inside && level === 1 && p.kind === 'lamp') {
    move(approaches(p), () => {
      if (!dark.delete(key(p))) dark.add(key(p));
      say(dark.has(key(p)) ? 'Фонарь погашен' : 'Фонарь зажжён · его свет можно использовать в бою');
      refresh();
    });
    return;
  }
  if (inside) {
    if (delta(p.kind)) {
      move([p], () => travel(p));
      return;
    }
    if (p.kind === 'door' && partition(p, inside.host)) {
      move(sides(p), () => {
        const id = key(p);
        if (open.has(id)) {
          if (!together(id)) return;
          open.delete(id);
        } else open.add(id);
        refresh();
      });
      return;
    }
    if (p.kind === 'door') {
      move([entry(inside.host)], () => depart());
      return;
    }
    if (p.kind === 'round' && !inside.storey && inside.host.kind === 'chapel') {
      ring(p);
      return;
    }
    if (!furniture.includes(p.kind)) return;
    move(solid(p) ? approaches(p) : [p], () => {
      const id = key(p);
      if (lighting.includes(p.kind) || p.kind === 'chest') {
        if (open.has(id)) open.delete(id);
        else open.add(id);
        say(
          p.kind === 'chest'
            ? open.has(id)
              ? 'Внутри старые монеты'
              : 'Сундук закрыт'
            : open.has(id)
              ? 'Огонь погас'
              : 'Огонь зажжён',
        );
        refresh();
      } else if (p.kind === 'books')
        say(
          inside?.host.kind === 'chapel'
            ? '«Два колокола зовут. Третий приносит путник».'
            : '«Рута хранит ключ от сундука в трактире».',
        );
      else say(labels[p.kind]);
    });
    return;
  }
  const d = delta(p.kind);
  if (d) {
    const dest = level + d;
    if (actors.some((a, i) => actorLevels[i] === dest && same(a, p))) {
      say('Выход занят');
      return;
    }
    move([p], () => {
      actorLevels[hero] = dest;
      switchTo(dest);
      target.set(p.x + 0.5, 0, p.z + 0.5);
      width = 14;
      view();
      refresh();
      say(floorNames[level]);
    });
    return;
  }

  move(approaches(p), () => {
    const id = key(p);
    if (p.kind === 'door') {
      if (open.delete(id)) say('Дверь закрыта');
      else {
        open.add(id);
        say('Дверь открыта · выбери место на карте');
      }
    } else if (p.kind === 'chest') {
      if (open.has(id)) say('Сундук пуст');
      else if (!hasKey && exists(2))
        say(
          lockAttempt() ? 'Замок · испытай ловкость или попроси ключ у Руты' : 'Заперто · спроси ключ у Руты',
        );
      else {
        hasBell = true;
        open.add(id);
        say('В сундуке колокольчик.');
      }
    } else say(labels[p.kind]);
    refresh();
  });
}
function task(id: string) {
  if (path.length) {
    say('Герой уже в пути');
    return;
  }
  if (id === 'dex') {
    const chest = lockAttempt();
    if (!chest) {
      hud();
      return;
    }
    const roll = die(20),
      bonus = hero === 0 ? 5 : 2,
      success = roll + bonus >= 14;
    tried.add(hero + ':' + key(chest));
    if (success) {
      open.add(key(chest));
      hasBell = true;
    }
    say(
      'Ловкость · ' +
        roll +
        ' + ' +
        bonus +
        ' против 14 · ' +
        (success ? 'Колокольчик у группы' : 'Не вышло. Попроси ключ у Руты.'),
    );
    refresh();
    return;
  }
  if (id === 'toggleParty') {
    solo = !solo;
    task('visitList');
    return;
  }
  if (id === 'visitList') {
    el('footer').innerHTML =
      entrances
        .map((o, i) =>
          button(
            'visit' + i,
            (o.kind === 'house' ? 'Дом' : 'Часовня') +
              ' · ' +
              (i + 1) +
              (o.upper?.length ? ' · ' + (o.upper.length + 1) + ' эт.' : ''),
          ),
        )
        .join('') +
      (exists(1 - hero) ? button('toggleParty', solo ? 'Один герой' : 'Вся группа', !solo) : '') +
      button('cancelVisit', 'Назад');
    return;
  }
  if (id === 'cancelVisit') {
    hud();
    return;
  }
  if (/^visit[0-9]+$/.test(id)) {
    const o = entrances[Number(id.slice(5))];
    hud();
    if (o) move(approaches(o), () => enterRoom(o));
    return;
  }
  if (id === 'stairs' || id === 'hatch') {
    const stair = map.find((p) => p.kind === id && exposed(p));
    if (stair) interact(stair);
    else say('Сначала войди в здание');
    return;
  }
  if (id === 'door') {
    const p = map.find((p) => p.kind === 'door');
    if (p) interact(p);
    else say('Поставь дверь в мастерской');
  } else if (id === 'ruta') {
    if (!models[2].visible) {
      say('Сначала открой дверь');
      return;
    }
    move(approaches({ ...actors[2], kind: 'table', side: false }), () => {
      hasKey = true;
      say('Рута даёт ключ от сундука');
      hud();
    });
  } else if (id === 'chest') {
    const p =
      map.find((p) => p.kind === 'chest' && exposed(p) && !open.has(key(p))) ??
      map.find((p) => p.kind === 'chest' && exposed(p));
    if (p && exposed(p)) interact(p);
    else say('Сундук не виден');
  } else if (id === 'bell') {
    const bell = map.find((p) => p.kind === 'chapel');
    if (!bell) return;
    ring(bell);
  }
}
function ring(bell: Piece) {
  move(approaches(bell), () => {
    if (tolls === 2 && !hasBell && world.layers[1].some((o) => o.kind === 'chest')) {
      say('Здесь только два колокола. Загляни к Руте.');
      return;
    }
    if (tolls === 3) {
      say('Третий удар уже прозвучал');
      return;
    }
    tolls++;
    if (tolls === 3) {
      night = true;
      dusk = false;
    }
    say(tolls === 3 ? 'Третий удар · над бродом опустилась ночь' : 'Удар ' + tolls + ' из 3');
    chime();
    refresh();
  });
}
let audio: AudioContext | undefined;
function chime() {
  try {
    audio ??= new AudioContext();
    for (const f of [330, 663, 1012]) {
      const o = audio.createOscillator(),
        v = audio.createGain();
      o.frequency.value = f * tolls ** 0.1;
      v.gain.value = 0.07;
      v.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 3);
      o.connect(v).connect(audio.destination);
      o.start();
      o.stop(audio.currentTime + 3);
    }
  } catch {}
}
function reset(reuseEditor = false) {
  fight = undefined;
  effects.reset();
  dark.clear();
  tried.clear();
  roomStates.clear();
  actorLevels = [1, 1, 1];
  if (!edit) switchTo(1);
  doors.forEach((s) => s.clear());
  fogs = ['', '', ''];
  actors = start();
  if (!exists(hero)) hero = exists(0) ? 0 : 1;
  open.clear();
  path = [];
  points.count = 0;
  hasBell = hasKey = false;
  tolls = 0;
  if (!edit) {
    night = false;
    dusk = false;
  }
  place();
  vision(true);
  refresh(reuseEditor);
}
function commit(next: Piece[]) {
  try {
    if (inside) {
      const r = inside;
      const items = checkFittings(
        next.filter((o) => furniture.includes(o.kind) || partition(o, r.host) || delta(o.kind)),
        r.host,
        r.storey,
        false,
      );
      const floors = r.floors.slice();
      floors[r.storey] = items;
      recordRoom(floors, r.storey);
      return;
    }
    install(revise(world, level, next), level);
  } catch (e) {
    say((e as Error).message);
  }
}
function install(data: Atlas, to = 1, record = true) {
  if (to !== level) {
    sculpt = '';
    tool = 'wall';
    category = 'Стены';
    roomTool = false;
  }

  if (record) {
    history.push({ world, level });
    if (history.length > 80) history.shift();
    redo.length = 0;
  }
  const reuseEditor = edit && !inside && !overview && level === 1 && to === 1 && !open.size;
  // Furniture, vegetation and cosmetic building changes do not deform
  // terrain. Retain the ground, bridge, roof meshes and the 1920px atlas.
  const topology = (a: Atlas) =>
    JSON.stringify([
      a.layers[2],
      a.layers[1].flatMap((p) => {
        if (terrain(p.kind) || edge(p.kind) || p.kind === 'stairs') return [JSON.stringify(p)];
        const pad = foundation(p);
        return pad ? [JSON.stringify([p.x, p.z, pad])] : [];
      }),
    ]);
  const sameSurface = reuseEditor && !terrainPreview && topology(world) === topology(data);
  const keepGround = sameSurface && world.heights.every((v, i) => v === data.heights[i]);
  terrainPreview = false;
  world = data;
  level = to;
  map = world.layers[level];
  open = doors[level];
  if (!keepGround) rebuild(sameSurface ? height : undefined);
  else {
    updateCover(map);
    entrances = map.filter((p) => foundation(p));
    if (innDoor) innDoor = map.find((p) => p.kind === 'door' && p.x === -5 && p.z === 0 && !p.side);
  }
  reset(reuseEditor);
  try {
    if (lab) return;
    localStorage.removeItem(slot + '.run');
    localStorage.setItem(slot, JSON.stringify(world));
    say('Карта сохранена в браузере');
  } catch {
    say('Не удалось сохранить карту');
  }
}
function change(p: Piece) {
  try {
    if (inside) {
      const r = inside;
      if (tool === 'stairs') {
        if (!floorCell(p, r.host) || r.storey !== r.floors.length - 1 || r.storey >= 2)
          throw Error('Лестницу можно поставить на свободной клетке верхнего этажа');
        const stair: Piece = { x: p.x, z: p.z, kind: 'stairs', side: false };
        const floors = r.floors.slice();
        floors[r.storey] = checkFittings([...floors[r.storey], stair], r.host, r.storey, false);
        floors.push([{ ...stair, kind: 'hatch' }]);
        recordRoom(floors, r.storey + 1);
        return;
      }
      if (edge(p.kind) ? !partition(p, r.host) : !floorCell(p, r.host) || !furniture.includes(p.kind))
        throw Error('Контур и лестницы защищены. Выбери место внутри здания');
    }
    const next = apply(map, p, tool === 'erase');
    if (next !== map) commit(next);
  } catch (e) {
    say((e as Error).message);
  }
}
function button(id: string, label: string, on = false) {
  return '<button data-id="' + id + '" class="' + (on ? 'on' : '') + '">' + label + '</button>';
}
const exploded = new T.Group();
scene.add(exploded);
let overview = false,
  previousView = { target: target.clone(), width, level };
function inspectBuilding() {
  overview = !overview;
  if (overview) {
    previousView = { target: target.clone(), width, level };
    switchTo(1);
    const layout = section(world.layers, angle);
    exploded.add(layout.group);
    target.copy(layout.center);
    width = Math.max(18, (innerWidth / innerHeight) * 24.8);
  } else {
    dispose(exploded);
    switchTo(previousView.level);
    target.copy(previousView.target);
    width = previousView.width;
  }
  document.body.classList.toggle('stack', overview);
  view();
  refresh();
}
let stamp: Piece | undefined,
  mode = '';
let sculpt = '',
  libFilter = 'Все',
  sheet = false;
const catalog = Object.values(groups)
  .flat()
  .filter((k) => !terrain(k) && !edge(k));
const favorites = new Set<Kind>();
try {
  for (const k of JSON.parse(localStorage.getItem(slot + '.favorites') || '[]'))
    if (catalog.includes(k)) favorites.add(k);
} catch {}
const search = document.querySelector<HTMLInputElement>('#search')!;
search.oninput = library;
function library() {
  el('#library').hidden = !sheet || !edit;
  if (!sheet || !edit) return;
  el('#filters').innerHTML = ['Все', 'Избранное', ...Object.keys(groups).filter((g) => g !== 'Земля')]
    .map((g) => button('filter-' + g, g, libFilter === g))
    .join('');
  const result = catalog.filter(
    (k) =>
      (libFilter === 'Все' ||
        (libFilter === 'Избранное' ? favorites.has(k) : groups[libFilter].includes(k))) &&
      labels[k].toLowerCase().includes(search.value.trim().toLowerCase()),
  );
  el('#catalog').innerHTML =
    result
      .map(
        (k) =>
          '<div>' +
          button('pick-' + k, icon(k) + labels[k], tool === k) +
          button('fav-' + k, favorites.has(k) ? '★' : '☆') +
          '</div>',
      )
      .join('') || '<p>Здесь пока нет объектов</p>';
}
function hud() {
  library();
  el('#levels').innerHTML = edit
    ? button('stack', overview ? 'К редактированию' : 'Разрез', overview) +
      floorNames
        .map((name, i) => button('level' + i, ['−1', '1', '2'][i] + ' · ' + name, level === i))
        .reverse()
        .join('')
    : '<span>' + floorNames[level] + '</span>';

  el('#motion').innerText = motion ? 'Ⅱ' : '▶';
  el('#motion').title = motion ? 'Остановить фоновые эффекты' : 'Включить фоновые эффекты';
  (el('#sun') as HTMLSelectElement).selectedIndex = night ? 2 : dusk ? 1 : 0;
  el('#play').classList.toggle('on', !edit);
  el('#edit').classList.toggle('on', edit);
  document.body.classList.toggle('editing', edit);
  el('#party').innerHTML = edit
    ? ''
    : names
        .slice(0, 2)
        .map((name, i) =>
          exists(i) && (!inside || actorLevels[i] === 3)
            ? button('p' + i, '<i class="face f' + i + '"></i>' + name, i === hero)
            : '',
        )
        .join('');
  el('#fordView').hidden =
    edit || !!inside || level !== 1 || !map.some((p) => p.kind === 'mira' && p.x === -3 && p.z === 2);
  el('#actions').innerHTML = edit
    ? button('clear', 'Новая карта') +
      button('inn', 'Ольховый брод') +
      button('download', 'Скачать') +
      button('import', 'Открыть') +
      button('undo', '↶') +
      button('redo', '↷') +
      button('grid', 'Сетка', gridEnabled)
    : '';
  el('#tools').innerHTML = edit
    ? button('libraryOpen', 'Библиотека', sheet) +
      (level === 1 ? button('relief', 'Рельеф', !!sculpt) : '') +
      Object.keys(groups)
        .filter((g) => !['Мебель', 'Жизнь', 'Окрестности', 'Очаг'].includes(g))
        .map((c) => button(c, c, !sculpt && category === c && tool !== 'erase'))
        .join('') +
      (level === 1 ? button('roofs', 'Крыши', roofBrush >= 0) : '') +
      button('selectPiece', 'Выбрать', !!mode) +
      button('erase', 'Ластик', tool === 'erase' && !mode && roofBrush < 0) +
      (terrain(tool) || sculpt ? button('size', 'Кисть ×' + brushSize) : '')
    : '';
  const has = (k: Kind) => map.some((p) => p.kind === k && (!delta(k) || exposed(p)));
  el('footer').innerHTML = edit
    ? drafting
      ? button('buildOutline', 'Построить · ' + corners.length) +
        button('backCorner', 'Убрать угол') +
        button('finish', stone ? 'Камень' : 'Дерево') +
        button('cancelOutline', 'Отмена')
      : roofBrush >= 0
        ? ['Скатная', 'Вальмовая', 'Парапет'].map((t, i) => button('roof' + i, t, roofBrush === i)).join('') +
          button('roofClose', 'Готово')
        : mode
          ? stamp
            ? (stamp && foundation(stamp)
                ? button('arrange', 'Интерьер') +
                  button('baysW', 'Ширина ' + bounds(stamp).width) +
                  button('baysD', 'Глубина ' + bounds(stamp).depth) +
                  (stamp.kind === 'house'
                    ? button('pitch', 'Крыша · ' + ['пологая', 'обычная', 'крутая'][stamp.pitch ?? 1]) +
                      button('canopy', 'Навес · ' + ['нет', 'винный', 'морской'][stamp.canopy ?? 0]) +
                      button('garden', 'Сад · ' + ['нет', 'лаванда', 'маки'][stamp.garden ?? 0])
                    : '')
                : '') +
              button('relocate', 'Перенести', mode === 'move') +
              button('duplicate', 'Копия', mode === 'copy') +
              button('flip', 'Отразить') +
              button('scale', 'Размер ' + Math.round((stamp.scale ?? 1) * 100) + '%') +
              button('removePiece', 'Убрать')
            : 'Нажми на предмет на карте'
          : sculpt
            ? ['Поднять', 'Опустить', 'Сгладить', 'Выровнять']
                .map((mode) => button(mode, mode, sculpt === mode))
                .join('')
            : groups[category]
                .filter((k) => level === 1 || !terrain(k) || k === 'wood' || k === 'paving')
                .map((k) =>
                  button(k, icon(k) || '<i class="sample ' + k + '"></i>', k === tool && !roomTool).replace(
                    '</button>',
                    labels[k] + '</button>',
                  ),
                )
                .join('') +
              (category === 'Стены'
                ? button('outline', 'Контур') +
                  button('room', '<i class="sample room"></i>Комната', roomTool && !wing) +
                  button('wing', 'Пристройка', roomTool && wing) +
                  button('finish', stone ? 'Камень' : 'Дерево', stone)
                : '')
    : (has('stairs') ? button('stairs', '↑ Наверх') : '') +
      (has('hatch') ? button('hatch', '↓ Вниз') : '') +
      (has('door')
        ? button('door', map.some((p) => p.kind === 'door' && open.has(key(p))) ? 'Закрыть дверь' : 'К двери')
        : '') +
      (level === 1 && exists(2) ? button('ruta', '<i class="face f2"></i>Рута') : '') +
      (has('chest')
        ? button(
            'chest',
            map.every((p) => p.kind !== 'chest' || open.has(key(p)))
              ? 'Сундук пуст'
              : hasKey || !exists(2)
                ? 'Открыть сундук'
                : 'Сундук',
          )
        : '') +
      (has('chapel') ? button('bell', '<i class="face f3"></i>Звонница　' + tolls + '/3') : '') +
      (entrances.length ? button('visitList', 'Войти…') : '') +
      button('reset', 'Заново');
  if (inside) roomHud();
  if (lockAttempt())
    el('footer').insertAdjacentHTML(
      'afterbegin',
      button('dex', 'Ловкость · d20 + ' + (hero === 0 ? 5 : 2) + ' ≥ 14'),
    );
  encounterHud();
  tactics.refresh();
}
const file = document.querySelector<HTMLInputElement>('#file')!;
file.onchange = async () => {
  const f = file.files?.[0];
  if (!f) return;
  file.value = '';
  try {
    if (f.size > 2000000) throw Error();
    const loaded = readAtlas(await f.text());
    if (edit) {
      install(loaded);
      target.set(-0.6, 0, -3.1);
      width = 28;
      view();
    }
  } catch {
    say('Не удалось открыть карту. Проверь файл JSON.');
  }
};
function select(i: number, center = false) {
  if (!path.length) {
    hero = i;
    if (!inside) {
      switchTo(actorLevels[i]);
      refresh();
    } else invalidate();
    saveGame();
    dirty = true;
    const p = models[i].position.clone().project(camera);
    if (center) initialFraming = false;
    if (!inside && center && level === 1) width = Math.min(width, 6.8);
    if (!inside && (center || Math.abs(p.x) > 0.75 || Math.abs(p.y) > 0.6)) {
      target.copy(models[i].position);
      target.y = center ? (level === 1 ? 0.26 : 0.7) : 0;
      view();
    }
    hud();
  }
}
function fordView() {
  initialFraming = true;
  elevation = 24;
  width = shownWidth = Math.max(19.2, (innerWidth / innerHeight) * 11.4);
  angle = shownAngle = -0.41;
  target.set(-1.4, 0.12, 0.04);
  focus.copy(target);
  view();
}
function frameVillage() {
  elevation = 28;
  target.set(-0.6, 0, -3.1);
  width = 28;
  angle = 0.48 + Math.round((shownAngle - 0.48) / (2 * Math.PI)) * Math.PI * 2;
  view();
}
const daylight = document.querySelector<HTMLSelectElement>('#sun')!;
daylight.onchange = () => {
  night = daylight.selectedIndex === 2;
  dusk = daylight.selectedIndex === 1;
  refresh();
};
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button');
  if (!b) return;
  const id = b.dataset.id || b.id;
  if (tactics.active && !['motion', 'help', 'plus', 'minus', 'rot', 'home'].includes(id)) return;
  if (!edit) {
    if (id === 'tactics' && !fight && !inside && level === 1) {
      if (path.length) say('Герой в пути');
      else tactics.open();
      return;
    }
    if (id === 'pace') {
      fast = !fast;
      saveGame();
      encounterHud();
      say(fast ? 'Бег · 8,4 м/с' : 'Шаг · 5,2 м/с');
      return;
    }
    if (id === 'check') {
      say(names[hero] + ' · d20 → ' + die(20));
      return;
    }
    if (
      id === 'tracks' ||
      id === 'resume' ||
      id === 'again' ||
      id === 'focusFoe' ||
      id.startsWith('round-')
    ) {
      encounterAction(id);
      return;
    }
    if (fight && !['motion', 'help', 'home', 'plus', 'minus', 'rot', 'fordView'].includes(id)) {
      if (id === 'p' + hero) focusFight();
      else if (id === 'edit') say('Сначала заверши встречу или отступи.');
      else if (id === 'p0' || id === 'p1') say('Сейчас ходит ' + names[hero]);
      return;
    }
  }
  if (drafting) {
    if (id === 'buildOutline') {
      buildOutline();
      return;
    }
    if (id === 'backCorner' || id === 'undo') {
      corners.pop();
      previewOutline();
      hud();
      return;
    }
    if (!['home', 'plus', 'minus', 'rot', 'grid', 'finish', 'help', 'motion'].includes(id)) {
      stopOutline();
      hud();
      if (id === 'cancelOutline') return;
    }
  }
  if (id === 'motion') {
    graphics.update('animation', Number(!motion));
    return;
  }
  if (edit && id === 'finish') {
    stone = !stone;
    hud();
    return;
  }
  if (id === 'grid') {
    gridEnabled = !gridEnabled;
    if (inside) site.draw(map, inside.storey, gridEnabled);
    refresh();
    return;
  }
  if (inside && roomAction(id)) return;
  if (edit && id === 'arrange' && stamp && foundation(stamp)) {
    enterRoom(stamp);
    return;
  }
  if (edit) {
    if (id === 'edit') return;
    if (id === 'roofs' || /^roof[0-2]$/.test(id)) {
      if (overview) inspectBuilding();
      roofBrush = id === 'roofs' ? 0 : Number(id.slice(-1));
      stamp = undefined;
      mode = '';
      tool = 'erase';
      roomTool = false;
      sculpt = '';
      sheet = false;
      hint.visible = false;
      refresh();
      say('Выбери форму и нажми на крышу здания');
      return;
    }
    if (roofBrush >= 0 && !['plus', 'minus', 'rot', 'home', 'undo', 'redo', 'download'].includes(id)) {
      roofBrush = -1;
      tool = 'wall';
      category = 'Стены';
      refresh();
      if (id === 'roofClose') return;
    }

    if (id === 'stack') {
      mode = '';
      stamp = undefined;
      sheet = false;
      sculpt = '';
      inspectBuilding();
      return;
    }
    if (overview) {
      if (id === 'plus' || id === 'minus') {
        zoom(id === 'plus' ? 0.8 : 1.25);
        return;
      }
      inspectBuilding();
    }
    if (id === 'selectPiece') {
      mode = 'select';
      stamp = undefined;
      roomTool = false;
      tool = 'erase';
      sculpt = '';
      hud();
      return;
    }
    if (stamp?.kind === 'house' && (id === 'pitch' || id === 'canopy' || id === 'garden')) {
      const old = stamp;
      const next = { ...old };
      const current = old[id] ?? (id === 'pitch' ? 1 : 0);
      next[id] = current === 2 ? 0 : current === 1 ? 2 : 1;
      stamp = next;
      commit(map.map((o) => (o === old ? next : o)));
      return;
    }
    if (stamp && ['relocate', 'duplicate', 'flip', 'scale', 'removePiece', 'baysW', 'baysD'].includes(id)) {
      const old = stamp;
      if (id === 'relocate' || id === 'duplicate') {
        mode = id === 'relocate' ? 'move' : 'copy';
        hud();
        say('Выбери свободную клетку');
        return;
      }
      if (id === 'removePiece') {
        mode = '';
        stamp = undefined;
        commit(map.filter((o) => o !== old));
        return;
      }
      const replacement =
        id === 'flip'
          ? { ...old, flip: !old.flip }
          : { ...old, scale: (old.scale ?? 1) === 1.5 ? 0.75 : (old.scale ?? 1) + 0.25 };
      if (id.startsWith('bays')) {
        replacement.scale = old.scale;
        const bays: [number, number] = [...(old.bays ?? [0, 0])] as [number, number];
        const axis = id === 'baysW' ? 0 : 1;
        bays[axis] = (bays[axis] + 1) % 4;
        replacement.bays = bays;
      }
      if (id !== 'flip' && foundation(old)) {
        try {
          validatePlan(replacement);
          apply(
            map.filter((o) => o !== old),
            replacement,
            false,
          );
        } catch (e) {
          say((e as Error).message);
          return;
        }
      }
      stamp = replacement;
      commit(map.map((o) => (o === old ? replacement : o)));
      return;
    }
    stamp = undefined;
    mode = '';
    if (id === 'libraryOpen' || id === 'closeLib') {
      sheet = id === 'libraryOpen' && !sheet;
      if (sheet) {
        search.value = '';
        libFilter = 'Все';
      }
      hud();
      if (sheet) search.focus();
      return;
    }
    if (id.startsWith('filter-')) {
      libFilter = id.slice(7);
      library();
      return;
    }
    if (id.startsWith('fav-')) {
      const k = id.slice(4) as Kind;
      if (!favorites.delete(k)) favorites.add(k);
      try {
        localStorage.setItem(slot + '.favorites', JSON.stringify([...favorites]));
      } catch {
        say('Не удалось сохранить избранное');
      }
      library();
      return;
    }
    if (id.startsWith('pick-')) {
      tool = id.slice(5) as Kind;
      category = Object.keys(groups).find((c) => groups[c].includes(tool as Kind))!;
      roomTool = false;
      sculpt = '';
      sheet = false;
      hud();
      return;
    }
    if (id.startsWith('level')) {
      switchTo(Number(id.slice(-1)));
      const floors = map.filter((p) => p.kind === 'wood' || (level !== 1 && p.kind === 'paving'));
      if (level !== 1 && floors.length) {
        const xs = floors.map((p) => p.x),
          zs = floors.map((p) => p.z);
        const a = Math.min(...xs),
          b = Math.max(...xs),
          c = Math.min(...zs),
          d = Math.max(...zs);
        target.set((a + b + 1) / 2, 0, (c + d + 1) / 2);
        width = Math.max(14, (b - a + 4) * 1.6, ((d - c + 5) * innerWidth) / innerHeight);
        view();
      }
      sculpt = '';
      roomTool = false;
      category = 'Стены';
      tool = 'wall';
      refresh();
      say(
        level === 1 ? 'Первый этаж' : 'Построй комнату или добавь пол · переходы соединяются автоматически',
      );
      return;
    }
    if (id === 'relief' || ['Поднять', 'Опустить', 'Сгладить', 'Выровнять'].includes(id)) {
      sculpt = id === 'relief' ? 'Поднять' : id;
      roomTool = false;
      tool = 'grass';
      category = 'Земля';
      if (id === 'relief') brushSize = 5;
      hud();
      return;
    }
    if (Object.hasOwn(groups, id) || Object.hasOwn(labels, id) || id === 'room' || id === 'play') sculpt = '';
  }
  if (id === 'help') {
    document.querySelector('dialog')!.showModal();
    return;
  }
  if (id === 'home' && inside) {
    roomCamera();
    refresh();
    return;
  }
  if (id === 'fordView' && !inside && !edit && level === 1) {
    fordView();
    return;
  }
  if (id === 'home') {
    frameVillage();
    if (inside || (!edit && contents())) refresh();
  } else if (id === 'rot') {
    lens.cancel();
    angle += Math.PI / 2;
    view();
    // Only the cutaway changes geometry with camera orientation.
    if (inside || (!edit && contents())) refresh();
  } else if (id === 'plus' || id === 'minus') zoom(id === 'plus' ? 0.8 : 1.25);
  else if (id === 'play' || id === 'edit') {
    if (path.length) return;
    if (id === 'play' && !exists(0) && !exists(1)) {
      say('Люди → поставь Миру или Яна на карту');
      return;
    }
    if (id === 'play' && edit) switchTo(actorLevels[hero]);
    if (id === 'edit') {
      elevation = 28;
      view();
    }
    if (id === 'edit' && !edit && level === 1 && initialFraming) {
      frameVillage();
    }
    if (id === 'edit') fogs[level] = memory();
    edit = id === 'edit';
    if (!edit) select(hero);
    hint.visible = false;
    refresh();
    say(edit ? 'Левая кнопка — строить · правая — двигать карту' : 'Выбери героя и место на карте');
  } else if (id === 'p0' || id === 'p1') select(Number(id[1]), true);
  else if (!edit) {
    if (id === 'reset') reset();
    else task(id);
  } else if (id === 'clear') {
    install(flat());
    frameVillage();
  } else if (id === 'inn') install(demo());
  else if (id === 'size') {
    brushSize = brushSize === 1 ? 3 : brushSize === 3 ? 5 : 1;
    hud();
  } else if (id === 'download') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(world)], { type: 'application/json' }));
    a.download = 'everdoor-map.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } else if (id === 'import') file.click();
  else if (Object.hasOwn(groups, id)) {
    category = id;
    roomTool = false;
    tool = id === 'Земля' && level !== 1 ? 'wood' : groups[id][0];
    hud();
  } else if (id === 'undo' || id === 'redo') {
    const [a, c] = id === 'undo' ? [history, redo] : [redo, history];
    if (a.length) {
      c.push({ world, level });
      const prev = a.pop()!;
      install(prev.world, prev.level, false);
    }
  } else if (id === 'outline') {
    drafting = true;
    roomTool = false;
    tool = 'wall';
    sculpt = '';
    hint.visible = false;
    hud();
    say('Отметь углы и нажми на первую точку или «Построить»');
  } else if (id === 'room' || id === 'wing') {
    wing = id === 'wing';
    sculpt = '';
    roomTool = true;
    tool = 'wall';
    hud();
    say('Протяни от угла до угла · пол и стены появятся вместе');
  } else if (Object.hasOwn(labels, id)) {
    roomTool = false;
    tool = id as typeof tool;
    hud();
  }
});
const ray = new T.Raycaster(),
  plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
function floor(e: MouseEvent) {
  ray.setFromCamera(
    new T.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2),
    camera,
  );
  if (inside) {
    const origin = site.toPlan(ray.ray.origin);
    const dir = ray.ray.direction.clone().transformDirection(site.matrixWorld.clone().invert());
    return origin.addScaledVector(dir, -origin.y / dir.y);
  }
  const surface = ray.intersectObject(field, false)[0];
  const deck = bridge.userData.deck && ray.intersectObject(bridge.userData.deck, false)[0];
  if (deck && (!surface || deck.distance < surface.distance)) return deck.point as T.Vector3;
  if (surface) return surface.point;
  return ray.ray.intersectPlane(plane, new T.Vector3())!;
}
function hit(o: T.Object3D) {
  return ray.intersectObject(o, true)[0];
}
function hitPiece() {
  let o: T.Object3D | undefined = hit(objects)?.object;
  while (o && !o.userData.p) o = o.parent ?? undefined;
  return o?.userData.p as Piece | undefined;
}
function offset(v: T.Vector3) {
  if (inside) return {};
  const shift = (n: number) => T.MathUtils.clamp(n - Math.floor(n) - 0.5, -0.46, 0.46);
  return { dx: shift(v.x), dz: shift(v.z) };
}
function candidate(v: T.Vector3): Piece {
  if (tool === 'erase') {
    const actor = models.findIndex((m) => m.visible && hit(m));
    const marker = map.find((o) => o.kind === roles[actor]);
    if (actor >= 0 && marker) return marker;
  }
  const old = tool === 'erase' || tool === 'door' || tool === 'window' ? hitPiece() : undefined;
  if (tool === 'erase' && !old) {
    const x = Math.floor(v.x),
      z = Math.floor(v.z);
    return map.find((p) => role(p.kind) && same({ x, z }, p)) ?? { x, z, side: false, kind: 'grass' };
  }
  if (old && (tool === 'erase' || (edge(old.kind) && edge(tool))))
    return { ...old, kind: tool === 'erase' ? old.kind : tool };
  const side = edge(tool) && Math.abs(v.x - Math.round(v.x)) < Math.abs(v.z - Math.round(v.z));
  return {
    x: side ? Math.round(v.x) : Math.floor(v.x),
    z: edge(tool) && !side ? Math.round(v.z) : Math.floor(v.z),
    ...(!edge(tool) && !terrain(tool) && !role(tool) && !delta(tool) ? offset(v) : {}),
    kind: tool === 'erase' ? 'table' : tool,
    side,
  };
}
canvas.oncontextmenu = (e) => e.preventDefault();
let wing = false,
  stone = false,
  wallStart: Piece | undefined;
let corner: Point | undefined;
function rectangle(v: T.Vector3) {
  const a = corner!,
    x = Math.floor(v.x),
    z = Math.floor(v.z);
  return { x: Math.min(a.x, x), z: Math.min(a.z, z), w: Math.abs(a.x - x) + 1, h: Math.abs(a.z - z) + 1 };
}
function buildRoom(v: T.Vector3) {
  const { x, z, w, h } = rectangle(v);
  if (outside({ x, z }) || outside({ x: x + w - 1, z: z + h - 1 }) || w < 2 || h < 2) {
    say('Нужно хотя бы 2 × 2 клетки в границах карты');
    return;
  }
  let next = map;
  try {
    for (let i = x; i < x + w; i++)
      for (let j = z; j < z + h; j++) {
        if (ground.get(cell({ x: i, z: j })) === 'water') throw Error('Для комнаты нужна суша');
        next = apply(next, { x: i, z: j, kind: 'wood', side: false }, false);
      }
    if (wing) {
      commit(extend(map, next, stone));
      return;
    }
    const walls = new Set(map.filter((p) => edge(p.kind)).map(key));
    const add = (x: number, z: number, side: boolean) => {
      const p: Piece = { x, z, side, stone, kind: 'wall' };
      if (!walls.has(key(p))) next = [...next, p];
    };
    for (let i = x; i < x + w; i++) {
      add(i, z, false);
      add(i, z + h, false);
    }
    for (let j = z; j < z + h; j++) {
      add(x, j, true);
      add(x + w, j, true);
    }
    commit(next);
    say('Комната готова · выбери дверь и нажми на стену');
  } catch (e) {
    say((e as Error).message);
  }
}
let brush: Point | undefined;
let prior: Atlas | undefined;
let before: Piece[] | undefined;
let terrainPreview = false;
function draw(v: T.Vector3) {
  const end = { x: Math.floor(v.x), z: Math.floor(v.z) };
  if (brush && same(brush, end)) return;
  const cursor = brush ?? { ...end };
  brush = end;
  if (sculpt) {
    prior ??= world;
    const heights = world.heights.slice(),
      r = brushSize / 2;
    for (let x = -15; x < 15; x++)
      for (let z = -15; z < 15; z++) {
        const d = Math.hypot(x - end.x, z - end.z);
        if (d > r) continue;
        const id = index(x, z),
          h = heights[id],
          w = 0.5 + 0.5 * Math.cos((Math.PI * d) / r);
        const average =
          (height(x - 0.5, z + 0.5) +
            height(x + 1.5, z + 0.5) +
            height(x + 0.5, z - 0.5) +
            height(x + 0.5, z + 1.5)) /
          4;
        const v =
          sculpt === 'Сгладить'
            ? average
            : sculpt === 'Выровнять'
              ? 0
              : h + (sculpt === 'Поднять' ? 0.47 : -0.47);
        heights[id] = Math.min(4, Math.max(-2, h + (v - h) * w));
      }
    world = { ...world, heights };
    deform(height);
    place();
    objects.children.forEach((o) => (o.position.y = height(o.position.x, o.position.z)));
    invalidate();
    return;
  }
  let next = map;
  while (true) {
    const radius = Math.floor(brushSize / 2);
    for (let i = -radius; i <= radius; i++)
      for (let j = -radius; j <= radius; j++) {
        const pos = { x: cursor.x + i, z: cursor.z + j };
        if (outside(pos)) continue;
        try {
          next = apply(next, { ...pos, kind: tool as Kind, side: false }, false);
        } catch (err) {
          say((err as Error).message);
        }
      }
    if (same(cursor, end)) break;
    if (Math.abs(cursor.x - end.x) > Math.abs(cursor.z - end.z)) cursor.x += Math.sign(end.x - cursor.x);
    else cursor.z += Math.sign(end.z - cursor.z);
  }
  if (next !== map) {
    terrainPreview = true;
    before ??= map;
    map = next;
    dispose(buildings);
    bridge = bridgeModel(map);
    buildings.add(bridge, paint(map, level !== 1));
    invalidate();
  }
}
function endStroke() {
  brush = undefined;
  if (prior) {
    const next = world;
    world = prior;
    prior = undefined;
    install(next, level);
    return;
  }
  if (!before) return;
  const next = map;
  map = before;
  before = undefined;
  commit(next);
}
let down: { v: T.Vector3; x: number; y: number; drag: boolean } | undefined;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  if (overview) {
    down = { v: floor(e), x: e.clientX, y: e.clientY, drag: false };
    return;
  }
  if (drafting && e.button === 0) {
    const v = floor(e),
      q = { x: Math.round(v.x), z: Math.round(v.z) };
    if (Math.max(Math.abs(q.x), Math.abs(q.z)) > 15) {
      say('Выбери угол на карте');
      return;
    }
    if (corners.length >= 3 && same(corners[0], q)) {
      buildOutline();
      return;
    }
    if (corners.length >= 64 || corners.some((p) => same(p, q))) {
      say('Выбери другой угол или заверши контур');
      return;
    }
    corners.push(q);
    previewOutline();
    hud();
    return;
  }
  if (edit && e.button === 0 && roomTool) {
    const v = floor(e);
    corner = { x: Math.floor(v.x), z: Math.floor(v.z) };
    return;
  }
  if (edit && e.button === 0 && tool === 'wall' && !roomTool) {
    const start = candidate(floor(e));
    if (sides(start).some((q) => !outside(q))) wallStart = start;
    return;
  }
  if (edit && e.button === 0 && terrain(tool)) {
    draw(floor(e));
    return;
  }
  down = { v: floor(e), x: e.clientX, y: e.clientY, drag: false };
};
canvas.onpointerleave = () => {
  if (drafting) previewOutline();
};
canvas.onpointermove = (e) => {
  hint.material.color.set('#ffda56');
  const v = floor(e);
  if (wallStart) {
    const stroke = line(wallStart, v, stone),
      p = stroke[0];
    if (!p) return;
    const w = p.side ? 0.18 : stroke.length,
      h = p.side ? stroke.length : 0.18;
    hint.visible = true;
    hint.scale.set(w, 1, h);
    hint.position.set(p.x + (p.side ? 0 : w / 2), 0.12, p.z + (p.side ? h / 2 : 0));
    dirty = true;
    return;
  }
  if (corner) {
    const { x, z, w, h } = rectangle(v);
    hint.visible = true;
    hint.scale.set(w, 1, h);
    hint.position.set(x + w / 2, 0.09, z + h / 2);
    dirty = true;
    return;
  }
  if (brush) {
    draw(v);
    return;
  }
  if (down && (down.drag || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5)) {
    initialFraming = false;
    down.drag = true;
    lens.cancel();
    target.copy(focus).add(down.v.clone().sub(v));
    target.x = T.MathUtils.clamp(target.x, -15, 15);
    target.z = T.MathUtils.clamp(target.z, -15, 15);
    view();
    hint.visible = false;
    return;
  }
  if (drafting) {
    const q = { x: Math.round(v.x), z: Math.round(v.z) };
    previewOutline(Math.max(Math.abs(q.x), Math.abs(q.z)) <= 15 ? q : undefined);
    return;
  }
  const p = candidate(v);
  dirty = edit || dirty;
  hint.visible = edit && !overview && roofBrush < 0;
  if (terrain(tool)) hint.scale.set(brushSize, 1, brushSize);
  else hint.scale.set(p.side ? 0.19 : 1, 1, edge(p.kind) && !p.side ? 0.19 : 1);
  hint.position.set(
    p.x + (p.dx ?? 0) + (p.side ? 0 : 0.5),
    altitude(p) + 0.09,
    p.z + (p.dz ?? 0) + (p.side || !edge(p.kind) ? 0.5 : 0),
  );
  if (edit && roofBrush < 0) {
    const moving = stamp && (mode === 'move' || mode === 'copy');
    const proposed = moving ? { ...stamp!, x: Math.floor(v.x), z: Math.floor(v.z), ...offset(v) } : p;
    const pad = foundation(proposed);
    if (pad && (moving || (!mode && tool !== 'erase'))) {
      const base = mode === 'move' ? map.filter((o) => o !== stamp) : map;
      try {
        const valid = apply(base, proposed, false) !== base;
        hint.material.color.set(valid ? '#95e8a8' : '#ef654b');
      } catch {
        hint.material.color.set('#ef654b');
      }
      hint.scale.set(pad.w * 2, 1, pad.d * 2);
      hint.position.set(pad.x, height(pad.x, pad.z) + 0.094, pad.z);
    }
  }
  canvas.style.cursor = edit
    ? 'crosshair'
    : hitPiece() || models.some((m) => m.visible && hit(m))
      ? 'pointer'
      : 'default';
};
canvas.onpointercancel = () => {
  wallStart = undefined;
  corner = undefined;
  endStroke();
  down = undefined;
};
canvas.onpointerup = (e) => {
  if (wallStart) {
    const stroke = line(wallStart, floor(e), stone);
    wallStart = undefined;
    hint.visible = false;
    if (inside && stroke.some((p) => !partition(p, inside!.host))) say('Проведи стену внутри здания');
    else if (stroke.length) commit(wallRun(map, stroke));
    return;
  }
  if (corner) {
    buildRoom(floor(e));
    corner = undefined;
    hint.visible = false;
    dirty = true;
    return;
  }
  if (brush) {
    endStroke();
    return;
  }
  const click = down && !down.drag && e.button === 0;
  down = undefined;
  if (!click) return;
  const v = floor(e);
  if (edit) {
    if (overview) return;
    if (roofBrush >= 0) {
      const under = houses
        .map((h) => ({ h, d: hit(h.roof)?.distance ?? Infinity }))
        .filter((o) => isFinite(o.d))
        .sort((a, b) => a.d - b.d);
      const house =
        under[0]?.h ?? houses.find((h) => h.tiles.has(cell({ x: Math.floor(v.x), z: Math.floor(v.z) })));
      if (!house) {
        say('Нужен деревянный пол с замкнутыми стенами');
        return;
      }
      commit(
        map.map((p) =>
          p.kind === 'wood' && house.tiles.has(cell(p))
            ? { ...p, roof: roofBrush === 2 ? 2 : roofBrush === 1 ? 1 : undefined }
            : p,
        ),
      );
      return;
    }
    if (mode) {
      if (mode === 'select' || !stamp) {
        const o = hitPiece();
        if (!o || edge(o.kind) || delta(o.kind)) {
          say('Выбери мебель, декор или природный объект');
          return;
        }
        stamp = o;
        hud();
        return;
      }
      const next = { ...stamp, x: Math.floor(v.x), z: Math.floor(v.z), ...offset(v) };
      if (map.some((o) => key(o) === key(next) && !(mode === 'move' && o === stamp))) {
        say('Клетка занята');
        return;
      }
      try {
        const updated = apply(mode === 'move' ? map.filter((o) => o !== stamp) : map, next, false);
        if (inside) {
          checkFittings(
            updated.filter((o) => furniture.includes(o.kind) || partition(o, inside!.host) || delta(o.kind)),
            inside.host,
            inside.storey,
            false,
          );
          if (mode === 'move') {
            stamp = next;
            mode = 'select';
          }
          commit(updated);
          return;
        }
        const result = revise(world, level, updated);
        if (mode === 'move') {
          const identity = moved.get(stamp) ?? {};
          moved.set(stamp, identity);
          moved.set(next, identity);
          stamp = next;
          mode = 'select';
        }
        install(result, level);
      } catch (e) {
        say((e as Error).message);
      }
      return;
    }
    change(candidate(v));
    return;
  }
  if (tactics.active) {
    tactics.click(v, hit);
    return;
  }
  if (fight) {
    if (fight.result || effects.busy || path.length) return;
    const o = hitPiece();
    if (o?.kind === 'lamp') {
      encounterAction('round-flare', o);
      return;
    }
    if (hit(beast)) {
      encounterAction(dist(actors[hero], fight.foe) === 1 ? 'round-strike' : 'focusFoe');
      return;
    }
    const q = { x: Math.floor(v.x), z: Math.floor(v.z) };
    if (land(q) && exposed(q)) move([q]);
    else say('Здесь не пройти');
    return;
  }
  const i = models.findIndex((m, i) => actorLevels[i] === level && m.visible && hit(m));
  if (i === 2) {
    task('ruta');
    return;
  }
  if (i >= 0) {
    select(i);
    return;
  }
  const p = hitPiece();
  const house = houses.find((h) => h.roof.visible && hit(h.roof));
  if (house && p?.kind !== 'door') {
    const door = map.find((o) => o.kind === 'door' && house.border.has(key(o)));
    if (door) interact(door);
    else say('Нет двери');
    return;
  }
  if (p && foundation(p)) {
    move(approaches(p), () => enterRoom(p));
    return;
  }
  if (p && p.kind !== 'flowers') {
    interact(p);
    return;
  }
  const point = { x: Math.floor(v.x), z: Math.floor(v.z) };
  if (land(point)) move([point]);
  else say('Здесь не пройти');
};
function zoom(s: number) {
  lens.cancel();
  initialFraming = false;
  width = T.MathUtils.clamp(width * s, level === 1 ? 1.14 : 4.5, 54);
  view();
}
canvas.onwheel = (e) => {
  e.preventDefault();
  const before = width;
  const aim = floor(e);
  zoom(Math.exp(0.001 * e.deltaY));
  if (!overview) {
    const shift = aim.sub(focus).multiplyScalar(1 - width / before);
    target.x = T.MathUtils.clamp(target.x + shift.x, -15, 15);
    target.z = T.MathUtils.clamp(target.z + shift.z, -15, 15);
  }
};
function place() {
  actors.forEach((p, i) => {
    const local = inside && actorLevels[i] === 3;
    const parent = local ? site : scene;
    const m = models[i];
    if (m.parent !== parent) parent.add(m);
    m.scale.copy(modelScales[i]).multiplyScalar(actorLevels[i] === 1 ? metre : 1);
    if (!inside || local)
      m.position.set(
        p.x + 0.5,
        walkingSurface(p.x + 0.5, p.z + 0.5) + (level === 1 ? 0.018 : 0.06),
        p.z + 0.5,
      );
  });
  active.scale.setScalar(level === 1 ? 0.47 : 1);
}
if (!edit && world.layers[1].some((o) => o.kind === 'mira' && o.x === -3 && o.z === 2)) {
  fordView();
}
restoreGame();
place();
refresh();
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    const warm = () => {
      if (edit || inside || graphics.lost || document.hidden) return;
      tactics.warm(renderer, camera);
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 1600 });
    else setTimeout(warm, 200);
  }),
);
hint.visible = false;
let elapsed = 0,
  last = 0;
canvas.onpointerleave = () => {
  hint.visible = false;
  dirty = true;
};

configureGraphics(renderer, () => {
  const opts = graphics.settings;
  document.body.classList.toggle('no-tone', !opts.post);
  motion = Boolean(opts.animation);
  el('#motion').innerText = motion ? 'Ⅱ' : '▶';
  el('#motion').title = motion ? 'Остановить фоновые эффекты' : 'Включить фоновые эффекты';
  if (renderer.getPixelRatio() !== renderScale()) resize();
  renderer.shadowMap.enabled = sun.castShadow = opts.shadows > 0;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  if (sun.shadow.mapSize.x !== opts.shadows || !opts.shadows) {
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    sun.shadow.mapSize.set(opts.shadows || 512, opts.shadows || 512);
  }
  if (!inside) {
    const size = opts.shadowRange;
    Object.assign(sun.shadow.camera, { left: -size, right: size, bottom: -size, top: size });
    sun.shadow.camera.updateProjectionMatrix();
  }
  lights.forEach((light, i) => (light.visible = i < opts.lights));
  invalidate();
});
// Link the generic floor alongside outdoor shaders, with the selected light count.
// No room data is needed. Three normally defers uniform discovery until first draw.
if (!inside && !edit && !graphics.lost) {
  const known = new Set(renderer.info.programs);
  renderer.compile(site, camera, scene);
  for (const program of renderer.info.programs ?? []) {
    if (!known.has(program)) program.getUniforms();
  }
}
let shadowAt = -1;
const cadence = frameClock();
document.addEventListener('visibilitychange', () => {
  cadence.reset();
  last = 0;
});
const meter = performanceTest(renderer, {
  models: () => objects.children.length + models.filter((o) => o.visible).length,
  pan() {
    target.x += 2;
    view();
  },
  door() {
    if (!innDoor) throw Error('Нет двери');
    const id = key(innDoor);
    if (!open.delete(id)) open.add(id);
    refresh();
  },
  interior(i) {
    if (!inside) {
      const home = entrances.find((p) => p.upper?.length);
      if (!home) throw Error('Нет второго этажа');
      enterRoom(home);
    } else showRoom(i);
    if (!inside || inside.storey !== i) throw Error('Этаж недоступен');
  },
  street() {
    leaveRoom();
    fordView();
  },
  edit(i) {
    const base = demo(),
      next = base.layers[1].slice();
    const j = next.findIndex((v) => v.kind === 'flowers');
    if (j < 0) throw Error('Нет участка');
    const p = next[j];
    next[j] = {
      ...p,
      kind: i === 0 ? 'flowers' : i === 1 ? 'rock' : 'oak',
      scale: i === 2 ? 0.75 : 1,
      dx: i === 3 ? 0.15 : 0,
    };
    const k = next.findIndex((v) => v.kind === 'road');
    if (i && k !== -1) next[k] = { ...next[k], kind: 'paving' };
    install(revise(base, 1, next));
  },
  busy: () => tactics.busy,
});
renderer.setAnimationLoop((time) => {
  if (document.hidden || graphics.lost) return;
  const moving =
    focus.distanceToSquared(target) > 0.000001 ||
    Math.abs(shownAngle - angle) > 0.0001 ||
    Math.abs(shownWidth - width) > 0.001;
  const quiet = !dirty && !path.length && !tactics.busy && !effects.busy && !moving;
  if (quiet && !motion) return;
  const fps = graphics.settings.fps;
  if (!cadence.tick(time, quiet ? Math.min(fps, 30) : fps)) return;
  if (site.animate(Math.min(0.05, 0.001 * (time - last)), motion)) invalidate();
  if (last) trackFrames(time - last);
  dirty = false;
  const dt = Math.min(0.12, (time - last) / 1000);
  if (motion) elapsed += dt;
  tactics.frame(dt);
  if (effects.busy) {
    if (!motion) effects.reset();
    effects.frame(dt);
    models.slice(0, 2).forEach((g, i) => pose(g, actors[i], effects.active, effects.progress, false));
    if (fight) {
      pose(beast, fight.foe, effects.active, effects.progress, true);
      if (beast.userData.face !== undefined) {
        beast.rotation.y = beast.userData.face;
        beast.userData.face = undefined;
      }
    }
    if (!effects.busy) {
      encounterHud();
      invalidate();
    }
  }
  const k = motion ? 1 - Math.exp(-dt * 12) : 1;
  focus.lerp(target, down?.drag ? 1 : k);
  shownAngle += (angle - shownAngle) * k;
  shownWidth += (width - shownWidth) * k;
  const before = lens.active;
  const shot = tactics.active ? tactics.shot : { effect: effects.active, t: effects.progress, ground: spot };
  lens.track(shot.effect, shot.t, shot.ground, motion && cinematic && !down?.drag);
  if (moving || before || lens.active) view();
  if (lens.active) lens.apply(camera, focus, shownWidth, shownAngle, elevation);
  if (fight) {
    const delay = effects.busy && effects.progress < 0.43;
    for (const i of [0, 1]) posture(models[i], !fight.hp[i], dt, !motion, delay);
    posture(beast, !fight.life, dt, !motion, delay);
    beastMotion?.(elapsed, dt, effects.active?.kind === 'run' ? dt * 4 : 0);
  }

  last = time;
  const m = models[hero],
    p = path[0];
  const from = m.position.clone();
  let direction: number | undefined;
  if (p) {
    const to = new T.Vector3(
      p.x + 0.5,
      walkingSurface(p.x + 0.5, p.z + 0.5) + (level === 1 ? 0.018 : 0.06),
      p.z + 0.5,
    );
    direction = Math.atan2(to.x - m.position.x, to.z - m.position.z);
    const remaining = Math.hypot(to.x - m.position.x, to.z - m.position.z);
    const speed = pace() * (level === 1 ? metre : 1);
    m.position.lerp(to, motion ? Math.min(1, (dt * speed) / Math.max(remaining, 0.0001)) : 1);
    m.position.y = walkingSurface(m.position.x, m.position.z) + (level === 1 ? 0.018 : 0.06);
    const screen = (inside ? site.toMap(m.position) : m.position.clone()).project(camera);
    if (Math.abs(screen.x) > 0.77 || Math.abs(screen.y) > 0.62) {
      target.lerp(new T.Vector3(m.position.x, 0, m.position.z), 0.14);
      view();
    }
    if (m.position.distanceTo(to) < 0.001) {
      const step = path.shift()!;
      if (!fight) {
        const other = 1 - hero;
        if (exists(other) && actorLevels[other] === level && same(actors[other], step)) {
          actors[other] = actors[hero];
          const x = actors[other].x + 0.5,
            z = actors[other].z + 0.5;
          models[other].position.set(x, walkingSurface(x, z) + (level === 1 ? 0.018 : 0.06), z);
        }
      }
      actors[hero] = step;
      if (fight) {
        fight.steps--;
        encounterHud();
        saveGame();
      }
      points.count = path.length;
      vision();
      if (!path.length) invalidate();
      if (cut !== contents() || houses.some((h) => h.roof.visible === revealed(h))) refresh();
      if (!path.length) {
        finish();
        if (!inside && !fight && level === 1) hud();
        saveGame();
      }
    }
  }
  const entering = inside && inside.arrival !== undefined ? inside : undefined;
  if (entering) {
    const r = entering;
    r.arrival = motion ? r.arrival! + Math.min(dt, 0.045) * (fast ? 1 : 0.65) : 1;
    const door = entry(r.host);
    for (let i = 0; i < 2; i++) {
      if (actorLevels[i] !== 3) continue;
      const t = T.MathUtils.smoothstep(r.arrival - (i === r.leader ? 0 : 0.24), 0.14, 0.65);
      const a = actors[i];
      const lateral = T.MathUtils.smoothstep(t, 0.66, 1);
      const d = (1 - t) * (i === r.leader ? 1.95 : 2.9);
      models[i].position.set(
        0.5 + a.x * lateral,
        0.06 - Math.min(0.45, Math.max(0, d - 0.5) * 0.51),
        door.z + 0.5 + d + (a.z - door.z) * lateral,
      );
    }
    if (r.arrival >= 0.9) {
      r.arrival = undefined;
      place();
    }
    invalidate();
  }
  active.position.copy(m.position);
  active.position.y += 0.04;
  active.visible = !edit && !tactics.active;
  if (!inside)
    for (let i = 0; i < 2; i++) {
      lights[i].position.copy(models[i].position);
      lights[i].position.y += level === 1 ? 0.79 : 1.65;
      lights[i].intensity = night && actorLevels[i] === level && exists(i) ? heroLight() : 0;
      if (!night && level === 1 && innDoor) {
        lights[i].position.set(innDoor.x + 0.5 + (i === 0 ? -0.64 : 0.64), 0.659, innDoor.z + 0.65);
        lights[i].intensity = dusk ? 0.51 : 0.23;
      }
    }
  cast.forEach((rig, i) =>
    rig.update(
      elapsed,
      dt,
      tactics.active
        ? tactics.step(rig.root)
        : entering && actorLevels[i] === 3
          ? dt * pace()
          : i === hero && p && !inside
            ? Math.min(0.25, from.distanceTo(m.position) / (level === 1 ? metre : 1))
            : i === hero && p
              ? Math.min(0.25, from.distanceTo(m.position))
              : 0,
      tactics.active
        ? tactics.facing(rig.root)
        : entering && actorLevels[i] === 3
          ? Math.PI
          : i === hero
            ? direction
            : undefined,
    ),
  );
  air.update(
    elapsed,
    motion ? dt : 0,
    weather,
    level === 1 && !overview,
    night,
    camera,
    graphics.settings.particles,
    Boolean(graphics.settings.atmosphere),
    focus,
    graphics.settings.range,
  );
  for (let i = inside ? 0 : 2; i < lights.length; i++)
    if (lights[i].intensity)
      lights[i].intensity =
        lights[i].userData.power + 0.29 * Math.sin(elapsed * 12 + i) + 0.21 * Math.cos(elapsed * 17);
  if ((p || entering || tactics.busy || effects.busy) && time - shadowAt > 80) {
    renderer.shadowMap.needsUpdate = true;
    shadowAt = time;
  }
  if (inside) for (const l of lights) l.intensity *= metre * metre;
  clearView(camera, models, level === 1 && !edit);
  meter?.begin();
  drawSpatial(renderer, scene, camera);
  meter?.end();
  bars.begin();
  if (tactics.active) tactics.labels(bars);
  else if (fight && !edit && !inside) {
    for (const i of [0, 1])
      if (exists(i) && actorLevels[i] === 1) bars.add(models[i], fight.hp[i], vitality[i], false);
    bars.add(beast, fight.life, 16, true, true);
  }
  bars.end();
});

function roomCamera() {
  if (!inside) return;
  const b = bounds(inside.host);
  target.set(0.5, 0.79, (b.top + b.bottom + 1) / 2);
  width = Math.max(b.width + 5, (innerWidth / innerHeight) * (b.depth * 0.62 + b.width * 0.29 + 3.45));
  angle = 0.42 + Math.round((shownAngle - 0.42) / (2 * Math.PI)) * Math.PI * 2;
  view();
}
function together(closing?: string) {
  const next = new Set(open);
  if (closing) next.delete(closing);
  const other = 1 - hero;
  if (actorLevels[other] === 3 && !route(actors[other], [actors[hero]], map, next, [], (_, p) => land(p))) {
    say('Собери группу по одну сторону двери');
    return false;
  }
  return true;
}
function depart() {
  if (!inside || !together()) return;
  const r = inside,
    other = 1 - r.leader;
  if (actorLevels[other] === 3) {
    const a = r.outside[r.leader],
      street = world.layers[1],
      g = groundMap(street),
      h = heightSampler(world, 1);
    const q = sides({ ...a, kind: 'chair', side: false }).find(
      (b) =>
        route(
          a,
          [b],
          street,
          doors[1],
          exists(2) && r.levels[2] === 1 ? [r.outside[2]] : [],
          (u, v) =>
            !outside(v) &&
            g.get(cell(v)) !== 'water' &&
            Math.abs(h(u.x + 0.5, u.z + 0.5) - h(v.x + 0.5, v.z + 0.5)) <= 0.85,
        )?.length === 1,
    );
    if (q) r.outside[other] = q;
  }
  leaveRoom();
}
function enterRoom(host: Piece, leader = hero, storey = 0, positions?: Point[]) {
  if (inside || level !== 1) return;
  if (lab) performance.mark('ford.plans');
  const floors = plans(host);
  if (!Number.isInteger(storey) || !floors[storey]) storey = 0;
  const other = 1 - hero;
  const join =
    exists(other) &&
    actorLevels[other] === 1 &&
    route(
      actors[other],
      [actors[hero]],
      map,
      open,
      exists(2) && actorLevels[2] === 1 ? [actors[2]] : [],
      (a, b) => land(b) && Math.abs(altitude(a) - altitude(b)) <= 0.85,
    );
  if (!edit && exists(other) && !join && leader !== hero) {
    say('Группа разделена');
    return;
  }
  if (!objects.children.length) {
    place();
    refresh();
  }
  const pad = foundation(host)!;
  const origin = height(pad.x, pad.z);
  if (lab) performance.mark('ford.site');
  site.start(host, origin, objects, staticParts);
  objects = new T.Group();
  staticParts = new T.Group();
  site.add(objects, points, hint, active, ...lights);
  scene.add(staticParts);
  shownWidth /= metre;
  shownAngle -= site.yaw;

  inside = {
    host,
    storey,
    floors,
    leader,
    past: [],
    future: [],
    outside: actors.slice(),
    levels: actorLevels.slice(),
    view: target.clone(),
    width,
    angle,
  };
  if (!edit) {
    fogs[level] = memory();
    actorLevels[hero] = 3;
    if (join && !solo) actorLevels[other] = 3;
  }
  level = 3;
  roomTool = false;
  sculpt = '';
  sheet = false;
  roofBrush = -1;
  roomCamera();
  showRoom(storey, undefined, positions);
  if (inside && motion && !edit && !positions && !storey) inside.arrival = 0;
  if (!edit && !solo && exists(other) && !join) say('Спутник остался снаружи · путь закрыт');
}
function travel(step: Piece) {
  if (!inside || !together()) return;
  showRoom(inside.storey + delta(step.kind), step);
  roomCamera();
}
function showRoom(i: number, via?: Point, positions?: Point[]) {
  if (!inside) return;
  const r = inside;
  r.storey = i;
  const items = r.floors[i];
  category = 'Мебель';
  tool = 'erase';
  stamp = undefined;
  mode = '';
  hint.visible = false;
  const id = address(r.host, i);
  open = edit ? new Set() : (roomStates.get(id) ?? new Set());
  map = interiorMap(r.host, items, i);
  if (!edit) {
    roomStates.set(id, open);
    const at = via ?? landing(r.host, items, i);
    const free = (q: Point) =>
      q &&
      Number.isInteger(q.x) &&
      Number.isInteger(q.z) &&
      floorCell(q, r.host) &&
      !items.some((o) => solid(o) && same(q, o));
    const source = positions?.[hero];
    actors[hero] = source && free(source) ? { x: source.x, z: source.z } : { x: at.x, z: at.z };
    const other = 1 - hero;
    if (actorLevels[other] === 3) {
      const a = actors[hero];
      const valid = (q: Point) =>
        free(q) && !same(a, q) && route(a, [q], map, open, [], (_, p) => floorCell(p, r.host));
      const companion = positions?.[other];
      const spot =
        companion && valid(companion) ? companion : sides({ ...a, kind: 'chair', side: false }).find(valid);
      if (!spot) {
        say('У лестницы нет места для группы');
        leaveRoom();
        return;
      }
      actors[other] = { x: spot.x, z: spot.z };
    }
  }
  if (lab) performance.mark('ford.geometry');
  rebuild();
  if (lab) performance.mark('ford.place');
  place();
  if (lab) performance.mark('ford.instances');
  refresh();
  if (lab) performance.mark('ford.ready');
}
function recordRoom(floors: Piece[][], storey: number) {
  if (!inside) return;
  const r = inside;
  r.past.push({ floors: r.floors, storey: r.storey });
  if (r.past.length > 80) r.past.shift();
  r.future = [];
  r.floors = floors;
  say('');
  if (storey !== r.storey) showRoom(storey);
  else {
    map = interiorMap(r.host, floors[storey], storey);
    rebuild();
    refresh();
  }
}
function leaveRoom(save = false) {
  if (!inside) return;
  const prev = inside;
  const changed = { ...prev.host, fittings: prev.floors[0], upper: prev.floors.slice(1) };
  if (save && edit) {
    try {
      validatePlan(changed);
    } catch (e) {
      say((e as Error).message);
      return;
    }
  }
  focus.copy(site.toMap(focus));
  shownWidth *= metre;
  shownAngle += site.yaw;
  dispose(objects);
  dispose(staticParts);
  objects.removeFromParent();
  staticParts.removeFromParent();
  ({ objects, staticParts } = site.end());
  scene.add(points, hint, active, ...lights);
  inside = undefined;
  if (!edit) {
    actors = prev.outside;
    actorLevels = prev.levels;
    if (fogs[1]) restoreMemory(fogs[1]);
  }
  category = 'Мебель';
  level = 1;
  map = world.layers[1];
  open = doors[1];
  height = heightSampler(world, 1);
  target.copy(prev.view);
  if (!edit) {
    const a = actors[hero];
    target.set(a.x + 0.5, altitude(a) + 0.9, a.z - 0.6);
  }
  width = edit ? prev.width : Math.min(prev.width, 10);
  angle = edit ? prev.angle : prev.host.flip ? Math.PI + 0.36 : 0.36;
  angle += Math.round((shownAngle - angle) / (2 * Math.PI)) * Math.PI * 2;
  view();
  mode = '';
  stamp = undefined;
  tool = 'erase';
  hint.visible = false;
  if (save && edit) commit(map.map((o) => (o === prev.host ? changed : o)));
  else {
    ground = groundMap(map);
    entrances = map.filter((o) => foundation(o));
    houses = streetHouses;
    place();
    refresh();
  }
}
function roomHud() {
  if (!inside) return;
  const r = inside,
    b = bounds(r.host);
  const chapel = r.host.kind === 'chapel' && !r.storey;
  el('#levels').innerHTML =
    '<span>' +
    insideName(r.host) +
    '</span><span>' +
    b.width +
    ' × ' +
    b.depth +
    ' · Этаж ' +
    (r.storey + 1) +
    ' / ' +
    r.floors.length +
    '</span>' +
    (edit
      ? r.floors.map((_, i) => button('storey' + i, 'Этаж ' + (i + 1), i === r.storey)).join('') +
        (r.floors.length < 3 && r.storey === r.floors.length - 1
          ? button('newStorey', '＋ Этаж · лестница', tool === 'stairs')
          : '') +
        (r.storey && r.storey === r.floors.length - 1 ? button('dropStorey', 'Убрать этаж') : '')
      : '');

  el('#tools').innerHTML = '';
  el('#actions').innerHTML = '';
  const bar = el('footer');
  if (edit) {
    el('#actions').innerHTML =
      button('roomSave', 'Сохранить интерьер') +
      button('roomCancel', 'Отмена') +
      button('roomUndo', '↶') +
      button('roomRedo', '↷') +
      button('grid', 'Сетка', gridEnabled);
    el('#tools').innerHTML =
      button('roomSet0', 'Мебель', category === 'Мебель') +
      button('roomSet1', 'Утварь', category === 'Очаг') +
      button('planRoom', 'Планировка', category === 'Стены') +
      button('selectPiece', 'Выбрать', !!mode) +
      button('erase', 'Ластик', tool === 'erase' && !mode);
    if (!mode)
      bar.innerHTML =
        category === 'Стены'
          ? button('wall', 'Перегородка', tool === 'wall') +
            button('door', 'Дверь', tool === 'door') +
            button('window', 'Окно', tool === 'window') +
            button('erase', 'Ластик стены', tool === 'erase')
          : (category === 'Мебель' ? furniture.slice(0, 9) : furniture.slice(9))
              .map((k) => button(k, icon(k) + labels[k], tool === k))
              .join('');
    return;
  }
  const actions = r.storey ? [button('descend', '↓ Спуститься')] : [button('exitRoom', 'Выйти на улицу')];
  if (r.floors[r.storey + 1]) actions.push(button('ascend', '↑ Подняться'));
  r.floors[r.storey]
    .filter((p) => p.kind === 'door')
    .forEach((p, n) =>
      actions.push(button('gate' + n, (open.has(key(p)) ? 'Закрыть' : 'Открыть') + ' дверь ' + (n + 1))),
    );
  for (const k of ['hearth', 'candles', 'chest', 'books', 'chandelier'] as const) {
    const p = map.find((o) => o.kind === k);
    if (!p) continue;
    const on = open.has(key(p));
    actions.push(
      button(
        'use-' + k,
        k === 'chest'
          ? on
            ? 'Закрыть сундук'
            : 'Открыть сундук'
          : k === 'books'
            ? 'Читать книгу'
            : (on ? 'Зажечь' : 'Погасить') + ' ' + (k === 'chandelier' ? 'люстру' : labels[k].toLowerCase()),
      ),
    );
  }
  if (chapel) actions.push(button('ringInside', 'Ударить в колокол · ' + tolls + '/3'));
  bar.innerHTML = actions.join('');
}
function roomAction(id: string) {
  if (!inside) return false;
  if (['plus', 'minus', 'rot', 'home', 'help'].includes(id)) return false;
  if (path.length) return true;
  if (!edit) {
    if (id === 'p0' || id === 'p1') return false;
    if (id.startsWith('gate'))
      interact(inside.floors[inside.storey].filter((p) => p.kind === 'door')[Number(id.slice(4))]);
    else if (id === 'ascend' || id === 'descend')
      interact(map.find((o) => o.kind === (id === 'ascend' ? 'stairs' : 'hatch'))!);
    else if (id === 'exitRoom') move([entry(inside.host)], depart);
    else if (id === 'edit') {
      const host = inside.host;
      leaveRoom();
      edit = true;
      enterRoom(host);
    } else if (id === 'ringInside') {
      const altar = map.find((p) => p.kind === 'round');
      if (altar) ring(altar);
      else ring(map.find((p) => p.kind === 'door')!);
    } else if (id.startsWith('use-')) {
      const item = map.find((o) => o.kind === id.slice(4));
      if (item) interact(item);
    }
    return true;
  }
  if (id === 'roomSave' || id === 'roomCancel' || id === 'play') {
    leaveRoom(id !== 'roomCancel');
    return !!inside || id !== 'play';
  }
  if (id === 'roomUndo' || id === 'roomRedo') {
    const past = id === 'roomUndo' ? inside.past : inside.future;
    const items = past.pop();
    if (items) {
      (id === 'roomUndo' ? inside.future : inside.past).push({
        floors: inside.floors,
        storey: inside.storey,
      });
      stamp = undefined;
      mode = '';
      inside.floors = items.floors;
      showRoom(items.storey);
    }
    return true;
  }
  if (id.startsWith('storey')) {
    showRoom(Number(id.slice(6)));
    return true;
  }
  if (id === 'dropStorey') {
    const floors = inside.floors.slice(0, -1);
    floors[floors.length - 1] = floors.at(-1)!.filter((p) => p.kind !== 'stairs');
    recordRoom(floors, floors.length - 1);
    return true;
  }
  if (id === 'planRoom' || id === 'newStorey') {
    stamp = undefined;
    mode = '';
    tool = id === 'planRoom' ? 'wall' : 'stairs';
    category = 'Стены';
    hud();
    say(
      tool === 'stairs'
        ? 'Нажми на свободный пол для лестницы на новый этаж'
        : 'Протяни стену, затем поставь дверь прямо на ней',
    );
    return true;
  }
  if (id === 'roomSet0' || id === 'roomSet1') {
    category = id === 'roomSet0' ? 'Мебель' : 'Очаг';
    tool = furniture[id === 'roomSet0' ? 0 : 9];
    stamp = undefined;
    mode = '';
    hud();
    return true;
  }
  return false;
}
