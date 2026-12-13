import { preset, type Spec } from './tactics';
import {
  appearance,
  lookKeys,
  looks,
  collection,
  type Monster,
  type Power,
  effects,
  power,
  limits,
  describe,
  validProfile,
} from './powers';
export const numeric = {
  max: ['ОЗ', 1, 500],
  ac: ['КД', 1, 30],
  dex: ['ЛОВ', -5, 10],
  con: ['ТЕЛ', -5, 10],
  speed: ['Футы', 5, 60],
  hit: ['Атака', -5, 20],
  damage: ['Кость', 2, 20],
  mod: ['Урон', -5, 20],
} as const;
export const fields = Object.keys(numeric) as (keyof typeof numeric)[];
export const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function validStats(s: Omit<Spec, 'x' | 'z'>) {
  return (
    !!s &&
    ['wolf', 'yan', 'mira'].includes(s.form) &&
    typeof s.name === 'string' &&
    s.name.trim().length > 0 &&
    s.name.length <= 24 &&
    fields.every((k) => Number.isInteger(s[k]) && s[k] >= numeric[k][1] && s[k] <= numeric[k][2]) &&
    s.speed % 5 === 0 &&
    (s.look === undefined ||
      s.look === '' ||
      (typeof s.look === 'string' && Object.hasOwn(looks, s.look) && looks[s.look].form === s.form)) &&
    (s.profile === undefined || validProfile(s.profile))
  );
}
const base = (form: Spec['form']) => preset(form, { x: 0, z: 0 });
const stock = collection(base),
  key = 'everdoor.ford.v3.bestiary';
const forms = { wolf: 'Волк', yan: 'Страж', mira: 'Чародейка' };
const modelName = (m: Monster) => {
  const look = appearance(m);
  return look ? looks[look].name : forms[m.form];
};
const options = (form: Monster['form']) =>
  Object.fromEntries([
    ['', 'Базовая'],
    ...lookKeys.filter((k) => looks[k].form === form).map((k) => [k, looks[k].name]),
  ]);
const button = (id: string, label: string, active = false) =>
  `<button type="button" data-book="${id}" class="${active ? 'on' : ''}">${label}</button>`;
const text = (k: string, title: string, v: string, n: number) =>
  `<label>${title}<input required data-k="${k}" maxlength="${n}" value="${esc(v)}"></label>`;
function select(k: string, title: string, v: string, options: Record<string, string>) {
  return `<label>${title}<select data-k="${k}">${Object.entries(options)
    .map(([id, label]) => `<option value="${id}" ${v === id ? 'selected' : ''}>${label}</option>`)
    .join('')}</select></label>`;
}
function number(k: string, v: number, [title, min, max]: readonly [string, number, number]) {
  return `<label>${title}<input required type="number" step="${['range', 'size', 'speed'].includes(k) ? 5 : 1}" data-k="${k}" min="${min}" max="${max}" value="${v}"></label>`;
}
function ability(p: Power, i: number, opened: boolean) {
  return `<details data-index="${i}" ${opened ? 'open' : ''}><summary></summary><div class="line">${text('name', 'Способность', p.name, 28)}${select('effect', 'Эффект', p.effect, effects)}${select('area', 'Форма', p.area, { single: 'Цель', burst: 'Круг', cone: 'Конус' })}${select('bonus', 'Цена', String(p.bonus), { false: 'Действие', true: 'Бонус' })}</div><div class="numbers">${select('save', 'Спас.', p.save, { dex: 'ЛОВ', con: 'ТЕЛ' })}${(Object.keys(limits) as (keyof typeof limits)[]).map((k) => number(k, p[k], limits[k])).join('')}</div>${button('drop-' + i, 'Убрать способность')}</details>`;
}
export function bestiary(deploy: (m: Monster, replace: boolean) => boolean) {
  const dialog = document.createElement('dialog');
  dialog.id = 'codexBook';
  document.body.append(dialog);
  let list: Monster[] = [],
    removed: Monster | undefined,
    slot = -1,
    draft: Monster,
    dirty = false,
    editing = false,
    broken = false;
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(value) || !value.every((v) => validStats(v) && validProfile(v.profile))) throw Error();
    list = value;
  } catch {
    broken = true;
  }
  const all = () => [...list, ...stock];
  function save(next: Monster[]) {
    if (broken || next.length > 120)
      return message(broken ? 'Библиотека повреждена. Запись отключена.' : 'Достигнут предел 120 существ.');
    try {
      localStorage.setItem(key, JSON.stringify(next));
      list = next;
      return true;
    } catch {
      return message('Не удалось записать библиотеку браузера');
    }
  }
  const find = (id: string) => dialog.querySelector<HTMLElement>('#' + id)!;
  function message(s: string) {
    find('bookMessage').textContent = s;
    return false;
  }
  function browse() {
    const q = (find('bookQuery') as HTMLInputElement).value.toLowerCase().trim();
    find('bookList').innerHTML =
      all()
        .map((m, i) =>
          [m.name, m.profile.notes, modelName(m), forms[m.form], ...m.profile.powers.map((p) => p.name)]
            .join(' ')
            .toLowerCase()
            .includes(q)
            ? button(
                'open-' + i,
                `<strong>${esc(m.name)}</strong><small>${i < list.length ? 'Моё' : 'Брод'} · ${modelName(m)} · ${m.max} ОЗ · КД ${m.ac}</small>`,
                i === slot,
              )
            : '',
        )
        .join('') || 'Ничего не найдено';
  }
  function preview() {
    dialog.querySelectorAll('details').forEach((el, i) => {
      const p = draft.profile.powers[i];
      el.querySelector('summary')!.innerHTML = '<b>' + esc(p.name) + '</b>　' + describe(p) + ' · ×' + p.uses;
      for (const k of ['range', 'size', 'save', 'dc', 'duration']) {
        const v = el.querySelector<HTMLInputElement>('[data-k=' + k + ']')!;
        v.disabled =
          k === 'range'
            ? p.area === 'cone'
            : k === 'size'
              ? p.area === 'single'
              : k === 'duration'
                ? ['blast', 'heal'].includes(p.effect)
                : ['ward', 'heal'].includes(p.effect);
      }
    });
  }
  function render(open = 0) {
    const m = draft,
      own = slot >= 0 && slot < list.length;
    find('bookEditor').innerHTML =
      `<div class="line">${text('name', 'Имя существа', m.name, 24)}${select('form', 'Тип', m.form, forms)}${select('look', 'Облик', appearance(m) ?? '', options(m.form))}${button('copy', 'Копия')}${own ? button('delete', 'Удалить') : ''}</div><div class="numbers">${fields.map((k) => number(k, m[k], numeric[k])).join('')}</div><label>Заметки мастера<textarea rows="2" data-k="notes" maxlength="320">${esc(m.profile.notes)}</textarea></label><div class="line"><h3>Способности · ${m.profile.powers.length}/6</h3>${m.profile.powers.length < 6 ? button('plus', '+ Создать') : ''}</div>${m.profile.powers.map((p, i) => ability(p, i, i === open)).join('')}<p>0 костей — только состояние. Спасение отменяет состояние и вдвое снижает урон. Урон по области задевает своих.</p>`;
    find('bookActions').innerHTML =
      (removed ? button('undo', 'Вернуть удалённое') : '') +
      button('save', own ? 'Сохранить' : 'В библиотеку') +
      (editing ? button('replace', 'Применить к фигуре') : '') +
      button('add', 'На карту', true);
    browse();
    preview();
    message(own ? 'Моя запись' : slot < 0 ? 'Черновик' : 'При сохранении появится своя копия');
  }
  function load(m: Monster, i = -1) {
    draft = structuredClone(m);
    draft.look = appearance(m) ?? '';
    slot = i;
    dirty = false;
    render();
    find('bookEditor').scrollTop = 0;
  }
  const discard = () => !dirty || confirm('Закрыть несохранённые изменения?');
  dialog.oncancel = (e) => {
    if (!discard()) e.preventDefault();
  };
  dialog.oninput = (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'bookQuery') return browse();
    const k = el.dataset.k;
    if (!k) return;
    const d = el.closest('details');
    const obj = d ? draft.profile.powers[Number(d.dataset.index)] : k === 'notes' ? draft.profile : draft;
    if (!Object.hasOwn(obj, k)) return;
    Object.assign(obj, {
      [k]: el.type === 'number' ? Number(el.value) : k === 'bonus' ? el.value === 'true' : el.value,
    });
    if (k === 'form') {
      draft.look = '';
      const picker = dialog.querySelector<HTMLSelectElement>('[data-k=look]')!;
      picker.innerHTML = Object.entries(options(draft.form))
        .map(([id, label]) => '<option value="' + id + '">' + label + '</option>')
        .join('');
    }
    dirty = true;
    preview();
    message('Есть изменения');
  };
  dialog.onclick = (e) => {
    e.stopPropagation();
    const id = (e.target as Element).closest('button')?.dataset.book;
    if (!id) return;
    if (id === 'close') {
      if (discard()) dialog.close();
      return;
    }
    if (id === 'new' || id.startsWith('open-')) {
      if (!discard()) return;
      if (id === 'new') {
        const { x, z, ...stats } = base('wolf');
        load({ ...stats, name: 'Новое существо', profile: { notes: '', powers: [] } });
      } else {
        const i = Number(id.slice(5));
        load(all()[i], i);
      }
      return;
    }
    const ps = draft.profile.powers;
    if (id === 'plus' || id.startsWith('drop-')) {
      if (id === 'plus') ps.push(power('Новая способность', 'blast'));
      else ps.splice(Number(id.slice(5)), 1);
      dirty = true;
      render(ps.length - 1);
      find('bookEditor').querySelector('details[open]')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (id === 'undo' && removed) {
      if (discard() && save([...list, removed])) {
        removed = undefined;
        load(list.at(-1)!, list.length - 1);
      }
      return;
    }
    if (id === 'delete') {
      if (!discard()) return;
      const next = list.slice(),
        old = next.splice(slot, 1)[0];
      if (save(next)) {
        removed = old;
        load(all()[0], 0);
      }
      return;
    }
    const invalid = dialog.querySelector<HTMLInputElement>(':invalid');
    if (invalid) {
      const d = invalid.closest('details');
      if (d) d.open = true;
      invalid.reportValidity();
      return;
    }
    if (!validStats(draft)) return message('Проверь имена, кости и параметры способностей');
    if (id === 'copy') {
      load({ ...draft, name: draft.name.slice(0, 16) + ' · копия' });
      dirty = true;
      return;
    }
    if (id === 'save') {
      const i = slot < 0 || slot >= list.length ? list.length : slot,
        next = list.slice();
      next[i] = structuredClone(draft);
      if (save(next)) {
        (find('bookQuery') as HTMLInputElement).value = '';
        load(next[i], i);
        message('Сохранено в этом браузере');
      }
    } else if (deploy(structuredClone(draft), id === 'replace')) dialog.close();
    else message('Нет места для фигуры');
  };
  return (u?: Spec) => {
    editing = !!u;
    dialog.innerHTML = `<div class="line"><h2>Бестиарий</h2><span>ОЛЬХОВЫЙ БРОД　/　МАСТЕР</span>${button('close', 'Закрыть')}</div><div class="bookGrid"><div class="catalog">${button('new', '+ Новое существо')}<input id="bookQuery" placeholder="Поиск по имени, умению…" type="search"><div id="bookList"></div></div><div id="bookEditor"></div></div><div class="line"><output id="bookMessage"></output><div id="bookActions"></div></div>`;
    if (u) {
      const { x, z, ...stats } = u;
      load({ ...stats, profile: u.profile ?? { notes: '', powers: [] } });
    } else load(all()[0], 0);
    dialog.showModal();
  };
}
