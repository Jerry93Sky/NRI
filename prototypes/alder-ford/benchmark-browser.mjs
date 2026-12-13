import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const browser = await chromium.launch({
  args:
    process.platform === 'win32'
      ? ['--enable-gpu', '--use-angle=d3d11', '--disable-software-rasterizer']
      : [],
});
const dir = '../../.data/spatial-lab/perf/';
mkdirSync(dir, { recursive: true });
try {
  for (const profile of process.argv.slice(3).length ? process.argv.slice(3) : ['low', 'balanced', 'ultra']) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    p.on('pageerror', (e) => console.log(e.message.slice(0, 200)));
    await p.addInitScript(() => {
      localStorage.setItem('everdoor.ford.v3.run', 'unchanged');
    });
    await p.goto(pathToFileURL(process.argv[2]).href + '?quality=' + profile + '&benchmark=1');
    await p.locator('#bench[data-done]').waitFor({ timeout: 110000 });
    await p.screenshot({ path: dir + profile + '.png' });
    for (const ext of ['json', 'md']) {
      const pending = p.waitForEvent('download');
      await p
        .locator('#bench button')
        .filter({ hasText: ext === 'md' ? 'Markdown' : 'Сохранить' })
        .click();
      await (await pending).saveAs(dir + profile + '.' + ext);
    }
    const report = JSON.parse(readFileSync(dir + profile + '.json', 'utf8'));
    console.log(
      profile,
      report.size,
      report.initialMs,
      report.interactions,
      report.rows.map((r) => [r.name, r.fps, r.frameMs?.p95, r.long250, r.triangles?.median]),
      report.errors,
    );
    assert.equal(await p.evaluate(() => localStorage.getItem('everdoor.ford.v3.run')), 'unchanged');
    assert.deepEqual(report.errors, []);
    assert.equal(report.rows.length, 6);
    assert.equal(report.interrupted, false);
    assert.equal(report.losses, 0);

    const chooser = p.waitForEvent('filechooser');
    await p.locator('#bench button').filter({ hasText: 'Сравнить' }).click();
    await (await chooser).setFiles(dir + profile + '.json');
    await p.locator('#bench pre').last().filter({ hasText: 'P95, мс' }).waitFor();
    await p.close();
  }
} finally {
  await browser.close();
}
