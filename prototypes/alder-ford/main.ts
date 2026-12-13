import * as T from 'three';
import { updateSight, memory, restoreMemory } from './sight';
import { field, model, rooms, paint, tint, icon } from './scenery';
import { labels, groups, parse, apply } from './editor';
import {
  village,
  cell,
  groundMap,
  role,
  roles,
  terrain,
  outside,
  key,
  edge,
  route,
  sides,
  same,
  type Kind,
  type Piece,
  type Point,
} from './world';
const el = (s: string) => document.querySelector<HTMLElement>(s)!;
function createRenderer() {
  try {
    return new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  } catch (error) {
    document.body.innerHTML =
      '<dialog open>Для карты нужен WebGL 2. Включите аппаратное ускорение в браузере и перезапустите его.</dialog>';
    throw error;
  }
}
const renderer = createRenderer();
const canvas = renderer.domElement;
el('main').append(canvas);
renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
let dirty = true;
function invalidate() {
  dirty = true;
  renderer.shadowMap.needsUpdate = true;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
scene.background = new T.Color('#243846');
const target = new T.Vector3(-0.6, 0, -0.8);
let width = 26,
  angle = 0.48;
function view() {
  dirty = true;
  const w = width;

  const half = w / 2;
  camera.left = -half;
  camera.right = half;
  camera.top = (half * innerHeight) / innerWidth;
  camera.bottom = -camera.top;
  camera.position.set(Math.sin(angle) * 35, 28, Math.cos(angle) * 35).add(target);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  view();
}
onresize = resize;
resize();
const sun = new T.DirectionalLight('#ffdfaa', 2.45),
  sky = new T.HemisphereLight('#fff5e3', '#9992ac', 1.45);
sun.position.set(-11, 18, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, near: 0.5, far: 60 });
sun.shadow.normalBias = 0.028;
sun.shadow.bias = -0.0002;
const buildings = new T.Group();
function dispose(group: T.Group) {
  group.traverse((o) => {
    if (o instanceof T.InstancedMesh) o.dispose();
  });
  group.clear();
}
const grid = new T.GridHelper(30, 30, 0xffd26d, 0xf5df9a);
grid.position.y = 0.069;
grid.material.transparent = true;
grid.material.opacity = 0.3;
const active = new T.Mesh(
  new T.RingGeometry(0.41, 0.47, 48),
  new T.MeshBasicMaterial({ color: '#ffdf52', side: T.DoubleSide }),
);
active.rotation.x = -Math.PI / 2;
const hint = new T.Mesh(
  new T.BoxGeometry(1, 0.03, 1),
  new T.MeshBasicMaterial({ color: '#ffda56', transparent: true, opacity: 0.6 }),
);
const models = roles.map((kind) => model({ x: 0, z: 0, kind, side: false })),
  lights = [0, 1, 2, 3].map(() => new T.PointLight('#ffae52', 0, 6));
const objects = new T.Group();
const points = new T.InstancedMesh(
  new T.SphereGeometry(0.081, 6, 6),
  new T.MeshBasicMaterial({ color: '#fff3ae' }),
  900,
);
points.count = 0;
points.frustumCulled = false;
scene.add(points);
scene.add(field, objects, sun, sky, buildings, grid, active, hint, ...models, ...lights);
const slot = 'everdoor.ford.v2';
let map = village();
try {
  const raw = localStorage.getItem(slot);
  if (raw) map = parse(raw);
} catch {
  console.warn('Не удалось прочитать карту');
}
let ground = groundMap(map),
  houses: ReturnType<typeof rooms> = [];
function rebuild() {
  dispose(buildings);
  ground = groundMap(map);
  houses = rooms(map);
  buildings.add(paint(map), ...houses.map((h) => h.roof));
}
rebuild();
const land = (p: Point) => !outside(p) && ground.get(cell(p)) !== 'water';
const exists = (i: number) => map.some((p) => p.kind === roles[i]);
const start = (): Point[] =>
  roles.map((kind) => {
    const p = map.find((o) => o.kind === kind);
    return p ? { x: p.x, z: p.z } : { x: -40, z: -40 };
  });
let category = 'Земля',
  roomTool = false,
  brushSize = 1;
const names = ['Мира', 'Ян', 'Рута'];
const history: Piece[][] = [],
  redo: Piece[][] = [];
let actors = start(),
  hero = exists(0) ? 0 : 1,
  edit = !(exists(0) || exists(1)),
  night = false,
  tool: Kind | 'erase' = 'road',
  hasKey = false,
  hasBell = false,
  tolls = 0;
let open = new Set<string>(),
  path: Point[] = [],
  finish = () => {},
  timer = 0;
let cut = false;
const signature = () => JSON.stringify(map.map((p) => [key(p), p.kind]));
function saveGame() {
  if (edit) return;
  try {
    localStorage.setItem(
      slot + '.run',
      JSON.stringify({
        version: signature(),
        actors,
        hero,
        night,
        hasKey,
        hasBell,
        tolls,
        open: [...open],
        fog: memory(),
      }),
    );
  } catch {
    say('Не удалось сохранить ход');
  }
}
function restoreGame() {
  try {
    const s = JSON.parse(localStorage.getItem(slot + '.run') || 'null');
    if (
      !s ||
      s.version !== signature() ||
      ![0, 1].includes(s.hero) ||
      !Array.isArray(s.actors) ||
      s.actors.length !== 3 ||
      !exists(s.hero) ||
      !s.actors.every(
        (p: Point, i: number) =>
          p && Number.isInteger(p.x) && Number.isInteger(p.z) && (exists(i) ? land(p) : same(p, start()[i])),
      ) ||
      !Array.isArray(s.open) ||
      ![0, 1, 2, 3].includes(s.tolls)
    )
      return;
    restoreMemory(s.fog);
    actors = s.actors;
    hero = s.hero;
    night = !!s.night;
    hasKey = !!s.hasKey;
    hasBell = !!s.hasBell;
    tolls = s.tolls;
    open = new Set(
      map.filter((p) => (p.kind === 'door' || p.kind === 'chest') && s.open.includes(key(p))).map(key),
    );
  } catch {}
}
function say(s: string) {
  clearTimeout(timer);
  el('#toast').innerText = s;
  timer = window.setTimeout(() => (el('#toast').innerText = ''), 3600);
}
const revealed = (h: (typeof houses)[number]) =>
  edit || actors.slice(0, 2).some((a) => h.tiles.has(cell(a))) || [...open].some((k) => h.border.has(k));
const contents = () => houses.some(revealed);
const exposed = (p: Point) => !houses.some((h) => h.tiles.has(cell(p)) && !revealed(h));
function vision(clear = false) {
  updateSight(
    actors.slice(0, 2).filter((_, i) => exists(i)),
    map,
    open,
    night,
    edit,
    clear,
  );
}
function refresh() {
  vision();
  saveGame();
  invalidate();
  cut = contents();
  tint(night);
  for (const h of houses) h.roof.visible = !revealed(h);
  grid.visible = edit;
  models.forEach((g, i) => (g.visible = exists(i) && exposed(actors[i])));
  dispose(objects);
  lights.forEach((l) => (l.intensity = 0));
  let n = 2;
  for (const p of map) {
    if (terrain(p.kind) || role(p.kind) || (!edge(p.kind) && !exposed(p))) continue;
    const low =
      !edit &&
      p.kind === 'wall' &&
      houses.some(
        (h) =>
          revealed(h) &&
          h.border.has(key(p)) &&
          (h.tiles.has(cell(p)) ? -1 : 1) * (p.side ? Math.sin(angle) : Math.cos(angle)) > 0,
      );
    const g = model(p, open.has(key(p)), low);
    g.userData.p = p;
    objects.add(g);
    if (p.kind === 'lamp' && n < lights.length) {
      lights[n].position.copy(g.position);
      lights[n].position.y = 1.65;
      lights[n++].intensity = 6;
    }
  }
  sky.intensity = night ? 0.48 : 1.55;
  sky.color.set(night ? '#638ada' : '#fff3dc');
  sun.color.set(night ? '#8aaaff' : '#ffe0ae');
  sun.intensity = night ? 0.5 : 2.55;
  for (const l of lights.slice(0, 2)) l.intensity = night ? 13 : 0;
  hud();
}
function move(goal: Point[], action = () => {}) {
  if (path.length) return;
  const trail = route(
    actors[hero],
    goal,
    map,
    open,
    actors.filter((_, i) => i !== hero && (i !== 2 || models[2].visible)),
  );
  if (!trail) {
    say('Проход закрыт. Нажми на дверь или выбери другой путь.');
    return;
  }
  if (!trail.length) {
    action();
    saveGame();
    return;
  }
  path = trail;
  finish = action;
  points.count = path.length;
  path.forEach((v, i) =>
    points.setMatrixAt(path.length - i - 1, new T.Matrix4().makeTranslation(v.x + 0.5, 0.14, v.z + 0.5)),
  );
  points.instanceMatrix.needsUpdate = true;
}
function approaches(p: Piece) {
  if (edge(p.kind)) return sides(p);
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
      else if (!hasKey && exists(2)) say('Заперто · спроси ключ у Руты');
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
    if (tolls === 2 && !hasBell && map.some((o) => o.kind === 'chest')) {
      say('Здесь только два колокола. Загляни к Руте.');
      return;
    }
    if (tolls === 3) {
      say('Третий удар уже прозвучал');
      return;
    }
    tolls++;
    if (tolls === 3) night = true;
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
function reset() {
  actors = start();
  if (!exists(hero)) hero = exists(0) ? 0 : 1;
  open.clear();
  path = [];
  points.count = 0;
  hasBell = hasKey = false;
  tolls = 0;
  night = false;
  place();
  vision(true);
  refresh();
}
function commit(next: Piece[], record = true) {
  if (record) {
    history.push(map);
    if (history.length > 80) history.shift();
    redo.length = 0;
  }
  map = next;
  rebuild();
  reset();
  try {
    localStorage.removeItem(slot + '.run');
    localStorage.setItem(slot, JSON.stringify(map));
    say('Карта сохранена в браузере');
  } catch {
    say('Не удалось сохранить карту');
  }
}
function change(p: Piece) {
  try {
    const next = apply(map, p, tool === 'erase');
    if (next !== map) commit(next);
  } catch (e) {
    say((e as Error).message);
  }
}
function button(id: string, label: string, on = false) {
  return '<button data-id="' + id + '" class="' + (on ? 'on' : '') + '">' + label + '</button>';
}
function hud() {
  el('#sun').innerText = night ? '☀ День' : '☾ Ночь';
  el('#play').classList.toggle('on', !edit);
  el('#edit').classList.toggle('on', edit);
  document.body.classList.toggle('editing', edit);
  el('#party').innerHTML = edit
    ? ''
    : names
        .slice(0, 2)
        .map((name, i) =>
          exists(i) ? button('p' + i, '<i class="face f' + i + '"></i>' + name, i === hero) : '',
        )
        .join('');
  el('#actions').innerHTML = edit
    ? button('clear', 'Новая карта') +
      button('inn', 'Ольховый брод') +
      button('download', 'Скачать') +
      button('import', 'Открыть') +
      button('undo', '↶') +
      button('redo', '↷')
    : '';
  el('#tools').innerHTML = edit
    ? Object.keys(groups)
        .map((c) => button(c, c, category === c && tool !== 'erase'))
        .join('') +
      button('erase', 'Ластик', tool === 'erase') +
      (terrain(tool) ? button('size', 'Кисть ×' + brushSize) : '')
    : '';
  const has = (k: Kind) => map.some((p) => p.kind === k);
  el('footer').innerHTML = edit
    ? groups[category]
        .map((k) =>
          button(k, icon(k) || '<i class="sample ' + k + '"></i>', k === tool && !roomTool).replace(
            '</button>',
            labels[k] + '</button>',
          ),
        )
        .join('') +
      (category === 'Стены' ? button('room', '<i class="sample room"></i>Комната', roomTool) : '')
    : (has('door')
        ? button('door', map.some((p) => p.kind === 'door' && open.has(key(p))) ? 'Закрыть дверь' : 'К двери')
        : '') +
      (exists(2) ? button('ruta', '<i class="face f2"></i>Рута') : '') +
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
      button('reset', 'Заново');
}
const file = document.querySelector<HTMLInputElement>('#file')!;
file.onchange = async () => {
  const f = file.files?.[0];
  if (!f) return;
  file.value = '';
  try {
    if (f.size > 500000) throw Error();
    const loaded = parse(await f.text());
    if (edit) commit(loaded);
  } catch {
    say('Не удалось открыть карту. Проверь файл JSON.');
  }
};
function select(i: number) {
  if (!path.length) {
    hero = i;
    saveGame();
    dirty = true;
    const p = models[i].position.clone().project(camera);
    if (Math.abs(p.x) > 0.75 || Math.abs(p.y) > 0.6) {
      target.copy(models[i].position);
      target.y = 0;
      view();
    }
    hud();
  }
}
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button');
  if (!b) return;
  const id = b.dataset.id || b.id;
  if (id === 'help') {
    document.querySelector('dialog')!.showModal();
    return;
  }
  if (id === 'home') {
    target.set(-0.6, 0, -0.8);
    width = 26;
    angle = 0.48;
    view();
    refresh();
  } else if (id === 'rot') {
    angle += Math.PI / 2;
    view();
    refresh();
  } else if (id === 'plus' || id === 'minus') zoom(id === 'plus' ? 0.8 : 1.25);
  else if (id === 'sun') {
    night = !night;
    refresh();
  } else if (id === 'play' || id === 'edit') {
    if (path.length) return;
    if (id === 'play' && !exists(0) && !exists(1)) {
      say('Люди → поставь Миру или Яна на карту');
      return;
    }
    edit = id === 'edit';
    if (!edit) select(hero);
    hint.visible = false;
    refresh();
    say(edit ? 'Левая кнопка — строить · правая — двигать карту' : 'Выбери героя и место на карте');
  } else if (id === 'p0' || id === 'p1') select(Number(id[1]));
  else if (!edit) {
    if (id === 'reset') reset();
    else task(id);
  } else if (id === 'clear') commit([]);
  else if (id === 'inn') commit(village());
  else if (id === 'size') {
    brushSize = brushSize === 1 ? 3 : brushSize === 3 ? 5 : 1;
    hud();
  } else if (id === 'download') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(map)], { type: 'application/json' }));
    a.download = 'everdoor-map.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } else if (id === 'import') file.click();
  else if (Object.hasOwn(groups, id)) {
    category = id;
    roomTool = false;
    tool = groups[id][0];
    hud();
  } else if (id === 'undo' || id === 'redo') {
    const [a, c] = id === 'undo' ? [history, redo] : [redo, history];
    if (a.length) {
      c.push(map);
      commit(a.pop()!, false);
    }
  } else if (id === 'room') {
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
function floor(e: PointerEvent) {
  ray.setFromCamera(
    new T.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2),
    camera,
  );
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
function candidate(v: T.Vector3): Piece {
  if (tool === 'erase') {
    const actor = models.findIndex((m) => m.visible && hit(m));
    if (actor >= 0) return map.find((o) => o.kind === roles[actor])!;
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
    kind: tool === 'erase' ? 'table' : tool,
    side,
  };
}
canvas.oncontextmenu = (e) => e.preventDefault();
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
    const walls = new Set(map.filter((p) => edge(p.kind)).map(key));
    const add = (x: number, z: number, side: boolean) => {
      const p: Piece = { x, z, side, kind: 'wall' };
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
let before: Piece[] | undefined;
function draw(v: T.Vector3) {
  const end = { x: Math.floor(v.x), z: Math.floor(v.z) };
  if (brush && same(brush, end)) return;
  const cursor = brush ?? { ...end };
  brush = end;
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
    before ??= map;
    map = next;
    dispose(buildings);
    buildings.add(paint(map));
    invalidate();
  }
}
function endStroke() {
  brush = undefined;
  if (!before) return;
  const next = map;
  map = before;
  before = undefined;
  commit(next);
}
let down: { v: T.Vector3; x: number; y: number; drag: boolean } | undefined;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  if (edit && e.button === 0 && roomTool) {
    const v = floor(e);
    corner = { x: Math.floor(v.x), z: Math.floor(v.z) };
    return;
  }
  if (edit && e.button === 0 && terrain(tool)) {
    draw(floor(e));
    return;
  }
  down = { v: floor(e), x: e.clientX, y: e.clientY, drag: false };
};
canvas.onpointermove = (e) => {
  const v = floor(e);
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
    down.drag = true;
    target.add(down.v.clone().sub(v));
    target.x = T.MathUtils.clamp(target.x, -15, 15);
    target.z = T.MathUtils.clamp(target.z, -15, 15);
    view();
    hint.visible = false;
    return;
  }
  const p = candidate(v);
  dirty = edit || dirty;
  hint.visible = edit;
  if (terrain(tool)) hint.scale.set(brushSize, 1, brushSize);
  else hint.scale.set(p.side ? 0.19 : 1, 1, edge(p.kind) && !p.side ? 0.19 : 1);
  hint.position.set(p.x + (p.side ? 0 : 0.5), 0.09, p.z + (p.side || !edge(p.kind) ? 0.5 : 0));
  canvas.style.cursor = edit
    ? 'crosshair'
    : hitPiece() || models.some((m) => m.visible && hit(m))
      ? 'pointer'
      : 'default';
};
canvas.onpointercancel = () => {
  corner = undefined;
  endStroke();
  down = undefined;
};
canvas.onpointerup = (e) => {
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
    change(candidate(v));
    return;
  }
  const i = models.findIndex((m) => m.visible && hit(m));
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
  if (p && p.kind === 'chapel') {
    ring(p);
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
  width = T.MathUtils.clamp(width * s, 7, 54);
  view();
}
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(Math.exp(0.001 * e.deltaY));
};
function place() {
  actors.forEach((p, i) => models[i].position.set(p.x + 0.5, 0.06, p.z + 0.5));
}
restoreGame();
place();
refresh();
hint.visible = false;
let last = 0;
canvas.onpointerleave = () => {
  hint.visible = false;
  dirty = true;
};

renderer.setAnimationLoop((time) => {
  if (!dirty && !path.length) return;
  dirty = false;
  const dt = Math.min(0.23, (time - last) / 1000);
  last = time;
  const m = models[hero],
    p = path[0];
  if (p) {
    const to = new T.Vector3(p.x + 0.5, 0.06, p.z + 0.5);
    m.rotation.y = Math.atan2(to.x - m.position.x, to.z - m.position.z);
    m.position.lerp(to, Math.min(1, (dt * 4) / m.position.distanceTo(to)));
    const screen = m.position.clone().project(camera);
    if (Math.abs(screen.x) > 0.77 || Math.abs(screen.y) > 0.62) {
      target.lerp(new T.Vector3(m.position.x, 0, m.position.z), 0.14);
      view();
    }
    if (m.position.distanceTo(to) < 0.001) {
      actors[hero] = path.shift()!;
      points.count = path.length;
      vision();
      if (!path.length) invalidate();
      if (cut !== contents() || houses.some((h) => h.roof.visible === revealed(h))) refresh();
      if (!path.length) {
        finish();
        saveGame();
      }
    }
  }
  active.position.copy(m.position);
  active.position.y = 0.1;
  active.visible = !edit;
  for (let i = 0; i < 2; i++) {
    lights[i].position.copy(models[i].position);
    lights[i].position.y = 1.65;
  }
  renderer.render(scene, camera);
});
