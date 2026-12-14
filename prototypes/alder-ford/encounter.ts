import {
  type Point,
  type Piece,
  dist,
  route,
  cell,
  key,
  edge,
  solid,
  footprint,
  outside,
  same,
} from './world';

export const vitality = [12, 16];
export type Action = 'strike' | 'ice' | 'heal' | 'calm' | 'flare' | 'guard' | 'flee';
export type Fight = {
  foe: Point;
  life: number;
  hp: number[];
  focus: number[];
  turn: number;
  round: number;
  steps: number;
  frozen: boolean;
  guard: boolean[];
  acted: boolean[];
  log: string[];
  result: string;
};
export type Board = {
  map: Piece[];
  open: Set<string>;
  party: Point[];
  present: boolean[];
  dark: Set<string>;
  pass: (a: Point, b: Point) => boolean;
};
export const die = (n: number) =>
  1 + Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) * n);
export const who = ['Мира', 'Ян'];
export function begin(foe: Point, turn: number): Fight {
  return {
    foe,
    life: 16,
    hp: [...vitality],
    focus: [3, 2],
    turn,
    round: 1,
    steps: 2,
    frozen: false,
    guard: [false, false],
    acted: [false, false],
    result: '',
    log: ['Из тумана вышел волк. Свет пугает его.'],
  };
}
export function recover(raw: unknown, b: Board, hero: number): Fight | undefined {
  if (!raw || typeof raw !== 'object') return;
  const f = raw as Fight;
  const bounded = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
  if (
    !f.foe ||
    !Number.isInteger(f.foe.x) ||
    !Number.isInteger(f.foe.z) ||
    outside(f.foe) ||
    !b.pass(f.foe, f.foe) ||
    !bounded(f.turn, 1) ||
    f.turn !== hero ||
    !b.present[hero] ||
    !bounded(f.life, 16) ||
    !bounded(f.round, 1e6) ||
    !f.round ||
    !bounded(f.steps, 2) ||
    typeof f.result !== 'string' ||
    f.result.length > 90 ||
    typeof f.frozen !== 'boolean' ||
    ![f.guard, f.acted].every(
      (a) => Array.isArray(a) && a.length === 2 && a.every((v) => typeof v === 'boolean'),
    ) ||
    ![f.hp, f.focus].every(
      (a, i) =>
        Array.isArray(a) && a.length === 2 && a.every((n, j) => bounded(n, i ? [3, 2][j] : vitality[j])),
    ) ||
    !Array.isArray(f.log) ||
    f.log.length > 6 ||
    !f.log.every((v) => typeof v === 'string' && v.length <= 200) ||
    (!f.result && (!f.hp[hero] || !f.life || f.acted[hero])) ||
    b.party.some((a, i) => b.present[i] && same(a, f.foe)) ||
    b.map.some((p) => solid(p) && footprint(p).some((a) => same(a, f.foe)))
  )
    return;
  return f;
}
// Traverse each grid boundary. A diagonal may not slip between two closed corners.
export function clear(b: Board, a: Point, z: Point) {
  return sightTest(b)(a, z);
}
export function sightTest(b: Board) {
  const walls = new Set(b.map.filter((o) => edge(o.kind) && !b.open.has(key(o))).map(key));
  const occupied = new Set(b.map.filter(solid).flatMap(footprint).map(cell));
  return (a: Point, z: Point) => {
    const crosses = (u: Point, v: Point) =>
      !walls.has(key({ kind: 'wall', side: u.x !== v.x, x: Math.max(u.x, v.x), z: Math.max(u.z, v.z) })) &&
      (same(v, z) || !occupied.has(cell(v)));
    const dx = z.x - a.x,
      dz = z.z - a.z,
      nx = Math.abs(dx),
      nz = Math.abs(dz);
    let p = a,
      i = 0,
      j = 0;
    while (i < nx || j < nz) {
      const x = { x: p.x + Math.sign(dx), z: p.z },
        y = { x: p.x, z: p.z + Math.sign(dz) };
      const d = (1 + 2 * i) * nz - (1 + 2 * j) * nx;
      if (!d) {
        const q = { x: x.x, z: y.z };
        if (!crosses(p, x) || !crosses(p, y) || !crosses(x, q) || !crosses(y, q)) return false;
        p = q;
        i++;
        j++;
      } else if (d < 0) {
        if (!crosses(p, x)) return false;
        p = x;
        i++;
      } else {
        if (!crosses(p, y)) return false;
        p = y;
        j++;
      }
    }
    return true;
  };
}
export function tracks(b: Board, hero: number) {
  const a = b.party[hero];
  for (const r of [2, 3, 1])
    for (const [x, z] of [
      [r, 0],
      [0, r],
      [-r, 0],
      [0, -r],
    ]) {
      const q = { x: a.x + x, z: a.z + z };
      if (
        !outside(q) &&
        clear(b, a, q) &&
        route(
          a,
          [q],
          b.map,
          b.open,
          b.party.filter((_, i) => b.present[i]),
          b.pass,
        )?.length === r
      )
        return q;
    }
}
export function lamps(f: Fight, b: Board) {
  return b.map
    .filter(
      (o) =>
        o.kind === 'lamp' &&
        !b.dark.has(key(o)) &&
        dist(o, f.foe) <= 4 &&
        dist(o, b.party[f.turn]) <= 4 &&
        clear(b, b.party[f.turn], o) &&
        clear(b, f.foe, o),
    )
    .sort((a, c) => dist(a, f.foe) - dist(c, f.foe));
}
export type Effect = {
  tint?:number;
  critical?:boolean;
  hits?: Point[];
  miss?: boolean;
  kind: 'impact' | Action | 'shot' | 'bite' | 'run';
  from: Point;
  to: Point;
};
export function resolve(
  f: Fight,
  b: Board,
  action: Action,
  fx: (e: Effect) => void,
  chosen?: Piece,
  roll = die,
) {
  const i = f.turn,
    a = b.party[i],
    name = who[i],
    enemy = f.foe;
  const alive = (j: number) => b.present[j] && f.hp[j] > 0;
  const log = (msg: string) => {
    f.log.push(msg);
    f.log = f.log.slice(-6);
  };
  const emit = (kind: Effect['kind'], from = a, to = enemy) => fx({ kind, from, to });
  if (f.result) return;
  if (action === 'flee') {
    f.result = 'Группа отступила';
    return;
  }
  if (['ice', 'heal'].includes(action) && !f.focus[i]) return 'Силы иссякли. Выбери другое действие.';
  if (['strike', 'ice', 'calm'].includes(action)) {
    if (dist(a, enemy) > (action === 'strike' ? 1 : 4) || !clear(b, a, enemy))
      return action === 'strike'
        ? 'Для удара подойди вплотную.'
        : 'Нужна прямая видимость в пределах четырёх шагов.';
  }
  if (action === 'flare') {
    const options = lamps(f, b),
      lamp = chosen ?? options[0];
    if (!lamp || !options.includes(lamp))
      return 'Нужен горящий фонарь в пределах четырёх шагов от героя и волка.';
    b.dark.add(key(lamp));
    emit(action, lamp);
    f.frozen = true;
    f.life = Math.max(0, f.life - 4);
    log(name + ' · вспышка фонаря −4. Волк ослеплён.');
  } else if (action === 'guard') {
    f.guard[i] = true;
    emit(action, a, a);
    log(name + ' · защита +5 до конца раунда.');
  } else if (action === 'heal') {
    const j = [0, 1]
      .filter(
        (j) => b.present[j] && f.hp[j] < vitality[j] && dist(a, b.party[j]) <= 4 && clear(b, a, b.party[j]),
      )
      .sort((l, r) => f.hp[l] / vitality[l] - f.hp[r] / vitality[r])[0];
    if (j === undefined) return 'В пределах четырёх шагов нет раненых на виду.';
    const n = roll(6),
      gain = Math.min(vitality[j] - f.hp[j], n + 3);
    f.focus[i]--;
    f.hp[j] += gain;
    emit(action, a, b.party[j]);
    log(name + ' · исцеление ' + n + ' + 3 → ' + who[j] + ' +' + gain + ' ОЗ');
  } else if (action === 'calm') {
    const n = roll(20),
      bonus = (i ? 2 : 5) + (f.frozen ? 4 : 0);
    emit(action);
    log(name + ' · успокоение ' + n + ' + ' + bonus + ' против 13');
    if (n + bonus >= 13) {
      f.result = 'Волк успокоился и ушёл';
      return;
    }
  } else if (action === 'ice') {
    const n = roll(6);
    f.focus[i]--;
    f.life = Math.max(0, f.life - n - 2);
    f.frozen = true;
    emit(action);
    log(name + ' · лёд ' + n + ' + 2 урона. Волк скован.');
  } else {
    const n = roll(20),
      bonus = i ? 6 : 4,
      hit = n === 20 || (n > 1 && n + bonus >= 12);
    const damage = hit ? roll(8) + (n === 20 ? roll(8) : 0) + (i ? 3 : 2) : 0;
    f.life = Math.max(0, f.life - damage);
    fx({ kind: action, from: a, to: enemy, miss: !hit });
    log(
      name +
        ' · d20 ' +
        n +
        ' + ' +
        bonus +
        ' = ' +
        (n + bonus) +
        ' против 12 · ' +
        (hit ? (n === 20 ? 'крит! ' : '') + '−' + damage : 'промах'),
    );
  }
  if (!f.life) {
    f.result = 'Волк повержен';
    return;
  }
  f.acted[i] = true;
  f.steps = 2;
  if (alive(1 - i) && !f.acted[1 - i]) {
    f.turn = 1 - i;
    return;
  }
  if (f.frozen) {
    log('Волк пропускает ход.');
    f.frozen = false;
  } else {
    const paths = [0, 1]
      .filter(alive)
      .flatMap((j) => {
        const way = route(
          enemy,
          [b.party[j]],
          b.map,
          b.open,
          b.party.filter((_, k) => b.present[k] && k !== j),
          b.pass,
        );
        return way ? [{ way, j }] : [];
      })
      .sort((a, c) => a.way.length - c.way.length);
    if (!paths.length) log('Волк не нашёл проход.');
    else {
      const { way, j } = paths[0];
      if (way.length > 1) {
        f.foe = way[0];
        emit('run', enemy, f.foe);
        log('Волк приближается.');
      }
      if (way.length <= 2) {
        const n = roll(20),
          armor = (j ? 14 : 12) + (f.guard[j] ? 5 : 0),
          damage = n + 4 >= armor ? roll(6) + 2 : 0;
        fx({ kind: 'bite', from: f.foe, to: b.party[j], miss: !damage });
        f.hp[j] = Math.max(0, f.hp[j] - damage);
        log(
          'Волк → ' +
            who[j] +
            ' · d20 ' +
            n +
            ' + 4 = ' +
            (n + 4) +
            ' против ' +
            armor +
            ' · ' +
            (damage ? '−' + damage + ' ОЗ' : 'промах'),
        );
      }
    }
  }
  if (!alive(0) && !alive(1)) {
    f.result = 'Группа выбыла из боя';
    return;
  }
  f.round++;
  f.guard.fill(false);
  f.acted.fill(false);
  f.turn = alive(0) ? 0 : 1;
}
