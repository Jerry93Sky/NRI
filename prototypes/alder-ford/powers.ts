import type { Unit, Spec } from './tactics';
export const afflictions = { root: 'Корни', poison: 'Отравление', ward: 'Покров', burn: 'Горение' };
export const effects = { ...afflictions, heal: 'Лечение', blast: 'Урон' };
export const details = {
  root: 'нельзя идти',
  poison: 'помеха атаке',
  ward: '+2 КД',
  burn: '−1d4 ОЗ в начале хода',
  heal: 'возвращает ОЗ',
  blast: 'мгновенный урон',
};
export type State = keyof typeof afflictions;
export type Power = {
  name: string;
  effect: keyof typeof effects;
  area: 'single' | 'burst' | 'cone';
  save: 'dex' | 'con';
  bonus: boolean;
  count: number;
  die: number;
  dc: number;
  range: number;
  size: number;
  duration: number;
  uses: number;
};
// Model identifiers do not participate in rules or initiative grouping.
export const looks = {
  thorn: { form: 'wolf', name: 'Терновый вожак' },
  witch: { form: 'mira', name: 'Ведьма переправы' },
  bell: { form: 'yan', name: 'Звонарь' },
  ash: { form: 'wolf', name: 'Угольный гончий' },
  reed: { form: 'yan', name: 'Дозорный трясины' },
  dew: { form: 'mira', name: 'Хранительница росы' },
} as const;
export type CreatureLook = keyof typeof looks;
export const lookKeys = Object.keys(looks) as CreatureLook[];
// Legacy snapshots keep their original silhouettes, even if a name matches a current preset.
export function appearance<T extends { look?: CreatureLook | '' }>(s: T) {
  return s.look || undefined;
}
export type Profile = { notes: string; powers: Power[] };
export type Monster = Omit<Spec, 'x' | 'z'> & { profile: Profile };
export const limits = {
  count: ['Кости', 0, 8],
  die: ['Грани', 2, 20],
  dc: ['Сл', 1, 30],
  range: ['Дальность, фт', 5, 120],
  size: ['Область, фт', 5, 30],
  duration: ['Ходы', 1, 10],
  uses: ['За бой', 1, 20],
} as const;
const integer = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
export const supportive = (p: Power) => p.effect === 'ward' || p.effect === 'heal';
export function validPower(p: Power) {
  return (
    !!p &&
    typeof p.name === 'string' &&
    !!p.name.trim() &&
    p.name.length <= 28 &&
    typeof p.effect === 'string' &&
    Object.hasOwn(effects, p.effect) &&
    ['single', 'burst', 'cone'].includes(p.area) &&
    ['dex', 'con'].includes(p.save) &&
    typeof p.bonus === 'boolean' &&
    (Object.keys(limits) as (keyof typeof limits)[]).every((k) =>
      integer(p[k], limits[k][1], limits[k][2]),
    ) &&
    p.range % 5 === 0 &&
    p.size % 5 === 0 &&
    (p.count > 0 || Object.hasOwn(afflictions, p.effect))
  );
}
export const validProfile = (p: Profile) =>
  !!p &&
  typeof p.notes === 'string' &&
  p.notes.length <= 320 &&
  Array.isArray(p.powers) &&
  p.powers.length <= 6 &&
  p.powers.every(validPower);
export function describe(p: Power) {
  const shape =
    p.area === 'cone'
      ? 'конус ' + p.size
      : 'до ' + p.range + (p.area === 'burst' ? ' фт, радиус ' + p.size : '');
  return [
    p.bonus ? 'Бонус' : 'Действие',
    shape + ' фт',
    p.count ? (supportive(p) ? '+' : '−') + p.count + 'd' + p.die : '',
    supportive(p) ? 'союзники' : (p.save === 'dex' ? 'ЛОВ ' : 'ТЕЛ ') + p.dc,
    effects[p.effect] +
      ' · ' +
      details[p.effect] +
      (Object.hasOwn(afflictions, p.effect) ? ' (' + p.duration + ' х.)' : ''),
  ]
    .filter(Boolean)
    .join(' · ');
}
export function power(name: string, effect: Power['effect'], opts: Partial<Power> = {}): Power {
  return {
    name,
    effect,
    area: 'single',
    save: 'con',
    bonus: false,
    count: 1,
    die: 6,
    dc: 13,
    range: 30,
    size: 10,
    duration: 2,
    uses: 2,
    ...opts,
  };
}
const frost = power('Ледяные путы', 'root', { save: 'dex', duration: 1 }),
  fire = power('Пепельный веер', 'burn', { area: 'cone', size: 15, save: 'dex', uses: 1 }),
  heal = power('Живая роса', 'heal', { area: 'burst', uses: 1, count: 2 }),
  ward = power('Лунный покров', 'ward', { count: 0, bonus: true }),
  venom = power('Ядовитая мгла', 'poison', { area: 'burst', die: 4 });
const spells = [frost, fire, heal, ward];
export const powers = (u: Unit) => u.profile?.powers ?? (u.form === 'mira' ? spells : []);
export const remaining = (u: Unit, i: number) => powers(u)[i].uses - (u.spent?.[i] ?? 0);
export const has = (u: Unit, s: State) => !!u.states?.[s];
export const armor = (u: Unit) => u.ac + (u.shield ? 5 : 0) + (has(u, 'ward') ? 2 : 0);
export const validExtra = (u: Unit) =>
  (u.states === undefined ||
    (!!u.states &&
      typeof u.states === 'object' &&
      !Array.isArray(u.states) &&
      Object.entries(u.states).every(([k, n]) => Object.hasOwn(afflictions, k) && integer(n, 1, 10)))) &&
  (u.spent === undefined ||
    (Array.isArray(u.spent) &&
      u.spent.length <= powers(u).length &&
      u.spent.every((n, i) => integer(n, 0, powers(u)[i].uses))));
export function collection(base: (form: Spec['form']) => Spec) {
  function make(look: CreatureLook, max: number, notes: string, ...powers: Power[]): Monster {
    const { form, name } = looks[look];
    const { x, z, ...stats } = base(form);
    return { ...stats, look, name, max, profile: { notes, powers } };
  }
  return [
    make(
      'thorn',
      26,
      'Удерживает добычу у кромки леса. Прикрывает стаю.',
      power('Колючая лоза', 'root', { range: 20, save: 'dex' }),
      ward,
    ),
    make('witch', 22, 'Охраняет мост. Начинает бой с ядовитой мглы.', venom, frost),
    make(
      'bell',
      34,
      'Хранитель башни. Поддерживает союзников.',
      power('Гул колокола', 'blast', { area: 'burst', count: 2, die: 8 }),
      heal,
    ),
    make('ash', 18, 'Оставляет за собой след из искр.', fire),
    make(
      'reed',
      27,
      'Сдерживает отряд на узкой тропе.',
      power('Болотная хватка', 'poison', { range: 10, bonus: true }),
      ward,
    ),
    make('dew', 24, 'Лечит раненых и укрывает их покровом.', heal, ward, frost),
  ];
}
