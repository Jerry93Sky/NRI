import { faceNames } from '../alder-ford/player-faces';
import { styles } from '../alder-ford/player-class';
import { tones, hairs } from '../alder-ford/player-appearance';
import { preview } from '../alder-ford/player-preview';
const el = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const stages = ['Облик', 'Класс', 'Предыстория', 'Характеристики', 'История'];
const icons = [
  'M12 2C4 3 2 7 4 14L3 20l5-3m4-15c8 1 10 5 8 12l1 6-5-3M6 10l5-4 7 4c0 5-2 9-6 11-4-2-6-6-6-11M9 12h1m4 0h1',
  'M12 2l8 3v7q0 5-8 10-8-5-8-10V5zM12 6l3 5-3 6-3-6z',
  'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14M5 9l4 1m6 0 4-1M5 13l4 1m6 0 4-1',
  'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 1 9-1-4 9-5 6-5-6zM7 16h10l-5-8zM12 2v6',
  'M3 21l13-14M6 18Q4 7 21 3q0 8-5 11h-4l1 2-7 2Z',
  'M17 17l5 5M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0M8 11h6M11 8v6',
  'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M11 7h1M7 13h.5m.5 3h.5m8-3h.5',
];
const icon = (i: number) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[i] + '"/></svg>';
const races = ['Эльф', 'Человек', 'Тифлинг', 'Дварф', 'Дроу', 'Полуорк'],
  kinds = ['Высший эльф', 'Человек', 'Тифлинг', 'Дварф', 'Дроу', 'Полуорк'],
  sex = ['Женский', 'Мужской'];
const jobs = [
  'Волшебник',
  'Воин',
  'Следопыт',
  'Плут',
  'Бард',
  'Жрец',
  'Паладин',
  'Друид',
  'Варвар',
  'Чародей',
  'Монах',
  'Колдун',
];
const skills = [
  'Интеллект',
  'Сила или ловкость',
  'Ловкость и мудрость',
  'Ловкость',
  'Харизма',
  'Мудрость',
  'Сила и харизма',
  'Мудрость',
  'Сила',
  'Харизма',
  'Ловкость и мудрость',
  'Харизма',
];
const flavor = [
  'Изучайте магию по книгам и готовьте заклинания к предстоящим испытаниям.',
  'Выбирайте боевой стиль и защищайте спутников в первых рядах.',
  'Выслеживайте добычу и читайте следы там, где остальные видят только лес.',
  'Ищите уязвимые места противника и действуйте из тени.',
  'Вдохновляйте союзников и вплетайте магию в музыку и слова.',
  'Обращайтесь к божественной силе ради исцеления и защиты.',
  'Сочетайте мастерство в бою с силой священной клятвы.',
  'Взывайте к силам природы и храните равновесие диких земель.',
  'Положитесь на ярость и выносливость в самой гуще схватки.',
  'Пробуждайте врождённую магию и придавайте ей нужную форму.',
  'Полагайтесь на скорость, дисциплину и точность движений.',
  'Черпайте магию из договора с могущественным покровителем.',
];
const origins = ['Мудрец', 'Солдат', 'Послушник', 'Преступник'];
const prof = [
  'Магия и история',
  'Атлетика и запугивание',
  'Проницательность и религия',
  'Ловкость рук и скрытность',
];
const feat = [
  'Посвящённый в магию • Волшебник',
  'Дикий атакующий',
  'Посвящённый в магию • Жрец',
  'Бдительный',
];
const allowed = [
  [3, 2, 4],
  [0, 2, 1],
  [4, 5, 3],
  [1, 2, 3],
];
const abilities = ['Сила', 'Ловкость', 'Телосложение', 'Интеллект', 'Мудрость', 'Харизма'];
const short = ['СИЛ', 'ЛОВ', 'ТЕЛ', 'ИНТ', 'МДР', 'ХАР'];
const outfits = [
  'Дорожный плащ',
  'Мантия',
  'Рыцарские латы',
  'Разведчик',
  'Архимаг',
  'Чешуйчатый доспех',
  'Льняная рубашка',
];
const fabrics = ['Морская волна', 'Сапфир', 'Аметист', 'Бордо', 'Медь', 'Мох', 'Графит'];
const hairNames = ['Исходный', 'Лён', 'Каштан', 'Рыжий', 'Вороной', 'Серебро', 'Слива'];
const priorities = [
  '321405',
  '021435',
  '142035',
  '125340',
  '512340',
  '420135',
  '052143',
  '421305',
  '021435',
  '521403',
  '142035',
  '521403',
];
const features = {
  cheeks: 'Скулы',
  jaw: 'Ширина челюсти',
  chin: 'Высота подбородка',
  nose: 'Профиль носа',
  lips: 'Ширина губ',
  brows: 'Изгиб надбровий',
};
const neutral = { cheeks: 5, jaw: 5, chin: 5, nose: 5, lips: 5, brows: 5 };
const defaults = () => ({
  ...neutral,
  stature: 5,
  build: 5,
  trim: 0,
  style: 1,
  custom: 0,
  cut: 0,
  eyes: 0,
  skin: 1,
  face: 0,
  circlet: 1,
  race: 0,
  gender: 0,
  job: 0,
  origin: 0,
  plus: 3,
  one: 2,
  three: 0,
  cloth: 1,
  hair: 0,
  outfit: 4,
  name: 'Элира',
  bio: '',
  scores: [8, 14, 13, 15, 12, 10],
});
const linked = new URLSearchParams(location.search).has('campaign');
const key = 'everdoor.player-design.1';
let saving = false,
  editing = false;
let commit: (() => Promise<void>) | undefined;
let s = defaults(),
  step = 0,
  zoom = false,
  details = 0;
try {
  const data = !linked && localStorage.getItem(key);
  if (data) s = { ...s, style: 0, ...JSON.parse(data) };
} catch {}
const signed = (n: number) => (n >= 0 ? '+' + n : String(n));
const bonus = (i: number) =>
  s.three ? Number(allowed[s.origin].includes(i)) : i === s.plus ? 2 : i === s.one ? 1 : 0;
const scores = () => s.scores.map((n, i) => n + bonus(i));
const mod = (n: number) => Math.floor((n - 10) / 2);
const traits = [
  'Тёмное зрение 60 фт., транс, фокусы',
  'Крепкий (+2 ОЗ), дополнительный навык',
  'Тёмное зрение 60 фт., сопротивление огню',
  'Коренастое сложение и крепкие черты лица',
  'Холодные оттенки кожи и вытянутые уши',
  'Выраженная челюсть, клыки и широкие плечи',
];
const hp = () => [6, 10, 10, 8, 8, 8, 10, 8, 12, 6, 8, 8][s.job] + mod(scores()[2]) + (s.race === 1 ? 2 : 0);
const paths = import.meta.glob<string>('./*.jpg', { eager: true, query: '?url', import: 'default' });
const model = preview(el<HTMLCanvasElement>('canvas'));
function draw() {
  model.show(s, tones[s.cloth], hairs[s.hair], zoom);
}
function row(title: string, value = '') {
  return '<div class="row"><div class="label">' + title + '</div><span>' + value + '</span></div>';
}
function button(k: string, n: number, current: number, label: string, content = label) {
  return (
    '<button data-key="' +
    k +
    '" data-i="' +
    n +
    '" aria-label="' +
    label +
    '" title="' +
    label +
    '" aria-pressed="' +
    (current === n) +
    '">' +
    content +
    '</button>'
  );
}
function options(k: string, current: number, list: string[], style = '', visual?: (n: number) => string) {
  return (
    '<div class="grid ' +
    style +
    '">' +
    list.map((v, i) => button(k, i, current, v, (visual ? visual(i) : '') + v)).join('') +
    '</div>'
  );
}
function thumb(type: string, i: number) {
  const url = paths['./' + type + '-' + s.gender + '-' + i + '.jpg'];
  if (!url) return '';
  return '<div class="thumb" style="background-image:url(' + url + ')"></div>';
}
function swatch(k: string, current: number, names: string[], colors: string[]) {
  return (
    '<div class="swatches">' +
    names
      .map((n, i) =>
        button(k, i, current, n, '').replace('<button', '<button style="--tone:' + colors[i] + '"'),
      )
      .join('') +
    '</div>'
  );
}
function select(k: string, current: number, ids: number[], labels: string[], title: string) {
  return (
    '<select aria-label="' +
    title +
    '" data-id="' +
    k +
    '">' +
    ids
      .map(
        (n, i) =>
          '<option value="' + n + '" ' + (n === current ? 'selected' : '') + '>' + labels[i] + '</option>',
      )
      .join('') +
    '</select>'
  );
}
type Axis = keyof typeof neutral | 'stature' | 'build';
function slider(axis: Axis, label: string) {
  return (
    '<label class="axis"><span>' +
    label +
    '</span><output>' +
    signed(s[axis] - 5) +
    '</output>' +
    '<input type="range" min="0" max="10" step="1" data-axis="' +
    axis +
    '" aria-label="' +
    label +
    '" value="' +
    s[axis] +
    '"></label>'
  );
}
const slots = { cut: 1, outfit: 2, cloth: 4, trim: 8 };
function dress(style: number, reset = false) {
  if (reset) s.custom = 0;
  s.style = style;
  const set = styles[style - 1];
  if (!set) return;
  for (const key of Object.keys(slots) as (keyof typeof slots)[]) {
    if (!(s.custom & slots[key])) s[key] = set[key];
  }
}
function classWardrobe() {
  const item = styles[s.style - 1];
  return (
    '<div class="wardrobe">' +
    row('Образ', item?.name ?? 'Свободный') +
    (editing
      ? select(
          'style',
          s.style,
          ['Свободный', ...jobs].map((_, i) => i),
          ['Свободный', ...jobs],
          'Образ класса',
        )
      : '') +
    (s.custom || !s.style
      ? '<button id="classLook">' +
        (s.style ? 'Вернуть комплект класса' : 'Надеть комплект класса') +
        '</button>'
      : '') +
    '</div>'
  );
}
function panel() {
  switch (step) {
    case 0:
      if (details === 3)
        return (
          classWardrobe() +
          row('Одежда', outfits[s.outfit]) +
          options('outfit', s.outfit, outfits, 'outfits', (i) => thumb('coat', i)) +
          row('Цвет ткани', fabrics[s.cloth]) +
          swatch('cloth', s.cloth, fabrics, tones) +
          row('Отделка') +
          swatch(
            'trim',
            s.trim,
            ['Золото', 'Серебро', 'Медь', 'Нефрит', 'Сирень'],
            ['#deb464', '#a5ccdb', '#ba6d47', '#76bd94', '#ae8ad7'],
          ) +
          row('Украшение') +
          options('circlet', s.circlet, ['Без украшения', 'Диадема'])
        );
      if (details === 2)
        return (
          row('Основа лица') +
          options('face', s.face, faceNames(s.race), 'races faces', (i) => thumb('face-' + s.race, i)) +
          Object.entries(features)
            .map(([k, label]) => slider(k as Axis, label))
            .join('') +
          '<button id="resetShape">Сбросить черты</button>'
        );
      if (details === 1)
        return (
          row('Черты лица') +
          options('face', s.face, faceNames(s.race), 'races faces', (i) => thumb('face-' + s.race, i)) +
          row('Причёска') +
          options(
            'cut',
            s.cut,
            ['Волны', 'Короткая', 'Капюшон', 'Бритая', 'Пучок', 'Косы', 'Кудри'],
            'cuts',
          ) +
          row('Цвет волос', hairNames[s.hair]) +
          swatch('hair', s.hair, hairNames, hairs) +
          row('Оттенок кожи') +
          swatch(
            'skin',
            s.skin,
            ['Светлый', 'Базовый', 'Тёплый', 'Смуглый', 'Тёмный'],
            ['#ffdfc8', '#e7b092', '#ce8a64', '#95553c', '#5a3327'],
          ) +
          row('Цвет глаз') +
          swatch(
            'eyes',
            s.eyes,
            ['Зелёный', 'Лазурный', 'Карий', 'Янтарный', 'Фиалковый'],
            ['#477961', '#4891ac', '#875b35', '#bc8938', '#865ba7'],
          ) +
          row('Украшение') +
          options('circlet', s.circlet, ['Без украшения', 'Диадема'])
        );
      return (
        row('Раса', kinds[s.race]) +
        options('race', s.race, races, 'races', (r) => thumb('race', r)) +
        row('Пол') +
        options('gender', s.gender, sex) +
        slider('stature', 'Рост') +
        slider('build', 'Телосложение') +
        '<button id="linenLook" class="base-figure">Примерить льняной комплект</button>' +
        '<div class="grid paths">' +
        button('detail', 2, -1, 'Изменить черты') +
        button('detail', 3, -1, 'Выбрать одежду') +
        '</div>'
      );
    case 1:
      return (
        options('job', s.job, jobs) +
        classWardrobe() +
        '<div class="note"><h3>' +
        jobs[s.job] +
        '</h3><p>' +
        flavor[s.job] +
        '</p>' +
        row('Основа', skills[s.job]) +
        row('Здоровье', hp() + ' ОЗ') +
        '<p>' +
        kinds[s.race] +
        ' · ' +
        traits[s.race] +
        '</p></div>'
      );
    case 2: {
      const pool = allowed[s.origin],
        a = pool.map((i) => abilities[i]);
      return (
        options('origin', s.origin, origins) +
        '<div class="note"><h3>' +
        origins[s.origin] +
        '</h3><p>' +
        prof[s.origin] +
        '</p>' +
        row('Начальная черта') +
        '<p>' +
        feat[s.origin] +
        '</p></div>' +
        row('Бонусы предыстории') +
        options('three', s.three, ['+2 и +1', '+1, +1 и +1']) +
        (s.three
          ? '<p>' + a.join(' • ') + '</p>'
          : row('Прибавка +2') +
            select('plus', s.plus, pool, a, 'Бонус +2') +
            row('Прибавка +1') +
            select('one', s.one, pool, a, 'Бонус +1'))
      );
    }
    case 3:
      return (
        '<h3>Стандартный набор</h3><button id="suggest">Распределить для класса «' +
        jobs[s.job] +
        '»</button><p>Выберите значение. Характеристики обменяются числами. Справа показан итог с бонусом предыстории.</p>' +
        abilities
          .map(
            (a, i) =>
              '<div class="ability"><span>' +
              a +
              ' <i>' +
              (bonus(i) ? signed(bonus(i)) : '') +
              '</i></span>' +
              select(
                'score' + i,
                s.scores[i],
                [15, 14, 13, 12, 10, 8],
                ['15', '14', '13', '12', '10', '8'],
                a,
              ) +
              '<b>' +
              scores()[i] +
              '</b></div>',
          )
          .join('') +
        '<div class="note">' +
        row('Здоровье', hp() + ' ОЗ') +
        row('Инициатива', signed(mod(scores()[1]) + (s.origin === 3 ? 2 : 0))) +
        '</div>'
      );
    default:
      return (
        '<label>' +
        row('Имя персонажа') +
        '<input id="heroName" maxlength="28" autocomplete="off"></label><label>' +
        row('Краткая история') +
        '<textarea id="bio" maxlength="1500" placeholder="Что заставило героя отправиться в путь?"></textarea></label><div class="note"><h3>' +
        kinds[s.race] +
        ' • ' +
        jobs[s.job] +
        '</h3><p>' +
        origins[s.origin] +
        ' • ' +
        prof[s.origin] +
        '</p>' +
        row('Здоровье', hp() + ' ОЗ') +
        (linked
          ? '<p>Создадим свободный лист и фигуру. Класс и характеристики сохранятся в заметках. Для игры по правилам D&D используйте одобренный лист.</p></div>'
          : '<p>Черновик хранится только в этом браузере. Здесь можно подготовить портрет для листа игрока.</p></div>')
      );
  }
}
function persist() {
  el('#name').textContent = s.name.trim() || 'Без имени';
  if (linked) {
    if (!saving)
      el('#status').textContent = editing
        ? 'Изменится только облик. Лист и положение сохранятся.'
        : 'Свободный лист · характеристики и класс запишутся как заметки';
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(s));
    el('#status').textContent = 'Черновик сохранён в браузере';
  } catch {
    el('#status').textContent = 'Локальное сохранение недоступно';
  }
}
function render() {
  const info = [
    kinds[s.race] + ' · ' + sex[s.gender].toLowerCase() + ' пол',
    jobs[s.job],
    origins[s.origin],
    'Стандартный набор',
    'Имя и биография',
  ];
  el('nav').innerHTML = stages
    .map((v, i) =>
      button(
        'step',
        i,
        step,
        v,
        icon(i) +
          '<div><strong>' +
          v +
          '</strong><span>' +
          info[i] +
          '</span></div><i>' +
          (i === step ? '◆' : '◇') +
          '</i>',
      ),
    )
    .join('');
  el('#summary').innerHTML =
    '<small>Характеристики</small><div class="stats">' +
    scores()
      .map((n, i) => '<span>' + short[i] + '<b>' + n + '</b><em>' + signed(mod(n)) + '</em></span>')
      .join('') +
    '</div>';
  el('#panel').innerHTML =
    '<small>Шаг 0' + (step + 1) + ' / 05</small><h2>' + stages[step] + '</h2>' + panel();
  if (step === 0)
    el('h2').innerHTML = ['Герой', 'Лицо', 'Черты', 'Наряд']
      .map((name, i) => button('detail', i, details, name))
      .join('');
  if (step === 4) {
    el<HTMLInputElement>('#heroName').value = s.name;
    el<HTMLTextAreaElement>('#bio').value = s.bio;
    if (linked) el<HTMLTextAreaElement>('#bio').maxLength = 400;
  }
  el('#back').textContent = step ? '←  Назад' : 'Сбросить облик';
  el('#next').textContent = step === 4 ? 'Готово  ✓' : 'Далее  ·  ' + stages[step + 1] + '   →';
  el('#random').innerHTML = icon(6) + 'Случайный облик';
  el('#zoom').innerHTML = icon(5) + (zoom ? 'В полный рост' : 'Портрет');
  el('#figure').classList.toggle('portrait', zoom);
  if (commit && (editing || step === 4))
    el('#next').textContent = editing ? 'Сохранить облик' : 'Создать на карте';
  persist();
  void draw();
}
function go(n: number) {
  if (step !== n) {
    zoom = false;
    details = 0;
  }
  step = n;
  render();
  el('article').scrollTop = 0;
}
document.addEventListener('click', (e) => {
  const btn = (e.target as Element).closest('button');
  if (!btn) return;
  const k = btn.dataset.key,
    n = Number(btn.dataset.i);
  if (k === 'step') return go(n);
  if (k === 'detail') {
    details = n;
    zoom = n === 1 || n === 2;
    go(0);
    return;
  }
  if (
    k === 'trim' ||
    k === 'cut' ||
    k === 'eyes' ||
    k === 'skin' ||
    k === 'face' ||
    k === 'circlet' ||
    k === 'race' ||
    k === 'gender' ||
    k === 'job' ||
    k === 'origin' ||
    k === 'three' ||
    k === 'outfit' ||
    k === 'cloth' ||
    k === 'hair'
  ) {
    if (k === 'origin' && s.origin !== n) [s.plus, s.one] = allowed[n];
    if (k === 'job') dress(n + 1);
    if (k === 'cut' || k === 'outfit' || k === 'cloth' || k === 'trim') s.custom |= slots[k];
    s[k] = n;
    render();
    el('[data-key="' + k + '"][data-i="' + n + '"]').focus({ preventScroll: true });
    return;
  }
  switch (btn.id) {
    case 'linenLook':
      Object.assign(s, {
        outfit: 6,
        cut: s.gender ? 1 : 4,
        circlet: 0,
        cloth: 0,
        style: 0,
        custom: s.custom | slots.outfit | slots.cloth | slots.cut,
      });
      break;
    case 'classLook':
      dress(s.style || s.job + 1, true);
      break;
    case 'resetShape':
      Object.assign(s, neutral, { face: 0 });
      break;
    case 'back':
      if (step) return go(step - 1);
      Object.assign(s, {
        ...neutral,
        stature: 5,
        build: 5,
        trim: 0,
        gender: 0,
        race: 0,
        hair: 0,
        cloth: 0,
        outfit: 0,
        cut: 0,
        face: 0,
        eyes: 0,
        skin: 1,
        circlet: 1,
      });
      dress(s.job + 1, true);
      break;
    case 'next':
      if (linked && (editing || step === 4)) {
        if (!saving) void commit?.();
        return;
      }
      if (step < 4) return go(step + 1);
      if (!s.name.trim()) {
        el('#heroName').focus();
        el('#status').textContent = 'Введите имя героя';
        return;
      }
      el<HTMLDialogElement>('dialog').showModal();
      return;
    case 'suggest':
      Array.from(priorities[s.job]).forEach((a, i) => (s.scores[Number(a)] = [15, 14, 13, 12, 10, 8][i]));
      break;
    case 'skeleton': {
      const active = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(active));
      model.joints(active);
      return;
    }
    case 'pose': {
      const active = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(active));
      if (active) {
        el('#stride').setAttribute('aria-pressed', 'false');
        el('#stride').textContent = 'Шаг';
        model.stride(false);
      }
      model.pose(active);
      return;
    }
    case 'stride': {
      el('#pose').setAttribute('aria-pressed', 'false');
      model.pose(false);
      const walking = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(walking));
      btn.textContent = walking ? 'Стоп' : 'Шаг';
      model.stride(walking);
      if (zoom) {
        zoom = false;
        details = 0;
        render();
      }
      return;
    }
    case 'left':
      model.turn(-0.6);
      return;
    case 'right':
      model.turn(0.6);
      return;
    case 'figure':
      if (model.dragged()) return;
    case 'zoom':
      zoom = !zoom;
      if (step === 0) details = zoom ? 1 : 0;
      break;
    case 'random': {
      const pick = (count: number) => Math.floor(Math.random() * count);
      Object.assign(s, {
        custom: 15,
        cut: pick(7),
        stature: pick(11),
        build: pick(11),
        trim: pick(5),
        ...Object.fromEntries(Object.keys(neutral).map((k) => [k, pick(11)])),
        eyes: pick(5),
        face: pick(faceNames(s.race).length),
        skin: pick(5),
        circlet: pick(2),
        gender: pick(2),
        race: pick(races.length),
        outfit: pick(outfits.length),
        hair: pick(7),
        cloth: pick(7),
      });
      break;
    }
    case 'close':
      el<HTMLDialogElement>('dialog').close();
      return;
    case 'download': {
      const pic = document.createElement('canvas');
      pic.width = pic.height = 480;
      const c = pic.getContext('2d')!;
      c.fillStyle = '#213937';
      c.fillRect(0, 0, 480, 480);
      model.portrait(c);
      const a = document.createElement('a');
      a.href = pic.toDataURL();
      a.download = 'everdoor-portrait.png';
      a.click();
      return;
    }
    default:
      return;
  }
  render();
});
document.addEventListener('change', (e) => {
  const input = e.target as HTMLSelectElement,
    id = input.dataset.id;
  if (!id) return;
  const v = Number(input.value);
  if (id === 'style') {
    dress(v);
    render();
    return;
  }
  if (id === 'one' || id === 'plus') {
    const other = id === 'one' ? 'plus' : 'one';
    if (s[other] === v) s[other] = s[id];
    s[id] = v;
  } else {
    const i = Number(id.slice(5)),
      j = s.scores.indexOf(v);
    [s.scores[i], s.scores[j]] = [v, s.scores[i]];
  }
  render();
  el('[data-id="' + id + '"]').focus({ preventScroll: true });
});
document.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement;
  if (input.dataset.axis) {
    const axis = input.dataset.axis as Axis;
    if (!(Object.hasOwn(neutral, axis) || axis === 'build' || axis === 'stature')) return;
    s[axis] = input.valueAsNumber;
    input.closest('label')!.querySelector('output')!.textContent = signed(s[axis] - 5);
    persist();
    draw();
    return;
  }
  if (input.id === 'heroName') s.name = input.value;
  else if (input.id === 'bio') s.bio = input.value;
  else return;
  persist();
});
render();

type Draft = ReturnType<typeof defaults>;
export function connectHero(save: () => Promise<void>) {
  commit = save;
  return {
    select(hero?: { name: string; look: Partial<Draft> | null }) {
      editing = !!hero;
      s = {
        ...defaults(),
        ...(hero?.look ? { style: 0, ...hero.look, job: Math.max(0, (hero.look.style ?? 1) - 1) } : {}),
        name: hero?.name ?? '',
      };
      document.body.classList.toggle('hero-edit', editing);
      details = 0;
      zoom = false;
      go(0);
    },
    pending(value: boolean) {
      saving = value;
      for (const q of ['main', '#back', '#next', '#roster']) el(q).inert = value;
    },
    draft() {
      const {
        gender,
        race,
        skin,
        eyes,
        face,
        cut,
        hair,
        cloth,
        outfit,
        circlet,
        stature,
        build,
        cheeks,
        jaw,
        chin,
        nose,
        lips,
        brows,
        trim,
        style,
        custom,
      } = s;
      return {
        name: s.name.trim(),
        look: {
          gender,
          race,
          skin,
          eyes,
          face,
          cut,
          hair,
          cloth,
          outfit,
          circlet,
          stature,
          build,
          cheeks,
          jaw,
          chin,
          nose,
          lips,
          brows,
          trim,
          style,
          custom,
        },
        notes: [
          kinds[race] + ' · ' + jobs[s.job] + ' · ' + origins[s.origin],
          scores()
            .map((n, i) => short[i] + ' ' + n)
            .join(' · '),
          s.bio,
        ]
          .join('\n')
          .trim(),
      };
    },
  };
}
