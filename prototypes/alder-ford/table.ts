import { wolfRig } from './wolf-rig';
import { conditions } from './battle-stage';
import { posture, resetPose, announce, pose, type health } from './combat-view';
import { fields, numeric, esc, bestiary, validStats } from './bestiary';
import {
  appearance,
  powers,
  validExtra,
  remaining,
  describe,
  afflictions,
  armor,
  details,
  type State,
  supportive,
} from './powers';
import * as T from 'three';
import { type Board, sightTest } from './encounter';
import { type Point, cell, same, solid, footprint, outside } from './world';
import {
  type Spec,
  type Battle,
  type Mode,
  type Op,
  type Terrain,
  adventurer,
  preset,
  actor,
  distance,
  area,
  coord,
  routes,
  startBattle,
  play,
  possible,
} from './tactics';
import { metre } from './units';
import { magic } from './magic';
import { traveller } from './actors';
import { model } from './scenery';

type Setup = { title: string; foes: Spec[] };
type Hooks = {
  scene: T.Scene;
  heroes: T.Group[];
  board: () => Board;
  spot: (p: Point) => T.Vector3;
  focus: (p: Point) => void;
  warn: (s: string) => void;
  draw: () => void;
  save: () => void;
  leave: () => void;
  animate: () => boolean;
  pace: () => number;
};
const unit = 5 * 0.3048 * metre;
const world = (p: Point) => ({ x: p.x * unit, z: p.z * unit });
const tile = (p: Point) => ({ x: Math.round(p.x * unit), z: Math.round(p.z * unit) });
const grid = (p: Point) => ({ x: Math.round((p.x - 0.5) / unit), z: Math.round((p.z - 0.5) / unit) });
const btn = (id: string, label: string, enabled = true, on = false) =>
  '<button data-tac="' +
  id +
  '" ' +
  (enabled ? '' : 'disabled') +
  ' class="' +
  (on ? 'on' : '') +
  '">' +
  label +
  '</button>';
const validPoint = (q: Point) => q && Number.isInteger(q.x) && Number.isInteger(q.z) && !outside(tile(q));
function valid(s: Spec) {
  return validPoint(s) && validStats(s);
}
const isSetup = (s: Setup) =>
  s &&
  typeof s.title === 'string' &&
  s.title.length <= 32 &&
  Array.isArray(s.foes) &&
  s.foes.length <= 8 &&
  s.foes.every(valid);
function validBattle(b: Battle) {
  return (
    b &&
    Array.isArray(b.units) &&
    b.units.length >= 2 &&
    b.units.length <= 10 &&
    Number.isInteger(b.turn) &&
    !!b.units[b.turn] &&
    b.units.every(
      (u) =>
        valid(u) &&
        validExtra(u) &&
        [0, 1].includes(u.side) &&
        [u.hp, u.fails, u.saves, u.init].every(Number.isInteger) &&
        Number.isInteger(u.blur) &&
        u.blur >= 0 &&
        u.blur <= 10 &&
        u.hp >= 0 &&
        u.hp <= u.max &&
        Array.isArray(u.slots) &&
        u.slots.length === 2 &&
        u.slots.every(Number.isInteger) &&
        [u.wind, u.surge, u.reaction, u.dodge, u.prone, u.ready, u.shield].every(
          (x) => typeof x === 'boolean',
        ),
    ) &&
    b.units.some((u) => !u.side) &&
    b.units.some((u) => u.side) &&
    [b.move, b.round, b.actions].every((n) => Number.isInteger(n) && n >= 0) &&
    b.move <= 180 &&
    b.actions <= 2 &&
    typeof b.result === 'string' &&
    Array.isArray(b.log) &&
    b.log.length <= 36 &&
    b.log.every((s) => typeof s === 'string') &&
    (!b.incoming ||
      (Number.isInteger(b.incoming.target) &&
        !!b.units[b.incoming.target] &&
        Number.isInteger(b.incoming.score) &&
        Number.isInteger(b.incoming.damage) &&
        b.incoming.damage >= 0 &&
        typeof b.incoming.crit === 'boolean')) &&
    (!b.pending ||
      (Array.isArray(b.pending.path) &&
        b.pending.path.length <= 36 &&
        b.pending.path.every(validPoint) &&
        Array.isArray(b.pending.reactors) &&
        (b.pending.reactors.length > 0 || !!b.incoming) &&
        b.pending.reactors.every((i) => Number.isInteger(i) && !!b.units[i])))
  );
}
const labels: Record<Mode, string> = {
  power: 'Способность',
  walk: 'Движение',
  attack: 'Атака',
  shot: 'Дальний удар',
  bolt: 'Огненный снаряд',
  hands: 'Огненные ладони',
  shatter: 'Дребезги',
  mist: 'Туманный шаг',
  aid: 'Помощь',
};
const hints: Record<Mode, string> = {
  power: '',
  walk: 'Выбери отмеченную точку · клетка 5 фт',
  attack: 'Цель в пределах 5 фт',
  shot: '80/320 фт · 1d6',
  bolt: 'Заговор · 120 фт · 1d10',
  hands: 'Конус 15 фт · ЛОВ 13 · 3d6',
  shatter: 'Радиус 10 фт · дальность 60 фт · ТЕЛ 13 · 3d8',
  mist: 'Бонус · телепортация на 30 фт',
  aid: 'Стабилизация · Медицина Сл 10',
};
const performanceRun = new URLSearchParams(location.search).get('benchmark') === '1';
const shelf = 'everdoor.ford.v3.skirmishes';
export function table(h: Hooks) {
  const panel = document.querySelector<HTMLElement>('#battle')!,
    toolbar = document.querySelector<HTMLElement>('#orders')!;
  const group = new T.Group();
  group.visible = false;
  h.scene.add(group);
  const ground = (p: Point) => h.spot(world(p));
  const fx = magic(h.scene, group, ground),
    marks = conditions(group),
    wolves = new Map<T.Group, ReturnType<typeof wolfRig>>();
  let falling = false;
  const squares = new T.InstancedMesh(
    new T.PlaneGeometry(unit * 0.88, unit * 0.88),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.36, depthWrite: false, side: T.DoubleSide }),
    5600,
  );
  squares.count = 0;
  squares.frustumCulled = false;
  group.add(squares);
  const circle = new T.RingGeometry(0.158, 0.184, 40);
  circle.rotateX(-Math.PI / 2);
  const rings = Array.from(
    { length: 10 },
    () => new T.Mesh(circle, new T.MeshBasicMaterial({ color: '#fff' })),
  );
  group.add(...rings);
  const rigs = new Map<T.Group, ReturnType<typeof traveller>>();
  let stride: T.Group | undefined,
    travel = 0,
    heading = 0,
    elapsed = 0;
  const stock = new Map<string, T.Group[]>(),
    march: Point[] = [];
  let figures: T.Group[] = [],
    heroes: Spec[] = [],
    setup: Setup | undefined,
    b: Battle | undefined,
    library: Setup[] = [],
    powerIndex = 0,
    selected = -1,
    slot = -1,
    removed: Setup | undefined,
    mode: Mode = 'walk',
    aim: Point | undefined,
    pick: number | undefined,
    placing = false;
  let paths = new Map<string, Point[]>(),
    terrain: Terrain;
  try {
    const data = JSON.parse(localStorage.getItem(shelf) || '[]');
    if (Array.isArray(data)) library = data.filter(isSetup).slice(0, 30);
  } catch {}
  const units = () => (b ? b.units : [...heroes, ...(setup?.foes ?? [])]);
  function space() {
    const board = h.board(),
      blocked = new Set(board.map.filter(solid).flatMap(footprint).map(cell));
    if (board.present[2]) blocked.add(cell(board.party[2]));
    const line = sightTest(board);
    terrain = {
      free: (p) => validPoint(p) && board.pass(tile(p), tile(p)) && !blocked.has(cell(tile(p))),
      line: (p, q) => board.pass(tile(p), tile(q)) && line(tile(p), tile(q)),
    };
    heroes = board.party
      .slice(0, 2)
      .flatMap((a, i) =>
        board.present[i] ? [adventurer(i, { x: Math.round(a.x / unit), z: Math.round(a.z / unit) })] : [],
      );
  }
  function spawn(form: Spec['form']) {
    const center = heroes[0];
    if (!center || !setup) return;
    if (setup.foes.length >= 8) return h.warn('До восьми противников');
    for (let r = 3; r <= 10; r++)
      for (let dz = -r + 3; dz <= r; dz++)
        for (const dx of [r, -r]) {
          const q = { x: center.x + dx, z: center.z + dz };
          if (terrain.free(q) && terrain.line(center, q) && !units().some((u) => same(q, u))) {
            const u = preset(form, q);
            u.name += ' ' + (setup.foes.length + 1);
            selected = setup.foes.push(u) - 1;
            placing = true;
            return;
          }
        }
    h.warn('Нужен свободный участок рядом с героями');
  }
  const openBook = bestiary((m, replace) => {
    if (!setup) return false;
    if (!replace) {
      const count = setup.foes.length;
      spawn(m.form);
      if (count === setup.foes.length) return false;
    }
    const { x, z } = setup.foes[selected];
    setup.foes[selected] = { ...m, x, z };
    show();
    return true;
  });
  function place() {
    const counts = new Map<string, number>();
    stock.forEach((list) => list.forEach((g) => (g.visible = false)));
    rings.forEach((g) => (g.visible = false));
    figures = units().map((u, i) => {
      const enemy = b ? b.units[i].side : i >= heroes.length;
      let g: T.Group;
      if (!enemy) g = h.heroes[u.form === 'mira' ? 0 : 1];
      else {
        const look = appearance(u),
          key = look ?? u.form,
          list = stock.get(key) ?? [],
          index = counts.get(key) ?? 0;
        if (!list[index]) {
          const rig = u.form === 'wolf' ? undefined : traveller(u.form === 'mira' ? 0 : 1, look);
          const item = rig?.root ?? model({ kind: u.form, side: false, x: 0, z: 0 });
          if (rig) rigs.set(item, rig);
          else wolves.set(item, wolfRig(item, look));
          item.scale.multiplyScalar(metre);
          item.rotation.y = -1.85;
          list.push(item);
          stock.set(key, list);
          group.add(item);
        }
        counts.set(key, index + 1);
        g = list[index];
      }
      g.visible = true;
      if (!b) resetPose(g);
      else {
        const me = b.units[i];
        const closest = b.units
          .filter((v) => v.hp && v.side !== me.side)
          .sort((a, c) => distance(a, me) - distance(c, me))[0];
        if (closest && me.hp && !march.length) g.userData.face = Math.atan2(closest.x - u.x, closest.z - u.z);
        g.userData.combat = true;
        g.userData.signature = u.profile?.powers[0]?.effect ?? (u.form === 'mira' ? 'ward' : 'blast');
        g.userData.style = (u.name.split('').reduce((n, c) => n + c.charCodeAt(0), 0) % 17) / 17;
      }
      if (!march.length || i !== b?.turn) g.position.copy(ground(u));
      const ring = rings[i];
      ring.visible = !b || b.units[i].fails < 3;
      ring.material.color.set(
        !b
          ? i === selected + heroes.length
            ? '#ffdb68'
            : enemy
              ? '#f27556'
              : '#83d9ff'
          : b.turn === i
            ? '#ffdd74'
            : enemy
              ? '#f27556'
              : '#83d9ff',
      );
      ring.position.copy(g.position);
      ring.position.y += 0.018;
      return g;
    });
  }
  function paint() {
    squares.count = 0;
    if (!b || b.result || b.incoming || b.pending || march.length || fx.busy) return;
    const u = actor(b);
    const spots =
      mode === 'walk'
        ? [...paths.values()].flatMap((path) => path.slice(-1))
        : aim
          ? area(u, aim, mode, terrain, powers(u)[powerIndex])
          : [];
    for (const q of spots) {
      if (!validPoint(q) || squares.count >= 5600) continue;
      const pos = ground(q);
      pos.y += 0.012;
      squares.setMatrixAt(squares.count, new T.Matrix4().makeRotationX(-Math.PI / 2).setPosition(pos));
      squares.setColorAt(
        squares.count++,
        new T.Color(
          mode === 'walk'
            ? aim && paths.get(coord(aim))?.some((p) => same(p, q))
              ? '#fff289'
              : '#4fc3d9'
            : mode === 'mist'
              ? '#bc86ff'
              : '#ff6238',
        ),
      );
    }
    squares.instanceMatrix.needsUpdate = true;
    if (squares.instanceColor) squares.instanceColor.needsUpdate = true;
  }
  function prepare(s: Setup) {
    const u = s.foes[selected];
    const input = (key: string, value: string) =>
      '<input data-field="' +
      key +
      '" maxlength="' +
      (key === 'title' ? 32 : 24) +
      '" value="' +
      esc(value) +
      '">';
    panel.innerHTML =
      '<small>МАСТЕР　/　ПОДГОТОВКА</small><label>Встреча' +
      input('title', s.title) +
      '</label>' +
      '<div class="strip">' +
      btn('new', 'Новая') +
      btn('save', 'Сохранить') +
      btn('copy', 'Копия') +
      btn('delete', 'Удалить', slot >= 0) +
      (removed ? btn('undo', 'Вернуть') : '') +
      '</div>' +
      (library.length
        ? '<select aria-label="Сохранённые встречи" id="shelf"><option value="-1">Открыть встречу…</option>' +
          library
            .map(
              (v, i) =>
                '<option value="' +
                i +
                '" ' +
                (slot === i ? 'selected' : '') +
                '>' +
                esc(v.title) +
                '</option>',
            )
            .join('') +
          '</select>'
        : '') +
      '<h3>Противники · ' +
      s.foes.length +
      '/8</h3><div class="strip">' +
      btn('book', 'Бестиарий', true, true) +
      btn('add-wolf', '+ Волк') +
      btn('add-yan', '+ Страж') +
      btn('add-mira', '+ Маг') +
      '</div>' +
      '<div class="roster">' +
      s.foes
        .map((o, i) => btn('pick-' + i, esc(o.name) + ' · ' + o.max + ' ОЗ', true, selected === i))
        .join('') +
      '</div>' +
      (u
        ? '<label>Имя' +
          input('name', u.name) +
          '</label><div class="stats">' +
          fields
            .map(
              (k) =>
                '<label>' +
                numeric[k][0] +
                '<input type="number" data-field="' +
                k +
                '" min="' +
                numeric[k][1] +
                '" max="' +
                numeric[k][2] +
                '" value="' +
                u[k] +
                '"></label>',
            )
            .join('') +
          '</div><div class="strip">' +
          btn('place', 'Поставить', true, placing) +
          btn('clone', 'Копировать') +
          btn('remove', 'Убрать') +
          btn('editSpec', 'Способности · ' + (u.profile?.powers.length ?? 0)) +
          '</div>'
        : '') +
      '<p>' +
      (placing ? 'Щёлкни по земле для размещения.' : 'Добавь противников или выбери фигуру на карте.') +
      ' Героями и врагами управляют по очереди за одним экраном.</p>';
    toolbar.innerHTML = btn('close', 'К карте') + btn('start', 'Бросить инициативу', !!s.foes.length, true);
  }
  function fighting(game: Battle) {
    const u = actor(game),
      r = game.pending,
      other = r ? game.units[r.reactors[0]] : undefined;
    const me = u.form === 'mira' && !u.profile,
      skill = mode === 'power' ? powers(u)[powerIndex] : undefined,
      fighter = !u.side && u.form === 'yan';
    const simple = (id: Op, text: string) => btn(id, text, possible(game, id), id === mode);
    const targets = aim ? area(u, aim, mode, terrain, skill) : [];
    const atRisk = game.units.filter(
      (o, i) =>
        o.fails < 3 &&
        (!skill ||
          ((skill.area !== 'single' || pick === undefined || i === pick) &&
            (!supportive(skill) || o.side === u.side))) &&
        targets.some((q) => same(q, o)),
    );
    panel.innerHTML =
      '<small>РАУНД ' +
      game.round +
      '　/　' +
      (u.side ? 'ХОД МАСТЕРА' : 'ХОД ГЕРОЯ') +
      '</small><h3>' +
      esc(game.result || u.name) +
      '</h3>' +
      '<div class="roster">' +
      game.units
        .map((o, i) =>
          btn(
            'unit-' + i,
            '<b>' +
              o.init +
              '</b> ' +
              esc(o.name) +
              '　' +
              o.hp +
              '/' +
              o.max +
              ' ♥ · КД ' +
              armor(o) +
              Object.entries(o.states ?? {})
                .map(
                  ([k, n]) =>
                    '<small title="' +
                    details[k as State] +
                    '">' +
                    afflictions[k as State] +
                    ' ' +
                    n +
                    '</small>',
                )
                .join('') +
              (o.blur ? ' ✦' + o.blur : '') +
              (o.reaction && o.hp ? ' ↺' : '') +
              (o.dodge ? ' ◈' : '') +
              (o.ready ? ' ⚡' : '') +
              (o.fails >= 3 ? ' †' : !o.hp ? ' ↓ ' + o.saves + '/' + o.fails : ''),
            true,
            i === game.turn,
          ),
        )
        .join('') +
      '</div>' +
      (game.result
        ? ''
        : !game.incoming && other
          ? '<h3>Реакция · ' +
            esc(other.name) +
            '</h3><p>' +
            esc(u.name) +
            (r?.prepared
              ? ' приблизился. Выполнить подготовленную атаку?</p>'
              : ' покидает зону досягаемости. Атаковать до выхода?</p>')
          : '<p>' +
            game.move +
            ' фт　·　Действия ' +
            game.actions +
            '　·　Бонус ' +
            Number(game.bonus) +
            (me ? '<br>Ячейки I · ' + u.slots[0] + '　 II · ' + u.slots[1] : '') +
            (game.safe ? ' · Отход' : '') +
            '</p>') +
      '<div class="chronicle">' +
      game.log
        .slice(-5)
        .map((l) => '<div class="' + (l.includes('d20') ? 'roll' : '') + '">' + esc(l) + '</div>')
        .join('') +
      '</div>';
    if (game.result) {
      toolbar.innerHTML = btn('prepare', 'Изменить встречу') + btn('close', 'Завершить');
      return;
    }
    if (game.incoming) {
      const victim = game.units[game.incoming.target];
      toolbar.innerHTML =
        '<div class="intent">' +
        esc(victim.name) +
        ' · реакция на попадание ' +
        (game.incoming.crit ? '· критическое' : game.incoming.score) +
        ' · КД ' +
        armor(victim) +
        '</div>' +
        btn('shield', 'Щит · +5 КД · I', true, true) +
        btn('accept', 'Принять удар');
      return;
    }
    if (other) {
      toolbar.innerHTML =
        btn('react', r?.prepared ? 'Подготовленная атака' : 'Провоцированная атака', true, true) +
        btn('skip', 'Пропустить');
      return;
    }
    toolbar.innerHTML =
      '<div class="intent">' +
      (u.hp
        ? mode === 'walk' && !possible(game, mode)
          ? 'Выбери действие или заверши ход'
          : skill
            ? esc(skill.name) + ' · ' + describe(skill)
            : labels[mode] + ' · ' + hints[mode]
        : 'Без сознания · заверши ход') +
      (aim
        ? '　' +
          distance(u, aim) * 5 +
          ' фт · ' +
          (atRisk
            .map(
              (o) =>
                esc(o.name) +
                (o.side === u.side && (['hands', 'shatter'].includes(mode) || (skill && !supportive(skill)))
                  ? ' ⚠'
                  : ''),
            )
            .join(', ') || 'точка')
        : '') +
      '</div>' +
      (aim
        ? btn('confirm', 'Подтвердить', true, true) + btn('cancel', 'Отмена')
        : simple('walk', 'Идти') +
          simple('attack', 'Атака') +
          (u.form !== 'wolf' ? simple('shot', 'Дальний удар') : '') +
          simple('ready', 'Ждать сближения') +
          simple('dash', 'Рывок') +
          simple('withdraw', 'Отход') +
          simple('dodge', 'Уклонение') +
          (u.prone ? simple('stand', 'Встать') : '') +
          (game.units.some((o) => !o.side && !o.hp && o.fails < 3) ? simple('aid', 'Помощь') : '') +
          (me
            ? simple('bolt', 'Снаряд') +
              simple('hands', 'Ладони') +
              simple('shatter', 'Дребезги') +
              simple('blur', 'Размытость') +
              simple('mist', 'Туманный шаг')
            : '') +
          (fighter ? simple('surge', 'Всплеск') + simple('wind', 'Второе дыхание') : '') +
          powers(u)
            .map((p, i) =>
              btn(
                'power-' + i,
                '✦ ' + esc(p.name) + ' ×' + remaining(u, i),
                possible(game, 'power', i),
                mode === 'power' && powerIndex === i,
              ),
            )
            .join('') +
          btn('end', 'Конец хода') +
          btn('stop', 'Завершить'));
  }
  function show(save = true) {
    const visible = !!setup;
    document.body.classList.toggle('tactical', visible);
    panel.hidden = toolbar.hidden = !visible;
    group.visible = visible;
    if (!visible) {
      if (save) h.save();
      return;
    }
    place();
    paths = b && !b.incoming && !b.pending && !b.result && mode === 'walk' ? routes(b, terrain) : new Map();
    paint();
    if (!b) marks([], [], 0);
    if (b) fighting(b);
    else prepare(setup!);
    if (march.length || fx.busy)
      toolbar.querySelectorAll('button').forEach((button) => (button.disabled = true));
    if (save) h.save();
    h.draw();
  }
  function focus(p: Point) {
    h.focus(world(p));
  }
  function close() {
    fx.reset();
    falling = false;
    figures.forEach(resetPose);
    marks([], [], 0);
    march.length = 0;
    setup = undefined;
    b = undefined;
    aim = undefined;
    pick = undefined;
    placing = false;
    selected = slot = -1;
    group.visible = false;
    show(false);
    h.leave();
  }
  function store(list: Setup[]) {
    try {
      localStorage.setItem(shelf, JSON.stringify(list));
      library = list;
      return true;
    } catch {
      h.warn('Не удалось сохранить встречу');
      return false;
    }
  }
  function choose(q: Point, index?: number) {
    if (!setup || march.length || fx.busy) return;
    if (!b) {
      if (placing && setup.foes[selected]) {
        if (!terrain.free(q) || units().some((p, i) => i !== heroes.length + selected && same(p, q)))
          return h.warn('Нужна свободная точка на суше');
        Object.assign(setup.foes[selected], { x: q.x, z: q.z });
        placing = false;
      } else if (index !== undefined && index >= heroes.length) selected = index - heroes.length;
      else return;
    } else {
      if (b.result || b.incoming || b.pending || !possible(b, mode, powerIndex)) return;
      if (mode === 'walk' && !paths.get(coord(q))?.length) return h.warn('Выбери подсвеченную клетку');
      aim = { x: q.x, z: q.z };
      pick = index;
    }
    show(false);
  }
  function command(id: string) {
    if (!setup || march.length || fx.busy) return;
    if (id === 'start') h.warn('');
    if (id === 'close') {
      close();
      return;
    }
    if (!b) {
      if (id === 'book' || id === 'editSpec') {
        openBook(id === 'book' ? undefined : setup.foes[selected]);
        return;
      }
      if (id === 'new') {
        setup = { title: 'Новая встреча', foes: [] };
        selected = slot = -1;
        placing = false;
      } else if (id === 'copy' || id === 'save') {
        if (!setup.title.trim() || !setup.foes.length || !setup.foes.every(valid))
          return h.warn('Проверь имя и параметры. Скорость кратна 5.');
        const i = id === 'copy' || slot < 0 ? library.length : slot;
        if (i >= 30) return h.warn('В библиотеке уже 30 встреч');
        const clone = structuredClone(setup);
        if (id === 'copy') clone.title = clone.title.slice(0, 24) + ' · копия';
        const list = library.slice();
        list[i] = clone;
        if (!store(list)) return;
        slot = i;
        setup = structuredClone(clone);
        h.warn('Встреча сохранена в браузере');
      } else if (id === 'delete' && slot >= 0) {
        const list = library.slice(),
          old = list.splice(slot, 1)[0];
        if (!store(list)) return;
        removed = old;
        slot = -1;
        selected = -1;
        setup = { title: 'Новая встреча', foes: [] };
      } else if (id === 'undo' && removed && library.length < 30) {
        if (!store([...library, removed])) return;
        setup = structuredClone(removed);
        removed = undefined;
        slot = library.length - 1;
        selected = 0;
      } else if (id.startsWith('add-')) spawn(id.slice(4) as Spec['form']);
      else if (id === 'clone' && setup.foes.length < 8) {
        const old = setup.foes[selected],
          size = setup.foes.length;
        spawn(old.form);
        if (setup.foes.length > size) {
          const { x, z } = setup.foes[selected];
          setup.foes[selected] = { ...old, x, z, name: old.name.slice(0, 19) + ' · ' + (size + 1) };
        }
      } else if (id === 'remove') {
        setup.foes.splice(selected, 1);
        selected = setup.foes.length - 1;
        placing = false;
      } else if (id === 'place') placing = !placing;
      else if (id.startsWith('pick-')) {
        selected = Number(id.slice(5));
        placing = false;
        focus(setup.foes[selected]);
      } else if (id === 'start') {
        if (!setup.foes.length || !setup.foes.every(valid) || !heroes.length)
          return h.warn('Проверь параметры фигур. Скорость кратна 5.');
        if (units().some((u, i) => !terrain.free(u) || units().some((o, j) => j !== i && same(o, u))))
          return h.warn('Фигуры пересекаются или стоят на препятствии. Измени расстановку.');
        let rollIndex = 0;
        b = startBattle(
          heroes,
          setup.foes,
          performanceRun ? () => [20, 16, 12, 10, 8][rollIndex++] ?? 6 : undefined,
        );
        placing = false;
        mode = 'walk';
        focus(actor(b));
      }
    } else {
      if (id === 'prepare') {
        b = undefined;
        selected = 0;
        placing = false;
        mode = 'walk';
        show();
        return;
      }
      if (id.startsWith('unit-')) {
        const i = Number(id.slice(5)),
          u = b.units[i];
        if (!u) return;
        if (mode === 'walk' || b.pending || b.result) focus(u);
        else choose(u, i);
        return;
      }
      if (id === 'stop') {
        b.result = 'Встреча завершена мастером';
        b.pending = undefined;
      } else if (id === 'cancel') {
        aim = undefined;
        pick = undefined;
      } else if (id.startsWith('power-')) {
        mode = 'power';
        powerIndex = Number(id.slice(6));
        aim = pick = undefined;
      } else if (Object.hasOwn(labels, id)) {
        mode = id as Mode;
        aim = undefined;
        pick = undefined;
      } else {
        const op = id === 'confirm' ? mode : (id as Op);
        if (id === 'confirm' && aim && mode === 'walk' && paths.get(coord(aim))?.length === 0) return;
        const previous = b.log.slice();
        const error = play(
          b,
          terrain,
          op,
          aim,
          performanceRun ? () => 1 : undefined,
          (e) => {
            if (h.animate()) fx.push(e);
          },
          pick,
          (q) => {
            if (h.animate()) march.push(q);
          },
          powerIndex,
        );
        if (error) return h.warn(error);
        announce(b.log, previous);
        aim = undefined;
        pick = undefined;
        mode = 'walk';
        if (id === 'end' || op === 'mist') focus(actor(b));
      }
    }
    show();
  }
  panel.oninput = (e) => {
    const input = e.target as HTMLInputElement,
      k = input.dataset.field;
    if (!setup || !k) return;
    if (k === 'title') setup.title = input.value;
    else if (k === 'name') setup.foes[selected].name = input.value;
    else if (Object.hasOwn(numeric, k)) setup.foes[selected][k as keyof typeof numeric] = Number(input.value);
  };
  panel.onchange = (e) => {
    const input = e.target as HTMLSelectElement;
    if (!setup || input.id !== 'shelf' || !library[Number(input.value)]) return;
    slot = Number(input.value);
    setup = structuredClone(library[slot]);
    selected = 0;
    placing = false;
    show();
  };
  panel.onclick = toolbar.onclick = (e: MouseEvent) => {
    e.stopPropagation();
    const id = (e.target as Element).closest('button')?.dataset.tac;
    if (id) command(id);
  };
  return {
    warm(renderer: T.WebGLRenderer, camera: T.Camera) {
      if (setup || stock.has('wolf')) return;
      const item = model({ kind: 'wolf', side: false, x: 0, z: 0 });
      wolves.set(item, wolfRig(item));
      item.scale.multiplyScalar(metre);
      item.rotation.y = -1.85;
      item.visible = false;
      group.add(item);
      stock.set('wolf', [item]);
      void renderer.compileAsync(group, camera, h.scene).catch(() => {});
    },
    labels(bars: ReturnType<typeof health>) {
      if (b) b.units.forEach((v, i) => bars.add(figures[i], v.hp, v.max, !!v.side, v.form === 'wolf'));
    },
    get active() {
      return !!setup;
    },
    get shot() {
      return { effect: fx.active, t: fx.progress, ground };
    },
    get busy() {
      return !!march.length || fx.busy || falling;
    },
    get saved() {
      return setup && b ? { setup, b } : undefined;
    },
    open() {
      space();
      if (!heroes.length) return h.warn('Поставь героя на карту');
      setup = { title: 'У переправы', foes: [] };
      spawn('wolf');
      placing = false;
      focus(heroes[0]);
      show();
    },
    restore(raw: unknown) {
      const s = raw as { setup: Setup; b: Battle };
      if (!s) return;
      try {
        space();
        if (
          !isSetup(s.setup) ||
          !validBattle(s.b) ||
          s.b.units.some((u) => !terrain.free(u)) ||
          s.b.units.length !== heroes.length + s.setup.foes.length
        )
          throw Error();
        setup = s.setup;
        b = s.b;
        slot = library.findIndex((v) => JSON.stringify(v) === JSON.stringify(setup));
        focus(actor(b));
        show(false);
      } catch {
        setup = undefined;
        b = undefined;
        h.warn('Не удалось восстановить встречу');
      }
    },
    refresh() {
      if (setup) show(false);
    },
    click(v: T.Vector3, hit: (g: T.Group) => unknown) {
      const i = figures.findIndex((g, i) => g.visible && (!b || b.units[i].fails < 3) && hit(g));
      if (i >= 0 && !placing) choose(units()[i], i);
      else choose(grid(v));
    },
    step(g: T.Group) {
      return g === stride ? travel : 0;
    },
    facing(g: T.Group) {
      return g === stride ? heading : undefined;
    },
    frame(dt: number) {
      stride = undefined;
      if (!setup) return;
      if (h.animate()) elapsed += dt;
      falling = false;
      if (b && fx.busy) {
        if (!h.animate()) fx.reset();

        fx.frame(dt);
        b.units.forEach((v, i) => pose(figures[i], v, fx.active, fx.progress, v.form === 'wolf'));
        if (!fx.busy) show(false);
      }
      if (b) {
        b.units.forEach((v, i) => {
          if (posture(figures[i], !v.hp || v.prone, dt, !h.animate(), fx.busy && fx.progress < 0.43))
            falling = true;
        });
        marks(b.units, figures, elapsed);
      }
      for (const [g, update] of wolves)
        if (g.visible) update(elapsed, dt, b && march.length && figures[b.turn] === g ? dt * h.pace() : 0);
      for (const [g, rig] of rigs)
        if (g.visible && (!b || !march.length || figures[b.turn] !== g || fx.busy))
          rig.update(elapsed, dt, 0, undefined);
      if (!b) return;
      if (fx.busy) return;
      if (!march.length) return;
      const g = figures[b.turn],
        q = ground(march[0]),
        d = q.distanceTo(g.position);
      stride = g;
      travel = Math.min(d / metre, dt * h.pace());
      heading = Math.atan2(q.x - g.position.x, q.z - g.position.z);
      if (rigs.has(g)) rigs.get(g)!.update(elapsed, dt, travel, heading);
      else if (actor(b).form === 'wolf') g.rotation.y = heading;
      g.position.lerp(q, Math.min(1, (dt * h.pace() * metre) / Math.max(0.0001, d)));
      rings[b.turn].position.copy(g.position);
      if (g.position.distanceTo(q) < 0.001) march.shift();
      if (!march.length) show(false);
      else h.draw();
    },
  };
}
