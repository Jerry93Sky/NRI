// A local SRD 5.1 encounter. Coordinates are five-foot squares, independent of atlas tiles.
import {
  type CreatureLook,
  type Profile,
  type Power,
  type State,
  armor,
  powers,
  remaining,
  has,
  supportive,
  afflictions,
} from './powers';
import { die } from './encounter';
import { same, type Point } from './world';
export type Spec = Point & {
  name: string;
  profile?: Profile;
  look?: CreatureLook | '';
  form: 'wolf' | 'yan' | 'mira';
  ac: number;
  max: number;
  dex: number;
  con: number;
  speed: number;
  hit: number;
  damage: number;
  mod: number;
};
export type Unit = Spec & {
  side: number;
  states?: Partial<Record<State, number>>;
  spent?: number[];
  init: number;
  hp: number;
  reaction: boolean;
  dodge: boolean;
  wind: boolean;
  surge: boolean;
  slots: number[];
  fails: number;
  saves: number;
  prone: boolean;
  ready: boolean;
  shield: boolean;
  blur: number;
};
export type Terrain = { free: (p: Point) => boolean; line: (p: Point, q: Point) => boolean };
export type Battle = {
  units: Unit[];
  turn: number;
  round: number;
  move: number;
  actions: number;
  bonus: boolean;
  safe: boolean;
  leveled: boolean;
  quick: boolean;
  log: string[];
  result: string;
  incoming?: { target: number; score: number; crit: boolean; damage: number };
  pending?: { path: Point[]; reactors: number[]; prepared?: boolean };
};
export type Mode = 'power' | 'walk' | 'attack' | 'shot' | 'bolt' | 'hands' | 'shatter' | 'mist' | 'aid';
export type Op =
  | Mode
  | 'shield'
  | 'accept'
  | 'blur'
  | 'ready'
  | 'dash'
  | 'withdraw'
  | 'dodge'
  | 'wind'
  | 'surge'
  | 'end'
  | 'react'
  | 'skip'
  | 'stand';
export type Visual = {
  hits?: Point[];
  miss?: boolean;
  kind: 'impact' | 'shot' | 'strike' | 'flare' | 'heal' | 'calm' | 'guard' | 'ice';
  from: Point;
  to: Point;
};
export const distance = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
export const coord = (p: Point) => p.x + ',' + p.z;
export function preset(form: Spec['form'], p: Point): Spec {
  const [name, max, ac, dex, con, speed, hit, damage, mod]: [string, ...number[]] =
    form === 'wolf'
      ? ['Волк', 11, 13, 2, 1, 40, 4, 6, 2]
      : form === 'yan'
        ? ['Страж', 16, 15, 1, 2, 30, 4, 8, 2]
        : ['Заклинательница', 12, 13, 3, 1, 30, 5, 6, 3];
  return { form, x: p.x, z: p.z, name, max, ac, dex, con, speed, hit, damage, mod };
}
export function adventurer(i: number, p: Point): Spec {
  return i === 0
    ? { ...preset('mira', p), name: 'Мира', max: 20, ac: 12, dex: 2, con: 2, hit: 4, damage: 4, mod: 2 }
    : { ...preset('yan', p), name: 'Ян', max: 28, ac: 16, hit: 5, mod: 3 };
}
export const actor = (b: Battle) => b.units[b.turn];
function note(b: Battle, s: string) {
  b.log.push(s);
  if (b.log.length > 36) b.log.shift();
}
export function startBattle(heroes: Spec[], monsters: Spec[], roll = die): Battle {
  const groups = new Map<string, number>();
  const units = [...heroes, ...monsters]
    .map((s, i) => {
      const side = Number(i >= heroes.length);
      const group = JSON.stringify([
        s.form,
        s.max,
        s.ac,
        s.dex,
        s.con,
        s.speed,
        s.hit,
        s.damage,
        s.mod,
        s.profile,
      ]);
      const init = (side ? groups.get(group) : undefined) ?? roll(20) + s.dex;
      if (side) groups.set(group, init);
      return {
        ...s,
        side,
        init,
        hp: s.max,
        reaction: true,
        dodge: false,
        wind: true,
        surge: true,
        slots: [4, 2],
        fails: 0,
        saves: 0,
        prone: false,
        ready: false,
        shield: false,
        blur: 0,
      };
    })
    .sort((a, b) => b.init - a.init || b.dex - a.dex || a.side - b.side);
  return {
    units,
    turn: 0,
    round: 1,
    move: units[0].speed,
    actions: 1,
    bonus: true,
    safe: false,
    quick: false,
    leveled: false,
    log: ['Инициатива · ' + units.map((u) => u.name + ' ' + u.init).join(' · ')],
    result: '',
  };
}
export function routes(b: Battle, t: Terrain) {
  const u = actor(b),
    ways = new Map<string, Point[]>(),
    queue: Point[] = [u];
  // Within a breadth layer prefer fewer diagonal detours, then fewer bends.
  const costs = new Map([[coord(u), 0]]);
  ways.set(coord(u), []);
  if (!u.hp || u.prone || has(u, 'root')) return ways;
  const occupied = new Set(b.units.filter((v) => v !== u && v.hp > 0).map(coord));
  for (const p of queue) {
    const path = ways.get(coord(p))!;
    if (path.length * 5 + 5 > b.move) continue;
    for (let x = p.x - 1; x <= p.x + 1; x++)
      for (let z = p.z - 1; z <= p.z + 1; z++) {
        const q = { x, z },
          id = coord(q);
        const old = ways.get(id);
        if (old && old.length <= path.length) continue;
        const prev = path.length > 1 ? path[path.length - 2] : u;
        const bend = path.length && (x - p.x !== p.x - prev.x || z - p.z !== p.z - prev.z);
        const cost = costs.get(coord(p))! + (x !== p.x && z !== p.z ? 100 : 0) + Number(bend);
        if (old && cost >= costs.get(id)!) continue;
        if (occupied.has(id) || !t.free(q) || !t.line(p, q)) continue;
        if (x !== p.x && z !== p.z && (!t.free({ x, z: p.z }) || !t.free({ x: p.x, z }))) continue;
        costs.set(id, cost);
        ways.set(id, [...path, q]);
        if (!old) queue.push(q);
      }
  }
  return ways;
}
export function area(origin: Point, aim: Point, mode: Mode, t: Terrain, p?: Power) {
  if (mode !== 'power') p = undefined;
  if (mode !== 'hands' && mode !== 'shatter' && (!p || p.area === 'single')) return [aim];
  const cone = mode === 'hands' || p?.area === 'cone',
    radius = p ? p.size / 5 : cone ? 3 : 2,
    center = cone ? origin : aim;
  const dx = aim.x - origin.x,
    dz = aim.z - origin.z,
    len = Math.hypot(dx, dz);
  const cells: Point[] = [];
  for (let i = -radius; i <= radius; i++)
    for (let j = -radius; j <= radius; j++) {
      const q = { x: center.x + i, z: center.z + j };
      const along = (i * dx + j * dz) / len;
      if (
        cone
          ? along > 0 && along <= radius + 0.001 && Math.abs(i * dz - j * dx) <= (along * len) / 2 + 0.001
          : Math.hypot(i, j) <= radius
      )
        if (t.line(center, q)) cells.push(q);
    }
  return cells;
}
export function possible(b: Battle, op: Op, index = 0) {
  const a = actor(b),
    wizard = a.form === 'mira' && !a.profile,
    fighter = !a.side && a.form === 'yan';
  if (b.result) return false;
  if (b.incoming) return op === 'shield' || op === 'accept';
  if (op === 'shield' || op === 'accept') return false;
  if (b.pending) return op === 'react' || op === 'skip';
  if (op === 'end') return true;
  if (!a.hp) return false;
  switch (op) {
    case 'power': {
      const p = powers(a)[index];
      return !!p && remaining(a, index) > 0 && (p.bonus ? b.bonus : b.actions > 0);
    }
    case 'dash':
      return !has(a, 'root') && b.actions > 0;
    case 'shot':
      return a.form !== 'wolf' && b.actions > 0;
    case 'ready':
      return a.reaction && !a.ready && b.actions > 0;
    case 'stand':
      return a.prone && b.move >= a.speed / 2;
    case 'walk':
      return !has(a, 'root') && !a.prone && b.move >= 5;
    case 'wind':
      return fighter && b.bonus && a.wind && a.hp < a.max;
    case 'surge':
      return fighter && a.surge;
    case 'mist':
      return wizard && b.bonus && !b.leveled && a.slots[1] > 0;
    case 'blur':
      return wizard && !!b.actions && !b.quick && a.slots[1] > 0 && !a.blur;
    case 'hands':
    case 'shatter':
      return wizard && !!b.actions && !b.quick && a.slots[Number(op === 'shatter')] > 0;
    case 'bolt':
      return wizard && !!b.actions;
    case 'skip':
    case 'react':
      return false;
    default:
      return b.actions > 0;
  }
}
export function play(
  b: Battle,
  t: Terrain,
  op: Op,
  aim?: Point,
  roll = die,
  fx: (v: Visual) => void = () => {},
  targetIndex?: number,
  onStep?: (p: Point) => void,
  index = 0,
) {
  const a = actor(b),
    units = b.units;
  if (!possible(b, op, index)) return 'Действие недоступно';
  const hits: Point[] = [];
  function emit(kind: Visual['kind'], from: Point, to: Point, miss = false) {
    fx({ kind, hits: hits.splice(0), miss, from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z } });
  }
  function dice(n: number, s: number) {
    let total = 0;
    while (n-- > 0) total += roll(s);
    return total;
  }
  function damage(u: Unit, n: number, crit = false) {
    if (u.fails >= 3) return;
    if (n > 0) hits.push({ x: u.x, z: u.z });
    if (n >= u.hp + u.max) u.fails = 3;
    else if (!u.hp && n) {
      u.fails += crit ? 2 : 1;
      if (u.saves === 3) u.saves = 0;
    }
    u.hp = Math.max(0, u.hp - n);
    if (n && u.blur && u.hp) {
      const dc = Math.max(10, Math.floor(n / 2)),
        score = roll(20) + u.con;
      if (score < dc) u.blur = 0;
      note(b, u.name + ' · концентрация ' + score + ' / ' + dc + (u.blur ? ' сохранена' : ' прервана'));
    }
    if (!u.hp) {
      u.blur = 0;
      u.prone = true;
      u.dodge = false;
      u.reaction = false;
      if (u.side) u.fails = 3;
    }
  }
  function attack(src: Unit, v: Unit, spell = false, shot = false) {
    const near = distance(src, v) <= 1;
    const adv = v.prone && near;
    const dis =
      has(src, 'poison') ||
      src.prone ||
      !!v.blur ||
      v.dodge ||
      (v.prone && !near) ||
      (shot && distance(src, v) > 16) ||
      ((spell || shot) &&
        units.some((u) => u.side !== src.side && u.hp && distance(src, u) <= 1 && t.line(src, u)));
    const n = roll(20),
      r = adv === dis ? n : adv ? Math.max(n, roll(20)) : Math.min(n, roll(20));
    const modifier = spell ? 5 : shot && !src.side ? src.dex + 2 : src.hit;
    const ac = armor(v);
    const hit = r === 20 || (r !== 1 && r + modifier >= ac),
      crit = r === 20 || (!v.hp && near);
    const dmg = hit
      ? Math.max(
          0,
          dice(crit ? 2 : 1, spell ? 10 : shot ? 6 : src.damage) +
            (spell ? 0 : shot && !src.side ? src.dex : src.mod),
        )
      : 0;
    const offer =
      hit &&
      v.hp > 0 &&
      v.form === 'mira' &&
      !v.profile &&
      v.reaction &&
      v.slots[0] > 0 &&
      !(a === v && b.quick);
    if (offer) b.incoming = { target: units.indexOf(v), score: r + modifier, crit, damage: dmg };
    else if (hit) damage(v, dmg, crit);
    note(
      b,
      src.name +
        ' → ' +
        v.name +
        ' · d20 ' +
        r +
        (modifier < 0 ? ' − ' : ' + ') +
        Math.abs(modifier) +
        ' = ' +
        (r + modifier) +
        ' / КД ' +
        ac +
        (offer ? ' · попадание' : hit ? (crit ? ' · крит ' : ' · ') + '−' + dmg : ' · мимо'),
    );
    emit(spell ? 'flare' : shot ? 'shot' : 'strike', src, v, !hit);
  }
  function outcome() {
    if (!units.some((u) => u.side && u.hp)) b.result = 'Противники побеждены';
    if (!units.some((u) => !u.side && u.hp)) b.result = 'Группа выведена из боя';
    if (b.result) b.pending = undefined;
  }
  function walk(path: Point[], ignore: number[] = []) {
    while (path.length && a.hp) {
      const q = path[0];
      const reactors = units.flatMap((v, i) =>
        !b.safe &&
        v.side !== a.side &&
        v.hp &&
        v.reaction &&
        !ignore.includes(i) &&
        distance(a, v) <= 1 &&
        distance(q, v) > 1 &&
        t.line(a, v)
          ? [i]
          : [],
      );
      if (reactors.length) {
        b.pending = { path, reactors };
        return;
      }
      const triggered = units.flatMap((v, i) =>
        v.ready &&
        v.reaction &&
        v.hp &&
        v.side !== a.side &&
        distance(a, v) > 1 &&
        distance(q, v) === 1 &&
        t.line(q, v)
          ? [i]
          : [],
      );
      a.x = q.x;
      a.z = q.z;
      onStep?.(q);
      b.move -= 5;
      path.shift();
      if (triggered.length) {
        b.pending = { path, reactors: triggered, prepared: true };
        return;
      }
      ignore = [];
    }
  }
  function resume() {
    const pending = b.pending;
    if (!pending || b.incoming) return;
    if (!a.hp) {
      b.pending = undefined;
      b.move = 0;
    } else if (!pending.reactors.length) {
      b.pending = undefined;
      walk(pending.path, pending.prepared ? [] : units.map((_, j) => j));
    }
  }
  if (op === 'shield' || op === 'accept') {
    const hit = b.incoming!,
      target = units[hit.target];
    if (op === 'shield') {
      target.slots[0]--;
      target.shield = true;
      target.reaction = false;
      target.ready = false;
      if (a === target) b.leveled = true;
    }
    const blocked = target.shield && !hit.crit && hit.score < armor(target);
    note(b, target.name + (blocked ? ' · Щит отражает удар' : ' · −' + hit.damage + ' ОЗ'));
    if (!blocked) damage(target, hit.damage, hit.crit);
    emit(blocked ? 'guard' : 'impact', target, target);
    b.incoming = undefined;
    resume();
  } else if (op === 'blur') {
    a.slots[1]--;
    a.blur = 10;
    b.actions--;
    b.leveled = true;
    note(b, a.name + ' · Размытость, концентрация до 10 раундов');
    emit('calm', a, a);
  } else if (op === 'react' || op === 'skip') {
    const pending = b.pending!,
      i = pending.reactors.shift()!,
      src = units[i];
    if (op === 'react') {
      src.reaction = false;
      src.ready = false;
      attack(src, a);
    } else note(b, src.name + ' · пропуск реакции');
    resume();
  } else if (op === 'end') {
    if (a.states)
      for (const k of Object.keys(a.states) as State[]) {
        if (--a.states[k]! <= 0) {
          delete a.states[k];
          note(b, a.name + ' · ' + afflictions[k] + ' снято');
        }
      }
    if (!units.some((u) => u.hp)) return 'Нет активных участников';
    do {
      b.turn = (b.turn + 1) % units.length;
      if (!b.turn) b.round++;
    } while (!actor(b).hp && (actor(b).side || actor(b).fails >= 3 || actor(b).saves >= 3));
    const u = actor(b);
    u.dodge = false;
    u.ready = false;
    u.shield = false;
    if (u.blur) u.blur--;
    u.reaction = true;
    b.actions = 1;
    b.bonus = true;
    b.safe = b.quick = b.leveled = false;
    b.move = has(u, 'root') ? 0 : u.speed;
    if (has(u, 'burn')) {
      const n = roll(4);
      damage(u, n);
      note(b, u.name + ' · горение −' + n + ' ОЗ');
      emit('flare', u, u);
    }
    if (!u.hp && u.fails < 3) {
      const n = roll(20);
      if (n === 20) {
        u.hp = 1;
        u.fails = u.saves = 0;
      } else if (n >= 10) u.saves++;
      else u.fails += n === 1 ? 2 : 1;
      if (u.saves === 3) u.fails = 0;
      note(
        b,
        u.name + ' · спасбросок от смерти ' + n + ' · ' + u.saves + ' успехов / ' + u.fails + ' провалов',
      );
    }
  } else if (op === 'ready') {
    b.actions--;
    a.ready = true;
    note(b, a.name + ' · атака при сближении');
  } else if (op === 'stand') {
    b.move -= a.speed / 2;
    a.prone = false;
  } else if (op === 'surge') {
    a.surge = false;
    b.actions++;
    note(b, 'Всплеск действий · +1 действие');
  } else if (op === 'wind') {
    a.wind = false;
    b.bonus = false;
    const n = Math.min(a.max - a.hp, roll(10) + 3);
    a.hp += n;
    note(b, 'Второе дыхание · +' + n);
    emit('heal', a, a);
  } else if (op === 'dash' || op === 'withdraw' || op === 'dodge') {
    b.actions--;
    if (op === 'dash') b.move += a.speed;
    if (op === 'withdraw') b.safe = true;
    if (op === 'dodge') a.dodge = true;
    note(b, a.name + ' · ' + { dash: 'Рывок', withdraw: 'Отход', dodge: 'Уклонение' }[op]);
    emit('guard', a, a);
  } else {
    if (!aim) return 'Выбери цель на карте';
    const d = distance(a, aim),
      v = targetIndex === undefined ? units.find((u) => same(u, aim) && u.fails < 3) : units[targetIndex];
    if (op === 'walk') {
      const path = routes(b, t).get(coord(aim));
      if (!path?.length) return 'Нет пути в пределах оставшегося движения';
      walk(path);
    } else {
      if (!t.line(a, aim)) return 'Путь к цели перекрыт';
      if (op === 'power') {
        const p = powers(a)[index],
          good = supportive(p);
        if (p.area === 'cone' ? !d : d > p.range / 5)
          return p.area === 'cone' ? 'Укажи направление' : 'Вне дальности';
        const cells = area(a, aim, op, t, p);
        const targets = units.filter(
          (u) =>
            u.fails < 3 &&
            (p.area === 'single'
              ? u === v && same(u, aim) && (u.side === a.side) === good
              : cells.some((q) => same(q, u)) && (!good || u.side === a.side)),
        );
        if (!targets.length) return good ? 'Нужен союзник' : 'Нет подходящих целей';
        if (p.bonus) b.bonus = false;
        else b.actions--;
        a.spent ??= powers(a).map(() => 0);
        a.spent[index]++;
        const n = dice(p.count, p.die);
        note(b, a.name + ' · ' + p.name + (p.count ? ' · ' + p.count + 'd' + p.die + ' = ' + n : ''));
        for (const u of targets) {
          if (good) {
            const gain = Math.min(n, u.max - u.hp);
            u.hp += gain;
            if (gain) u.fails = u.saves = 0;
            note(b, u.name + ' · +' + gain + ' ОЗ');
          } else {
            const r = roll(20),
              s = p.save === 'dex' && u.dodge ? Math.max(r, roll(20)) : r,
              total = s + u[p.save],
              ok = (p.save !== 'dex' || u.hp > 0) && total >= p.dc,
              loss = ok ? Math.floor(n / 2) : n;
            note(
              b,
              u.name +
                ' · d20 ' +
                s +
                ' → ' +
                total +
                ' / Сл ' +
                p.dc +
                (ok ? ' · спасение' : ' · провал') +
                ' · −' +
                loss +
                ' ОЗ',
            );
            damage(u, loss);
            if (ok || u.fails >= 3) continue;
          }
          if (p.effect !== 'blast' && p.effect !== 'heal') {
            u.states ??= {};
            u.states[p.effect] = Math.max(u.states[p.effect] ?? 0, p.duration);
            note(b, u.name + ' · ' + afflictions[p.effect] + ' · ' + u.states[p.effect] + ' х.');
          }
        }
        emit(
          (
            {
              root: 'ice',
              poison: 'calm',
              ward: 'guard',
              burn: 'flare',
              heal: 'heal',
              blast: 'flare',
            } as const
          )[p.effect],
          a,
          p.area === 'cone' ? targets[0] : aim,
        );
      } else if (op === 'attack' || op === 'shot' || op === 'bolt' || op === 'aid') {
        if (!v || !same(v, aim) || v.fails >= 3) return 'Выбери участника встречи';
        if (d > (op === 'bolt' ? 24 : op === 'shot' ? 64 : 1)) return 'Цель вне дальности';
        if (op === 'aid') {
          if (v.hp || v.side || v.saves === 3) return 'Нужен умирающий герой рядом';
          const n = roll(20);
          if (n >= 10) {
            v.saves = 3;
            v.fails = 0;
          }
          note(b, 'Первая помощь · ' + n + ' против 10');
        } else {
          if (v.side === a.side) return 'Для атаки выбери противника';
          attack(a, v, op === 'bolt', op === 'shot');
        }
        b.actions--;
      } else if (op === 'mist') {
        if (!d || d > 6 || !t.free(aim) || units.some((u) => u.hp && same(u, aim)))
          return 'Нужна свободная точка в 30 футах';
        emit('calm', a, aim);
        a.x = aim.x;
        a.z = aim.z;
        b.bonus = false;
        b.quick = true;
        a.slots[1]--;
      } else {
        const cone = op === 'hands';
        if (cone ? !d : d > 12) return cone ? 'Укажи направление' : 'Дальность 60 футов';
        const cells = area(a, aim, op, t),
          targets = units.filter((u) => u.fails < 3 && cells.some((q) => same(q, u)));
        if (!targets.length) return 'В области нет целей';
        const n = dice(3, cone ? 6 : 8);
        b.actions--;
        b.leveled = true;
        a.slots[cone ? 0 : 1]--;
        note(b, (cone ? 'Огненные ладони' : 'Дребезги') + ' · ' + n + ' · Сл 13');
        for (const u of targets) {
          const s = roll(20),
            total = (cone && u.dodge ? Math.max(s, roll(20)) : s) + (cone ? u.dex : u.con);
          const ok = (!cone || u.hp > 0) && total >= 13;
          const loss = ok ? Math.floor(n / 2) : n;
          damage(u, loss);
          note(b, u.name + ' · ' + (cone ? 'ЛОВ ' : 'ТЕЛ ') + total + ' · −' + loss);
        }
        emit(cone ? 'flare' : 'ice', a, cone ? targets[0] : aim);
      }
    }
  }
  outcome();
}
