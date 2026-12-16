import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
const root = resolve('apps/web'),
  local = createRequire(root + '/package.json');
const { chromium } = local('@playwright/test');
const { createServer } = local('vite');
const outDir = resolve('.data/figures-r93');
mkdirSync(outDir, { recursive: true });
const server = await createServer({
  root,
  configFile: false,
  resolve: { dedupe: ['three'] },
  optimizeDeps: { include: ['three', 'three/examples/jsm/exporters/GLTFExporter.js'] },
  server: { host: '127.0.0.1', port: 0, fs: { allow: [resolve('.')] }, hmr: false },
  plugins: [
    {
      name: 'offline-figures',
      load(id) {
        if (id === root.replaceAll('\\', '/') + '/r93-export.js')
          return `
 import * as T from 'three';
 import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
 import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
 import {heroRig} from '../../prototypes/alder-ford/player-appearance.ts';
 window.exportScene={T,GLTFExporter,GLTFLoader,heroRig};`;
      },
      resolveId(id) {
        if (id === '/r93-export.js') return root.replaceAll('\\', '/') + id;
      },
      configureServer(s) {
        s.middlewares.use('/export.html', (_, res) => {
          res.setHeader('content-type', 'text/html');
          res.end('<script type="module" src="/r93-export.js"></script>');
        });
      },
    },
  ],
});
await server.listen();
const browser = await chromium.launch({
  args:
    process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : ['--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.message.slice(0, 600)));
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 1200));
    else if (m.text().includes('Skeleton')) console.log(m.text());
  });
  await page.exposeFunction('saveGLB', (name, data) => {
    if (!['woman', 'man'].includes(name)) throw Error(name);
    const bytes = Buffer.from(data.split(',')[1], 'base64');
    if (bytes.toString('ascii', 0, 4) !== 'glTF') throw Error('Missing binary glTF header');
    writeFileSync(outDir + '/' + name + '.glb', bytes);
    console.log(name, bytes.length);
  });
  await page.exposeFunction('viewGLB', (name, data) => {
    if (!['woman', 'man'].includes(name)) throw Error(name);
    writeFileSync(outDir + '/' + name + '.png', Buffer.from(data.split(',')[1], 'base64'));
  });
  await page.goto(server.resolvedUrls.local[0] + 'export.html');
  await page.waitForFunction(() => window.exportScene, null, { timeout: 65000 });
  for (const gender of [0, 1])
    await page.evaluate(async (gender) => {
      const { T, heroRig, GLTFExporter } = window.exportScene;
      const rig = heroRig({
        gender,
        race: 1,
        skin: 1,
        eyes: 0,
        face: 0,
        cut: gender ? 1 : 4,
        hair: 0,
        cloth: 0,
        outfit: 6,
        circlet: 0,
        style: 0,
      });
      const name = gender ? 'man' : 'woman';
      const root = rig.root;
      root.name = 'Everdoor-' + name;
      const mesh = root.children.find((c) => c.isSkinnedMesh);
      for (const c of root.children.slice()) if (c !== mesh && !c.isBone) c.removeFromParent();
      root.rotation.y = 0;
      mesh.name = 'Figure';
      const skeleton = mesh.skeleton;
      const boneNames = skeleton.bones.map((b) => b.name);
      if (boneNames.includes('') || new Set(boneNames).size !== boneNames.length)
        throw Error('Non-unique joints');
      console.log('Skeleton', boneNames.length);
      rig.update(0, 0.033, 0, 0);
      root.rotation.y = 0;
      rig.head.rotation.set(0, 0, 0);
      const geo = mesh.geometry;
      const { surfaceUV, complexion, position, portraitRest } = geo.attributes;
      const coords = [];
      for (let i = 0; i < position.count; i++) {
        const u = surfaceUV.getX(i),
          v = surfaceUV.getY(i),
          type = Math.floor(u),
          skin = complexion.getX(i);
        // Reserve independent atlas regions for anatomy, eyes, front and back
        // clothing panels, brass hardware and the two leather finishes.
        if (skin === 2) {
          const x = portraitRest.getX(i),
            y = portraitRest.getY(i);
          coords.push(0.825 + x * 2, 0.68 + (y - 1.465) * 3.9);
        } else if (type >= 20) {
          coords.push(0.006 + 0.988 * (u - type), 0.005 + v * 0.48);
        } else if (type === 12 || type === 18) {
          coords.push((type === 12 ? 0.53 : 0.765) + 0.217 * (u - type), 0.81 + 0.18 * v);
        } else if (
          skin === 1 ||
          position.getY(i) > 1.24 ||
          (position.getY(i) < 0.88 && Math.abs(position.getX(i)) > 0.165 && type === 0)
        ) {
          coords.push(0.004 + 0.49 * u, 0.502 + v * 0.49);
        } else coords.push(0.539 + u * 0.068, 0.555 + v * 0.117);
      }
      geo.setAttribute('uv', new T.Float32BufferAttribute(coords, 2));
      const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setSize(3072, 3072);
      renderer.setClearColor(0x342d28);
      const scene = new T.Scene(),
        camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
      camera.position.z = 3;
      scene.add(root);
      let failed = false;
      renderer.debug.onShaderError = () => {
        failed = true;
      };
      const base = mesh.material.onBeforeCompile;
      mesh.material.onBeforeCompile = (shader, webgl) => {
        base(shader, webgl);
        shader.vertexShader = shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n gl_Position = vec4(uv*2.-1.,0.,1.);',
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          'gl_FragColor=vec4(diffuseColor.rgb,1.);',
        );
      };
      mesh.material.depthTest = false;
      mesh.frustumCulled = false;
      rig.head.traverse((c) => {
        if (c.isMesh) c.visible = false;
      });
      renderer.render(scene, camera);
      if (failed) throw Error('Shader error during bake');
      const baked = new T.CanvasTexture(renderer.domElement);
      baked.colorSpace = T.SRGBColorSpace;
      mesh.material = new T.MeshStandardMaterial({ map: baked, roughness: 0.72, side: T.DoubleSide });
      const used = [...new Set(geo.index.array)];
      const remap = new Map(used.map((id, i) => [id, i]));
      const clean = new T.BufferGeometry();
      for (const index of used) {
        const skin = geo.attributes.skinWeight;
        const sum = skin.getX(index) + skin.getY(index) + skin.getZ(index) + skin.getW(index);
        if (!Number.isFinite(sum) || Math.abs(sum - 1) > 0.0001) throw Error('Skin weights: ' + index);
      }
      for (const attr of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) {
        const src = geo.attributes[attr],
          size = src.itemSize;
        const array = new src.array.constructor(used.length * size);
        used.forEach((v, i) => array.set(src.array.subarray(v * size, v * size + size), i * size));
        clean.setAttribute(attr, new T.BufferAttribute(array, size));
      }
      clean.setIndex(Array.from(geo.index.array, (i) => remap.get(i)));
      mesh.geometry = clean;
      rig.head.traverse((c) => {
        if (!c.isMesh) return;
        c.visible = true;
        if (c.geometry.attributes.flow) {
          c.name = 'Hair';
          const g = (c.geometry = c.geometry.clone());
          const uv = g.attributes.uv;
          for (let i = 0; i < uv.count; i++) if (uv.getY(i) < 0) uv.setXY(i, 0.5, 0.5);
          g.deleteAttribute('flow');
          c.material = new T.MeshStandardMaterial({
            color: c.material.color,
            side: T.DoubleSide,
            roughness: 0.8,
            vertexColors: true,
          });
        } else c.name = 'Eyelids';
      });
      for (const l of rig.limbs) {
        l.arm.rotation.z = l.side * 0.321;
        l.fore.rotation.set(-0.05, 0, l.side * 0.04);
        l.thigh.rotation.z = l.side * 0.08;
        l.foot.rotation.z = -l.side * 0.08;
      }
      root.updateMatrixWorld(true);
      // Sample a steady-state gait after the springs settle. Keep the
      // default pose intact, so importing the file never starts on a bent leg.
      const saved = skeleton.bones.map((b) => [b.position.clone(), b.quaternion.clone()]);
      const poses = skeleton.bones.map(() => ({ p: [], q: [] }));
      const timestamps = [];
      const fps = 30,
        period = 36,
        dt = 1 / fps,
        step = (2 * Math.PI) / (4.02 * period);
      for (let f = -period * 2; f <= period; f++) {
        rig.update((f + period * 2) * dt, dt, step, 0);
        if (f < 0) continue;
        timestamps.push(f * dt);
        skeleton.bones.forEach((b, i) => {
          poses[i].p.push(...b.position.toArray());
          poses[i].q.push(...b.quaternion.toArray());
        });
      }
      const tracks = [];
      skeleton.bones.forEach((b, i) => {
        b.position.copy(saved[i][0]);
        b.quaternion.copy(saved[i][1]);
        if (b.name === 'root' || b.name.startsWith('patella'))
          tracks.push(new T.VectorKeyframeTrack(b.uuid + '.position', timestamps, poses[i].p));
        tracks.push(new T.QuaternionKeyframeTrack(b.uuid + '.quaternion', timestamps, poses[i].q));
      });
      const clip = new T.AnimationClip('Walking', -1, tracks);
      root.updateMatrixWorld(true);
      const glb = await new GLTFExporter().parseAsync(root, {
        binary: true,
        onlyVisible: true,
        animations: [clip],
      });
      const reader = new FileReader();
      const ready = new Promise((resolve) => (reader.onload = () => resolve(reader.result)));
      reader.readAsDataURL(new Blob([glb]));
      await window.saveGLB(name, await ready);
      const imported = await new window.exportScene.GLTFLoader().parseAsync(glb, '');
      if (imported.animations.length !== 1 || imported.animations[0].tracks.length < skeleton.bones.length)
        throw Error('Missing gait');
      const preview = new T.Scene();
      preview.add(imported.scene, new T.HemisphereLight(0xfffaf5, 0xe6e1d6, 1.52));
      const sun = new T.DirectionalLight(0xfffaf1, 2.1);
      sun.position.set(1, 2, 2);
      preview.add(sun);
      renderer.setSize(520, 940);
      const cam = new T.OrthographicCamera(-0.56, 0.56, 1.012, -1.012, 0.1, 10);
      cam.position.set(0.9, 0.91, 4);
      cam.lookAt(0, 0.91, 0);
      renderer.setClearColor(0x98969a);
      renderer.render(preview, cam);
      await window.viewGLB(name, renderer.domElement.toDataURL());
      renderer.dispose();
    }, gender);
} finally {
  await browser.close();
  await server.close();
}
