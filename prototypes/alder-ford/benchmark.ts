/// <reference types="vite/client" />
import type { WebGLRenderer } from 'three';
import { graphics } from './graphics';
export const lab = new URLSearchParams(location.search).get('benchmark') === '1';
const unknown = 'UNKNOWN';
const version = 'ford-1';
const build = import.meta.env.VITE_SPATIAL_SHA ?? 'development';
type Actions = {
  models: () => number;
  pan: () => void;
  interior: (i: number) => void;
  street: () => void;
  edit: (i: number) => void;
  door: () => void;
  busy: () => boolean;
};
const sample = (values: number[]) => {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const percentile = (v: number) => +sorted[Math.ceil(v * sorted.length) - 1].toFixed(2);
  return { median: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99), max: percentile(1) };
};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const el = (s: string) => document.querySelector<HTMLElement>(s)!;
const button = (title: string, fn: () => void) => {
  const b = document.createElement('button');
  b.textContent = title;
  b.onclick = (e) => {
    e.stopPropagation();
    fn();
  };
  return b;
};
function download(name: string, data: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(
    new Blob([data], { type: name.endsWith('json') ? 'application/json' : 'text/markdown;charset=utf-8' }),
  );
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function performanceTest(renderer: WebGLRenderer, a: Actions) {
  const url = new URL(location.href);
  const start = button('EVERDOOR Performance Test', () => {
    url.searchParams.set('benchmark', '1');
    url.searchParams.set('quality', graphics.profile);
    window.open(url.href, '_blank', 'noopener,width=1280,height=720');
  });
  start.id = 'performanceTest';
  if (!lab) {
    el('#graphicsPanel .graphics-actions')?.append(start);
    return;
  }
  if (window.innerWidth !== 1280 || window.innerHeight !== 720) {
    try {
      window.resizeBy(1280 - innerWidth, 720 - innerHeight);
    } catch {}
  }
  let measuring = false,
    last = 0,
    begin = 0,
    interrupted = false,
    first = 0;
  const frames: number[] = [],
    cpu: number[] = [],
    calls: number[] = [],
    triangles: number[] = [],
    errors: string[] = [];
  let geometries = 0,
    textures = 0;
  const gl = renderer.getContext(),
    dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const device = {
    gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : unknown,
    backend: gl.getParameter(gl.VERSION),
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    webgl2: gl instanceof WebGL2RenderingContext,
    cpu: unknown,
    driver: unknown,
    threads: navigator.hardwareConcurrency || unknown,
    ramGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? unknown,
    browser: navigator.userAgent,
    os: navigator.platform || unknown,
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) interrupted = true;
  });
  window.addEventListener('error', () => errors.push('browser error'));
  window.addEventListener('unhandledrejection', () => errors.push('unhandled rejection'));
  const panel = document.createElement('div');
  panel.id = 'bench';
  panel.style.cssText =
    'position:fixed;z-index:3000;left:50%;transform:translateX(-50%);top:8%;background:#151d22f7;border:1px solid #bd975e;border-radius:12px;padding:12px 18px;font:14px/1.6 Segoe UI;color:#f8dfaf;max-height:85vh;overflow:auto;max-width:95vw;min-width:min(420px,90vw);box-shadow:0 12px 50px #0008';
  document.body.append(panel);
  panel.textContent = 'EVERDOOR Performance Test · Подготовка';
  const shield = document.createElement('div');
  shield.style.cssText = 'position:fixed;inset:0;z-index:2999;cursor:progress';
  document.body.append(shield);
  const windowSize = () => [innerWidth, innerHeight, gl.drawingBufferWidth, gl.drawingBufferHeight];
  const rows: {
    name: string;
    elapsed: number;
    fps: number | null;
    frameMs: ReturnType<typeof sample>;
    cpuMs: ReturnType<typeof sample>;
    long50: number;
    long250: number;
    draws: ReturnType<typeof sample>;
    triangles: ReturnType<typeof sample>;
    geometries: number;
    textures: number;
    size: number[];
    heap: number | string;
    intervals: number[];
    models: number;
  }[] = [];
  const interactions: Record<string, number> = {};
  const click = (s: string) => {
    const b = el(s) as HTMLButtonElement;
    if (!b || b.disabled) throw Error('Недоступно ' + s);
    b.click();
  };
  const t = (id: string) => click('[data-tac="' + id + '"]');
  async function ready() {
    const time = performance.now();
    while (a.busy()) {
      if (performance.now() - time > 12000) throw Error('Действие не завершилось');
      await wait(60);
    }
  }
  async function timed(name: string, run: () => void) {
    const start = performance.now(),
      prev = frames.length;
    performance.mark('ford.' + name);
    run();
    performance.mark('ford.' + name + '.sync');
    while (frames.length === prev) {
      if (performance.now() - start > 8000) throw Error('Нет кадров');
      await wait(5);
    }
    performance.mark('ford.' + name + '.frame');
    interactions[name] = Math.round(performance.now() - start);
  }
  async function step(name: string, run: () => Promise<void>) {
    panel.textContent =
      'EVERDOOR · ' +
      graphics.profile +
      '　' +
      (rows.length + 1) +
      '/6　' +
      name +
      '　·　Оставьте вкладку открытой';
    frames.length = cpu.length = calls.length = triangles.length = 0;
    last = performance.now();
    const s = last;
    measuring = true;
    await run();
    measuring = false;
    const elapsed = performance.now() - s;
    rows.push({
      name,
      intervals: frames.map((x) => +x.toFixed(2)),
      models: a.models(),
      elapsed: Math.round(elapsed),
      fps: frames.length ? +((1000 * frames.length) / elapsed).toFixed(1) : null,
      frameMs: sample(frames),
      cpuMs: sample(cpu),
      long50: frames.filter((x) => x > 50).length,
      long250: frames.filter((x) => x > 250).length,
      draws: sample(calls),
      triangles: sample(triangles),
      geometries,
      textures,
      size: windowSize(),
      heap:
        (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ??
        unknown,
    });
  }
  async function run() {
    await wait(950);
    await step('Деревня', async () => {
      await timed('turn', () => click('#rot'));
      await wait(700);
      a.pan();
      await wait(720);
      click('#plus');
      await wait(620);
      await timed('turnAgain', () => click('#rot'));
      await wait(800);
      click('#fordView');
    });
    await step('Интерьер', async () => {
      await timed('door', a.door);
      await wait(480);
      await timed('doorAgain', a.door);
      await timed('enter', () => a.interior(0));
      await wait(850);
      a.interior(1);
      await wait(850);
      a.street();
      await timed('enterAgain', () => a.interior(0));
      await wait(680);
      a.street();
    });
    await step('Персонажи', async () => {
      click('[data-id=tactics]');
      for (const form of ['yan', 'mira', 'wolf', 'yan', 'wolf']) {
        t('add-' + form);
        await wait(220);
      }
      await wait(1900);
    });
    await step('Бой', async () => {
      t('start');
      await wait(730);
      for (let i = 0; i < 2; i++) {
        if (i) {
          for (let j = 0; j < 8; j++) t('end');
        }
        t('shatter');
        t('unit-2');
        await wait(420);
        await timed(i ? 'spellAgain' : 'spell', () => t('confirm'));
        await ready();
        await wait(350);
      }
      t('stop');
      t('close');
    });
    await step('Освещение', async () => {
      for (const i of [1, 2, 0]) {
        for (const k of ['sun', 'weather']) {
          const field = el('#' + k) as HTMLSelectElement;
          field.selectedIndex = i;
          field.dispatchEvent(new Event('change'));
        }
        await wait(1150);
      }
    });
    await step('Мастерская', async () => {
      click('#edit');
      for (let i = 0; i < 4; i++) {
        a.edit(i);
        await wait(620);
      }
    });
  }
  function done() {
    shield.remove();
    const report = {
      version,
      build,
      date: new Date().toISOString(),
      device,
      profile: graphics.profile,
      settings: graphics.settings,
      size: windowSize(),
      initialMs: first || null,
      interactions,
      marks: performance
        .getEntriesByType('mark')
        .filter((e) => e.name.startsWith('ford.'))
        .map((e) => [e.name, +e.startTime.toFixed(2)]),
      rows,
      errors,
      losses: graphics.losses,
      interrupted,
      gpuTime: unknown,
    };
    const lines = [
      '# EVERDOOR Performance Test · ' + report.profile,
      report.date + ' · ' + build,
      device.gpu,
      report.size.join(' × '),
      '',
      '| Сценарий | FPS | P95 мс | P99 мс | > 50 мс | > 250 мс |',
      '|---|---:|---:|---:|---:|---:|',
      ...rows.map(
        (r) => '| ' + [r.name, r.fps, r.frameMs?.p95, r.frameMs?.p99, r.long50, r.long250].join(' | ') + ' |',
      ),
      '',
      'Интервалы отрисованных кадров. CPU измерен по времени вызова рендера. Время GPU и видеопамять не измерялись.',
      '',
      JSON.stringify({ ...report, rows: undefined }, null, 2),
    ];
    panel.style.width = 'min(760px,94vw)';
    panel.innerHTML = '<h2>EVERDOOR Performance Test</h2><p></p><pre style="overflow:auto"></pre>';
    panel.querySelector('p')!.textContent =
      errors.length || interrupted || report.losses
        ? 'Повторите тест · ' + errors.join(', ') + (interrupted ? ' · вкладка была скрыта' : '')
        : rows.some((r) => (r.frameMs?.p95 ?? Infinity) > 50)
          ? 'Попробуйте 3D Low или уменьшите масштаб рендера.'
          : 'Тест завершён · результаты хранятся только здесь';
    panel.querySelector('pre')!.textContent = lines.slice(0, 12).join('\n');
    const filename = 'EVERDOOR-' + report.profile;
    const compare = document.createElement('input');
    compare.type = 'file';
    compare.accept = '.json';
    const comparison = document.createElement('pre');
    compare.onchange = async () => {
      try {
        const other = JSON.parse(await compare.files![0].text()) as typeof report;
        if (
          other.version !== version ||
          other.build !== build ||
          JSON.stringify(other.settings) !== JSON.stringify(report.settings) ||
          other.profile !== report.profile ||
          other.rows.length !== 6 ||
          rows.length !== 6 ||
          other.interrupted ||
          interrupted ||
          other.losses ||
          report.losses ||
          errors.length ||
          other.errors.length ||
          rows.some((r, i) => other.rows[i].name !== r.name || String(other.rows[i].size) !== String(r.size))
        )
          throw Error();
        comparison.textContent =
          'P95, мс · файл → здесь\n' +
          rows.map((r, i) => r.name + '　' + other.rows[i].frameMs?.p95 + ' → ' + r.frameMs?.p95).join('\n');
      } catch {
        comparison.textContent =
          'Несовместимые результаты. Проверьте версию, профиль, разрешение и завершение всех этапов.';
      }
    };
    panel.append(
      button('Сохранить результаты теста производительности · JSON', () =>
        download(filename + '.json', JSON.stringify(report, null, 2)),
      ),
      button('Markdown', () => download(filename + '.md', lines.join('\n'))),
      button('Сравнить с JSON', () => compare.click()),
      comparison,
    );
    for (const q of ['low', 'balanced', 'ultra'])
      panel.append(
        button('3D ' + q, () => {
          url.searchParams.set('quality', q);
          if (url.href === location.href) location.reload();
          else location.href = url.href;
        }),
      );
    panel.dataset.done = 'true';
  }
  run()
    .catch((e) => errors.push(String(e).slice(0, 140)))
    .finally(done);
  return {
    begin() {
      begin = performance.now();
    },
    end() {
      const now = performance.now();
      if (!first) first = Math.round(now);
      if (!measuring) return;
      frames.push(now - last);
      last = now;
      cpu.push(now - begin);
      calls.push(renderer.info.render.calls);
      triangles.push(renderer.info.render.triangles);
      geometries = renderer.info.memory.geometries;
      textures = renderer.info.memory.textures;
    },
  };
}
