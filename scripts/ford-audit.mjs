import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = createRequire(new URL('../apps/web/package.json', import.meta.url))('@playwright/test');
const out = '.data/ford-audit-' + Date.now();
mkdirSync(out, { recursive: true });
const intel = process.argv.includes('--intel');
const low = intel || process.argv.includes('--low');
const b = await chromium.launch({
  channel: 'chrome',
  headless: false,
  args: intel ? ['--force_low_power_gpu', '--use-angle=d3d11', '--disable-software-rasterizer'] : [],
});
const matrix = process.argv.includes('--sweep')
  ? [
      {},
      ...Object.entries({
        scale: 0.75,
        shadows: 0,
        grass: 0,
        models: 0,
        lights: 2,
        particles: 0,
        post: 0,
        fps: 30,
        magic: 0,
        atmosphere: 0,
      }).map(([k, v]) => ({ [k]: v })),
      { shadows: 512 },
      { scale: 0.65 },
      { half: true },
      {},
      { animation: 0 },
    ].map((x, i) => ['balanced', i, x])
  : (low ? ['low'] : ['low', 'balanced', 'ultra']).flatMap((q) => [1, 2, 3].map((i) => [q, i, {}]));
console.log(out);
try {
  for (const [profile, i, { half, ...tweaks }] of matrix) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: half ? 0.5 : 1 });
    const name = out + '/' + profile + '-' + i;
    const meta = { start: Date.now(), profile, tweaks, dpr: half ? 0.5 : 1, errors: [] };
    p.on('pageerror', (e) => meta.errors.push(e.name));
    try {
      await p.addInitScript(
        ({ profile, tweaks, trace }) => {
          localStorage.setItem('everdoor.ford.display.v1', JSON.stringify({ choice: profile, tweaks }));
          window.audit = { raf: [], stages: [] };
          if (trace) {
            window.audit.renders = [];
            window.__THREE_DEVTOOLS__ = new EventTarget();
            window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail: r }) => {
              if (!r.isWebGLRenderer) return;
              const render = r.render;
              r.render = function (...args) {
                const result = render.apply(this, args);
                window.audit.renders.push([window.audit.stages.at(-1)?.step, performance.now()]);
                return result;
              };
            });
          }
          let last;
          function tick(t) {
            if (last) window.audit.raf.push(+(t - last).toFixed(2));
            last = t;
            const step = document.querySelector('#bench')?.textContent?.match(/([1-6])\/6/)?.[1];
            if (step && step !== window.audit.stages.at(-1)?.step)
              window.audit.stages.push({ step, index: window.audit.raf.length, at: Date.now() });
            if (!document.querySelector('#bench[data-done]')) requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        },
        { profile, tweaks, trace: low || process.argv.includes('--sweep') },
      );
      await p.goto(
        pathToFileURL(resolve('prototypes/alder-ford/dist/EVERDOOR.html')).href +
          '?benchmark=1' +
          (Object.keys(tweaks).length ? '' : '&quality=' + profile),
      );
      await p.locator('#bench[data-done]').waitFor({ timeout: 110000 });
      meta.end = Date.now();
      meta.browser = await p.evaluate(() => window.audit);
      const download = p.waitForEvent('download');
      await p.locator('#bench button').filter({ hasText: 'Сохранить' }).click();
      await (await download).saveAs(name + '.json');
      const r = JSON.parse(readFileSync(name + '.json', 'utf8'));
      console.log(
        profile,
        i,
        tweaks,
        r.initialMs,
        r.rows
          .map((x) => [x.fps, x.frameMs?.p95, x.long250])
          .flat()
          .join(' '),
        r.errors,
        r.losses,
      );
      console.log(r.device.gpu, r.interactions.enter, r.interactions.enterAgain);
      if (
        (intel && !/Intel.*HD Graphics 630/.test(r.device.gpu)) ||
        /SwiftShader/i.test(r.device.gpu) ||
        meta.errors.length ||
        r.losses ||
        r.interrupted ||
        r.errors.length ||
        r.rows.length !== 6 ||
        r.rows.some((x) => !x.fps || (tweaks.animation !== 0 && x.fps < 5)) ||
        (half && r.size[2] !== 640) ||
        r.profile !== profile ||
        Object.entries(tweaks).some(([k, v]) => r.settings[k] !== v)
      )
        throw Error('Incomplete or unstable sample');
    } catch (e) {
      meta.failure = e.name;
      throw e;
    } finally {
      writeFileSync(name + '.meta.json', JSON.stringify(meta));
      await p.close();
    }
  }
} finally {
  await b.close();
}
