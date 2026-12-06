import { ABILITIES, BACKGROUNDS, CLASSES, DEMO, ITEMS, MOD, ORIGINS, PORTRAIT, SIGN, SKILLS, SPELLS, STANDARD_ARRAY, effectiveScores, makeHero, newDraft, pointCost, prof } from './data.js';

const studio = document.querySelector('#studio');
const dialog = document.querySelector('#inspector');
const notice = document.querySelector('#notice');
const DRAFT_KEY = 'everdoor-character-c0-draft';
const labels = new Map(ABILITIES.map(([id, name]) => [id, name]));
const sectionLabels = { main: 'Обзор', actions: 'Действия', inventory: 'Инвентарь', spells: 'Заклинания', biography: 'Биография' };
const concepts = ['a', 'b', 'c'];
const state = { hero: DEMO, section: 'main', draft: null, step: 0, error: '', image: null, levelChoice: '' };
let messageTimer;
let returnFocus;

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const text = (input, fallback) => esc(input || fallback);
const part = (title, body, className = '') => `<section class="panel ${className}"><h2>${title}</h2>${body}</section>`;
const action = (label, key, value = '', className = 'secondary') =>
  `<button type="button" class="${className}" data-action="${key}" data-value="${esc(value)}">${label}</button>`;
const mark = (value, label, caption = '') =>
  `<div class="metric"><span>${label}</span><strong>${value}</strong>${caption ? `<small>${caption}</small>` : ''}</div>`;
const roman = level => ['Заговор', 'I', 'II', 'III'][level] || level;
const route = () => concepts.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'c';
const spellFor = id => SPELLS.find(spell => spell.id === id);
const imageTag = (source, alt, className = '') => source
  ? `<img class="${className}" src="${esc(source)}" alt="${esc(alt)}">`
  : `<div class="image-empty ${className}" aria-label="${esc(alt)}">◇</div>`;

function showNotice(message) {
  clearTimeout(messageTimer);
  notice.textContent = message;
  notice.hidden = false;
  messageTimer = setTimeout(() => { notice.hidden = true; }, 5500);
}

function inspect(title, body) {
  if (!dialog.open) returnFocus = document.activeElement;
  dialog.innerHTML = `<div class="dialog-heading"><h2 id="inspector-title">${title}</h2>
    <button type="button" class="icon-button" data-action="close" aria-label="Закрыть окно">×</button></div>${body}`;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('.icon-button').focus();
}

dialog.addEventListener('close', () => returnFocus?.focus());

function roll(label, modifier, source) {
  const die = 1 + Math.floor(Math.random() * 20);
  inspect(esc(label), `<div class="roll-result"><strong>${die + modifier}</strong><span>к20 (${die}) ${SIGN(modifier)}</span></div>
    <p>${esc(source)}</p><p class="muted">Локальный бросок для сравнения интерфейсов.</p>`);
}

function sheetHeader(hero, inReview = false) {
  const origin = ORIGINS[hero.edition][hero.origin];
  const past = BACKGROUNDS[hero.edition][hero.background];
  const heading = inReview ? 'h2' : 'h1';
  return `<div class="identity">
    ${imageTag(hero.portrait, `Портрет ${hero.name}`, 'portrait-mini')}
    <div><p class="identity-meta">D&amp;D ${hero.edition} <span>·</span> ${hero.level} уровень</p>
    <${heading}>${esc(hero.name)}</${heading}>
    <p class="identity-detail">${CLASSES[hero.classId].name} · ${hero.subclass === 'Ещё не выбран' ? '' : `${esc(hero.subclass)} · `}${origin.name} · ${past.name}</p></div>
    ${inReview ? '' : `<div class="identity-menu">${state.hero !== DEMO ? action('Пример Миры', 'demo') : ''}
    ${action('Повышение уровня', 'level', '', 'secondary level-button')}</div>`}
    </div>`;
}

function pace(hero) {
  return ORIGINS[hero.edition][hero.origin].speed;
}

function armor(hero) {
  const base = hero.equipment.includes('Кольчуга') ? 16 : 10 + MOD(hero.scores.dex);
  return base + (hero.equipment.includes('Щит') ? 2 : 0) + (hero.equipment.includes('Кольчуга') && hero.trait.includes('Оборона') ? 1 : 0);
}

function skillModifier(hero, name, ability) {
  const trained = hero.skills.includes(name);
  return MOD(hero.scores[ability]) + (trained ? prof(hero.level) : 0) + (hero.expert === name ? prof(hero.level) : 0);
}

function vitals(hero, dense = false) {
  return `<div class="vitals ${dense ? 'dense-vitals' : ''}">
    ${mark(`${hero.hp}<b>/${hero.maxHp}</b>`, 'Хиты', `+${hero.temp} врем. хитов`)}
    ${mark(armor(hero), 'КД', hero.equipment.includes('Кольчуга') ? 'Доспехи и защита' : '10 + Ловкость')}
    ${mark(SIGN(MOD(hero.scores.dex)), 'Инициатива')}
    ${mark(`${pace(hero)} <b>фт.</b>`, 'Скорость')}
    ${mark(SIGN(prof(hero.level)), 'Владение')}
    ${mark(10 + skillModifier(hero, 'Внимательность', 'wis'), 'Пассивное восприятие')}
  </div>`;
}

function heroStatus(hero) {
  return `<div class="tags"><span>Кости хитов <strong>${hero.hitDice}/${hero.level}к${CLASSES[hero.classId].die}</strong></span>
     <span>${hero.edition === '2024' ? 'Героическое вдохновение' : 'Вдохновение'} <strong>${hero.inspiration ? 'Есть' : 'Нет'}</strong></span>
     <span>Состояния <strong>${hero.conditions.length ? hero.conditions.map(esc).join(', ') : 'Нет'}</strong></span>
     <span>Опыт <strong>${hero.experience} XP</strong></span></div>`;
}

function abilityBlock(hero, vertical = false) {
  return `<div class="ability-grid ${vertical ? 'vertical' : ''}" aria-label="Характеристики">${ABILITIES.map(([id, name]) => {
    const score = hero.scores[id];
    return action(`<span>${name}</span><strong>${SIGN(MOD(score))}</strong><small>${score}</small>`, 'ability', id, 'ability-card');
  }).join('')}</div>`;
}

function saves(hero) {
  return `<ul class="checks">${ABILITIES.map(([key, name]) => {
    const trained = CLASSES[hero.classId].saves.includes(key);
    return `<li>${action(`<span class="rank ${trained ? 'trained' : ''}" aria-hidden="true"></span><span>${name}</span><strong>${SIGN(MOD(hero.scores[key]) + (trained ? prof(hero.level) : 0))}</strong>`, 'save', key, 'check-row')}</li>`;
  }).join('')}</ul>`;
}

function skillRows(hero, names = SKILLS.map(([name]) => name)) {
  return `<ul class="checks">${SKILLS.filter(([name]) => names.includes(name)).map(([name]) => {
    const ability = SKILLS.find(entry => entry[0] === name)[1];
    const rank = hero.expert === name ? 'expert' : hero.skills.includes(name) ? 'trained' : '';
    return `<li>${action(`<span class="rank ${rank}" aria-hidden="true"></span><span>${name}</span><strong>${SIGN(skillModifier(hero, name, ability))}</strong>`, 'skill', name, 'check-row')}</li>`;
  }).join('')}</ul>`;
}

function proficiency(hero) {
  if (hero.classId === 'fighter') return 'Простое и воинское оружие · все доспехи · щиты';
  return hero.edition === '2024'
    ? 'Простое оружие · без владения доспехами и щитами'
    : 'Кинжалы, дротики, пращи, боевые посохи, лёгкие арбалеты · без владения доспехами и щитами';
}

function attackEntries(hero) {
  const wizard = hero.classId === 'wizard';
  const weapon = wizard ? 'Кинжал' : 'Длинный меч';
  const ability = wizard ? 'dex' : 'str';
  const entries = [];
  if (hero.equipment.includes(weapon)) entries.push([weapon, `${wizard ? '1к4 колющего' : '1к8 рубящего'} · ${SIGN(MOD(hero.scores[ability]))} урон`, MOD(hero.scores[ability]) + prof(hero.level)]);
  if (hero.cantrips.includes('bolt')) entries.push(['Огненный снаряд', '1к10 огненного · 120 фт.', MOD(hero.scores.int) + prof(hero.level)]);
  return entries;
}

function attacks(hero) {
  return `<div class="action-list">${attackEntries(hero).map(([name, desc, bonus]) =>
    action(`<span><strong>${name}</strong><small>${desc}</small></span><b>${SIGN(bonus)}</b>`, 'attack', name, 'action-row')
  ).join('') || '<p class="muted">Экипированное оружие и заговоры появятся здесь.</p>'}
  ${action('<span><strong>Ручной бросок</strong><small>Без модификатора</small></span><b>к20</b>', 'manual', '', 'action-row')}
  </div>`;
}

function resourceList(hero) {
  const wizard = hero.classId === 'wizard';
  const title = wizard ? 'Магическое восстановление' : 'Второе дыхание';
  const count = wizard ? '1 / 1' : hero.edition === '2024' ? '2 / 2' : '1 / 1';
  const ready = hero.level >= 2 && !wizard ? '<div class="resource"><strong>Всплеск действий</strong><span>1 / 1</span></div>' : '';
  return `<div class="resource"><strong>${title}</strong><span>${count}</span></div>${ready}
    ${hero.trait ? `<p class="small-copy">${esc(hero.trait)}</p>` : ''}`;
}

function slotSummary(hero) {
  return hero.slots.length ? `<div class="slot-strip">${hero.slots.map(([level, left, total]) =>
    `<div><span>Ячейки ${roman(level)}</span><strong>${left}/${total}</strong>
     <div aria-hidden="true" class="slot-dots">${Array.from({ length: total }, (_, index) => `<i class="${index < left ? 'available' : ''}"></i>`).join('')}</div></div>`
  ).join('')}</div>` : '<p class="muted">Ячейки заклинаний не открыты.</p>';
}

function sectionNav(showMain = true) {
  return `<nav class="sections" aria-label="Разделы листа">${Object.entries(sectionLabels).filter(([id]) => showMain || id !== 'main').map(([id, name]) =>
    `<button type="button" data-action="section" data-value="${id}" aria-pressed="${state.section === id}">${name}</button>`
  ).join('')}</nav>`;
}

function inventory(hero) {
  const slots = [
    ['Оружие', hero.equipment.find(name => ITEMS[name].type === 'Оружие')],
    ['Броня', hero.equipment.find(name => ITEMS[name].type.endsWith('доспехи'))],
    ['Вторая рука', hero.equipment.find(name => ITEMS[name].type === 'Щит')],
    ['Аксессуар', hero.equipment.find(name => ITEMS[name].type === 'Аксессуар')],
  ];
  return part('Экипировка', `<div class="equipment-layout">
    <div class="equipment-portrait">${imageTag(hero.portrait, `Портрет ${hero.name}`)}</div>
    <div class="equipment-slots">${slots.map(([label, item]) => item
      ? action(`<span class="item-icon" aria-hidden="true">${ITEMS[item].icon}</span><span><small>${label}</small><strong>${item}</strong></span>`, 'item', item, 'equipment-slot')
      : `<div class="equipment-slot blank"><span class="item-icon" aria-hidden="true">◇</span><span><small>${label}</small><strong>Свободно</strong></span></div>`).join('')}</div></div>`) +
    part('Вещи и контейнеры', `<p class="wallet"><strong>Кошелёк</strong> ${esc(hero.money)}</p>
    <div class="action-list">${hero.equipment.map(item => action(`<span><strong>${item}</strong><small>${ITEMS[item].type}</small></span><b>${ITEMS[item].icon}</b>`, 'item', item, 'action-row')).join('') || '<p class="muted">Инвентарь пока пуст.</p>'}</div>`);
}

function spellRow(hero, id) {
  const spell = spellFor(id);
  const source = hero.heritageSpells.includes(id) ? 'Наследие'
    : hero.giftSpell === id ? 'Черта'
    : hero.prepared.includes(id) ? 'Подготовлено' : spell.level === 0 ? 'Известно' : 'В книге';
  return action(`<span><strong>${spell.name}</strong><small>${source} · ${spell.range}</small></span><b>${spell.focus ? 'Конц.' : roman(spell.level)}</b>`, 'spell', id, 'action-row');
}

function magic(hero) {
  const ids = [...new Set([...hero.cantrips, ...hero.spellbook, ...hero.heritageSpells, ...(hero.giftSpell ? [hero.giftSpell] : [])])];
  return part('Заклинания', `${slotSummary(hero)}<div class="action-list">
    ${ids.map(id => spellRow(hero, id)).join('') || '<p class="muted">У этого героя пока нет заклинаний.</p>'}</div>`) +
    part('История магии', hero.history.length ? `<ol class="timeline">${hero.history.map(event => `<li><strong>${esc(event.name)}</strong><span>${esc(event.detail)}</span></li>`).join('')}</ol>` : '<p class="muted">В примере пока нет записей.</p>');
}

function biography(hero) {
  return part('Биография', `<p class="prose">${text(hero.biography, 'Биография пока не заполнена.')}</p>`) +
    part('Заметки', `<p class="prose">${text(hero.notes, 'Заметок пока нет.')}</p>
    <div class="token-summary">${imageTag(hero.token || hero.portrait, 'Изображение токена', 'token-image')}${hero.token ? 'Отдельное изображение токена' : 'Токен из портрета'}</div>`);
}

function activeSection(hero) {
  switch (state.section) {
    case 'inventory': return inventory(hero);
    case 'spells': return magic(hero);
    case 'biography': return biography(hero);
    case 'actions': return part('Атаки и проверки', attacks(hero)) +
      part('Способности и ресурсы', resourceList(hero)) + part('Ход игры', '<p class="muted">Действие, реакция и доступные проверки показаны для оценки места и подписей команд.</p>');
    default: return '';
  }
}

function renderClassic(hero) {
  const essentials = part('Характеристики', abilityBlock(hero, true)) +
    part('Спасброски', saves(hero));
  const checks = part('Навыки', skillRows(hero)) +
    part('Владения', `<p class="small-copy">${proficiency(hero)}</p>`);
  const play = part('Действия и атаки', attacks(hero)) + part('Классовые ресурсы', resourceList(hero)) +
    part('Заклинания', slotSummary(hero) + action('Открыть книгу', 'section', 'spells')) +
    part('Заметки', `<p class="small-copy prose">${text(hero.notes, 'Заметок пока нет.')}</p>`);
  return `<div class="classic design-${route()}">${sheetHeader(hero)}${vitals(hero, true)}${heroStatus(hero)}${sectionNav()}
    ${state.section === 'main'
      ? `<div class="classic-grid"><div>${essentials}</div><div>${checks}</div><div>${play}</div></div>`
      : `<div class="details-grid">${activeSection(hero)}</div>`}</div>`;
}

function renderDashboard(hero) {
  const bigPortrait = `<div class="portrait-stage">
    ${imageTag(hero.portrait, `Портрет ${hero.name}`, 'portrait-feature')}
    <div class="portrait-caption"><span>${ORIGINS[hero.edition][hero.origin].name} · ${hero.level} уровень</span><strong>${esc(hero.name)}</strong>
      <div class="health-bar" role="meter" aria-label="Хиты" aria-valuenow="${hero.hp}" aria-valuemin="0" aria-valuemax="${hero.maxHp}"><span style="--health:${hero.hp / hero.maxHp * 100}%"></span></div>
      <span>${hero.hp} / ${hero.maxHp} хитов · ${hero.temp} временных</span></div>
  </div>`;
  return `<div class="dashboard design-b">${sheetHeader(hero)}<div class="dashboard-grid"><div>${bigPortrait}${heroStatus(hero)}</div>
    <div class="dashboard-content">${sectionNav()}${state.section === 'main'
      ? part('Характеристики', abilityBlock(hero)) + vitals(hero) +
        `<div class="details-grid">${part('Готовые действия', attacks(hero))}${part('Ресурсы', resourceList(hero) + slotSummary(hero))}</div>
        <div class="details-grid">${part('Навыки', skillRows(hero))}${part('Спасброски и владения', saves(hero) + `<p class="small-copy">${proficiency(hero)}</p>`)}</div>`
      : `<div class="details-grid">${activeSection(hero)}</div>`}</div></div></div>`;
}

function renderHybrid(hero) {
  const aside = `<div class="hybrid-identity">${vitals(hero, true)}${imageTag(hero.portrait, `Портрет ${hero.name}`, 'portrait-feature')}</div>`;
  const center = state.section === 'main'
    ? part('Действия и атаки', attacks(hero)) + part('Проверки навыков', skillRows(hero,
      [...new Set([...hero.skills, 'Внимательность', 'Скрытность'])]) +
      `<details class="all-checks"><summary>Все навыки</summary>${skillRows(hero)}</details>`)
    : activeSection(hero);
  const right = part('Классовые ресурсы', resourceList(hero)) + part('Спасброски', saves(hero)) +
    part('Владения', `<p class="small-copy">${proficiency(hero)}</p>`);
  return `<div class="hybrid design-c">${sheetHeader(hero)}${abilityBlock(hero)}${heroStatus(hero)}${sectionNav()}
    <div class="hybrid-grid"><aside>${aside}</aside><div>${center}</div><aside>${right}</aside></div></div>`;
}

function openCompact(hero) {
  inspect('Компактный лист', `<div class="compact">${sheetHeader(hero)}${vitals(hero, true)}
    ${part('Доступные действия', attacks(hero))}${resourceList(hero)}</div>`);
}

function openLevel(hero) {
  const wizard = hero.classId === 'wizard';
  const next = hero.level + 1;
  const fixed = Math.max(1, CLASSES[hero.classId].die / 2 + 1 + MOD(hero.scores.con) +
    (ORIGINS[hero.edition][hero.origin].extraHit || 0));
  const features = next === 4 ? 'Повышение характеристик или черта'
    : wizard ? hero.edition === '2014' ? 'Магическая традиция · Воплощение' : 'Учёный · компетентность в одном навыке Интеллекта'
    : hero.edition === '2024' ? 'Всплеск действий и Тактический ум' : 'Всплеск действий';
  const choices = next === 4 ? ['Повысить Интеллект', 'Посмотреть варианты черт']
    : wizard ? hero.edition === '2014' ? ['Воплощение'] : ['Анализ', 'Магия', 'История'] : ['Всплеск действий'];
  const spells = wizard ? next === 4 ? 'Два новых заклинания в книге · четыре заговора · ячейки 4/I и 3/II'
    : 'Два новых заклинания в книге · три ячейки I' : 'Заклинания на этом уровне отсутствуют';
  inspect('Повышение уровня', `<p class="eyebrow">D&amp;D ${hero.edition} · ${CLASSES[hero.classId].name}</p>
    <div class="milestone"><strong>${hero.level}</strong><span>→</span><strong>${next}</strong></div>
    <dl class="facts"><div><dt>Новые особенности</dt><dd>${features}</dd></div><div><dt>Хиты</dt><dd>${hero.maxHp} → ${hero.maxHp + fixed} · фиксированное значение</dd></div>
    <div><dt>Кости хитов</dt><dd>+ 1к${CLASSES[hero.classId].die}</dd></div><div><dt>Магия</dt><dd>${spells}</dd></div></dl>
    <div class="level-choices">${choices.map(choice => action(choice, 'level-choice', choice, state.levelChoice === choice ? 'primary' : 'secondary')).join('')}</div>
    <div class="level-result"><strong>Итоговый предпросмотр</strong><p>${state.levelChoice ? esc(state.levelChoice) + ' · ' : ''}Уровень ${next}, максимум хитов ${hero.maxHp + fixed}, бонус мастерства ${SIGN(prof(next))}.</p></div>
    <p class="muted">Выбор остаётся в предпросмотре.</p>`);
}

function renderSheet() {
  const chosen = route();
  document.querySelectorAll('[data-concept]').forEach(link => {
    if (link.dataset.concept === chosen) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  studio.innerHTML = ({ a: renderClassic, b: renderDashboard, c: renderHybrid })[chosen](state.hero);
}

const STEPS = {
  edition: ['Редакция', 'Выберите версию, принятую в кампании.'],
  identity: ['Имя и портрет', 'Загрузите изображение с устройства или возьмите портрет Миры.'],
  origin: ['Происхождение', 'Выберите происхождение и посмотрите, откуда берутся его особенности.'],
  class: ['Класс', 'Класс определяет кость хитов, спасброски и доступ к заклинаниям.'],
  background: ['Предыстория', 'Предыстория даёт навыки и другие владения. В 2024 году она также задаёт повышение характеристик и черту происхождения.'],
  scores: ['Характеристики', 'Распределите стандартный набор или потратьте до 27 очков.'],
  skills: ['Навыки', 'Добавьте два навыка класса. Предыстория и происхождение внесены отдельно.'],
  proficiencies: ['Владения', 'Проверьте владения класса, предыстории и происхождения.'],
  traits: ['Особенности', 'Посмотрите первые способности и завершите доступные выборы.'],
  magic: ['Заклинания', 'Книга, подготовка и заклинания происхождения видны отдельно.'],
  equipment: ['Снаряжение', 'Выберите демонстрационный набор или подготовьте закупку.'],
  biography: ['Биография', 'Запишите, чего добивается герой и что он уже знает.'],
  review: ['Проверка', 'Проверьте решения перед открытием листа.'],
};

function stepOrder(edition) {
  const identity = ['edition', 'identity'];
  const origin = edition === '2014' ? ['origin', 'class', 'scores', 'background'] : ['class', 'origin', 'background', 'scores'];
  return [...identity, ...origin, 'skills', 'proficiencies', 'traits', 'magic', 'equipment', 'biography', 'review'];
}

function choose(field, values, active) {
  return `<div class="choice-grid">${Object.entries(values).map(([id, option]) =>
    `<button type="button" class="choice-card" data-action="pick" data-field="${field}" data-value="${id}" aria-pressed="${active === id}"><strong>${option.name}</strong><span>${option.description || option.intro}</span></button>`
  ).join('')}</div>`;
}

function renderPortrait(draft) {
  return `<div class="portrait-edit">
    <div><label for="hero-name">Имя персонажа</label><input id="hero-name" name="name" maxlength="70" autocomplete="off" value="${esc(draft.name)}" placeholder="Например, Мира Ясень">
    <div class="drop-area" data-image-drop="portrait"><label for="portrait-file">Выбрать или перетащить портрет</label>
      <input id="portrait-file" type="file" name="portrait" accept="image/png,image/jpeg,image/webp">
      <small>PNG, JPEG или WebP · до 8 МБ</small></div>
    <div class="inline-actions">${action('Использовать портрет Миры', 'sample-portrait')}
      ${draft.portrait ? action('Обрезать портрет', 'crop', 'portrait') + action('Убрать портрет', 'remove-image', 'portrait') : ''}</div>
    <div class="token-row">${imageTag(draft.token || draft.portrait, 'Предпросмотр токена', 'token-image')}
      <div><label for="token-file">Загрузить отдельный токен</label><input id="token-file" type="file" name="token" accept="image/png,image/jpeg,image/webp"></div></div>
    <div class="inline-actions">${draft.portrait ? action('Сделать токен из портрета', 'crop', 'token-from-portrait') : ''}
      ${draft.token ? action('Убрать отдельный токен', 'remove-image', 'token') : ''}</div></div>
    ${imageTag(draft.portrait, 'Предпросмотр портрета', 'builder-portrait')}</div>`;
}

function scoreFields(draft) {
  const origin = ORIGINS[draft.edition]?.[draft.origin];
  const background = BACKGROUNDS[draft.edition]?.[draft.background];
  const pointTotal = Object.values(draft.scores).reduce((total, value) => total + (pointCost(value) || 0), 0);
  return `<label for="score-method">Способ</label>
    <select id="score-method" name="method"><option value="array"${draft.method === 'array' ? ' selected' : ''}>Стандартный набор</option>
    <option value="points"${draft.method === 'points' ? ' selected' : ''}>Покупка за 27 очков</option></select>
    <p class="muted" id="score-budget">${draft.method === 'points' ? `Осталось ${27 - pointTotal} из 27 очков.` : '15, 14, 13, 12, 10 и 8 · каждое число один раз.'}</p>
    <div class="score-fields">${ABILITIES.map(([key, name]) =>
      `<label>${name}
      ${draft.method === 'array' ? `<select name="score-${key}"><option value="">Не выбрано</option>
      ${STANDARD_ARRAY.map(value => `<option value="${value}" ${draft.scores[key] === value ? 'selected' : ''}>${value}</option>`).join('')}</select>`
      : `<input type="number" step="1" min="8" max="15" name="score-${key}" value="${draft.scores[key] ?? 8}">`}
      <small>${origin?.bonus?.[key] ? `+${origin.bonus[key]} от происхождения` : 'Базовое значение'}</small></label>`
    ).join('')}</div>
    ${background?.abilities ? `<fieldset class="bonuses"><legend>Повышения от предыстории</legend>
    <p class="muted">Распределите +2 и +1 между двумя характеристиками или +1 между всеми тремя.</p>
    <div class="score-fields">${background.abilities.map(key => `<label>${labels.get(key)}<select name="bonus-${key}">
      ${[0, 1, 2].map(value => `<option value="${value}"${(draft.bonuses[key] || 0) === value ? ' selected' : ''}>+${value}</option>`).join('')}
      </select></label>`).join('')}</div></fieldset>` : ''}`;
}

function optionSet(name, heading, entries, selected) {
  return `<fieldset class="option-set"><legend>${heading}</legend><div class="check-options">${entries.map(([key, label]) =>
    `<label><input type="checkbox" name="${name}" value="${esc(key)}"${selected.includes(key) ? ' checked' : ''}> ${esc(label)}</label>`
  ).join('')}</div></fieldset>`;
}

function skillOptions(draft) {
  const existing = [...ORIGINS[draft.edition][draft.origin].skills, ...BACKGROUNDS[draft.edition][draft.background].skills];
  return `<p>Уже добавлены <strong>${existing.map(esc).join(', ') || '—'}</strong></p>` +
    optionSet('skills', 'Два навыка класса', CLASSES[draft.classId].skills.filter(name => !existing.includes(name)).map(name => [name, name]), draft.skills);
}

function requiredSpellCount(draft) {
  return draft.edition === '2024' ? 4 : Math.max(1, MOD(effectiveScores(draft).int) + 1);
}

function renderMagicBuilder(draft) {
  const caster = draft.classId === 'wizard';
  const cantrips = SPELLS.filter(spell => spell.level === 0).map(spell => [spell.id, spell.name]);
  const first = SPELLS.filter(spell => spell.level === 1).map(spell => [spell.id, spell.name]);
  const sage = draft.edition === '2024' && draft.background === 'sage';
  const ancestry = draft.origin === 'elf' ? draft.edition === '2014' ? `<label for="elf-cantrip">Заговор высшего эльфа</label>
    <select id="elf-cantrip" name="elfCantrip"><option value="">Выберите заговор</option>${cantrips.map(([id, name]) =>
      `<option value="${id}"${draft.elfCantrip === id ? ' selected' : ''}>${name}</option>`).join('')}</select>`
    : '<p>Высший эльф получает заговор «Фокусы» от наследия. В этом примере он использует Интеллект.</p>' : '';
  return `${ancestry}${caster ? optionSet('cantrips', 'Три заговора класса', cantrips, draft.cantrips) +
    optionSet('spellbook', 'Шесть заклинаний I уровня в книге', first, draft.spellbook) +
    optionSet('prepared', `Подготовка · выберите ${requiredSpellCount(draft)} из книги`, first, draft.prepared)
    : '<p>У воина 1-го уровня нет классовых заклинаний.</p>'}
    ${sage ? optionSet('giftCantrips', 'Посвящённый в магию · два заговора', cantrips, draft.giftCantrips) +
      `<label for="gift-spell">Посвящённый в магию · заклинание I уровня</label>
      <select id="gift-spell" name="giftSpell"><option value="">Выберите заклинание</option>${first.map(([id, name]) =>
        `<option value="${id}"${draft.giftSpell === id ? ' selected' : ''}>${name}</option>`).join('')}</select>` : ''}`;
}

function reviewDraft(draft) {
  const hero = makeHero(draft);
  return `${sheetHeader(hero, true)}
    ${vitals(hero, true)}<dl class="facts">
    <div><dt>Характеристики</dt><dd>${ABILITIES.map(([id, , short]) => `${short} ${hero.scores[id]}`).join(' · ')}</dd></div>
    <div><dt>Навыки</dt><dd>${hero.skills.map(esc).join(', ')}</dd></div>
    <div><dt>Способности</dt><dd>${text(hero.trait, 'Классовые способности 1-го уровня')}</dd></div>
    <div><dt>Подготовка</dt><dd>${hero.prepared.map(id => spellFor(id).name).join(', ') || 'Классовых заклинаний нет'}</dd></div>
    <div><dt>Снаряжение</dt><dd>${hero.equipment.join(', ') || 'Фонд закупки'} · ${esc(hero.money)}</dd></div>
    <div><dt>Биография</dt><dd class="prose">${text(hero.biography, 'Пока без биографии')}</dd></div></dl>`;
}

function wizardCopy(step, draft) {
  const wizard = draft.classId === 'wizard';
  switch (step) {
    case 'edition': return choose('edition', {
      '2014': { name: 'D&D 2014', description: 'SRD 5.1 · повышения от происхождения, подготовка волшебника по Интеллекту.' },
      '2024': { name: 'D&D 2024', description: 'SRD 5.2.1 · повышения и черта от предыстории, подготовка по таблице класса.' },
    }, draft.edition);
    case 'identity': return renderPortrait(draft);
    case 'origin': return choose('origin', ORIGINS[draft.edition], draft.origin);
    case 'class': return choose('classId', CLASSES, draft.classId);
    case 'background': return choose('background', BACKGROUNDS[draft.edition], draft.background);
    case 'scores': return scoreFields(draft);
    case 'skills': return skillOptions(draft);
    case 'proficiencies': return `<dl class="facts"><div><dt>Спасброски</dt><dd>${CLASSES[draft.classId].saves.map(key => labels.get(key)).join(', ')}</dd></div>
      <div><dt>Оружие и броня</dt><dd>${proficiency(draft)}</dd></div>
      <div><dt>Инструменты</dt><dd>${draft.background === 'sage' ? 'Набор каллиграфа' : draft.background === 'soldier' ? 'Игровой набор (кубики)' : 'У Послушника нет владения инструментами от предыстории'}</dd></div></dl>
      ${draft.edition === '2014' ? optionSet('languages', 'Послушник · выберите два языка', ['Драконий', 'Дварфийский', 'Небесный', 'Орочий'].map(language => [language, language]), draft.languages) : ''}`;
    case 'traits': return wizard
      ? `<dl class="facts"><div><dt>1-й уровень</dt><dd>Использование заклинаний · Магическое восстановление</dd></div>
      <div><dt>Подкласс</dt><dd>${draft.edition === '2014' ? 'Магическая традиция на 2-м уровне' : 'Подкласс на 3-м уровне'}</dd></div></dl>`
      : choose('trait', {
        'Оборона': { name: 'Оборона', description: '+1 КД, пока на герое доспехи.' },
        'Дуэлянт': { name: 'Дуэлянт', description: '+2 к урону при соблюдении условий стиля.' },
      }, draft.trait) + (draft.edition === '2024' ? optionSet('mastery', 'Освоение · выберите три вида оружия', ['Длинный меч', 'Двуручный меч', 'Булава', 'Дротик'].map(name => [name, name]), draft.mastery) : '');
    case 'magic': return renderMagicBuilder(draft);
    case 'equipment': return choose('equipment', {
      kit: { name: 'Набор для примера', description: CLASSES[draft.classId].equipment.join(' · ') + '. Состав и валюту издания можно проверить в полной реализации.' },
      gold: { name: 'Фонд закупки', description: draft.edition === '2014' ? 'Разыграть стартовую сумму по кости класса.' : 'Золото класса и предыстории для последующей закупки.' },
    }, draft.equipment) + (draft.equipment ? `<p class="wallet"><strong>Кошелёк</strong> ${draft.equipmentCoins} зм</p>` : '');
    case 'biography': return `<label for="bio">Биография</label><textarea id="bio" name="biography" maxlength="2000" rows="5">${esc(draft.biography)}</textarea>
      <label for="draft-notes">Заметки</label><textarea id="draft-notes" name="notes" maxlength="2000" rows="3">${esc(draft.notes)}</textarea>`;
    case 'review': return reviewDraft(draft);
    default: return '';
  }
}

function completeDraft() {
  return { ...newDraft(), languages: [], mastery: [], giftCantrips: [], giftSpell: '', elfCantrip: '' };
}

function loadDraft() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
    return saved?.draft ? { draft: { ...completeDraft(), ...saved.draft }, step: saved.step } : null;
  } catch {
    return null;
  }
}

function saveDraft() {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ draft: state.draft, step: state.step }));
    return true;
  } catch {
    return false;
  }
}

function renderBuilder(focusTitle = false) {
  const order = stepOrder(state.draft.edition);
  const current = order[state.step];
  const [title, intro] = STEPS[current];
  const previewPast = BACKGROUNDS[state.draft.edition]?.[state.draft.background]?.name;
  const ancestry = ORIGINS[state.draft.edition]?.[state.draft.origin]?.name;
  studio.innerHTML = `<div class="builder">
    <aside class="step-rail"><h2>Создание героя</h2>
    <ol>${order.map((step, index) => `<li>${index <= state.step
      ? `<button type="button" data-action="go-step" data-value="${index}"${index === state.step ? ' aria-current="step"' : ''}>
        <span>${index < state.step ? '✓' : index + 1}</span> ${STEPS[step][0]}</button>`
      : `<div><span>${index + 1}</span> ${STEPS[step][0]}</div>`}</li>`).join('')}</ol></aside>
    <section class="builder-content">
      <p class="eyebrow">${state.draft.edition ? `D&amp;D ${state.draft.edition} · ` : ''}Шаг ${state.step + 1} из ${order.length}</p>
      <h1 tabindex="-1">${title}</h1><p class="builder-intro">${intro}</p>
      <div id="step-content">${wizardCopy(current, state.draft)}</div>
      <p class="builder-error" role="alert"${state.error ? '' : ' hidden'}>${esc(state.error)}</p>
      <div class="builder-nav">
      ${state.step > 0 ? action('Назад', 'back-step') : action('Вернуться к листу', 'return-sheet')}
      ${action('Сохранить черновик', 'save-draft')}
      ${action(current === 'review' ? 'Открыть лист героя' : 'Далее', 'next-step', '', 'primary')}</div>
    </section>
    <aside class="builder-preview">
      ${imageTag(state.draft.portrait, 'Портрет черновика', 'preview-portrait')}
      <div><h2 id="preview-name">${text(state.draft.name, 'Новый герой')}</h2><p>${[CLASSES[state.draft.classId]?.name, ancestry, previewPast].filter(Boolean).join(' · ') || 'Лист заполнится по мере выбора.'}</p>
      ${Object.keys(state.draft.scores).length ? `<div class="mini-scores">${ABILITIES.map(([key, , short]) => {
        const score = effectiveScores(state.draft)[key];
        return `<div><span>${short}</span><strong>${score || '—'}</strong></div>`;
      }).join('')}</div>` : ''}</div>
    </aside></div>`;
  if (focusTitle) studio.querySelector('h1').focus();
}

function validate(step, draft) {
  const required = { edition: 'Выберите редакцию.', classId: 'Выберите класс.', origin: 'Выберите происхождение.', background: 'Выберите предысторию.' };
  const field = step === 'class' ? 'classId' : step;
  if (required[field]) return draft[field] ? '' : required[field];
  if (step === 'identity' && !draft.name.trim()) return 'Введите имя героя.';
  if (step === 'scores') {
    const values = ABILITIES.map(([id]) => draft.scores[id] ?? (draft.method === 'points' ? 8 : 0));
    if (draft.method === 'array' && STANDARD_ARRAY.some(value => !values.includes(value))) return 'Укажите каждое значение стандартного набора ровно один раз.';
    if (draft.method === 'points' && (values.some(value => pointCost(value) === undefined) ||
      values.reduce((total, value) => total + pointCost(value), 0) > 27)) return 'Используйте целые значения от 8 до 15 и бюджет до 27 очков.';
    if (draft.edition === '2024') {
      const scores = BACKGROUNDS[draft.edition][draft.background].abilities.map(id => draft.bonuses[id] || 0).sort();
      if (!['0,1,2', '1,1,1'].includes(scores.join(','))) return 'Распределите ровно три бонусных очка по схеме +2/+1 или +1/+1/+1.';
    }
    ABILITIES.forEach(([key], index) => { draft.scores[key] = values[index]; });
  }
  if (step === 'skills' && draft.skills.length !== 2) return 'Выберите ровно два навыка класса.';
  if (step === 'proficiencies' && draft.edition === '2014' && draft.languages.length !== 2) return 'Выберите два языка Послушника.';
  if (step === 'traits' && draft.classId === 'fighter') {
    if (!draft.trait) return 'Выберите стиль боя.';
    if (draft.edition === '2024' && draft.mastery.length !== 3) return 'Выберите три вида оружия.';
  }
  if (step === 'magic') {
    if (draft.origin === 'elf' && draft.edition === '2014' && !draft.elfCantrip) return 'Выберите эльфийский заговор.';
    if (draft.classId === 'wizard' && (draft.cantrips.length !== 3 || draft.spellbook.length !== 6 ||
      draft.prepared.length !== requiredSpellCount(draft) || draft.prepared.some(id => !draft.spellbook.includes(id)))) {
      return 'Укажите три заговора, шесть заклинаний в книге и нужное число подготовленных заклинаний из этой книги.';
    }
    if (draft.edition === '2024' && draft.background === 'sage' && (draft.giftCantrips.length !== 2 || !draft.giftSpell)) return 'Выберите два заговора и одно заклинание для черты происхождения.';
  }
  if (step === 'equipment' && !draft.equipment) return 'Выберите набор или фонд закупки.';
  return '';
}

function builderPick(field, selected) {
  const draft = state.draft;
  if (draft[field] === selected) return;
  if (field === 'edition') {
    state.draft = { ...completeDraft(), edition: selected, name: draft.name, portrait: draft.portrait, token: draft.token, biography: draft.biography, notes: draft.notes };
  } else {
    draft[field] = selected;
    if (['classId', 'origin', 'background'].includes(field)) {
      draft.skills = [];
      draft.cantrips = [];
      draft.spellbook = [];
      draft.prepared = [];
      draft.giftCantrips = [];
      draft.giftSpell = '';
      draft.elfCantrip = '';
    }
    if (field === 'classId') {
      draft.trait = '';
      draft.mastery = [];
      draft.equipment = '';
      draft.equipmentCoins = 0;
    }
    if (field === 'background') draft.bonuses = {};
    if (field === 'equipment') {
      draft.equipmentCoins = selected === 'kit' ? 0
        : draft.edition === '2024' ? (draft.classId === 'wizard' ? 55 : 155) + 50
        : Array.from({ length: draft.classId === 'wizard' ? 4 : 5 }, () => 1 + Math.floor(Math.random() * 4)).reduce((sum, roll) => sum + roll, 0) * 10;
    }
  }
  state.error = '';
  renderBuilder();
  studio.querySelector(`[data-field="${field}"][aria-pressed="true"]`)?.focus();
}

function nextStep() {
  const draft = state.draft;
  const order = stepOrder(draft.edition);
  const error = order.slice(0, state.step + 1).map(step => ({ step, error: validate(step, draft) })).find(item => item.error);
  if (error) {
    state.step = order.indexOf(error.step);
    state.error = error.error;
    renderBuilder(true);
    return;
  }
  state.error = '';
  if (state.step < order.length - 1) {
    state.step++;
    renderBuilder(true);
  } else {
    state.hero = makeHero(draft);
    saveDraft();
    state.draft = null;
    state.section = 'main';
    renderSheet();
    studio.querySelector('h1').scrollIntoView();
    showNotice('Лист героя открыт. Изменения хранятся в этой вкладке.');
  }
}

function openDraft(resume) {
  const saved = resume ? loadDraft() : null;
  state.draft = saved?.draft || completeDraft();
  state.step = saved?.step || 0;
  state.error = '';
  if (dialog.open) dialog.close();
  renderBuilder(true);
  window.scrollTo(0, 0);
}

function scaleCanvas(img, width, height, imageSettings = {}) {
  const stage = document.createElement('canvas');
  stage.width = width;
  stage.height = height;
  const context = stage.getContext('2d');
  if (!context) throw Error('Холст недоступен.');
  const zoom = imageSettings.zoom || 1;
  const scale = Math.max(width / img.width, height / img.height) * zoom;
  const finalX = img.width * scale;
  const finalY = img.height * scale;
  const x = (width - finalX) / 2 + (finalX - width) * (imageSettings.x || 0) / 200;
  const y = (height - finalY) / 2 + (finalY - height) * (imageSettings.y || 0) / 200;
  context.drawImage(img, x, y, finalX, finalY);
  return stage.toDataURL('image/webp', 0.88);
}

async function loadPicture(file, kind) {
  if (!file || !state.draft) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    showNotice('Выберите PNG, JPEG или WebP до 8 МБ.');
    return;
  }
  const draft = state.draft;
  const img = new Image();
  const link = URL.createObjectURL(file);
  try {
    img.src = link;
    await img.decode();
    if (draft !== state.draft) return;
    const ratio = Math.min(1, 1200 / Math.max(img.width, img.height));
    const data = scaleCanvas(img, Math.max(1, Math.round(img.width * ratio)), Math.max(1, Math.round(img.height * ratio)));
    openCrop(kind, data);
  } catch {
    showNotice('Изображение не открылось. Попробуйте другой файл.');
  } finally {
    URL.revokeObjectURL(link);
  }
}

async function openCrop(kind, source) {
  const img = new Image();
  img.src = source;
  try {
    await img.decode();
  } catch {
    showNotice('Не удалось открыть изображение.');
    return;
  }
  if (!state.draft) return;
  const target = kind === 'portrait' ? 'portrait' : 'token';
  state.image = { img, target, settings: { zoom: 1, x: 0, y: 0 } };
  inspect(target === 'portrait' ? 'Обрезка портрета' : 'Изображение токена', `<div class="crop-grid">
      <img id="crop-preview" alt="Предпросмотр обрезки">
      <div>
        <label for="crop-zoom">Масштаб</label><input id="crop-zoom" type="range" min="1" max="3" step=".05" value="1" data-crop="zoom">
        <label for="crop-x">По горизонтали</label><input id="crop-x" type="range" min="-100" max="100" step="1" value="0" data-crop="x">
        <label for="crop-y">По вертикали</label><input id="crop-y" type="range" min="-100" max="100" step="1" value="0" data-crop="y">
        ${action('Применить обрезку', 'accept-crop', '', 'primary')}
      </div></div>`);
  renderCrop();
}

function renderCrop() {
  const { img, target, settings } = state.image;
  document.querySelector('#crop-preview').src = scaleCanvas(img, 420, target === 'portrait' ? 490 : 420, settings);
}

function setStep(step) {
  state.step = Number(step);
  state.error = '';
  renderBuilder(true);
}

function inspectRoll(key, value, hero) {
  if (key === 'skill') {
    const skill = SKILLS.find(entry => entry[0] === value);
    const trained = hero.skills.includes(value);
    const rank = hero.expert === value ? 2 : trained ? 1 : 0;
    roll(value, skillModifier(hero, value, skill[1]), `${labels.get(skill[1])} ${SIGN(MOD(hero.scores[skill[1]]))}${rank ? ` · ${rank === 2 ? 'Компетентность' : 'Владение'} +${rank * prof(hero.level)}` : ''}`);
  } else if (key === 'attack') {
    const entry = attackEntries(hero).find(item => item[0] === value);
    if (entry) roll(value, entry[2], `Модификатор характеристики ${SIGN(entry[2] - prof(hero.level))} + владение ${prof(hero.level)}.`);
  } else if (key === 'manual') {
    roll('Ручной бросок', 0, 'Без модификатора.');
  } else {
    const bonus = MOD(hero.scores[value]);
    const save = key === 'save';
    const trained = save && CLASSES[hero.classId].saves.includes(value);
    roll((save ? 'Спасбросок · ' : '') + labels.get(value), bonus + (trained ? prof(hero.level) : 0),
      `Характеристика ${hero.scores[value]} · модификатор ${SIGN(bonus)}${trained ? ` · владение +${prof(hero.level)}` : ''}.`);
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action: key, value, field } = button.dataset;
  const hero = state.hero;

  switch (key) {
    case 'builder':
      if (state.draft) return;
      if (loadDraft()) inspect('Создание персонажа', `<p>В этой вкладке есть сохранённый черновик.</p>
        <div class="inline-actions">${action('Продолжить черновик', 'open-draft', 'resume', 'primary')}${action('Начать заново', 'open-draft')}</div>`);
      else openDraft(false);
      break;
    case 'open-draft': openDraft(value === 'resume'); break;
    case 'return-sheet': state.draft = null; renderSheet(); break;
    case 'next-step': nextStep(); break;
    case 'back-step': setStep(state.step - 1); break;
    case 'go-step': setStep(value); break;
    case 'pick': builderPick(field, value); break;
    case 'save-draft': showNotice(saveDraft() ? 'Черновик сохранён в этой вкладке.' : 'Хранилище вкладки недоступно. Черновик открыт на странице.'); break;
    case 'sample-portrait': state.draft.portrait = PORTRAIT; renderBuilder(); break;
    case 'remove-image': state.draft[value] = null; renderBuilder(); break;
    case 'crop': void openCrop(value, state.draft.portrait); break;
    case 'accept-crop': {
      const { img, target, settings } = state.image;
      state.draft[target] = scaleCanvas(img, target === 'portrait' ? 540 : 320, target === 'portrait' ? 630 : 320, settings);
      state.image = null;
      dialog.close();
      renderBuilder();
      showNotice(target === 'portrait' ? 'Портрет обновлён.' : 'Изображение токена обновлено.');
      break;
    }
    case 'compact': openCompact(hero); break;
    case 'demo': dialog.close(); state.hero = DEMO; state.section = 'main'; renderSheet(); break;
    case 'section':
      state.section = value;
      renderSheet();
      studio.querySelector('[aria-pressed="true"][data-action="section"]')?.focus();
      break;
    case 'item': {
      const item = ITEMS[value];
      inspect(esc(value), `<p class="eyebrow">${item.type}</p><p><strong>${item.stat}</strong></p><p>${item.text}</p>`);
      break;
    }
    case 'spell': {
      const spell = spellFor(value);
      const concentration = spell.id === 'sleep' ? hero.edition === '2024' : spell.focus;
      const range = spell.id === 'sleep' ? (hero.edition === '2024' ? '60 фт.' : '90 фт.') : spell.range;
      inspect(spell.name, `<p class="eyebrow">${roman(spell.level)} · ${spell.school}</p><p>${spell.text}</p><dl class="facts">
        <div><dt>Дальность</dt><dd>${range}</dd></div><div><dt>Цель</dt><dd>${spell.target}</dd></div>
        <div><dt>Концентрация</dt><dd>${concentration ? 'Да' : 'Нет'}</dd></div><div><dt>Действие</dt><dd>${spell.action}</dd></div></dl>`);
      break;
    }
    case 'manual':
    case 'save':
    case 'skill':
    case 'ability':
    case 'attack': inspectRoll(key, value, hero); break;
    case 'level': state.levelChoice = ''; openLevel(hero); break;
    case 'level-choice': state.levelChoice = value; openLevel(hero); break;
    case 'close': dialog.close(); break;
    default: break;
  }
});

document.addEventListener('input', event => {
  const { name, value, dataset } = event.target;
  if (dataset.crop && state.image) {
    state.image.settings[dataset.crop] = Number(value);
    renderCrop();
  }
  if (state.draft && ['name', 'biography', 'notes'].includes(name)) {
    state.draft[name] = value;
    if (name === 'name') studio.querySelector('#preview-name').textContent = value.trim() || 'Новый герой';
  }
});

document.addEventListener('change', event => {
  if (!state.draft) return;
  const { name, value, type, files } = event.target;
  if (!name) return;
  if (type === 'file') {
    void loadPicture(files[0], name);
  } else if (type === 'checkbox') {
    state.draft[name] = [...studio.querySelectorAll(`input[name="${name}"]:checked`)].map(input => input.value);
  } else if (name.startsWith('score-') || name.startsWith('bonus-')) {
    const [group, ability] = name.split('-');
    state.draft[group === 'score' ? 'scores' : 'bonuses'][ability] = Number(value);
    renderBuilder();
    studio.querySelector(`[name="${name}"]`)?.focus();
  } else if (name === 'method') {
    state.draft.method = value;
    state.draft.scores = {};
    renderBuilder();
    studio.querySelector('#score-method')?.focus();
  } else {
    state.draft[name] = value;
  }
});

document.addEventListener('dragover', event => {
  const drop = event.target.closest('[data-image-drop]');
  if (drop) {
    event.preventDefault();
    drop.classList.add('drop-hover');
  }
});
document.addEventListener('dragleave', event => {
  const drop = event.target.closest('[data-image-drop]');
  if (drop && !drop.contains(event.relatedTarget)) drop.classList.remove('drop-hover');
});
document.addEventListener('drop', event => {
  const drop = event.target.closest('[data-image-drop]');
  if (drop) {
    event.preventDefault();
    drop.classList.remove('drop-hover');
    void loadPicture(event.dataTransfer.files[0], drop.dataset.imageDrop);
  }
});
window.addEventListener('hashchange', () => {
  if (state.draft) {
    saveDraft();
    state.draft = null;
  }
  state.section = 'main';
  renderSheet();
});
renderSheet();
