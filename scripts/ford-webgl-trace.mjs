// Optional attribution pass. Timings are synchronous JS waits, not GPU timestamps.
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = createRequire(new URL('../apps/web/package.json', import.meta.url))('@playwright/test');
const browser = await chromium.launch({ channel: 'chrome', headless: false });
const dir = '.data/webgl-' + Date.now();
mkdirSync(dir, { recursive: true });
console.log(dir);
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await p.addInitScript(() => {
    window.trace = [];
    window.shader = [];
    const gl = WebGL2RenderingContext.prototype;
    const source = gl.shaderSource;
    gl.shaderSource = function (shader, code) {
      window.shader.push([
        performance.now(),
        code
          .split('\n')
          .filter((l) => l.startsWith('#define '))
          .slice(0, 30),
        code.length,
      ]);
      return source.call(this, shader, code);
    };
    for (const name of [
      'getProgramInfoLog',
      'getShaderInfoLog',
      'getActiveAttrib',
      'getAttribLocation',
      'getUniformBlockIndex',
      'getExtension',
      'clientWaitSync',
      'getBufferSubData',
      'getInternalformatParameter',
      'getVertexAttrib',
      'checkFramebufferStatus',
      'compileShader',
      'linkProgram',
      'getProgramParameter',
      'getShaderParameter',
      'getUniformLocation',
      'texImage2D',
      'texSubImage2D',
      'texStorage2D',
      'generateMipmap',
      'bufferData',
      'drawElements',
      'drawElementsInstanced',
      'getError',
      'getParameter',
      'readPixels',
      'clear',
      'useProgram',
      'getActiveUniform',
    ]) {
      const original = gl[name];
      gl[name] = function (...args) {
        const start = performance.now(),
          result = original.apply(this, args);
        const time = performance.now() - start;
        if (time >= 0.5 || name === 'linkProgram' || name === 'compileShader')
          window.trace.push([name, start, time]);
        return result;
      };
    }
  });
  await p.goto(
    pathToFileURL(resolve('prototypes/alder-ford/dist/EVERDOOR.html')).href + '?quality=low&benchmark=1',
  );
  await p.locator('#bench[data-done]').waitFor({ timeout: 110000 });
  const data = await p.evaluate(() => ({
    calls: window.trace,
    shader: window.shader,
    marks: performance
      .getEntriesByType('mark')
      .filter((e) => e.name.startsWith('ford.'))
      .map((e) => [e.name, e.startTime]),
  }));
  writeFileSync(dir + '/calls.json', JSON.stringify(data));
  const marks = Object.fromEntries(data.marks);
  for (const id of ['turn', 'enter', 'enterAgain']) {
    const start = marks['ford.' + id],
      end = marks['ford.' + id + '.frame'];
    console.log(
      id,
      Math.round(end - start),
      data.calls
        .filter(([, t]) => t >= start && t <= end)
        .sort((a, b) => b[2] - a[2])
        .slice(0, 5),
    );
  }
} finally {
  await browser.close();
}
