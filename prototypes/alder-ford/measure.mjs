import { createRequire } from 'node:module';
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(new URL('../../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, open: false } });
await server.listen();
const browser = await chromium.launch();
try {
  const p = await browser.newPage();
  await p.route('**/measure.html', (r) => r.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await p.goto(server.resolvedUrls.local[0] + 'measure.html');
  const rows = await p.evaluate(async () => {
    const { groups, labels } = await import('/editor.ts');
    const { edge, terrain, roles } = await import('/world.ts');
    const { model, spriteExtent } = await import('/scenery.ts');
    const { traveller } = await import('/actors.ts');
    const { metre } = await import('/units.ts');
    const { outdoorScale } = await import('/dimensions.ts');
    const T = await import('/node_modules/three/build/three.module.js');
    const kinds = Object.values(groups).flat();
    if (
      new Set(kinds).size !== kinds.length ||
      Object.keys(labels).some((k) => k !== 'erase' && !kinds.includes(k))
    )
      throw Error('catalog mismatch');
    return kinds.map((kind) => {
      let type = '3D',
        w,
        h,
        d;
      if (terrain(kind)) {
        type = 'модуль';
        w = d = 1 / metre;
        h = 0;
      } else {
        const role = roles.indexOf(kind);
        const o = role < 0 ? model({ kind, x: 0, z: 0, side: false }) : traveller(role).root;
        if (edge(kind)) o.scale.y = 0.39;
        else o.scale.multiplyScalar(role < 0 ? outdoorScale(kind) : metre);
        o.rotation.y = 0;
        o.updateMatrixWorld(true);
        const sprite = o.children.find((a) => a.isSprite);
        if (sprite && o.children.every((child) => child.isSprite || child.material?.transparent)) {
          const [a, b] = spriteExtent(kind);
          w = (a * sprite.scale.x * o.scale.x) / metre;
          h = (b * sprite.scale.y * o.scale.y) / metre;
          d = null;
          type = 'проекция';
        } else {
          const box = new T.Box3();
          o.traverse((child) => {
            if (!child.isMesh || child.material.transparent) return;
            if (child.isSkinnedMesh) {
              child.skeleton.update();
              box.setFromObject(child, true);
            } else {
              const m = new T.Matrix4(),
                point = new T.Vector3(),
                attr = child.geometry.attributes.position;
              for (let i = 0; i < (child.isInstancedMesh ? child.count : 1); i++) {
                if (child.isInstancedMesh) child.getMatrixAt(i, m);
                else m.identity();
                m.premultiply(child.matrixWorld);
                for (let j = 0; j < attr.count; j++)
                  box.expandByPoint(point.fromBufferAttribute(attr, j).applyMatrix4(m));
              }
            }
          });
          [w, h, d] = box.getSize(new T.Vector3()).divideScalar(metre).toArray();
        }
      }
      return [kind, labels[kind], type, ...[w, h, d].map((v) => (v == null ? null : +v.toFixed(2)))];
    });
  });
  const ranges = {
    mira: [1.66, 1.8],
    yan: [1.76, 1.88],
    ruta: [1.6, 1.82],
    apple: [4, 8],
    pine: [10, 21],
    oak: [7, 18],
    willow: [7, 18],
    horse: [1.7, 2.4],
    wolf: [0.8, 1.18],
    sheep: [0.7, 1.1],
    fountain: [2.5, 4.3],
    boat: [0.4, 0.75],
    well: [2, 2.8],
    cart: [1.8, 2.6],
    chair: [0.8, 1.18],
    barrel: [0.6, 0.95],
    chest: [0.5, 0.9],
    tent: [2.2, 3.8],
    door: [2.75, 3.3],
  };
  for (const [k, label, type, w, h, d] of rows) {
    assert.ok(
      label && w > 0 && (type === 'модуль' ? h === 0 : h > 0) && (type === 'проекция' ? d === null : d > 0),
      k,
    );
    if (k in ranges) assert.ok(h >= ranges[k][0] && h <= ranges[k][1], k);
    if (k === 'bed') assert.ok(d >= 1.9 && d <= 2.14);
    if (k === 'boat') assert.ok(d >= 2.95 && d <= 3.05);
    if (k === 'pine') assert.ok(w < 10 && d < 10);
  }
  const report = [
    '# Размеры объектов Ольхового брода',
    '',
    'Измерения в метрах для слоя деревни, исходный размер 100 %, позиция (0, 0), без отражения. Команда `node measure.mjs` проверяет состав библиотеки и габариты. Для обновления таблицы добавьте `--write`.',
    '',
    'Для 3D взяты крайние вершины непрозрачных объектов, включая навесы, светильники, шапки и геометрию листвы. У мебели учитывается всё содержимое. У дверей и окон измеряется целая секция стены с обрамлением. Для проекций приведён видимый прямоугольник по порогу прозрачности. Глубина у них отсутствует. Для покрытий приведён шаг сетки, высота зависит от рельефа. Художественные диапазоны в проверке действуют только для указанных в скрипте объектов.',
    '',
    '| Код | Объект | Тип | Ширина | Высота | Глубина |',
    '|---|---|---|---:|---:|---:|',
    ...rows.map((r) => '| ' + r.map((x) => x ?? '—').join(' | ') + ' |'),
    '',
  ].join('\n');
  if (process.argv.includes('--write')) await writeFile('SCALE.md', report);
  else assert.equal((await readFile('SCALE.md', 'utf8')).replaceAll('\r', ''), report);
  console.log(rows.length, 'catalog items OK');
} finally {
  await browser.close();
  await server.close();
}
