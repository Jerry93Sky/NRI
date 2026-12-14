// Run after npm run build, with Playwright installed in the web workspace.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { preview } from 'vite';
const { chromium } = createRequire(new URL('../../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } });
const browser = await chromium.launch({
  args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errors = [];
  await p.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const draw = proto.drawElements;
    proto.drawElements = function (mode, n, index, offset) {
      if (window.samples && mode === this.TRIANGLES && n > 15000) window.samples.add(n / 3);
      return draw.call(this, mode, n, index, offset);
    };
  });
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(-300));
  });
  const shot = async (n) =>
    process.argv.includes('--capture') && p.screenshot({ path: 'screens/quality-' + n + '.png' });
  const read = () => p.evaluate(() => localStorage.getItem('everdoor.ford.v3.run'));
  const dims = () => p.locator('#world canvas').evaluate((c) => [c.width, c.height]);
  await p.goto(server.resolvedUrls.local[0] + '?quality=low');
  await p.locator('#fordView').waitFor();
  await p.waitForTimeout(1000);
  assert.deepEqual(await dims(), [960, 540]);
  const before = await read();
  assert.ok(before);
  await shot('low');
  await p.click('#graphicsOpen');
  await p.locator('#graphicsPanel summary').first().click();
  await shot('panel');
  for (const profile of ['balanced', 'ultra', 'low']) {
    await p.selectOption('#quality', profile);
    await p.waitForTimeout(450);
    assert.deepEqual(await dims(), profile === 'low' ? [960, 540] : [1280, 720]);
    assert.equal(await read(), before);
    console.log(
      profile,
      'distinct large indexed draws (triangles)',
      await p.evaluate(async () => {
        window.samples = new Set();
        for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
        const values = [...window.samples].sort((a, b) => a - b);
        delete window.samples;
        return values;
      }),
    );
  }
  await p.selectOption('[data-option=scale]', '0.85');
  await p.click('#graphicsClose');
  assert.deepEqual(await dims(), [1088, 612]);
  await p.goto(server.resolvedUrls.local[0]);
  await p.locator('#fordView').waitFor();
  await p.waitForTimeout(1000);
  assert.deepEqual(await dims(), [1088, 612]);
  await p.click('[data-id=tactics]');
  await p.click('[data-tac=start]');
  await p.waitForTimeout(900);
  const battle = await read();
  const contextLost = await p.locator('#world canvas').evaluate((c) => {
    const gl = c.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    setTimeout(() => ext.restoreContext(), 750);
    return true;
  });
  if (contextLost) {
    await p.locator('#graphicsNotice').waitFor();
    await p.locator('#graphicsNotice').waitFor({ state: 'hidden' });
    await p.waitForTimeout(1200);
    assert.equal(await read(), battle);
    assert.deepEqual(await dims(), [1088, 612]);
    await shot('restored');
    await p.click('[data-tac=end]');
    assert.notEqual(await read(), battle);
  }
  assert.deepEqual(errors, []);
  const fallback = await browser.newPage();
  await fallback.addInitScript(() => {
    const native = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (name, ...args) {
      return name === 'webgl2' ? null : native.call(this, name, ...args);
    };
  });
  await fallback.goto(server.resolvedUrls.local[0]);
  await fallback.getByText('WebGL 2 недоступен', { exact: true }).waitFor();
  await fallback.getByRole('link', { name: 'Повторить с 3D Low' }).waitFor();
  await fallback.close();
  console.log(
    'Graphics settings and local state OK · WebGL recovery ' + (contextLost ? 'OK' : 'not supported'),
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
