// Chromium frame pacing probe, not GPU timer queries. Pass an exported local HTML.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
if (!process.argv[2]) throw Error('node profile.mjs <local-html>');
const browser = await chromium.launch({
  args:
    process.platform === 'win32'
      ? ['--enable-gpu', '--use-angle=d3d11', '--disable-software-rasterizer']
      : ['--enable-gpu'],
});
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200));
  });
  await p.addInitScript(() => {
    let count = 0,
      tris = 0,
      prev = 0;
    window.framesLog = [];
    const proto = WebGL2RenderingContext.prototype;
    for (const key of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const fn = proto[key];
      proto[key] = function (...args) {
        count++;
        tris +=
          ((key.includes('Elements') ? args[1] : args[2]) * (key.includes('Instanced') ? args.at(-1) : 1)) /
          3;
        return fn.apply(this, args);
      };
    }
    function tick(t) {
      if (count) {
        if (prev) window.framesLog.push([t - prev, count, Math.round(tris)]);
        prev = t;
        count = tris = 0;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
  const click = (s) => p.getByRole('button', { name: s, exact: true }).click(),
    wait = (n) => p.waitForTimeout(n);
  const reset = () =>
    p.evaluate(() => {
      window.framesLog = [];
    });
  async function report(name) {
    const frames = await p.evaluate(() => window.framesLog);
    assert.ok(frames.length > 4);
    const sorted = frames.map((v) => v[0]).sort((a, b) => a - b);
    const ms = (n) => Number(n.toFixed(2));
    console.log(
      name,
      JSON.stringify({
        frames: frames.length,
        fps: ms((1000 * frames.length) / sorted.reduce((a, b) => a + b)),
        p95: ms(sorted[Math.floor(sorted.length * 0.95)]),
        max: ms(sorted.at(-1)),
        long: sorted.filter((x) => x > 50).length,
        lastCalls: frames.at(-1)[1],
      }),
    );
  }
  async function sample(name) {
    await wait(1500);
    await reset();
    await wait(5500);
    await report(name);
  }
  const url = pathToFileURL(process.argv[2]).href;
  await p.goto(url);
  await wait(1000);
  console.log(
    await p.evaluate(() => {
      const gl = document.querySelector('canvas').getContext('webgl2');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'Unknown WebGL renderer';
    }),
  );
  if (process.argv[3] === '--tactics') {
    await p.locator('[data-id=tactics]').click();
    const t = (id) => p.locator('[data-tac=' + id + ']').click();
    await t('add-yan');
    await t('add-mira');
    await sample('formation');
    await p.evaluate(() => {
      let n = 0;
      crypto.getRandomValues = (a) =>
        a.fill([3900000000, 2700000000, 2200000000, 1300000000][n++] ?? 2000000000);
    });
    await t('start');
    await p.locator('[data-tac=hands]').waitFor();
    await sample('initiative');
    await reset();
    for (let i = 0; i < 4; i++) {
      await p.locator('#rot').click();
      await wait(1150);
    }
    await report('turns');
    // Keep the five actors alive for five identical turns on both versions.
    await p.evaluate(() => {
      crypto.getRandomValues = (a) => a.fill(0);
    });
    for (let i = 0; i < 5; i++) {
      await t('bolt');
      await t('unit-2');
      await reset();
      await t('confirm');
      await wait(1350);
      await report('bolt-' + i);
      if (i < 4) for (let j = 0; j < 5; j++) await t('end');
    }
  } else {
    await p.locator('#home').click();
    await sample('village');
    for (let i = 0; i < 2; i++) {
      await click('Войти…');
      await reset();
      await p.locator('[data-id=visit4]').click();
      await p.locator('[data-id=exitRoom]').waitFor();
      await wait(1150);
      await report(i ? 'return' : 'approach');
      if (!i) await sample('home');
      await click('Выйти на улицу');
      await p.locator('[data-id=visitList]').waitFor();
      await wait(1100);
    }
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await wait(2400);
    for (let i = 0; i < 2; i++) {
      await reset();
      for (let n = 0; n < 4; n++) {
        await p.locator('#rot').click();
        await wait(1150);
      }
      if (i) {
        await click('К двери');
        await p.locator('footer').getByText('Закрыть дверь', { exact: true }).waitFor();
        await wait(1000);
      }
      await report(i ? 'turnsAndDoor' : 'firstTurns');
      await wait(1100);
    }
    // This throwaway context has its own local storage. Exercise all three coats at portrait scale.
    await p.evaluate(() => {
      const pieces = ['mira', 'yan', 'wolf', 'sheep', 'horse'].map((kind, i) => ({
        kind,
        x: [0, 1, -1, 0, 1][i],
        z: [0, 1, 0, -1, 0][i],
        side: false,
      }));
      localStorage.clear();
      localStorage.setItem('everdoor.ford.v3', JSON.stringify(pieces));
    });
    await p.reload();
    await p.locator('#party button').first().click();
    for (let i = 0; i < 2; i++) await p.locator('#plus').click();
    await sample('herd');
    assert.equal(
      await p.evaluate(() => JSON.parse(localStorage.getItem('everdoor.ford.v3.run')).actors[0].x),
      0,
    );
    if (process.argv[3]) await p.screenshot({ path: process.argv[3] });
    await reset();
    for (let i = 0; i < 4; i++) {
      await p.locator('#rot').click();
      await wait(1150);
    }
    await report('herdTurns');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
