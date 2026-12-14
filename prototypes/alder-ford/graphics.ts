import type * as T from 'three';

type Profile = 'low' | 'balanced' | 'high' | 'ultra';
type Choice = Profile | 'auto';
const labels = {
  scale: ['Масштаб рендера', '65%|75%|85%|100%', 0.65, 0.75, 0.85, 1],
  pixelRatio: ['Плотность пикселей', '1×|1,25×|1,5×|2×', 1, 1.25, 1.5, 2],
  fps: ['Лимит FPS', '24|30|45|60|90|120', 24, 30, 45, 60, 90, 120],
  shadows: ['Карта теней', 'Выкл.|512|1024|2048', 0, 512, 1024, 2048],
  shadowRange: ['Охват теней', 'Ближний|Средний|Вся деревня', 8, 12, 17],
  lights: ['Точечный свет', '2 источника|3 источника|4 источника', 2, 3, 4],
  models: ['Детализация вдали', 'Экономная|Средняя|Полная', 0, 1, 2],
  grass: ['Объёмная трава', 'Нет|Редкая|Обычная|Густая', 0, 2, 5, 9],
  foliage: ['Кроны деревьев', 'Простые|Подробные', 0, 1],
  texture: ['Фильтрация текстур', '1×|2×|4×|8×', 1, 2, 4, 8],
  range: ['Дальность дыма и искр', 'Вблизи|Средняя|Вся деревня', 5, 13, 64],
  post: ['Тонирование краёв', 'Выкл.|Вкл.', 0, 1],
  particles: ['Частицы погоды', 'Выкл.|25%|50%|100%', 0, 0.25, 0.5, 1],
  atmosphere: ['Дым и опадающие листья', 'Выкл.|Вкл.', 0, 1],
  magic: ['Частицы заклинаний', 'Выкл.|Меньше|Все', 0, 18, 54],
  animation: ['Анимация', 'Выкл.|Вкл.', 0, 1],
  antialias: ['Сглаживание при запуске', 'Выкл.|Вкл.', 0, 1],
} as const;
type Parameter = keyof typeof labels;
type Options = Record<Parameter, number>;
const presets: Record<Profile, Options> = {
  low: {
    scale: 0.75,
    pixelRatio: 1,
    fps: 30,
    shadows: 0,
    shadowRange: 8,
    lights: 2,
    models: 0,
    grass: 2,
    foliage: 0,
    texture: 1,
    range: 5,
    post: 0,
    particles: 0.25,
    atmosphere: 0,
    magic: 18,
    animation: 1,
    antialias: 0,
  },
  balanced: {
    scale: 1,
    pixelRatio: 1.25,
    fps: 60,
    shadows: 1024,
    shadowRange: 17,
    lights: 3,
    models: 1,
    grass: 5,
    foliage: 1,
    texture: 4,
    range: 13,
    post: 1,
    particles: 0.5,
    atmosphere: 1,
    magic: 54,
    animation: 1,
    antialias: 1,
  },
  high: {
    scale: 1, pixelRatio: 1.25, fps: 60, shadows: 2048, shadowRange: 17,
    lights: 3, models: 1, grass: 9, foliage: 1, texture: 8, range: 18,
    post: 1, particles: 0.75, atmosphere: 1, magic: 54, animation: 1, antialias: 1,
  },
  ultra: {
    scale: 1,
    pixelRatio: 1.5,
    fps: 60,
    shadows: 2048,
    shadowRange: 17,
    lights: 4,
    models: 2,
    grass: 9,
    foliage: 1,
    texture: 8,
    range: 64,
    post: 1,
    particles: 1,
    atmosphere: 1,
    magic: 54,
    animation: 1,
    antialias: 1,
  },
};
const descriptions = {
  low: 'Для встроенной графики. Снижает разрешение и убирает динамические тени.',
  balanced: 'Для обычной игры. Умеренная детализация и мягкие тени.',
  high: 'Отражения в воде, объёмный свет и подробные тени.',
  ultra: 'Для мощной видеокарты. Полная детализация и плотная трава.',
};
const key = 'everdoor.ford.display.v1';
const query = new URLSearchParams(location.search);
const diagnostic = query.get('benchmark') === '1';
function valid(value: unknown): value is Choice {
  return typeof value === 'string' && (value === 'auto' || Object.hasOwn(presets, value));
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ram = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
let recommended: Profile =
  navigator.hardwareConcurrency <= 4 || (ram !== undefined && ram <= 4) ? 'low' : 'balanced';
function selection() {
  const requested = query.get('quality');
  if (valid(requested)) return { choice: requested, tweaks: {} };
  try {
    const state = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (valid(state?.choice)) return { choice: state.choice, tweaks: state.tweaks };
  } catch {}
  return { choice: 'auto' as Choice, tweaks: {} };
}
const initial = selection();
const resolve = (c: Choice) => (c === 'auto' ? recommended : c);
const options = (p: Profile) => ({ ...presets[p], animation: reduced ? 0 : 1 });
const settings = options(resolve(initial.choice));
const names = Object.keys(labels) as Parameter[];
for (const p of names) {
  const v = initial.tweaks?.[p];
  if ((labels[p].slice(2) as number[]).includes(v)) settings[p] = v;
}
let refresh = () => {};
export const graphics = {
  choice: initial.choice,
  profile: resolve(initial.choice),
  settings,
  losses: 0,
  actualScale: 1,
  lost: false,
  choose(c: Choice) {
    if (!valid(c)) return;
    graphics.choice = c;
    graphics.profile = resolve(c);
    Object.assign(settings, options(graphics.profile));
    refresh();
  },
  update(p: Parameter, v: number) {
    if (!(labels[p].slice(2) as number[]).includes(v)) return;
    settings[p] = v;
    refresh();
  },
};
function save() {
  const defaults = options(graphics.profile);
  const tweaks = Object.fromEntries(
    names.filter((p) => settings[p] !== defaults[p]).map((p) => [p, settings[p]]),
  );
  if (diagnostic) return;
  try {
    localStorage.setItem(key, JSON.stringify({ choice: graphics.choice, tweaks }));
  } catch {
    return 'Сохранение недоступно. Настройки действуют до закрытия страницы.';
  }
}
export function scale() {
  return Math.min(devicePixelRatio || 1, settings.pixelRatio) * settings.scale;
}
export function configureGraphics(renderer: T.WebGLRenderer, apply: () => void) {
  const canvas = renderer.domElement,
    gl = renderer.getContext();
  const el = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s)!;
  const panel = el<HTMLDialogElement>('#graphicsPanel'),
    quality = el<HTMLSelectElement>('#quality');
  const warning = el('#graphicsNotice'),
    fields = el('#graphicsFields');
  const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = gpuInfo ? String(gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL)) : '';
  if (
    gl.getParameter(gl.MAX_TEXTURE_SIZE) < 8192 ||
    /swiftshader|llvmpipe|intel|vega|radeon\(tm\) graphics/i.test(rendererName)
  )
    recommended = 'low';
  if (graphics.choice === 'auto' && graphics.profile !== recommended) {
    graphics.profile = recommended;
    Object.assign(settings, options(recommended));
    for (const p of names) {
      const v = initial.tweaks?.[p];
      if ((labels[p].slice(2) as number[]).includes(v)) settings[p] = v;
    }
  }
  fields.innerHTML = names
    .map((p) => {
      const [title, names, ...choices] = labels[p];
      return (
        '<label>' +
        title +
        '<select data-option="' +
        p +
        '">' +
        choices.map((v, i) => '<option value="' + v + '">' + names.split('|')[i] + '</option>').join('') +
        '</select></label>'
      );
    })
    .join('');
  function draw() {
    quality.value = graphics.choice;
    const p = graphics.profile;
    el('#profileHelp').textContent =
      (graphics.choice === 'auto' ? 'Авто · 3D ' + p + ' · ' : '') + descriptions[p];
    for (const name of names)
      el<HTMLSelectElement>('[data-option="' + name + '"]').value = String(settings[name]);
    el('#renderSize').textContent = canvas.width + ' × ' + canvas.height + ' · до ' + settings.fps + ' FPS';
    el('#aaNotice').textContent =
      Boolean(gl.getContextAttributes()?.antialias) === Boolean(settings.antialias)
        ? ''
        : 'Сглаживание изменится после перезапуска страницы.';
  }
  refresh = () => {
    if (!graphics.lost) apply();
    draw();
    el('#graphicsStorage').textContent = save() ?? '';
  };
  quality.onchange = () => graphics.choose(quality.value as Choice);
  fields.onchange = (e) => {
    const target = e.target as HTMLSelectElement;
    graphics.update(target.dataset.option as Parameter, Number(target.value));
  };
  panel.onclick = (e) => e.stopPropagation();
  el<HTMLButtonElement>('#graphicsOpen').disabled = false;
  el('#graphicsOpen').onclick = (e) => {
    e.stopPropagation();
    draw();
    panel.showModal();
  };
  el('#graphicsClose').onclick = () => panel.close();
  el('#graphicsReset').onclick = () => graphics.choose(graphics.choice);
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    graphics.losses++;
    graphics.lost = true;
    warning.hidden = false;
    el('#noticeText').textContent =
      'Связь с видеокартой прервана. Стол восстановится при возврате WebGL. Можно выбрать 3D Low.';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    graphics.lost = false;
    apply();
    warning.hidden = true;
  });
  el('#noticeLow').onclick = (e) => {
    e.stopPropagation();
    graphics.choose('low');
    if (!graphics.lost) warning.hidden = true;
  };
  el('#noticeHide').onclick = (e) => {
    e.stopPropagation();
    warning.hidden = true;
  };
  apply();
}
let events = 0,
  slow = 0,
  warned = false;
export function trackFrames(ms: number) {
  if (warned || diagnostic || graphics.profile === 'low' || !settings.animation || ms > 1000) return;
  if (ms > 65) slow++;
  if (++events < 150) return;
  if (slow > 90) {
    warned = true;
    document.querySelector<HTMLElement>('#noticeText')!.textContent =
      'Кадры приходят с задержкой. Попробуйте 3D Low или отключите частицы.';
    document.querySelector<HTMLElement>('#graphicsNotice')!.hidden = false;
  }
  events = slow = 0;
}
