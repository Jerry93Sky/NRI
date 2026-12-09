import { assertDocument, changeBuilding, createDocument, duplicateBuilding, exampleTavern, floorMaterials, groundMaterials, roofKinds, roofMaterials, world } from './building.mjs';
import { findMaterial, materials, materialReference, materialUrl } from './materials.mjs';
import { camera, floorElevation, render, sceneHit } from './render.mjs';

const key = 'everdoor-r6-design-1';
const $ = selector => document.querySelector(selector);
const $all = selector => [...document.querySelectorAll(selector)];
const map = $('#map');
const tip = $('#tool-tip');
const properties = $('#properties');
const entities = $('#entities');
const projectList = $('#saved');
const status = $('#status');
const emptyCatalog = () => ({ format: 1, active: null, documents: [] });

function readCatalog() {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (stored?.format !== 1 || !Array.isArray(stored.documents) || stored.documents.length > 24) return emptyCatalog();
    return { ...stored, documents: stored.documents.map(assertDocument) };
  } catch {
    return emptyCatalog();
  }
}

let catalog = readCatalog();
let building = catalog.documents.find(item => item.id === catalog.active) ?? exampleTavern();
const state = { building, floorId: building.floors[0]?.id, view: 'top', showRoof: false, selection: null,
  tool: building.floors.length ? 'select' : 'contour', corners: [], anchor: null, hover: null, imageFor: materialImage };
const past = [], future = [];
const textures = new Map(), failedTextures = new Set();
let keyPoint = { x: 12, y: 8 };
let nextFloorId;
let frame = 0;

function boardPaint() {
  if (frame) return;
  frame = requestAnimationFrame(() => { frame = 0; render(map, state); });
}

function materialImage(material) {
  const reference = materialReference(material);
  if (!textures.has(reference)) {
    textures.set(reference, null);
    const image = new Image();
    image.src = materialUrl(material.file);
    void image.decode().then(() => {
      textures.set(reference, image);
      boardPaint();
    }).catch(() => {
      failedTextures.add(reference);
      $('#retry-media').hidden = false;
      notify(`Материал «${material.label}» пока недоступен. Чертёж и выбранная ссылка сохранены.`, 'error');
    });
  }
  return textures.get(reference);
}

function saved(message) {
  try {
    const latest = readCatalog();
    if (latest.documents.length >= 24 && !latest.documents.some(document => document.id === building.id)) {
      throw new Error('В браузере уже сохранено 24 чертежа.');
    }
    catalog = { format: 1, active: building.id, documents: [...latest.documents.filter(item => item.id !== building.id), building] };
    localStorage.setItem(key, JSON.stringify(catalog));
    if (message) notify(message);
  } catch (reason) {
    notify(`Чертёж открыт, но не записан в браузер. ${reason instanceof Error ? reason.message : ''}`, 'error');
  }
}

function notify(message, tone = 'normal') {
  status.dataset.tone = tone;
  status.textContent = message;
}

function requireSave(update, message) {
  try {
    const next = changeBuilding(building, { floorId: state.floorId, ...update });
    past.push(building);
    if (past.length > 60) past.shift();
    future.length = 0;
    setBuilding(next);
    notify(message);
    saved();
    updateUi();
    return true;
  } catch (reason) {
    notify(reason.message, 'error');
    return false;
  }
}

function findFloor() {
  return building.floors.find(floor => floor.id === state.floorId);
}

function setBuilding(next) {
  building = next;
  state.building = building;
  state.floorId = findFloor()?.id ?? building.floors[0]?.id;
  if (!building.floors.length) setTool('contour');
  if (!selectedItem()) state.selection = null;
}

function openProject(next) {
  past.length = 0; future.length = 0;
  state.floorId = next.floors[0]?.id;
  state.selection = null;
  state.view = 'top';
  state.showRoof = false;
  setTool(next.floors.length ? 'select' : 'contour');
  setBuilding(next);
  saved();
  updateUi();
}

const instructions = {
  select: 'Щёлкните по комнате, проёму или лестнице, чтобы открыть свойства.',
  contour: 'Поставьте углы по сетке. Вернитесь к первой точке или нажмите «Замкнуть контур».',
  room: 'Укажите первый угол комнаты внутри здания.',
  door: 'Щёлкните по готовой стене, чтобы вырезать дверной проём.',
  window: 'Щёлкните по готовой стене, чтобы вырезать оконный проём.',
  stairs: 'Выберите соседний этаж в свойствах и укажите клетку лестницы.',
  roof: 'Выберите форму в свойствах. Крыша строится по контуру верхнего этажа.',
};

function drawOptions() {
  tip.textContent = state.tool === 'room' && state.anchor ? 'Укажите противоположный угол комнаты.' : instructions[state.tool];
  $('#close-contour').hidden = state.tool !== 'contour' || state.corners.length < 4;
  map.dataset.mode = state.tool;
  for (const control of $all('[data-tool]')) control.setAttribute('aria-pressed', String(control.dataset.tool === state.tool));
  boardPaint();
}

function setTool(tool) {
  state.tool = tool;
  state.corners = [];
  state.anchor = null;
  state.hover = null;
  if (!['select', 'roof'].includes(tool)) state.showRoof = false;
  drawOptions();
}

function setFloor(floorId) {
  state.floorId = floorId;
  state.selection = null;
  nextFloorId = null;
  state.showRoof = false;
  setTool('select');
  updateUi();
}

function select(kind, id) {
  state.selection = id ? { kind, id } : null;
  setTool('select');
  if (kind === 'roof') state.showRoof = true;
  updateUi();
}

function selectedItem() {
  const floor = findFloor();
  const value = state.selection;
  if (!floor || !value) return null;
  if (value.kind === 'room') return floor.rooms.find(room => room.id === value.id);
  if (value.kind === 'stairs') return building.stairs.find(stair => stair.id === value.id && (stair.from === floor.id || stair.to === floor.id));
  if (value.kind === 'roof') return building.roof?.id === value.id ? building.roof : null;
  return floor.openings.find(opening => opening.id === value.id);
}

function element(tag, value = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  node.className = className;
  return node;
}

function option(value, name) {
  const node = element('option', name);
  node.value = value;
  return node;
}

function inputField(label, value, changed) {
  const field = element('label', label);
  const input = element('input');
  input.value = value;
  input.maxLength = 60;
  input.addEventListener('change', () => changed(input.value));
  input.addEventListener('keydown', event => { if (event.key === 'Enter') input.blur(); });
  field.append(input);
  return field;
}

function dropdown(label, choices, value, changed) {
  const field = element('label', label);
  const picker = element('select');
  picker.setAttribute('aria-label', label);
  for (const [id, name] of choices) picker.append(option(id, name));
  picker.value = value;
  picker.addEventListener('change', () => changed(picker.value));
  field.append(picker);
  return field;
}

function materialPicker(label, choices, value, changed) {
  const field = dropdown(label, Object.entries(choices), value, changed);
  const current = findMaterial(value);
  if (current) {
    field.classList.add('material-picker');
    const line = element('span');
    const image = element('img');
    image.src = materialUrl(current.thumbnail.file);
    image.alt = '';
    line.append(image, field.lastElementChild);
    field.append(line);
  }
  return field;
}

function button(name, handler, className = '') {
  const node = element('button', name, className);
  node.type = 'button';
  node.addEventListener('click', handler);
  return node;
}

function group(parent, title) {
  const node = element('section', '', 'group');
  if (title) node.append(element('h3', title));
  parent.append(node);
  return node;
}

const displayNames = { door: 'Дверь', window: 'Окно', stairs: 'Лестница', roof: 'Крыша', room: 'Комната' };

function refreshInspector(floor) {
  properties.replaceChildren();
  entities.replaceChildren();
  const identity = group(properties, 'Здание');
  identity.append(inputField('Название', building.name, name => {
    requireSave({ kind: 'rename', id: building.id, name }, 'Название обновлено.');
  }));
  identity.append(materialPicker('Поверхность карты', groundMaterials, building.ground ?? 'grid', value => {
    requireSave({ kind: 'material', target: 'ground', value }, 'Поверхность карты изменена.');
  }));
  if (!floor) {
    identity.append(element('p', 'Замкнутый контур создаст фундамент и первый этаж.'));
    return;
  }

  const selected = selectedItem();
  if (state.tool === 'roof' || state.selection?.kind === 'roof') {
    const detail = group(properties, 'Крыша');
    detail.append(dropdown('Форма крыши', [['', 'Выберите форму'], ...Object.entries(roofKinds)], building.roof?.kind ?? '', shape => {
      if (!shape) return;
      if (requireSave({ kind: 'roof', shape }, 'Крыша размещена по контуру здания.')) {
        state.selection = { kind: 'roof', id: building.roof.id };
        state.floorId = building.floors.at(-1).id;
        state.showRoof = true;
        updateUi();
      }
    }));
    if (building.roof) {
      detail.append(materialPicker('Материал крыши', roofMaterials, building.roof.material, value => {
        requireSave({ kind: 'material', target: 'roof', value }, 'Материал крыши изменён.');
      }));
      detail.append(button(state.showRoof ? 'Скрыть крышу' : 'Показать крышу', () => {
        state.showRoof = !state.showRoof;
        if (state.showRoof) state.floorId = building.floors.at(-1).id;
        updateUi();
      }));
      detail.append(button('Снять крышу', () => {
        if (requireSave({ kind: 'delete', id: building.roof.id }, 'Крыша снята.')) {
          state.showRoof = false;
          updateUi();
        }
      }, 'danger'));
    }
    return;
  }

  const onFloor = group(properties, floor.name);
  onFloor.append(materialPicker('Материал пола', floorMaterials, floor.material, value => {
    requireSave({ kind: 'material', target: 'floor', value }, 'Материал пола изменён.');
  }));

  if (state.tool === 'stairs') {
    const floorIndex = building.floors.indexOf(floor);
    const neighbors = building.floors.filter((_, index) => Math.abs(index - floorIndex) === 1);
    nextFloorId = neighbors.some(item => item.id === nextFloorId) ? nextFloorId : neighbors[0]?.id;
    if (neighbors.length) {
      onFloor.append(dropdown('Куда ведёт лестница', neighbors.map(item => [item.id, item.name]), nextFloorId, value => { nextFloorId = value; }));
    } else {
      onFloor.append(element('p', 'Добавьте второй этаж и выберите, куда вести лестницу.'));
    }
  }

  if (selected) {
    const kind = state.selection.kind;
    const detail = group(properties, displayNames[kind]);
    if (kind === 'room') {
      detail.append(inputField('Название комнаты', selected.name, name => {
        requireSave({ kind: 'rename', id: selected.id, name }, 'Название комнаты обновлено.');
      }));
      detail.append(materialPicker('Материал комнаты', { '': 'Как на этаже', ...floorMaterials }, selected.material ?? '', value => {
        requireSave({ kind: 'material', target: 'room', id: selected.id, value }, 'Материал комнаты изменён.');
      }));
      detail.append(element('p', `${selected.width} × ${selected.depth} кл. · ${selected.width * selected.depth} кл.²`));
    }
    if (kind === 'stairs') {
      const target = building.floors.find(item => item.id === (selected.from === floor.id ? selected.to : selected.from));
      detail.append(element('p', `${floor.name} → ${target.name}`));
      detail.append(button(`Перейти на ${target.name}`, () => setFloor(target.id)));
    }
    if (kind === 'door' || kind === 'window') detail.append(element('p', 'Проём привязан к своей стене.'));
    detail.append(button('Удалить выбранное', () => {
      requireSave({ kind: 'delete', id: selected.id }, 'Объект удалён. Верните его через «Отменить».');
    }, 'danger'));
  }

  const content = group(entities, 'На этаже');
  const list = element('div', '', 'entity-list');
  const addItem = (type, id, label) => {
    const action = button(label, () => select(type, id));
    action.setAttribute('aria-pressed', String(state.selection?.id === id));
    list.append(action);
  };
  for (const room of floor.rooms) addItem('room', room.id, room.name);
  for (const opening of floor.openings) addItem(opening.kind, opening.id, displayNames[opening.kind]);
  for (const stair of building.stairs.filter(item => item.from === floor.id || item.to === floor.id)) addItem('stairs', stair.id, 'Лестница');
  if (building.roof && floor === building.floors.at(-1)) addItem('roof', building.roof.id, 'Крыша');
  if (list.childElementCount) content.append(list);
  else content.append(element('p', 'Пока есть только стены контура.'));

  if (building.floors.length > 1 && floor === building.floors.at(-1) && state.tool === 'select' && !state.selection) {
    content.append(button('Снять верхний этаж', () => {
      if (requireSave({ kind: 'floor-delete' }, 'Этаж и связанные лестницы сняты. Действие можно отменить.')) select('room', null);
    }, 'danger'));
  }
}

function updateUi() {
  const floor = findFloor();
  $('#project-title').textContent = building.name;
  projectList.replaceChildren(...catalog.documents.map(document => option(document.id, document.name)));
  if (![...projectList.options].some(item => item.value === building.id)) projectList.append(option(building.id, building.name));
  projectList.value = building.id;

  const floorList = $('#floor-list');
  floorList.replaceChildren();
  for (const item of building.floors) {
    const control = button(item.name, () => setFloor(item.id));
    control.setAttribute('aria-pressed', String(item.id === state.floorId));
    floorList.append(control);
  }
  if (!building.floors.length) floorList.append(element('span', 'Без этажей', 'no-floors'));
  $('#add-floor').disabled = !floor || building.floors.length >= 4;
  for (const control of $all('[data-view]')) control.setAttribute('aria-pressed', String(control.dataset.view === state.view));
  for (const control of $all('[data-tool]')) {
    const tool = control.dataset.tool;
    control.disabled = ['contour', 'select'].includes(tool) ? tool === 'contour' && !!floor || tool === 'select' && !floor : !floor;
  }
  $('#undo').disabled = !past.length;
  $('#redo').disabled = !future.length;
  $('#map-description').textContent = floor ? `${floor.name} · ${state.view === 'top' ? 'План' : 'Диметрия'} · ${state.showRoof ? 'С крышей' : 'Интерьер'}` : 'Сетка здания · 24 × 16 клеток';
  refreshInspector(floor);
  drawOptions();
}

function closeContour() {
  if (!requireSave({ kind: 'contour', points: state.corners }, 'Фундамент, стены контура и первый этаж созданы.')) return;
  setTool('select');
  updateUi();
}

function snapped(point) {
  return { x: Math.max(1, Math.min(world.width - 1, Math.round(point.x))), y: Math.max(1, Math.min(world.depth - 1, Math.round(point.y))) };
}

function near(a, b) { return a.x === b.x && a.y === b.y; }

function placement(raw) {
  const point = snapped(raw);
  const floor = findFloor();
  if (state.tool === 'contour') {
    const previous = state.corners.at(-1);
    if (state.corners.length >= 4 && near(point, state.corners[0])) { closeContour(); return; }
    if (previous && (near(point, previous) || point.x !== previous.x && point.y !== previous.y)) {
      notify('Поставьте угол по горизонтали или вертикали от предыдущей точки.', 'error'); return;
    }
    if (state.corners.length >= 16) { notify('Замкните контур. В образце доступно до 16 углов.', 'error'); return; }
    const before = state.corners.at(-2);
    if (before && (before.x === previous.x && previous.x === point.x || before.y === previous.y && previous.y === point.y)) {
      notify('Угол меняет направление стены.', 'error'); return;
    }
    state.corners.push(point);
    notify(`Углов контура — ${state.corners.length}.`);
    drawOptions();
    return;
  }
  if (!floor) return;
  if (state.tool === 'room') {
    if (!state.anchor) { state.anchor = point; drawOptions(); return; }
    if (requireSave({ kind: 'room', a: state.anchor, b: point }, 'Комната и её стены добавлены.')) {
      state.anchor = null;
      select('room', findFloor().rooms.at(-1).id);
    }
    return;
  }
  if (state.tool === 'door' || state.tool === 'window') {
    const type = state.tool;
    if (requireSave({ kind: 'opening', point: raw, opening: type }, 'Проём сохранён в стене.')) select(type, findFloor().openings.at(-1).id);
    return;
  }
  if (state.tool === 'stairs') {
    if (requireSave({ kind: 'stairs', point, to: nextFloorId }, 'Лестница связала оба этажа.')) select('stairs', building.stairs.at(-1).id);
    return;
  }
  if (state.tool === 'select' && state.showRoof && building.roof && floor === building.floors.at(-1)) {
    select('roof', building.roof.id);
    return;
  }
  if (state.tool === 'select') {
    const focused = sceneHit(building, floor, raw);
    select(focused?.kind, focused?.id);
  }
}

function move(pointer) {
  const bounds = map.getBoundingClientRect();
  const cam = camera(bounds.width, bounds.height, state.view);
  const z = floorElevation(building.floors.indexOf(findFloor()));
  const raw = cam.worldPoint({ x: pointer.clientX - bounds.left, y: pointer.clientY - bounds.top }, z);
  state.hover = { raw, snapped: snapped(raw) };
  keyPoint = state.hover.snapped;
  $('#cursor-position').textContent = `${keyPoint.x} × ${keyPoint.y}`;
  boardPaint();
  return raw;
}

function timeTravel(from, to, message) {
  if (!from.length) return;
  to.push(building);
  state.selection = null;
  state.showRoof = false;
  const restored = from.pop();
  setTool(restored.floors.length ? 'select' : 'contour');
  setBuilding(restored);
  saved(message);
  updateUi();
}

map.addEventListener('pointermove', move);
map.addEventListener('pointerleave', () => { state.hover = null; boardPaint(); });
map.addEventListener('click', event => { map.focus(); placement(move(event)); });
map.addEventListener('keydown', event => {
  const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); placement(keyPoint); return; }
  const offset = offsets[event.key];
  if (!offset) return;
  event.preventDefault();
  keyPoint = snapped({ x: keyPoint.x + offset[0], y: keyPoint.y + offset[1] });
  state.hover = { raw: keyPoint, snapped: keyPoint };
  $('#cursor-position').textContent = `${keyPoint.x} × ${keyPoint.y}`;
  boardPaint();
});

$('#new').addEventListener('click', () => {
  openProject(createDocument());
  notify('Новый чертёж открыт. Начертите контур.');
});
$('#copy').addEventListener('click', () => {
  openProject(duplicateBuilding(building));
  notify('Создана отдельная копия здания и его связей.');
});
$('#save').addEventListener('click', () => { saved('Чертёж сохранён в этом браузере.'); updateUi(); });
$('#undo').addEventListener('click', () => timeTravel(past, future, 'Последнее изменение отменено.'));
$('#redo').addEventListener('click', () => timeTravel(future, past, 'Изменение восстановлено.'));
$('#retry-media').addEventListener('click', () => {
  for (const reference of failedTextures) textures.delete(reference);
  failedTextures.clear();
  $('#retry-media').hidden = true;
  notify('Загрузка материалов запущена повторно.');
  boardPaint();
});
$('#close-contour').addEventListener('click', closeContour);
$('#add-floor').addEventListener('click', () => {
  if (requireSave({ kind: 'floor-add' }, 'Добавлен отдельный этаж.')) setFloor(building.floors.at(-1).id);
});
projectList.addEventListener('change', () => {
  const next = catalog.documents.find(document => document.id === projectList.value);
  if (next) openProject(next);
});

for (const item of $all('[data-tool]')) item.addEventListener('click', () => {
  state.selection = null;
  setTool(item.dataset.tool);
  if (state.tool === 'roof' && building.roof) {
    state.floorId = building.floors.at(-1).id;
    state.showRoof = true;
  }
  updateUi();
});
for (const item of $all('[data-view]')) item.addEventListener('click', () => { state.view = item.dataset.view; updateUi(); });

document.addEventListener('keydown', event => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || $('#editor').hidden) return;
  if (event.key === 'Escape') {
    setTool(findFloor() ? 'select' : 'contour');
    state.selection = null;
    updateUi();
  }
  if (!(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() === 'z') { event.preventDefault(); (event.shiftKey ? $('#redo') : $('#undo')).click(); }
  if (event.key.toLowerCase() === 'y') { event.preventDefault(); $('#redo').click(); }
});

const art = [
  ['forest-road', 'Лесная дорога', 'Изгиб полотна, кромка подлеска и чистая полоса для движения.'],
  ['forest-clearing', 'Лесная поляна', 'Свободный центр, разномасштабные деревья и открытые подходы.'],
  ['dungeon', 'Подземелье', 'Читаемые пороги, каменные полы и направленный свет.'],
  ['village', 'Средневековая деревня', 'Дома, дворы и улицы в общем масштабе.'],
  ['tavern', 'Двухэтажная таверна', 'План нижнего этажа, лестничный узел и фасад с крышей.'],
];
for (const [slug, title, caption] of art) {
  const card = element('article', '', 'art-card');
  const open = element('a'), image = element('img');
  image.src = `art/${slug}.webp`;
  image.alt = `${title}. Слева 2D, справа 2.5D`;
  image.loading = 'lazy';
  open.href = image.src;
  open.append(image);
  card.append(element('h2', title), open, element('p', caption));
  $('#artwork').append(card);
}

function refreshMaterials() {
  const targetNames = { ground: 'На карту', floor: 'На текущий этаж', roof: 'На крышу' };
  const catalog = $('#material-catalog');
  catalog.replaceChildren();
  for (const material of materials) {
    const card = element('article', '', 'material-card');
    const thumbnail = element('img');
    thumbnail.src = materialUrl(material.thumbnail.file);
    thumbnail.alt = '';
    thumbnail.loading = 'lazy';
    const options = element('div', '', 'actions');
    for (const target of material.slots) {
      const apply = button(targetNames[target], () => {
        if (requireSave({ kind: 'material', target, value: materialReference(material) }, `Материал «${material.label}» применён.`)) {
          if (target === 'roof') {
            state.floorId = building.floors.at(-1).id;
            state.showRoof = true;
            updateUi();
          }
          location.hash = 'editor';
        }
      });
      apply.disabled = target === 'roof' && !building.roof || target === 'floor' && !findFloor();
      options.append(apply);
    }
    card.append(thumbnail, element('h2', material.label), element('p', `${material.worldCells.join(' × ')} кл. · ${material.resolution.join(' × ')} px`), options);
    catalog.append(card);
  }
}

function tabs() {
  const hash = location.hash.slice(1);
  const which = ['editor', 'materials', 'gallery'].includes(hash) ? hash : 'editor';
  for (const section of ['editor', 'materials', 'gallery']) $(`#${section}`).hidden = which !== section;
  for (const item of $all('[data-tab]')) item.setAttribute('aria-pressed', String(item.dataset.tab === which));
  if (which === 'materials') refreshMaterials();
  if (which === 'editor') boardPaint();
}
for (const item of $all('[data-tab]')) item.addEventListener('click', () => { location.hash = item.dataset.tab; });
window.addEventListener('hashchange', tabs);
new ResizeObserver(boardPaint).observe(map);
saved();
updateUi();
tabs();
