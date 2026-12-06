const stage = document.querySelector('#stage');
const chooser = document.querySelector('#view');
const feedback = document.querySelector('#feedback');
const routes = [...chooser.options].map(option => option.value);
const portrait = './art/mira.webp';
const exampleName = 'Мира Ясень';
const abilities = [
  ['Сила', '10', '+0'], ['Ловкость', '16', '+3'], ['Телосложение', '14', '+2'],
  ['Интеллект', '12', '+1'], ['Мудрость', '13', '+1'], ['Харизма', '8', '−1'],
];
const scenery = [
  ['⚓', 'Контрабандист', 69, 37],
  ['◆', 'Фонарь', 46, 57],
  ['▣', 'Сундук с печатью', 81, 65],
];
const library = [
  ['⚓', 'Портовый дозорный', 'Персонаж'],
  ['◆', 'Портовый фонарь', 'Свет'],
  ['▣', 'Опечатанный ящик', 'Предмет'],
  ['✦', 'Записка смотрителя', 'Материал'],
];
const rooms = ['Таможня', 'Склад', 'Нижний причал'];
const gmTools = [['⌖', 'Токены'], ['▣', 'Библиотека'], ['▱', 'Препятствия'], ['☀', 'Свет'], ['◒', 'Туман'], ['◫', 'Сцены'], ['✦', 'Импровизация'], ['◇', 'Ход игры']];
const sheetTabs = ['Сводка', 'Способности', 'Заклинания', 'Инвентарь', 'Экипировка'];
const wizardSteps = ['Герой', 'Класс', 'Происхождение', 'Характеристики', 'Снаряжение', 'Проверка'];
const defaultState = () => ({
  route: 'gm-c', panel: '', sheet: false, sheetTab: 'Сводка', night: false, fog: false, preview: false,
  walls: false, lamp: false, selected: '', scene: 0, playerTab: 'Чат', roll: '',
  chat: [], turn: 0, pieces: [], heroX: 38, heroY: 66, view: 'collection', step: 0,
  name: exampleName, className: 'Следопыт', species: 'Эльф', background: 'Солдат', edition: '2024',
  photo: portrait, draftPhoto: portrait, compact: false, level: 1, heroes: [], editing: -1,
  admitted: false, wizardError: '', draftName: '', draftScores: abilities.map(([, score]) => score),
  kit: 'Лук, кожаный доспех, набор путешественника', archived: [],
});
let s = defaultState();
let previousTable = 'gm-c';
let drag = '';
let focusOverride = '';
const esc = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const command = (key, label, options = '') => `<button type="button" data-command="${key}" ${options}>${label}</button>`;
const link = (route, label, className = '') => `<a class="${className}" href="#${route}">${label}</a>`;
function announce(message = '') {
  feedback.textContent = message;
}
function badge(icon, text) {
  return `<span class="tag"><span aria-hidden="true">${icon}</span> ${text}</span>`;
}
function route() {
  const name = location.hash.slice(1);
  return routes.includes(name) ? name : 'gm-c';
}
function navigate() {
  s.route = route();
  if (s.route.startsWith('gm-') || s.route.startsWith('player-')) previousTable = s.route;
  s.panel = '';
  s.preview = false;
  s.sheet = false;
  s.selected = '';
  render();
}
function markSheet(tab, compact = false) {
  const values = s.edition === '2014' ? 'Длинный лук +5 · 1к8+3 колющего' : 'Длинный лук +5 · 1к8+3 колющего · Замедление';
  const scoreCards = abilities.map(([name, value, mod]) =>
    `<div><span>${name}</span><strong>${mod}</strong><small>${value}</small></div>`).join('');
  const summary = `<div class="scores">${scoreCards}</div>
    <div class="sheet-grid">
      <section><h3>Навыки</h3>${rows([['Восприятие', '+3'], ['Выживание', '+3'], ['Скрытность', '+5'], ['Атлетика', '+2']])}
        <details><summary>Все навыки</summary>${rows([['Акробатика', '+3'], ['Анализ', '+1'], ['Выступление', '−1'], ['Запугивание', '+1'],
          ['История', '+1'], ['Ловкость рук', '+3'], ['Магия', '+1'], ['Медицина', '+1'], ['Обман', '−1'], ['Природа', '+1'],
          ['Проницательность', '+1'], ['Религия', '+1'], ['Убеждение', '−1'], ['Уход за животными', '+1']])}</details></section>
      <section><h3>Спасброски</h3>${rows([['Сила', '+2'], ['Ловкость', '+5'], ['Телосложение', '+2'], ['Интеллект', '+1'],
        ['Мудрость', '+1'], ['Харизма', '−1']])}<h3>В бою</h3>${rows([['Инициатива', '+3'], ['Пассивное восприятие', '13'], ['Кости хитов', s.level + 'к10']])}</section>
    </div>`;
  const details = {
    'Сводка': summary,
    'Способности': `<h3>Действия в бою</h3>${rows([[values, 'Действие'], ['Короткий меч +5 · 1к6+3 колющего', 'Действие'], ['Спрятаться', 'Действие']])}
      <h3>Классовые способности</h3>${rows([[s.edition === '2024' ? 'Избранный враг · Метка охотника' : 'Избранный враг', 'Следопыт'], ['Тёмное зрение', '60 фт.']])}`,
    'Заклинания': s.edition === '2014' && s.level === 1
      ? '<p>Следопыт 2014 открывает заклинания на 2-м уровне.</p>'
      : `<div class="resources">${badge('✦', 'Сл. 11')}${badge('↗', 'Атака +3')}${badge('●', 'Ячейки I · 2/2')}</div>
        ${rows([['Метка охотника', 'Концентрация'], ['Лечение ран', 'Касание'], ['Опутывание', 'Концентрация']])}`,
    'Инвентарь': `<div class="resources">${badge('◈', '8 зм')}${badge('▤', '20 стрел')}</div>
      ${rows([['Верёвка', '50 фт.'], ['Паёк', '× 5'], ['Факел', '× 3']])}`,
    'Экипировка': rows([['Кожаный доспех', 'КД 14'], ['Длинный лук', 'В руках'], ['Короткий меч', 'В ножнах']]),
  };
  return `<article class="sheet ${compact ? 'compact-sheet' : ''}">
    <header class="folio-head">
      <img src="${s.photo}" alt="Портрет героя">
      <div><p>D&D ${s.edition} · ${esc(s.species)}</p><h2>${esc(s.name)}</h2><p>${esc(s.className)} ${s.level}-го уровня · ${esc(s.background)}</p></div>
    </header>
    <div class="resources">${badge('♥', s.level === 1 ? 'Хиты 12 / 12' : 'Хиты 20 / 20')}${badge('◇', 'КД 14')}${badge('↗', '30 фт.')}${badge('✦', 'Бонус владения +2')}</div>
    ${compact ? `<p>${values}</p><div class="cluster">${command('roll', 'Бросок к20')}${command('sheet', 'Полный лист', 'class="primary"')}</div>` :
      `<nav class="tabs" aria-label="Разделы листа">${sheetTabs.map(t => command('tab:' + t, t, `aria-pressed="${t === tab}"`)).join('')}</nav>
      <div class="sheet-detail">${details[tab]}</div><p class="note">Значения примера следопыта заданы заранее. Выбор в мастере сохраняет описание героя.</p>`}
  </article>`;
}
function rows(items) {
  return `<ul class="data-list">${items.map(([a, b]) => `<li><span>${a}</span><strong>${b}</strong></li>`).join('')}</ul>`;
}
function libraryPanel() {
  return `<p class="note">Перетащите материал на карту или нажмите «На карту».</p>
    <label class="sr-only" for="library-query">Поиск по библиотеке</label><input id="library-query" placeholder="Поиск по библиотеке">
    <ul class="library-list">${library.map(([icon, label, kind], index) =>
      `<li draggable="true" data-object="${index}" data-search="${label.toLowerCase()} ${kind.toLowerCase()}">
        <span class="object-symbol">${icon}</span><span><strong>${label}</strong><small>${kind}</small></span>
        ${command('place:' + index, '+', `aria-label="На карту: ${label}"`)}</li>`).join('')}</ul>`;
}
function activity(withTabs = true) {
  return `${withTabs ? `<nav class="tabs" aria-label="Ход игры">${['Чат', 'Инициатива', 'Инвентарь'].map(t => command('activity:' + t, t, `aria-pressed="${t === s.playerTab}"`)).join('')}</nav>` : ''}
    ${s.playerTab === 'Инициатива' ? `<ol class="initiative">${[s.name, 'Дозорный', 'Контрабандист'].map((name, i) =>
      `<li ${i === s.turn ? 'aria-current="true"' : ''}><strong>${[17, 13, 9][i]}</strong> ${esc(name)}</li>`).join('')}</ol>${s.route.startsWith('gm-') ? command('turn', 'Следующий ход') : ''}` :
    s.playerTab === 'Инвентарь' ? rows([['Длинный лук', '1'], ['Стрелы', '20'], ['Факел', '3']]) :
    `<div class="chat"><p><strong>Ведущий</strong><br>В окнах таможни горит свет. У воды слышны шаги.</p>
      ${s.chat.map(line => `<p><strong>Вы</strong><br>${esc(line)}</p>`).join('')}</div>
      <form data-form="chat" class="inline-form"><label class="sr-only" for="chat-message">Сообщение</label><input id="chat-message" name="message" maxlength="160" placeholder="Сообщение"><button aria-label="Отправить сообщение">↑</button></form>
      ${s.roll ? `<output>${esc(s.roll)}</output>` : ''}`}
  `;
}
function configuredPanel() {
  const entries = {
    'Токены': `<p>${esc(s.selected || s.name)}</p><p class="note">Щёлкните токен правой кнопкой для быстрых действий.</p>
      <div class="cluster">${command('sheet', 'Открыть лист')}${command('roll', 'Бросок к20')}</div>`,
    'Библиотека': libraryPanel(),
    'Препятствия': `<p>Покажите геометрию сцены и проверьте, где проходит стена.</p>${command('walls', s.walls ? 'Скрыть геометрию' : 'Показать геометрию', `aria-pressed="${s.walls}"`)}
      ${command('barrier', 'Отметить проём на карте')}`,
    'Свет': `<p>Время суток и локальные источники света.</p><div class="cluster">
      ${command('night', s.night ? 'Вернуть день' : 'Включить ночь')}${command('light', s.lamp ? 'Убрать фонарь' : 'Поставить фонарь')}</div>`,
    'Туман': `<p>Проверьте видимость из позиции героя.</p><div class="cluster">
      ${command('fog', s.fog ? 'Скрыть туман' : 'Включить туман')}${command('preview', s.preview ? 'Выйти из просмотра' : 'Глазами игрока')}</div>`,
    'Сцены': `<div class="stack">${rooms.map((name, i) => command('scene:' + i, name, `aria-pressed="${i === s.scene}"`)).join('')}</div>`,
    'Импровизация': `<p class="note">Создайте заготовку и разместите её на текущей карте.</p>
      <form data-form="npc" class="stack"><label>Имя персонажа <input name="name" required maxlength="45" placeholder="Например, сторож"></label>
      <button class="primary">Добавить персонажа</button></form>
      <div class="cluster">${command('place:2', 'Добавить предмет')}${command('place:3', 'Выложить записку')}</div>`,
    'Ход игры': activity(),
  };
  const title = s.panel;
  if (!title) return '';
  const player = s.route.startsWith('player-');
  if (player && title !== 'Ход игры') return '';
  return `<aside class="tool-panel"><header><h2>${title}</h2>${command('close-panel', '×', 'aria-label="Закрыть панель"')}</header>${entries[title] || ''}</aside>`;
}
function token(label, symbol, x, y, image = false) {
  const selected = label === s.selected;
  return `<button type="button" class="token ${image ? 'hero-token' : ''}" ${image ? 'draggable="true" data-hero-token' : ''} aria-label="Токен: ${esc(label)}"
    aria-pressed="${selected}" data-command="token:${esc(label)}" style="--x:${x}%;--y:${y}%">
    ${image ? `<img draggable="false" alt="" src="${s.photo}">` : '<span aria-hidden="true">'+symbol+'</span>'}</button>`;
}
function tabletop() {
  const player = s.route.startsWith('player-');
  const variant = s.route.slice(-1);
  const control = (key, icon, label, pressed) => command(key, `<span aria-hidden="true">${icon}</span> ${label}`, `aria-pressed="${pressed}"`);
  const toolbar = gmTools.map(([icon, title]) => control('panel:' + title, icon, title, s.panel === title)).join('');
  const context = s.selected && (!player || s.selected === s.name) ? `<div class="token-menu" role="group" aria-label="Действия токена">
    <strong>${esc(s.selected)}</strong>${command('sheet', 'Лист')}${command('roll', 'к20')}
    ${!player ? command('clear-token', 'Закрыть') : command('clear-token', '×', 'aria-label="Закрыть действия токена"')}</div>` : '';
  const map = `<section class="board" aria-label="Игровая карта">
    <div class="map-art scene-${s.scene} ${s.night ? 'night' : ''}" style="--hero-x:${s.heroX}%;--hero-y:${s.heroY}%" data-map>
      <img class="battlemap" src="./art/greyhaven.webp" alt="Карта таможни Грейхейвена с комнатами и причалом" draggable="false">
      <div class="grid-mask" aria-hidden="true"></div>
      ${s.walls && !player ? '<div class="geometry-mark" aria-hidden="true"></div>' : ''}
      ${s.lamp ? '<div class="lamplight" aria-hidden="true"></div>' : ''}
      ${s.fog || s.preview ? '<div class="fog-mask" aria-hidden="true"></div>' : ''}
      ${token(s.name, '', s.heroX, s.heroY, true)}
      ${scenery.filter(([symbol]) => symbol !== '◆' || s.lamp).filter(([symbol]) => !(s.preview || player) || symbol !== '⚓').map(([symbol, name, x, y]) => token(name, symbol, x, y)).join('')}
      ${s.pieces.filter(({ icon }) => !(s.preview || player) || icon !== '⚓').map(({ name, icon, x, y }) => token(name, icon, x, y)).join('')}
    </div>
    <div class="location">${s.preview ? 'Вид игрока · ' : ''}${rooms[s.scene]}<small>Грейхейвен · 5 фт. / клетка</small></div>
    <div class="map-actions">${context}${command('roll', '⬡ к20', 'aria-label="Бросок к20"')}</div>
    ${s.roll ? `<output class="roll-result">${esc(s.roll)}</output>` : ''}
  </section>`;
  const quick = player ? `${command('sheet', 'Лист героя')}${command('panel:Ход игры', 'Чат и инициатива')}` :
    `${control('night', s.night ? '☾' : '☀', s.night ? 'Ночь' : 'День', s.night)}
    ${control('fog', '◒', 'Туман', s.fog)}${control('preview', '◉', 'Глазами игрока', s.preview)}`;
  const activePanel = configuredPanel();
  const gmAside = !player && variant === 'b' ?
    `<aside class="activity-side"><h2>Ход игры</h2>${activity()}<h3>На сцене</h3>${rows([[esc(s.name), 'Игрок'], ['Контрабандист', 'NPC'], ['Сундук', 'Предмет']])}</aside>` : '';
  const playerAside = player ? `<aside class="hero-side ${variant === 'b' ? 'full' : 'compact'}">
    ${markSheet(s.sheetTab, variant === 'a')}
    ${variant === 'b' ? `<h3>Ход игры</h3>${activity()}` :
      `<div class="cluster">${command('activity:Чат', 'Чат')}${command('activity:Инициатива', 'Инициатива')}${command('activity:Инвентарь', 'Инвентарь')}</div>`}
    </aside>` : '';
  return `<div class="table-shell ${player ? 'player' : 'gm'} variant-${variant}">
    <header class="scene-head"><div><p>Кампания · Грейхейвен</p><h1>${rooms[s.scene]}</h1></div>
      <div class="quick">${quick}</div></header>
    <div class="table-layout">
      ${!player ? `<nav aria-label="Инструменты ведущего" class="gm-tools">${toolbar}</nav>` : ''}
      <div class="map-workspace">${map}${activePanel}${player && variant === 'a' ? playerAside : ''}</div>
      ${gmAside}${player && variant === 'b' ? playerAside : ''}
    </div>
  </div>`;
}
function campaigns() {
  return `<div class="page collection"><header class="page-head"><p>Кампании</p><h1>Ваши приключения</h1></header>
    <article class="campaign-card"><div><p>D&D 2024</p><h2>Грейхейвен</h2><p>У таможни пропало судно. В окнах ещё горит свет.</p>
      <div class="cluster">${command('lobby', 'Открыть лобби', 'class="primary"')}${link('prepare', 'Подготовка', 'button-link')}</div></div></article>
    ${s.admitted ? '<section class="form-card"><h2>Лобби Грейхейвена</h2><p>Ведущий · 1 герой · Таможня</p><div class="cluster">'+link('gm-c', 'Открыть стол ведущего', 'button-link')+link('player-a', 'Открыть стол игрока', 'button-link')+'</div></section>' : ''}
    </div>`;
}
function preparation() {
  return `<div class="page"><header class="page-head"><p>Грейхейвен</p><h1>Подготовка</h1></header>
    <div class="prepare-grid">
      <section class="form-card"><h2>Карты</h2><p>Таможня · Склад · Нижний причал</p>${link('gm-c', 'Открыть сцену', 'button-link')}</section>
      <section class="form-card"><h2>Персонажи</h2><p>Личная коллекция, портрет и лист D&D.</p>${link('characters', 'Открыть коллекцию', 'button-link primary')}</section>
      <section class="form-card"><h2>Материалы</h2><p>NPC, предметы, записки и свет в библиотеке стола.</p>${command('prepare-library', 'Открыть библиотеку')}</section>
      <section class="form-card"><h2>Правила</h2><p>Кампания-пример · D&D 2024</p><p class="note">Редакция кампании задаёт доступный набор правил и листов.</p></section>
    </div></div>`;
}
function options(name, label, values, current) {
  return `<label>${label}<select name="${name}">${values.map(v => `<option ${v === current ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
}
function wizard() {
  const pages = [
    `<label>Имя героя<input name="draftName" value="${esc(s.draftName)}" maxlength="45" placeholder="Имя на листе"></label>
      ${options('edition', 'Редакция', ['2024', '2014'], s.edition)}
      <label class="upload">Загрузить портрет<input name="portrait" type="file" accept="image/png,image/jpeg,image/webp"></label>`,
    options('className', 'Класс', ['Следопыт', 'Воин', 'Плут', 'Волшебник'], s.className),
    `${options('species', s.edition === '2014' ? 'Раса' : 'Вид', ['Эльф', 'Человек', 'Дварф'], s.species)}
      ${options('background', 'Предыстория', ['Солдат', 'Мудрец', 'Преступник'], s.background)}`,
    `<p>Задайте значения для черновика.</p><div class="score-inputs">${abilities.map(([label], i) =>
    `<label>${label}<input type="number" name="score:${i}" min="1" max="30" value="${esc(s.draftScores[i])}" required></label>`).join('')}</div>`,
    options('kit', 'Стартовое снаряжение', ['Лук, кожаный доспех, набор путешественника', 'Заполню вручную'], s.kit),
    `<dl><dt>Имя</dt><dd>${esc(s.draftName)}</dd><dt>Редакция</dt><dd>D&D ${s.edition}</dd><dt>Герой</dt>
      <dd>${esc(s.species)} · ${esc(s.className)} · ${esc(s.background)}</dd><dt>Характеристики</dt><dd>${s.draftScores.map(esc).join(' / ')}</dd>
      <dt>Снаряжение</dt><dd>${esc(s.kit)}</dd></dl>
      <p class="note">Черновик доступен в этой вкладке. Игровые значения отдельного демонстрационного листа подготовлены заранее.</p>`,
  ];
  return `<div class="studio-layout"><form class="form-card wizard" data-form="wizard">
    <ol class="steps">${wizardSteps.map((label, i) => `<li ${i === s.step ? 'aria-current="step"' : ''}>${label}</li>`).join('')}</ol>
    <h2 tabindex="-1" id="wizard-title">${wizardSteps[s.step]}</h2>${pages[s.step]}
    ${s.wizardError ? `<p role="alert" class="error">${esc(s.wizardError)}</p>` : ''}
    <div class="cluster">${s.step ? command('wizard-back', 'Назад') : command('collection', 'К коллекции')}
      <button class="primary">${s.step === 5 ? 'Сохранить черновик' : 'Продолжить'}</button></div>
    </form><figure class="portrait-card"><img src="${s.draftPhoto}" alt="Предпросмотр портрета"><figcaption>${esc(s.draftName || 'Портрет героя')}</figcaption></figure></div>`;
}
function characterStudio() {
  const title = { collection: 'Ваши персонажи', wizard: 'Создание персонажа', sheet: 'Игровой лист', level: 'Повышение уровня', draft: 'Черновик героя' }[s.view];
  const content = {
    collection: () => `<div class="character-grid">
      <button class="character-card" data-command="sample-sheet"><img src="${portrait}" alt=""><span><strong>${exampleName}</strong><small>D&D 2024 · Следопыт 1</small></span></button>
      ${s.heroes.map((hero, index) => `<button class="character-card" data-command="draft:${index}"><img src="${hero.photo}" alt=""><span><strong>${esc(hero.name)}</strong><small>D&D ${hero.edition} · ${esc(hero.className)} · черновик</small></span></button>`).join('')}
      </div>${s.archived.length ? '<details class="form-card"><summary>Архив черновиков</summary><div class="stack">'+
        s.archived.map((hero, index) => command('restore-draft:' + index, 'Восстановить ' + esc(hero.name))).join('')+'</div></details>' : ''}`,
    wizard,
    sheet: () => `<div class="studio-layout folio-layout">${markSheet(s.sheetTab, s.compact)}<aside class="form-card"><h2>В игре</h2>
      <div class="stack">${command('compact', s.compact ? 'Полный лист' : 'Компактный лист')}
      ${s.level < 2 ? command('level', 'Повышение уровня') : command('first-level', 'Вернуться к примеру 1-го уровня')}
      ${link('player-a', 'Стол игрока', 'button-link')}</div></aside></div>`,
    level: () => `<section class="form-card narrow"><h2>Следопыт · ${s.level} → ${s.level + 1}</h2>
      <p>Проверьте, что меняется перед подтверждением уровня.</p>
      ${rows([['Кость хитов', 'Ещё 1к10'], ['Хиты', 'Выбор способа расчёта'], ['Заклинания и способности', 'По выбранной редакции']])}
      ${options('level-method', 'Хиты на новом уровне', ['Фиксированное значение', 'Решение за столом'], '')}
      <div class="cluster">${command('sample-sheet', 'К листу')}${command('confirm-level', 'Посмотреть следующий уровень', 'class="primary"')}</div></section>`,
    draft: () => {
      const hero = s.heroes[s.editing];
      return `<section class="form-card narrow"><div class="folio-head"><img src="${hero.photo}" alt=""><div><h2>${esc(hero.name)}</h2>
        <p>D&D ${hero.edition} · ${esc(hero.className)} · ${esc(hero.species)}</p></div></div>
        ${rows(abilities.map(([label], i) => [label, esc(hero.scores[i])]))}
        <div class="cluster">${command('edit-draft', 'Редактировать')}${command('copy-draft', 'Создать копию')}${command('archive-draft', 'Убрать из коллекции')}</div></section>`;
    },
  };
  return `<div class="page"><header class="page-head"><div><p>Подготовка · Character Studio</p><h1>${title}</h1></div>
    ${s.view === 'collection' ? command('new-hero', 'Создать персонажа', 'class="primary"') : command('collection', 'К коллекции')}</header>
    ${content[s.view]()}</div>`;
}
function render() {
  const active = document.activeElement;
  const previous = active?.dataset.command;
  const reusePanel = Boolean(s.panel && !s.sheet && focusOverride === 'panel');
  chooser.value = s.route;
  document.querySelectorAll('.masthead nav a').forEach(a => {
    const current = s.route === a.hash.slice(1) ||
      (a.hash === '#prepare' && s.route === 'characters') ||
      (a.hash === '#gm-c' && /^(gm|player)-/.test(s.route));
    if (current) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const base = (s.route === 'campaigns' ? campaigns : s.route === 'prepare' ? preparation :
    s.route === 'characters' ? characterStudio : tabletop)();
  stage.innerHTML = `${base}${s.sheet ? '<dialog class="sheet-dialog" aria-label="Игровой лист"><div class="dialog-close">'
    + command('close-sheet', '×', 'aria-label="Закрыть лист"') + '</div>' + markSheet(s.sheetTab) + '</dialog>' : ''}`;
  if (s.sheet) {
    const dialog = stage.querySelector('dialog');
    dialog.showModal();
    dialog.addEventListener('cancel', event => { event.preventDefault(); s.sheet = false; render(); });
  }
  if (focusOverride === 'wizard') stage.querySelector('#wizard-title')?.focus();
  else if (reusePanel) stage.querySelector('.tool-panel button')?.focus();
  else if (previous && stage.contains(active) === false) {
    const same = [...stage.querySelectorAll('[data-command]')].find(button => button.dataset.command === previous);
    same?.focus({ preventScroll: true });
  }
  focusOverride = '';
}
function addPiece(index, x = 56, y = 55) {
  const [icon, name] = library[index];
  s.pieces.push({ icon, name, x, y });
  announce(`${name} на карте`);
}
function sample() {
  s.view = 'sheet';
  s.name = exampleName;
  s.className = 'Следопыт';
  s.species = 'Эльф';
  s.background = 'Солдат';
  s.edition = '2024';
  s.photo = portrait;
}
function beginDraft(index = -1) {
  const hero = s.heroes[index];
  s.editing = index;
  s.draftName = hero?.name ?? '';
  s.draftPhoto = hero?.photo ?? portrait;
  s.className = hero?.className ?? 'Следопыт';
  s.species = hero?.species ?? 'Эльф';
  s.background = hero?.background ?? 'Солдат';
  s.edition = hero?.edition ?? '2024';
  s.draftScores = hero?.scores.slice() ?? abilities.map(([, score]) => score);
  s.kit = hero?.kit ?? defaultState().kit;
  s.step = 0;
  s.wizardError = '';
  s.view = 'wizard';
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-command]');
  if (!button) return;
  const [action, ...args] = button.dataset.command.split(':');
  const key = args.join(':');
  switch (action) {
    case 'reset': s = defaultState(); s.route = route(); announce('Пример сброшен'); break;
    case 'panel': s.panel = s.panel === key ? '' : key; focusOverride = 'panel'; break;
    case 'close-panel': s.panel = ''; break;
    case 'night': s.night = !s.night; announce(s.night ? 'На сцене ночь' : 'На сцене день'); break;
    case 'fog': s.fog = !s.fog; announce(s.fog ? 'Туман показан' : 'Туман скрыт'); break;
    case 'preview': s.preview = !s.preview; announce(s.preview ? 'Предпросмотр глазами героя' : 'Вид ведущего'); break;
    case 'walls': s.walls = !s.walls; break;
    case 'barrier': s.walls = true; announce('На плане отмечен демонстрационный проём'); break;
    case 'light': s.lamp = !s.lamp; break;
    case 'scene': s.scene = Number(key); break;
    case 'token': s.selected = s.selected === key ? '' : key; break;
    case 'clear-token': s.selected = ''; break;
    case 'sheet': s.sheet = true; break;
    case 'close-sheet': s.sheet = false; break;
    case 'tab': s.sheetTab = key; break;
    case 'activity': s.playerTab = key; if (s.route === 'player-a') s.panel = 'Ход игры'; break;
    case 'roll': s.roll = 'Пример броска · к20: ' + (1 + Math.floor(Math.random() * 20)); announce(s.roll); break;
    case 'turn': s.turn = (s.turn + 1) % 3; break;
    case 'place': addPiece(Number(key)); break;
    case 'lobby': s.admitted = true; break;
    case 'prepare-library': location.hash = previousTable.startsWith('gm') ? previousTable : 'gm-c';
      setTimeout(() => { s.panel = 'Библиотека'; render(); }, 0); return;
    case 'new-hero': beginDraft(); break;
    case 'edit-draft': beginDraft(s.editing); break;
    case 'draft': s.editing = Number(key); s.view = 'draft'; break;
    case 'copy-draft': {
      const original = s.heroes[s.editing];
      s.heroes.push({ ...original, name: original.name + ' · копия' });
      s.editing = s.heroes.length - 1;
      break;
    }
    case 'archive-draft': s.archived.push(...s.heroes.splice(s.editing, 1)); s.editing = -1; s.view = 'collection'; break;
    case 'restore-draft': s.heroes.push(...s.archived.splice(Number(key), 1)); announce('Черновик восстановлен'); break;
    case 'wizard-back': s.step--; s.wizardError = ''; focusOverride = 'wizard'; break;
    case 'collection': s.view = 'collection'; break;
    case 'sample-sheet': sample(); break;
    case 'compact': s.compact = !s.compact; break;
    case 'level': s.view = 'level'; break;
    case 'confirm-level': s.level = 2; s.view = 'sheet'; announce('Открыт пример героя на 2-м уровне'); break;
    case 'first-level': s.level = 1; announce('Открыт пример героя на 1-м уровне'); break;
    default: return;
  }
  render();
});
stage.addEventListener('submit', event => {
  const form = event.target;
  const data = new FormData(form);
  event.preventDefault();
  if (form.dataset.form === 'chat' && String(data.get('message')).trim()) {
    s.chat.push(String(data.get('message')).trim());
  }
  if (form.dataset.form === 'npc') {
    const name = String(data.get('name')).trim();
    if (!name) return;
    s.pieces.push({ name, icon: '⚓', x: 54, y: 58 });
    announce(`${name} на карте`);
  }
  if (form.dataset.form === 'wizard') {
    if (s.step === 0 && !s.draftName.trim()) {
      s.wizardError = 'Укажите имя героя, чтобы продолжить.';
      focusOverride = 'wizard';
      render();
      return;
    }
    s.wizardError = '';
    if (s.step === wizardSteps.length - 1) {
      const hero = { name: s.draftName.trim(), edition: s.edition, className: s.className,
        species: s.species, background: s.background, photo: s.draftPhoto, scores: s.draftScores.slice(), kit: s.kit };
      if (s.editing < 0) s.editing = s.heroes.push(hero) - 1;
      else s.heroes[s.editing] = hero;
      sample();
      s.view = 'draft';
      announce('Черновик сохранён в коллекции этой вкладки');
    } else {
      s.step++;
      focusOverride = 'wizard';
    }
  }
  render();
});
stage.addEventListener('input', event => {
  const input = event.target;
  if (input.id === 'library-query') {
    const term = input.value.toLowerCase().trim();
    stage.querySelectorAll('[data-search]').forEach(row => row.hidden = !row.dataset.search.includes(term));
  }
  if (input.name === 'draftName') {
    s.draftName = input.value;
    if (s.draftName.trim() && s.wizardError) {
      s.wizardError = '';
      stage.querySelector('.wizard .error')?.remove();
    }
  }
  if (input.name?.startsWith('score:')) s.draftScores[Number(input.name.split(':')[1])] = input.value;
});
stage.addEventListener('change', event => {
  const input = event.target;
  if (['edition', 'className', 'species', 'background', 'kit'].includes(input.name)) s[input.name] = input.value;
  if (input.name !== 'portrait') return;
  const file = input.files[0];
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5_000_000) {
    announce('Выберите PNG, JPEG или WebP до 5 МБ');
    return;
  }
  const reader = new FileReader();
  reader.addEventListener('load', () => { s.draftPhoto = reader.result; render(); announce('Портрет добавлен в черновик'); });
  reader.readAsDataURL(file);
});
stage.addEventListener('contextmenu', event => {
  const item = event.target.closest('.token');
  if (!item) return;
  event.preventDefault();
  s.selected = item.dataset.command.slice(6);
  render();
});
stage.addEventListener('dragstart', event => {
  const object = event.target.closest('[data-object], [data-hero-token]');
  if (!object) return;
  drag = object.dataset.object ?? 'hero';
  event.dataTransfer.setData('text/plain', drag);
});
stage.addEventListener('dragover', event => {
  if (drag && event.target.closest('[data-map]')) event.preventDefault();
});
stage.addEventListener('drop', event => {
  const map = event.target.closest('[data-map]');
  if (!map || !drag) return;
  event.preventDefault();
  const rect = map.getBoundingClientRect();
  const x = 100 * (event.clientX - rect.x) / rect.width;
  const y = 100 * (event.clientY - rect.y) / rect.height;
  if (drag === 'hero') { s.heroX = x; s.heroY = y; }
  else addPiece(Number(drag), x, y);
  drag = '';
  render();
});
stage.addEventListener('dragend', () => { drag = ''; });
chooser.addEventListener('change', () => { location.hash = chooser.value; });
window.addEventListener('hashchange', navigate);
navigate();
