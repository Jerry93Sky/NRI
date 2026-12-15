import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
// Use the label from portrait-views.mjs <label> --hair.
const label = process.argv[2] ?? 'cuts';
if (!/^[a-z0-9-]+$/.test(label)) throw Error('Invalid capture label');
const sharp = createRequire(resolve('apps/server/package.json'))('sharp');
fs.mkdirSync('docs/releases/r94', { recursive: true });
for (const g of [0, 1])
  for (let i = 0; i < 7; i++) {
    for (const angle of ['hair', 'profile']) {
      const id = 'hair-' + g + '-' + i;
      const name = id + (angle === 'profile' ? '-side' : '') + '.png';
      const p = '.data/portraits/' + label + '/' + name;
      await sharp(p)
        .extract({ left: 35, top: 117, width: 500, height: 500 })
        .jpeg({ quality: 95 })
        .toFile('docs/releases/r94/' + angle + '-' + g + '-' + i + '.jpg');
    }
  }
const { chromium } = createRequire(resolve('apps/web/package.json'))('@playwright/test');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1450, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(resolve('docs/releases/R94_GALLERY.html')).href);
  const capture = async (name, save = true) => {
    if (
      (await page.locator('img').count()) !== ({ ancestries: 12, hair: 7, profile: 7, builds: 6 }[name] ?? 6)
    )
      throw Error('Unexpected gallery size');
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    if (name && save) await page.screenshot({ path: 'docs/releases/r94/' + name + '.png', fullPage: true });
  };
  await capture('ancestries');
  await page.setViewportSize({ width: 1180, height: 780 });
  for (const g of ['Женские', 'Мужские']) {
    await page.getByRole('button', { name: g, exact: true }).click();
    for (let i = 0; i < 10; i++) {
      await page.locator('nav button').nth(i).click();
      await capture(
        { 0: 'ancestries', 2: 'humans', 7: 'hair', 8: 'profile', 9: 'builds' }[i],
        g === 'Женские' && i !== 0,
      );
    }
  }
  if (errors.length) throw Error(errors.join('\n'));
} finally {
  await browser.close();
}
console.log('All 20 views decoded');
