// Isolated render study. Generates a contact sheet from the same rigs used on the table.
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, open: false, hmr: false },
  cacheDir: 'dist/.study-cache',
});
await server.listen();
const browser = await chromium.launch({
  args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [],
});
try {
  const p = await browser.newPage({ viewport: { width: 1600, height: 840 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await p.route('**/study.html', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#131819;color:wheat;font:21px Georgia}main{position:absolute;inset:0;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(2,1fr)}article{text-align:center;padding:378px 0 0;background:linear-gradient(transparent 85%,#141414aa);box-shadow:inset 0 0 0 1px #8e794344}</style><main></main>',
    }),
  );
  await p.goto(server.resolvedUrls.local[0] + 'study.html');
  const result = await p.evaluate(async () => {
    const [
      { traveller },
      { wolfRig },
      { model },
      { setFootSurface },
      { collection, appearance },
      { preset },
      { pose, posture },
    ] = await Promise.all([
      import('/actors.ts'),
      import('/wolf-rig.ts'),
      import('/scenery.ts'),
      import('/footing.ts'),
      import('/powers.ts'),
      import('/tactics.ts'),
      import('/combat-view.ts'),
    ]);
    const T = await import('/node_modules/three/build/three.module.js');
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1.68, 1.68, 1.325, -1.325, 0.1, 30),
      renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(1600, 840);
    renderer.setClearColor(0x243336);
    renderer.setScissorTest(true);
    document.body.prepend(renderer.domElement);
    scene.add(new T.HemisphereLight(0xfff9ec, 0xb6b8bf, 1.56));
    const key = new T.DirectionalLight('#fff0cf', 2.4),
      rim = new T.DirectionalLight('#f7dec9', 2.3);
    key.position.set(3, 4, 4);
    rim.position.set(-2, 3, -3);
    scene.add(key, rim);
    const floor = new T.Mesh(new T.PlaneGeometry(10, 10), new T.MeshStandardMaterial({ color: '#394446' }));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    let planted = 0,
      gaitPenetration = 0,
      gaitSteps = 0,
      worst = 0,
      poses = 0;
    const models = [];
    for (const [i, m] of collection((form) => preset(form, { x: 0, z: 0 })).entries()) {
      const look = appearance({ ...m, name: 'Переименовано' });
      if (!look) throw Error('look lost on rename');
      const humanoid = m.form !== 'wolf';
      const rig = humanoid ? traveller(m.form === 'mira' ? 0 : 1, look) : undefined;
      const root = rig?.root ?? model({ kind: m.form, x: 0, z: 0, side: false });
      root.position.set(0, 0, 0);
      const update = rig?.update ?? wolfRig(root, look);
      root.userData.combat = true;
      root.userData.signature = m.profile.powers[0].effect;
      scene.add(root);
      const name = document.createElement('article');
      name.textContent = m.name;
      document.querySelector('main').append(name);
      const yaw = humanoid ? (i % 2 ? 0.42 : -0.42) : i === 0 ? 1.03 : -1.02;
      for (let j = 0; j < 90; j++) {
        const t = j / 90;
        pose(root, { x: 0, z: 0 }, { from: { x: 0, z: 0 }, to: { x: 2, z: 0 }, kind: 'ice' }, t, !humanoid);
        posture(root, j >= 30 && j < 60, 1 / 30, false);
        update(t, 1 / 30, j < 26 ? 0.08 : 0, yaw);
        root.updateMatrixWorld(true);
        root.traverse((o) => {
          if (o.isBone && !o.matrixWorld.elements.every(Number.isFinite)) throw Error('invalid pose');
        });
        poses++;
      }
      pose(root, { x: 0, z: 0 }, undefined, 0, !humanoid);
      for (const gradient of [-0.22, 0, 0.22]) {
        const slope = (x, z) => gradient * (0.6 * x + 0.8 * z);
        setFootSurface(slope);
        root.rotation.y = yaw;
        for (let j = 0; j < 25; j++) update(2, 1 / 30, 0, yaw);
        root.updateMatrixWorld(true);
        if (humanoid) {
          let n = 0;
          root.traverse((o) => {
            if (o.isBone && Math.abs(o.position.y + 0.332) < 0.00001) {
              n++;
              const v = new T.Vector3(0, -0.084, 0.055).applyMatrix4(o.matrixWorld);
              worst = Math.max(worst, Math.abs(v.y - slope(v.x, v.z)));
            }
          });
          if (n !== 2) throw Error('missing shoes');
          for (let step = 0; step < 60; step++) {
            root.position.x += Math.sin(yaw) * 0.064;
            root.position.z += Math.cos(yaw) * 0.064;
            root.position.y = slope(root.position.x, root.position.z);
            update(step / 60, 1 / 60, 0.064, yaw);
            root.updateMatrixWorld(true);
            root.traverse((o) => {
              if (o.isBone && Math.abs(o.position.y + 0.332) < 0.00001) {
                const p = new T.Vector3(0, -0.084, 0.055).applyMatrix4(o.matrixWorld);
                gaitPenetration = Math.max(gaitPenetration, slope(p.x, p.z) - p.y);
                if (Math.abs(slope(p.x, p.z) - p.y) < 0.01) planted++;
                gaitSteps++;
              }
            });
          }
          root.position.set(0, 0, 0);
          for (let step = 0; step < 20; step++) update(2, 1 / 30, 0, yaw);
        }
      }
      setFootSurface(() => 0);
      update(2, 1 / 30, 0, yaw);
      const x = (i % 3) * 533,
        y = i < 3 ? 420 : 0;
      renderer.setScissor(x, y, 534, 420);
      renderer.setViewport(x, y, 534, 420);
      const aim = humanoid ? 0.94 : 0.87;
      camera.position.set(0, 1.9, 5.7);
      camera.lookAt(0, aim, 0);
      renderer.render(scene, camera);
      models.push({
        look,
        triangles: renderer.info.render.triangles - 2,
        calls: renderer.info.render.calls - 1,
      });
      scene.remove(root);
    }
    return { worst, planted, gaitPenetration, gaitSteps, models, poses };
  });
  console.log(result);
  if (process.argv.includes('--capture')) await p.screenshot({ path: 'screens/creatures.png' });
  assert.equal(result.models.length, 6);
  assert.equal(new Set(result.models.map((m) => m.look)).size, 6);
  assert.ok(result.worst < 0.025);
  assert.ok(result.gaitPenetration < 0.025);
  assert.equal(result.gaitSteps, 1440);
  assert.ok(result.planted > 300 && result.planted < 1000);
  await p.goto(server.resolvedUrls.local[0]);
  p.setDefaultTimeout(25000);
  const press = (attr, value) => p.locator('[data-' + attr + '="' + value + '"]').click();
  const t = (id) => press('tac', id),
    book = (id) => press('book', id);
  await press('id', 'tactics');
  await t('remove');
  for (let i = 0; i < 6; i++) {
    await t('book');
    await book('open-' + i);
    assert.equal(await p.locator('[data-k=look]').inputValue(), result.models[i].look);
    await book('add');
  }
  await t('editSpec');
  await p.locator('[data-k=look]').selectOption('witch');
  await book('replace');
  await t('save');
  await p.reload();
  await press('id', 'tactics');
  await p.selectOption('#shelf', '0');
  await t('start');
  const ids = await p.evaluate(() =>
    JSON.parse(localStorage.getItem('everdoor.ford.v3.run'))
      .tactics.b.units.filter((u) => u.side)
      .map((u) => u.look),
  );
  assert.deepEqual(ids.sort(), ['ash', 'bell', 'reed', 'thorn', 'witch', 'witch']);
  await p.reload();
  await p.locator('[data-tac=stop]').waitFor();
  await t('stop');
  await t('close');
  assert.deepEqual(errors, []);
  console.log('Six deployments and model replacement preserved across two reloads');
} finally {
  await browser.close();
  await server.close();
}
