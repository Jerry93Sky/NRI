import { signIn } from './ford-lab-session.mjs';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium, expect } = createRequire(new URL('../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const base = (process.env.NRI_LAB_CLONE === '1' ? 'http://127.0.0.1:35613' : 'http://127.0.0.1:35513');
const { creds, campaignId } = JSON.parse(readFileSync('.data/spatial-lab/demo.json', 'utf8'));
assert.equal(creds.length, 3);
assert.ok(creds.every((c) => c.email.endsWith('@example.test')));
// Keep the interactive Chrome run distinct from a controlled, unoccluded GPU sample.
const controlled = process.argv.includes('--controlled');
const b = await chromium.launch(controlled
  ? {headless:true,args:process.platform === 'win32' ? ['--enable-gpu','--use-angle=d3d11'] : ['--enable-gpu']}
  : {channel:'chrome',headless:false});
const file = '.data/spatial-' + Date.now() + '.json';
const log = { controlled, start: Date.now(), errors: [], loads: [], runs: [] };
async function open(i) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, locale: 'en-US' });
  p.on('pageerror', (e) => log.errors.push(e.name));
  await p.addInitScript(() => {
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail: r }) => {
      if (!r.isWebGLRenderer) return;
      const render = r.render;
      r.render = function (...args) {
        const ret = render.apply(this, args);
        if (!window.gpuName) {
          const gl = r.getContext();
          const info = gl.getExtension('WEBGL_debug_renderer_info');
          window.gpuName = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unavailable';
        }
        const a = window.sample3D;
        if (a)
          a.push([
            performance.now(),
            r.info.render.calls,
            r.info.render.triangles,
            r.info.memory.geometries,
            r.info.memory.textures,
          ]);
        return ret;
      };
    });
    window.lost = 0;
    document.addEventListener('webglcontextlost', () => window.lost++, true);
  });
  const { email, password } = creds[i],
    start = Date.now();
  const auth = await signIn(p, base, { email, password });
  const signed = Date.now();
  await p.goto(base + '/#campaigns/' + campaignId + '/table');
  await expect(p.locator('.live-status')).toHaveText('Live', { timeout: 30000 });
  log.loads.push({ i, [auth]: signed - start, live: Date.now() - signed });
  return p;
}
async function choose(p, q, i) {
  const start = Date.now();
  await p.getByTestId('spatial-profile').selectOption(q);
  if (q !== 'classic')
    await expect(p.getByTestId('spatial-board')).toHaveAttribute('data-ford-figures', i ? '8' : '9', {
      timeout: 45000,
    });
  else await p.getByTestId('spatial-board').waitFor({ state: 'detached' });
  log.loads.push({ i, q, ms: Date.now() - start });
  await p.waitForTimeout(1000);
}
async function sample(pages, q) {
  const start = Date.now();
  const clients = await Promise.all(
    pages.map((p) =>
      p.evaluate(async () => {
        const raf = [],
          updates = [],
          canvas = document.querySelector('[data-testid=spatial-board]');
        const obs = new MutationObserver(() => updates.push(performance.now()));
        if (canvas) obs.observe(canvas, { attributes: true, attributeFilter: ['data-ford-figures'] });
        window.sample3D = [];
        let id;
        function tick(t) {
          raf.push(t);
          id = requestAnimationFrame(tick);
        }
        id = requestAnimationFrame(tick);
        await new Promise((resolve) => setTimeout(resolve, 6500));
        cancelAnimationFrame(id);
        obs.disconnect();
        const frames = window.sample3D;
        window.sample3D = null;
        return {
          raf,
          updates,
          frames,
          gpu:window.gpuName,
          losses: window.lost,
          visible: !document.hidden,
          dpr: devicePixelRatio,
          buffers: Array.from(document.querySelectorAll('canvas'), (c) => [
            c.clientWidth,
            c.clientHeight,
            c.width,
            c.height,
          ]),
        };
      }),
    ),
  );
  log.runs.push({ q, start, end: Date.now(), clients });
  console.log(
    q,
    clients.map((c) => [c.raf.length, c.updates.length, c.frames.length, c.visible, c.losses]),
  );
  assert.ok(
    clients.every(
      (c) => !c.losses && c.visible && c.raf.length > (controlled ? 60 : 5) && (q === 'classic' || c.updates.length > (controlled ? 60 : 5)),
    ),
  );
}
try {
  const g = await open(0);
  for (const q of ['classic', 'low', 'balanced', 'ultra', 'classic', 'low']) {
    await choose(g, q, 0);
    await sample([g], q);
  }
  const pages = [g];
  for (const i of [1, 2]) {
    const p = await open(i);
    await choose(p, 'low', i);
    pages.push(p);
  }
  await sample(pages, 'low');
  assert.deepEqual(log.errors, []);
  log.complete = true;
} finally {
  writeFileSync(file, JSON.stringify(log));
  await b.close();
}
