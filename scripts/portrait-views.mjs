// Run on a local production build. Uses a disposable, offline hero draft, no account.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const web = resolve('apps/web'),
  local = createRequire(resolve(web, 'package.json'));
const { chromium, expect } = local('@playwright/test');
const { preview } = local('vite');
const label = process.argv[2] ?? 'current';
assert.match(label, /^[a-z0-9-]+$/);
const folder = '.data/portraits/' + label;
mkdirSync(folder, { recursive: true });
const server = await preview({
  root: web,
  build: { outDir: 'dist' },
  preview: { host: '127.0.0.1', port: 0 },
});
let browser;
try {
  browser = await chromium.launch({
    args:
      process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : ['--enable-unsafe-swiftshader'],
  });
  const errors = [];
  const gallery = process.argv[3] === '--classes';
  const faces = process.argv[3] === '--faces';
  const haircuts = process.argv[3] === '--hair';
  const builds = process.argv[3] === '--builds';
  const matching = process.argv[3] === '--matching';
  const thumbnails = process.argv[3] === '--thumbs' || matching || builds || haircuts || faces;
  const tailoring = process.argv[3] === '--wardrobe';
  const hood = process.argv[3] === '--hood';
  const film = process.argv[3] === '--film';
  const figures = hood || film || process.argv[3] === '--figures';
  const samples = haircuts
    ? Array.from({ length: 14 }, (_, i) => {
        const gender = Math.floor(i / 7),
          cut = i % 7;
        return [
          'hair-' + gender + '-' + cut,
          { gender, cut, race: 1, skin: 1, circlet: 0, hair: 2, outfit: 6 },
        ];
      })
    : figures
      ? [0, 1].map((gender) => [
          'body-' + gender,
          { gender, race: 1, cut: hood ? 2 : gender ? 1 : 4, circlet: 0, outfit: 6, skin: 1, hair: 0 },
        ])
      : tailoring
        ? Array.from({ length: 14 }, (_, i) => {
            const gender = Math.floor(i / 7),
              outfit = i % 7;
            return ['coat-' + gender + '-' + outfit, { gender, outfit, race: 1, cut: gender, circlet: 0 }];
          })
        : thumbnails
          ? Array.from({ length: 12 }, (_, i) => {
              const gender = Math.floor(i / 6),
                race = i % 6;
              return [
                'race-' + gender + '-' + race,
                {
                  gender,
                  race,
                  cut: faces ? (gender ? 1 : 4) : matching || builds ? 1 : gender,
                  circlet: 0,
                  skin: 1,
                  hair: matching || builds ? 2 : 0,
                  outfit: 6,
                },
              ];
            })
          : [
              ['elf', {}],
              ['man', { name: 'Рен', gender: 1, race: 1, cut: 1, hair: 2, eyes: 2, circlet: 0 }],
              ['human', { name: 'Ива', race: 1, face: 2, skin: 2, hair: 4, cut: 1, circlet: 0 }],
              ['horns', { name: 'Тар', gender: 1, race: 2, face: 1, skin: 3, eyes: 3, cut: 2, circlet: 0 }],
            ];
  for (const [name, look] of samples) {
    if ((thumbnails || tailoring) && process.argv[4] && !process.argv.slice(4).includes(name)) continue;
    if (gallery && name !== 'man') continue;
    if (
      !figures &&
      !gallery &&
      !thumbnails &&
      !tailoring &&
      process.argv[3] &&
      !process.argv.slice(3).includes(name)
    )
      continue;
    const page = await browser.newPage({ viewport: { width: 1600, height: 1040 }, reducedMotion: 'reduce' });
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 600));
    });
    await page.addInitScript(
      (s) =>
        localStorage.getItem('everdoor.player-design.1') ??
        localStorage.setItem(
          'everdoor.player-design.1',
          JSON.stringify({ style: 0, cloth: 0, outfit: 0, ...s }),
        ),
      look,
    );
    await page.goto(server.resolvedUrls.local[0] + 'hero.html');
    const canvas = page.locator('#figure canvas');
    await expect(canvas).toHaveAttribute('data-framing', 'full', { timeout: 60000 });
    if (film) {
      const b = await canvas.boundingBox();
      const x = Math.round(b.x + b.width / 2);
      const clip = { x: x - 228, y: 94, width: 456, height: 776 };
      await page.locator('#linenLook').click();
      await page.waitForTimeout(600);
      await page.mouse.move(x, 410);
      await page.mouse.down();
      await page.mouse.move(x + 22, 410);
      await page.mouse.up();
      await page.waitForTimeout(400);
      await page.evaluate(() => {
        const queue = [];
        let now = performance.now();
        window.requestAnimationFrame = (cb) => queue.push(cb);
        window.nextFrame = () => {
          now += 1000 / 24;
          for (const cb of queue.splice(0)) cb(now);
        };
      });
      await page.mouse.move(x, 410);
      await page.mouse.down();
      for (let i = 0; i < 192; i++) {
        await page.evaluate((i) => {
          if (i === 9) document.querySelector('#stride').click();
          if (i === 48 || i === 156) document.querySelector('#skeleton').click();
        }, i);
        const turn = Math.min(1, Math.max(0, (i - 17) / 164));
        await page.mouse.move(x - 449 * (turn - Math.sin(turn * 2 * Math.PI) / (2 * Math.PI)), 410);
        await page.evaluate(() => window.nextFrame());
        await page.screenshot({
          path: folder + '/' + name + '-' + String(i).padStart(3, '0') + '.png',
          clip,
        });
        if (i % 24 === 0) console.log(name, i);
        assert.deepEqual(errors, []);
      }
      await page.mouse.up();
      await page.close();
      continue;
    }
    if (figures) {
      if (!hood) {
        await page.locator('#linenLook').click();
        const draft = await page.evaluate(() => JSON.parse(localStorage.getItem('everdoor.player-design.1')));
        assert.equal(draft.outfit, 6);
        assert.equal(draft.cut, look.gender ? 1 : 4);
      }
      const b = await canvas.boundingBox();
      const x = Math.round(b.x + b.width / 2);
      const clip = { x: x - 230, y: 88, width: 460, height: 795 };
      for (const [view, dx] of [
        ['studio', 0],
        ['front', 22],
        ['three', -55],
        ['side', -57],
        ['rear-three', -56],
        ['back', -56],
        ['opposite', -112],
      ]) {
        if (dx) {
          await page.mouse.move(x, 410);
          await page.mouse.down();
          await page.mouse.move(x + dx, 410, { steps: 5 });
          await page.mouse.up();
        }
        await page.waitForTimeout(350);
        await page.screenshot({ path: folder + '/' + name + '-' + view + '.png', clip });
        assert.deepEqual(errors, []);
      }
      await page.mouse.move(x, 410);
      await page.mouse.down();
      await page.mouse.move(x - 112, 410, { steps: 5 });
      await page.mouse.up();
      await page.locator('#skeleton').click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: folder + '/' + name + '-rig.png' });
      await page.locator('#pose').click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: folder + '/' + name + '-guard-rig.png', clip });
      await page.locator('#skeleton').click();
      await page.waitForTimeout(200);
      await page.screenshot({ path: folder + '/' + name + '-guard.png', clip });
      await page.locator('#pose').click();
      await page.locator('#skeleton').click();
      await page.locator('#skeleton').click();
      await page.locator('#stride').click();
      await page.waitForTimeout(620);
      await page.screenshot({ path: folder + '/' + name + '-walk.png', clip });
      await page.locator('#stride').click();
      assert.deepEqual(errors, []);
      console.log(name, 'captured');
      await page.close();
      continue;
    }
    if (gallery) {
      page.setDefaultTimeout(75000);
      const click = async (key, i) =>
        page
          .locator('[data-key="' + key + '"][data-i="' + i + '"]')
          .first()
          .click();
      const draft = async () =>
        page.evaluate(() => JSON.parse(localStorage.getItem('everdoor.player-design.1')));
      const frame = async () =>
        page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
        );
      const b = await canvas.boundingBox();
      const clip = { x: Math.round(b.x + b.width / 2) - 260, y: 88, width: 520, height: 795 };
      await frame();
      await page.screenshot({ path: folder + '/species.png' });
      await page.locator('#next').click();
      for (const i of [3, 8, 1, 0, 6, 4, 2, 5, 7, 9, 10, 11]) {
        await click('job', i);
        await frame();
        const d = await draft();
        assert.equal(d.style, i + 1);
        assert.equal(d.race, 1);
        assert.equal(d.gender, 1);
        await page.screenshot({ path: folder + '/job-' + i + '.png', clip });
        assert.deepEqual(errors, []);
        console.log('style', d.style, d.outfit);
      }
      await click('step', 0);
      await click('detail', 2);
      const axis = page.locator('[data-axis=jaw]');
      await axis.press('End');
      assert.equal((await draft()).jaw, 10);
      await frame();
      await page.screenshot({ path: folder + '/sculpt.png' });
      await click('detail', 3);
      await frame();
      await page.screenshot({ path: folder + '/wardrobe.png' });
      await click('outfit', 0);
      await click('detail', 1);
      await click('cut', 1);
      await page.locator('#next').click();
      await click('job', 3);
      assert.equal((await draft()).outfit, 0);
      assert.equal((await draft()).cut, 1);
      await page.locator('#classLook').click();
      const d = await draft();
      assert.equal(d.outfit, 3);
      assert.equal(d.cut, 2);
      assert.equal(d.jaw, 10);
      await page.reload();
      await expect(canvas).toHaveAttribute('data-framing', 'full', { timeout: 60000 });
      assert.deepEqual(await draft(), d);
      assert.deepEqual(errors, []);
      console.log('Manual overrides, restore, morph and reload OK');
      await page.close();
      continue;
    }
    if (builds) {
      const b = await canvas.boundingBox();
      await page.waitForTimeout(300);
      await page.screenshot({
        path: folder + '/' + name + '.png',
        clip: { x: Math.round(b.x + b.width / 2) - 234, y: 88, width: 468, height: 794 },
      });
      assert.deepEqual(errors, []);
      await page.close();
      console.log(name, 'captured');
      continue;
    }
    if (tailoring) {
      const b = await canvas.boundingBox();
      await page.waitForTimeout(500);
      await page.screenshot({
        path: folder + '/' + name + '.jpg',
        quality: 94,
        clip: {
          x: Math.round(b.x + b.width / 2) - 155,
          y: Math.round(b.y + b.height * 0.19),
          width: 310,
          height: 189,
        },
      });
      if (name === 'coat-0-2' || name === 'coat-1-5') {
        await page.locator('[data-key="detail"][data-i="3"]').first().click();
        await page.screenshot({ path: folder + '/' + name + '.png' });
      }
      assert.deepEqual(errors, []);
      console.log(name, 'captured');
      await page.close();
      continue;
    }
    await page.locator('#zoom').click();
    await expect(canvas).toHaveAttribute('data-framing', 'portrait', { timeout: 60000 });
    await page.waitForTimeout(500);
    const b = await canvas.boundingBox();
    const x = Math.round(b.x + b.width / 2);
    const clip = { x: x - 242, y: 120, width: 484, height: 560 };
    if (faces) {
      const click = async (key, i) =>
        page
          .locator('[data-key="' + key + '"][data-i="' + i + '"]')
          .first()
          .click();
      await click('detail', 1);
      const portraits = [];
      for (let f = 0; f < 6; f++) {
        await click('face', f);
        const draft = await page.evaluate(() => JSON.parse(localStorage.getItem('everdoor.player-design.1')));
        assert.equal(draft.face, f);
        await page.waitForTimeout(210);
        const id = 'face-' + look.race + '-' + look.gender + '-' + f;
        const pic = await page.screenshot({
          path: folder + '/' + id + '.jpg',
          quality: 94,
          clip: { x: x - 182, y: look.race === 3 ? 230 : 267, width: 364, height: 364 },
        });
        assert(!portraits.some((p) => p.equals(pic)), id + ' duplicated another portrait');
        portraits.push(pic);
        assert.deepEqual(errors, []);
        console.log(id);
      }
      if (look.race === 1) {
        await page.screenshot({ path: folder + '/panel-' + look.gender + '.png' });
        await click('detail', 2);
        for (const key of ['Home', 'End']) {
          for (const input of await page.locator('[data-axis]').all()) await input.press(key);
          await page.waitForTimeout(230);
          await page.screenshot({ path: folder + '/limits-' + look.gender + '-' + key + '.png', clip });
        }
        await page.reload();
        await expect(canvas).toHaveAttribute('data-framing', 'full', { timeout: 60000 });
        assert.equal(
          await page.evaluate(() => JSON.parse(localStorage.getItem('everdoor.player-design.1')).face),
          5,
        );
      }
      assert.deepEqual(errors, []);
      await page.close();
      continue;
    }
    if (haircuts || matching) {
      const portrait = { x: x - 285, y: 102, width: 570, height: 630 };
      await page.screenshot({ path: folder + '/' + name + '.png', clip: portrait });
      if (haircuts) {
        await page.mouse.move(x, 410);
        await page.mouse.down();
        await page.mouse.move(x - 123, 410, { steps: 5 });
        await page.mouse.up();
        await page.waitForTimeout(300);
        await page.screenshot({ path: folder + '/' + name + '-side.png', clip: portrait });
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log(name, 'captured');
      continue;
    }
    if (thumbnails) {
      await page.screenshot({
        path: folder + '/' + name + '.jpg',
        quality: 94,
        clip: { x: x - 215, y: 197, width: 430, height: 430 },
      });
      assert.deepEqual(errors, []);
      await page.close();
      console.log(name, 'captured');
      continue;
    }
    const shot = async (view) => {
      await page.waitForTimeout(350);
      await page.screenshot({ path: folder + '/' + name + '-' + view + '.png', clip });
      assert.deepEqual(errors, []);
    };
    await shot('studio');
    for (const [view, dx] of [
      ['front', 22],
      ['three', -55],
      ['side', -57],
    ]) {
      await page.mouse.move(x, 410);
      await page.mouse.down();
      await page.mouse.move(x + dx, 410, { steps: 5 });
      await page.mouse.up();
      await shot(view);
    }
    if (name === 'elf') {
      const change = async (key, i) => {
        await page.locator('[data-key="' + key + '"][data-i="' + i + '"]').click();
        await page.waitForTimeout(380);
        const draft = await page.evaluate(() => JSON.parse(localStorage.getItem('everdoor.player-design.1')));
        assert.equal(draft[key], i);
      };
      const view = async () => {
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
        );
        return page.screenshot({ clip });
      };
      const original = await view();
      await change('face', 1);
      const broad = await view();
      assert(!original.equals(broad));
      await change('face', 2);
      const fine = await view();
      assert(!fine.equals(original) && !fine.equals(broad));
      await change('face', 0);
      const restored = await view();
      assert(original.equals(restored), 'Restoring the neutral face changed the portrait');
      await page.locator('#zoom').click();
      await change('race', 1);
      await change('race', 0);
      await page.locator('#zoom').click();
      await page.waitForTimeout(450);
      await shot('restored');
      assert.deepEqual(errors, []);
    }
    await page.close();
    console.log(name, 'captured');
  }
} finally {
  await browser?.close();
  await server.close();
}
