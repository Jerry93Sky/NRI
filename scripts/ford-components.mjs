// Render synthetic public data only. No account, API or campaign connection.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../apps/web/package.json', import.meta.url))('@playwright/test');
const { createServer } = createRequire(new URL('../prototypes/alder-ford/package.json', import.meta.url))(
  'vite',
);
const server = await createServer({
  root: 'prototypes/alder-ford',
  server: { host: '127.0.0.1', port: 0, hmr: false },
});
await server.listen();
const intel = process.argv.includes('--intel');
const b = await chromium.launch({
  channel: 'chrome',
  headless: false,
  args: intel ? ['--force_low_power_gpu', '--use-angle=d3d11', '--disable-software-rasterizer'] : [],
});
const dir = '.data/components-' + Date.now();
mkdirSync(dir, { recursive: true });
console.log(dir);
try {
  for (let run = 1; run <= 3; run++) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.name));
    await p.route('**/component-test', (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: '<canvas width="1280" height="720" style="width:1280px;height:720px"></canvas>',
      }),
    );
    await p.goto(server.resolvedUrls.local[0] + 'component-test');
    const profiler = process.argv.includes('--cpu') ? await p.context().newCDPSession(p) : null;
    if (profiler) {
      await profiler.send('Profiler.enable');
      await profiler.send('Profiler.start');
    }
    const data = await p.evaluate(async () => {
      const canvas = document.querySelector('canvas'),
        mem = [],
        edits = [],
        actors = [];
      let lost = 0,
        failed = 0,
        last,
        renderer;
      canvas.addEventListener('webglcontextlost', () => lost++);
      window.__THREE_DEVTOOLS__ = new EventTarget();
      window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail: r }) => {
        if (r.isWebGLRenderer) renderer = r;
      });
      const { startVillage } = await import('/server-view.ts');
      const board = { sceneId: 'lab', tokens: [], selectedTokenIds: [], studioMode: true };
      const parts = Array.from({ length: 46 }, (_, i) => ({
        id: String(i),
        kind: ['rock', 'tent', 'well', 'oak', 'pine', 'flowers'][i % 6],
        x: 600 + (i % 8) * 100,
        y: 660 + Math.floor(i / 8) * 100,
        angle: 0,
        scale: 1,
        material: 0,
        group: 'a',
      }));
      const doc = (props) => ({ segments: [], studio: { props, dusk: false, highlight: ['0'] } });
      const api = startVillage(
        canvas,
        board,
        doc(parts),
        'low',
        () => {},
        () => failed++,
      );
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const next = () =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            observer.disconnect();
            reject(Error('frame timeout'));
          }, 8000);
          const observer = new MutationObserver(() => {
            clearTimeout(timer);
            observer.disconnect();
            resolve(performance.now());
          });
          observer.observe(canvas, { attributes: true, attributeFilter: ['data-ford-figures'] });
        });
      await next();
      await wait(1500);
      const gl = renderer.getContext(),
        gpu = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
      const memory = () => ({
        ...renderer.info.memory,
        programs: renderer.info.programs.length,
        heap: performance.memory?.usedJSHeapSize,
      });
      mem.push(memory());
      for (let i = 0; i < 100; i++) {
        const j = i % 10,
          k = Math.floor(i / 10),
          props = parts.map((o) => ({ ...o }));
        props[0].x += k * 4;
        if (j >= 1) props[0].x += 30;
        if (j >= 2) props[0].angle = 75;
        if (j >= 3) props[0].scale = 1.3;
        if (j >= 4) props[0].material = 1 + (k % 3);
        if ([5, 6, 8].includes(j)) props.push({ ...props[0], x: 920, y: 930, id: 'copy' });
        if (j === 6) props[0].group = 'b';
        const tick = next(),
          start = performance.now();
        api.update(board, doc(props), false);
        const sync = performance.now() - start,
          end = await tick;
        edits.push([j, sync, end - start, renderer.info.render.calls, renderer.info.render.triangles]);
        if (j === 9) mem.push(memory());
      }
      const empty = doc([]);
      for (const n of [1, 2, 6, 12]) {
        board.tokens = Array.from({ length: n }, (_, i) => ({
          sceneId: 'lab',
          id: String(i),
          x: 24 + (i % 4) * 4,
          y: 26 + Math.floor(i / 4) * 4,
          rotation: 0,
          marker: ['ford:mira', 'ford:yan', 'ford:wolf'][i % 3],
          opacity: 1,
          resources: [{ label: 'HP', current: 12, maximum: 12 }],
        }));
        api.update(board, empty, true);
        await wait(700);
        for (const phase of ['idle', 'walk', 'down', 'up']) {
          for (const t of board.tokens) {
            if (phase === 'walk') t.x += 6;
            t.resources[0].current = phase === 'down' ? 0 : 12;
          }
          api.update(board, empty, false);
          const intervals = [],
            start = performance.now();
          last = start;
          while (performance.now() - start < (phase === 'idle' || phase === 'walk' ? 1650 : 750)) {
            const t = await next();
            intervals.push(t - last);
            last = t;
          }
          actors.push({
            n,
            phase,
            intervals: intervals.slice(1),
            calls: renderer.info.render.calls,
            triangles: renderer.info.render.triangles,
            down: canvas.dataset.fordDown,
            memory: memory(),
          });
        }
      }
      board.tokens = [];
      api.update(board, empty, true);
      await next();
      mem.push(memory());
      api.dispose();
      return { gpu, edits, mem, actors, lost, failed };
    });
    if (profiler)
      writeFileSync(
        dir + '/' + run + '.cpuprofile',
        JSON.stringify((await profiler.send('Profiler.stop')).profile),
      );
    writeFileSync(dir + '/' + run + '.json', JSON.stringify({ ...data, errors }));
    console.log(run, data.gpu, data.mem.at(-1), data.edits.length, data.actors.length);
    if (intel) assert.match(data.gpu, /Intel.*HD Graphics 630/);
    assert.equal(data.edits.length, 100);
    assert.equal(data.lost + data.failed + errors.length, 0);
    for (const a of data.actors)
      if (a.phase === 'down' || a.phase === 'up') assert.equal(+a.down, a.phase === 'down' ? a.n : 0);
    await p.close();
  }
} finally {
  await b.close();
  await server.close();
}
