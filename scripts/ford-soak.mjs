import { createRequire } from 'node:module';
import { appendFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../apps/web/package.json', import.meta.url))('@playwright/test');
const out = '.data/ford-soak-' + Date.now();
mkdirSync(out, { recursive: true });
console.log(out);
const b = await chromium.launch({ channel: 'chrome', headless: false });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.setDefaultTimeout(18000);
const errors = [];
p.on('pageerror', (e) => errors.push(e.name));
await p.addInitScript(() => {
  window.stats = { losses: 0, frames: [], hidden: false };
  document.addEventListener('webglcontextlost', () => window.stats.losses++, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) window.stats.hidden = true;
  });
  window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail: r }) => {
    if (!r.isWebGLRenderer) return;
    const render = r.render;
    let last;
    r.render = function (...args) {
      const ret = render.apply(this, args);
      const time = performance.now();
      if (last) window.stats.frames.push(+(time - last).toFixed(2));
      last = time;
      Object.assign(window.stats, {
        ...r.info.memory,
        calls: r.info.render.calls,
        triangles: r.info.render.triangles,
        heap: performance.memory?.usedJSHeapSize,
      });
      return ret;
    };
  });
});
const wait = (n) => p.waitForTimeout(n);
const press = async (sel, n = 500) => {
  await p.locator(sel).first().click();
  await wait(n);
};
const id = (name, n) => press('[data-id="' + name + '"]', n);
const tac = (name, n) => press('[data-tac="' + name + '"]', n);
let cycle = 0;
async function save(stage) {
  const stats = await p.evaluate(() => ({ ...window.stats, frames: window.stats.frames.splice(0) }));
  appendFileSync(
    out + '/samples.jsonl',
    JSON.stringify({ cycle, stage, t: Date.now(), errors, ...stats }) + '\n',
  );
  console.log(cycle, stage, stats.frames.length, stats.geometries, stats.textures, Math.max(...stats.frames));
  assert.ok(
    !stats.hidden &&
      !stats.losses &&
      !errors.length &&
      stats.frames.length > 0 &&
      Math.max(...stats.frames) < 5000,
  );
}
try {
  await p.goto(pathToFileURL(resolve('prototypes/alder-ford/dist/EVERDOOR.html')).href + '?quality=low');
  await p.locator('#fordView').waitFor();
  await wait(1800);
  const start = Date.now();
  await save('ready');
  if (!process.argv.includes('--smoke')) await p.screenshot({ path: out + '/start.png' });
  while (Date.now() - start < 1200000) {
    cycle++;
    await id('p0');
    await press('#plus');
    await press('#rot', 1100);
    await id('p1');
    await press('#fordView', 1300);
    await id('pace');
    await id('visitList');
    await id('visit3');
    await p.locator('[data-id=exitRoom]').waitFor();
    await wait(1700);
    await press('#rot', 1100);
    await id('exitRoom');
    await p.locator('[data-id=visitList]').waitFor();
    await save('travel');
    for (const index of [1, 2, 0]) {
      for (const field of ['#sun', '#weather']) await p.selectOption(field, { index });
      await wait(1300);
    }
    await id('tactics', 900);
    await tac('start', 1100);
    for (let pass = 0; pass < 4 && !(await p.locator('[data-tac=shatter]:enabled').count()); pass++)
      await tac('end', 1000);
    if (await p.locator('[data-tac=shatter]:enabled').count()) {
      await tac('shatter');
      await tac('unit-2');
      await tac('confirm', 2200);
      console.log('cast', cycle);
    } else await tac('end', 1000);
    await p.locator('[data-tac=stop], [data-tac=close]').first().waitFor();
    if (await p.locator('[data-tac=stop]').count()) await tac('stop');
    await tac('close');
    await save('effects');
    await press('#edit');
    await id('relief');
    await p.mouse.click(481, 367);
    await wait(700);
    await id('undo');
    await id('redo');
    await id('inn', 1000);
    await press('#play', 700);
    await press('#fordView', 1000);
    await save('edit');
    if (process.argv.includes('--smoke')) break;
  }
  console.log('complete', Date.now() - start);
  await p.screenshot({ path: out + '/finish.png' });
} catch (e) {
  await p.screenshot({ path: out + '/error.png' }).catch(() => {});
  await save('aborted').catch(() => {});
  throw e;
} finally {
  await b.close();
}
