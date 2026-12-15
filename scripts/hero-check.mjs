import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const web = resolve('apps/web');
const require = createRequire(resolve(web,'package.json'));
const { chromium, expect } = require('@playwright/test');
const { preview } = require('vite');
const server = await preview({
  root:web, build:{outDir:process.env.NRI_LAB_CLONE === '1' ? resolve('.data/spatial-lab/unified-web') : 'dist'},
  preview:{host:'127.0.0.1',port:0},
});
let browser;
try {
  browser = await chromium.launch({args: process.platform === 'win32'
    ? ['--enable-gpu','--use-angle=d3d11'] : ['--enable-unsafe-swiftshader']});
  const page = await browser.newPage({reducedMotion:'reduce',viewport:{width:1440,height:900}});
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('console',message=>{
    if(message.type()==='error' && /shader|WebGLProgram/i.test(message.text()))errors.push(message.text().slice(0,800));
  });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]+'hero.html');
  await expect(page.locator('#panel')).not.toBeEmpty({timeout:20000});
  const canvas=page.locator('#figure canvas');
  await expect(canvas).toHaveAttribute('data-framing','full',{timeout:60000});
  await page.locator('#random').click();
  await page.locator('#zoom').click();
  await expect(page.locator('#figure')).toHaveClass(/portrait/);
  await expect(canvas).toHaveAttribute('data-framing','portrait',{timeout:60000});
  const read = () => page.evaluate(() => localStorage.getItem('everdoor.player-design.1'));
  const saved = await read();
  assert.ok(saved);
  await page.reload();
  await expect(page.locator('#panel')).not.toBeEmpty({timeout:20000});
  assert.equal(await read(),saved);
  for(let i=0;i<4;i++) await page.locator('#next').click();
  await expect(page.locator('#heroName')).toBeVisible();
  assert.deepEqual(errors,[]);
  console.log('Hero preview, zoom, draft reload and five steps OK');
} finally {
  await browser?.close();
  await server.close();
}
