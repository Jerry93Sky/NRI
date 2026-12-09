export const PORTRAIT = '../rebuild-r1/art/mira.webp';
export const ABILITIES = [
  ['str', 'Сила', 'СИЛ'], ['dex', 'Ловкость', 'ЛОВ'], ['con', 'Телосложение', 'ТЕЛ'],
  ['int', 'Интеллект', 'ИНТ'], ['wis', 'Мудрость', 'МДР'], ['cha', 'Харизма', 'ХАР'],
];
export const SKILLS = [
  ['Акробатика', 'dex'], ['Анализ', 'int'], ['Атлетика', 'str'], ['Внимательность', 'wis'], ['Выживание', 'wis'],
  ['Выступление', 'cha'], ['Запугивание', 'cha'], ['История', 'int'], ['Ловкость рук', 'dex'], ['Магия', 'int'],
  ['Медицина', 'wis'], ['Обман', 'cha'], ['Природа', 'int'], ['Проницательность', 'wis'], ['Религия', 'int'],
  ['Скрытность', 'dex'], ['Убеждение', 'cha'], ['Уход за животными', 'wis'],
];
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
export const SPELLS = [
  { id: 'bolt', name: 'Огненный снаряд', level: 0, range: '120 фт.', target: 'Существо или предмет', action: 'Действие', school: 'Воплощение', text: 'Дальнобойная атака заклинанием. При попадании наносит огненный урон.' },
  { id: 'light', name: 'Свет', level: 0, range: 'Касание', target: 'Предмет', action: 'Действие', school: 'Воплощение', text: 'Выбранный предмет становится источником света на ограниченное время.' },
  { id: 'mage-hand', name: 'Волшебная рука', level: 0, range: '30 фт.', target: 'Точка', action: 'Действие', school: 'Вызов', text: 'Спектральная рука перемещает лёгкие предметы.' },
  { id: 'prestidigitation', name: 'Фокусы', level: 0, range: '10 фт.', target: 'Предмет или точка', action: 'Действие', school: 'Преобразование', text: 'Небольшой магический эффект по выбору.' },
  { id: 'minor', name: 'Малая иллюзия', level: 0, range: '30 фт.', target: 'Точка', action: 'Действие', school: 'Иллюзия', text: 'Создаёт небольшой образ или звук.' },
  { id: 'mending', name: 'Починка', level: 0, range: 'Касание', target: 'Предмет', action: '1 минута', school: 'Преобразование', text: 'Чинит один небольшой разрыв в предмете.' },
  { id: 'magic-missile', name: 'Волшебная стрела', level: 1, range: '120 фт.', target: 'Одно или несколько существ', action: 'Действие', school: 'Воплощение', text: 'Три самонаводящихся снаряда, цели распределяет игрок.' },
  { id: 'shield', name: 'Щит', level: 1, range: 'На себя', target: 'Заклинатель', action: 'Реакция', school: 'Ограждение', text: 'Кратковременно повышает класс брони и защищает от Волшебной стрелы.' },
  { id: 'mage-armor', name: 'Доспехи мага', level: 1, range: 'Касание', target: 'Согласное существо без доспехов', action: 'Действие', school: 'Ограждение', text: 'Основной КД цели становится 13 + модификатор Ловкости.' },
  { id: 'detect', name: 'Обнаружение магии', level: 1, range: 'На себя', target: 'Магия в пределах 30 фт.', action: 'Действие / ритуал', focus: true, school: 'Прорицание', text: 'Ощущает присутствие магии рядом с героем.' },
  { id: 'feather', name: 'Падение пёрышком', level: 1, range: '60 фт.', target: 'До пяти падающих существ', action: 'Реакция', school: 'Преобразование', text: 'Замедляет падение выбранных существ.' },
  { id: 'fog', name: 'Туманное облако', level: 1, range: '120 фт.', target: 'Точка', action: 'Действие', focus: true, school: 'Вызов', text: 'Создаёт область плотного тумана.' },
  { id: 'sleep', name: 'Сон', level: 1, range: 'Зависит от редакции', target: 'Существа в области', action: 'Действие', school: 'Очарование', text: 'Попытка усыпить существ в области. Условия и концентрация различаются между редакциями.' },
  { id: 'scorch', name: 'Палящий луч', level: 2, range: '120 фт.', target: 'Одно или несколько существ', action: 'Действие', school: 'Воплощение', text: 'Три луча с отдельными дальнобойными атаками заклинанием.' },
  { id: 'misty', name: 'Туманный шаг', level: 2, range: 'На себя', target: 'Свободное видимое место в 30 фт.', action: 'Бонусное действие', school: 'Вызов', text: 'Короткая телепортация в видимую точку.' },
];
export const CLASSES = {
  wizard: {
    name: 'Волшебник', key: 'int', die: 6, saves: ['int', 'wis'],
    intro: 'Книга заклинаний и подготовка магии. Ключевая характеристика — Интеллект.',
    skills: ['Анализ', 'История', 'Магия', 'Медицина', 'Проницательность', 'Религия'],
    equipment: ['Кинжал', 'Книга заклинаний', 'Компонентная сумка', 'Рюкзак'],
  },
  fighter: {
    name: 'Воин', key: 'str', die: 10, saves: ['str', 'con'],
    intro: 'Владение оружием, доспехами и щитами. Выберите стиль боя.',
    skills: ['Акробатика', 'Атлетика', 'Внимательность', 'Выживание', 'Запугивание', 'История', 'Проницательность', 'Уход за животными'],
    equipment: ['Длинный меч', 'Щит', 'Кольчуга', 'Рюкзак'],
  },
};
export const ORIGINS = {
  '2014': {
    elf: { name: 'Высший эльф', description: '+2 Ловкость, +1 Интеллект, 30 фт. Тёмное зрение и владение Внимательностью.', speed: 30, bonus: { dex: 2, int: 1 }, skills: ['Внимательность'] },
    dwarf: { name: 'Холмовой дварф', description: '+2 Телосложение, +1 Мудрость, 25 фт. +1 максимум хитов за уровень.', speed: 25, bonus: { con: 2, wis: 1 }, extraHit: 1, skills: [] },
  },
  '2024': {
    elf: { name: 'Высший эльф', description: '30 фт. Тёмное зрение и эльфийское наследие. Повышения характеристик даёт предыстория.', speed: 30, skills: ['Внимательность'] },
    dwarf: { name: 'Дварф', description: '30 фт. Тёмное зрение и +1 максимум хитов за уровень.', speed: 30, extraHit: 1, skills: [] },
  },
};
export const BACKGROUNDS = {
  '2014': {
    acolyte: { name: 'Послушник', description: 'Владение Проницательностью и Религией. Два языка в демонстрационном пакете.', skills: ['Проницательность', 'Религия'] },
  },
  '2024': {
    sage: { name: 'Мудрец', description: 'Магия, История и «Посвящённый в магию» (Волшебник).', abilities: ['int', 'con', 'wis'], skills: ['Магия', 'История'], feat: 'Посвящённый в магию' },
    soldier: { name: 'Солдат', description: 'Атлетика, Запугивание и «Свирепый атакующий».', abilities: ['str', 'dex', 'con'], skills: ['Атлетика', 'Запугивание'], feat: 'Свирепый атакующий' },
  },
};
export const ITEMS = {
  'Длинный меч': { icon: '⚔', type: 'Оружие', stat: '1к8 рубящего · 1к10 двумя руками', text: 'Основное оружие бойца. Бонус атаки зависит от Силы и владения.' },
  'Щит': { icon: '⬟', type: 'Щит', stat: '+2 КД, пока используется', text: 'В образце щит уже учтён в КД воина.' },
  'Кольчуга': { icon: '◈', type: 'Тяжёлые доспехи', stat: 'КД 16 · помеха к Скрытности', text: 'Показывает связь брони с итоговым классом брони.' },
  'Кинжал': { icon: '⚔', type: 'Оружие', stat: '1к4 колющего · фехтовальное, метательное', text: 'Ближняя или метательная атака. В образце применяется Ловкость.' },
  'Книга заклинаний': { icon: '▤', type: 'Книга', stat: 'Список записанных заклинаний', text: 'Отдельно отображаются записи в книге, подготовленные заклинания и доступные ячейки.' },
  'Компонентная сумка': { icon: '◒', type: 'Снаряжение', stat: 'Материальные компоненты', text: 'Некоторые компоненты должны быть в инвентаре отдельно.' },
  'Медный компас': { icon: '✥', type: 'Аксессуар', stat: 'Памятная вещь · без бонуса', text: 'Компас с насечками по краю. Мира хранит в нём старый пропуск в таможню.' },
  'Рюкзак': { icon: '▣', type: 'Контейнер', stat: 'Внутри · верёвка, паёк и мел', text: 'Показывает отдельное содержимое контейнера. Перемещение внутри инвентаря остаётся предметом следующей реализации.' },
  'Зелье лечения': { icon: '✚', type: 'Расходуемое', stat: 'Под рукой · 1 шт.', text: 'Показывает количество. Прототип не применяет эффект и не списывает предмет.' },
};
export const MOD = score => Math.floor((score - 10) / 2);
export const SIGN = amount => amount >= 0 ? `+${amount}` : `−${-amount}`;
export const prof = level => 2 + Math.floor((level - 1) / 4);
export const pointCost = score => [0, 1, 2, 3, 4, 5, 7, 9][score - 8];

export function newDraft() {
  return {
    edition: '', name: '', classId: '', origin: '', background: '', scores: {}, method: 'array',
    bonuses: {}, skills: [], trait: '', spellbook: [], prepared: [], cantrips: [], equipment: '',
    biography: '', notes: '', portrait: null, token: null, equipmentCoins: 0,
  };
}

export const DEMO = {
  name: 'Мира Ясень', edition: '2024', classId: 'wizard', origin: 'elf', background: 'sage',
  level: 3, subclass: 'Воплотитель', experience: 900, portrait: PORTRAIT, token: null,
  scores: { str: 8, dex: 14, con: 14, int: 17, wis: 12, cha: 10 }, skills: ['Анализ', 'Внимательность', 'История', 'Магия', 'Проницательность'],
  expert: 'Анализ', hp: 16, maxHp: 20, temp: 3, hitDice: 2, inspiration: true, conditions: [],
  equipment: ['Кинжал', 'Книга заклинаний', 'Компонентная сумка', 'Медный компас', 'Рюкзак', 'Зелье лечения'],
  money: '18 зм · 5 см', trait: 'Посвящённый в магию',
  cantrips: ['bolt', 'mage-hand', 'minor', 'prestidigitation', 'mending', 'light'],
  spellbook: ['magic-missile', 'shield', 'mage-armor', 'detect', 'feather', 'fog', 'sleep', 'scorch', 'misty'],
  prepared: ['magic-missile', 'shield', 'mage-armor', 'feather', 'scorch', 'misty'],
  heritageSpells: ['detect'], giftSpell: 'fog',
  slots: [[1, 2, 4], [2, 2, 2]],
  biography: 'В детстве Мира переписывала морские карты в архиве Грейхейвена. Теперь она ищет пропавший маячный журнал и читает знаки, которые другие принимают за следы соли.',
  notes: 'Сверить координаты с журналом дозора. Спросить у смотрителя о свете над северным молом.',
  history: [{ name: 'Щит', detail: 'Раунд 2 · реакция · ячейка I' }, { name: 'Волшебная стрела', detail: 'Раунд 1 · действие · ячейка I' }],
};

export function effectiveScores(draft) {
  const origin = ORIGINS[draft.edition]?.[draft.origin];
  return Object.fromEntries(ABILITIES.map(([id]) => [
    id, (draft.scores[id] || 0) + (origin?.bonus?.[id] || 0) + (draft.bonuses[id] || 0),
  ]));
}

export function makeHero(draft) {
  const { edition, origin, background, classId } = draft;
  const kind = CLASSES[classId];
  const scores = effectiveScores(draft);
  const ancestry = ORIGINS[edition][origin];
  const past = BACKGROUNDS[edition][background];
  const health = Math.max(1, kind.die + MOD(scores.con) + (ancestry.extraHit || 0));
  const wizard = classId === 'wizard';
  return {
    name: draft.name.trim(), edition, classId, origin, background, level: 1, subclass: 'Ещё не выбран',
    experience: 0, portrait: draft.portrait, token: draft.token, scores,
    skills: [...new Set([...draft.skills, ...ancestry.skills, ...past.skills])],
    hp: health, maxHp: health, temp: 0, hitDice: 1, inspiration: false, conditions: [],
    equipment: draft.equipment === 'kit' ? [...kind.equipment] : [], money: draft.equipmentCoins + ' зм',
    trait: [past.feat, draft.trait].filter(Boolean).join(' · '),
    languages: draft.languages, mastery: draft.mastery,
    cantrips: [...new Set([...draft.cantrips, ...draft.giftCantrips, ...(draft.elfCantrip ? [draft.elfCantrip] : []),
      ...(origin === 'elf' && edition === '2024' ? ['prestidigitation'] : [])])],
    spellbook: draft.spellbook, prepared: draft.prepared, heritageSpells: [], giftSpell: draft.giftSpell,
    slots: wizard ? [[1, 2, 2]] : [],
    biography: draft.biography, notes: draft.notes, history: [],
  };
}
