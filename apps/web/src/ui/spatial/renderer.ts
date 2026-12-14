import { visionMesh } from '../../../../../prototypes/alder-ford/vision-mesh';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PublicToken } from '@nri/contracts';
import type { ScenePoint } from '@nri/contracts/geometry';
import { spatialScale, type SpatialScene } from '@nri/contracts/spatial';
import type { TableCanvasProps } from '../TableCanvas';
import type { Quality } from './SpatialSwitch';

const shade = (color: string) => new T.Color(color);
const budget = {
  low: { resolution: 0.75, shadow: 0, foliage: 1, fps: 30 },
  balanced: { resolution: 1, shadow: 512, foliage: 2, fps: 45 },
  high: { resolution: 1.4, shadow: 1024, foliage: 3, fps: 60 },
  ultra: { resolution: 1.75, shadow: 1024, foliage: 3, fps: 60 },
};
function release(node: T.Object3D) {
  node.traverse((m) => {
    if (m instanceof T.Mesh || m instanceof T.Line) {
      m.geometry.dispose();
      if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose());
      else m.material.dispose();
    }
  });
}

// Batch opaque decoration per room or per miniature, leaving token IDs independently selectable.
function sculpture() {
  const pieces: T.BufferGeometry[] = [];
  function part(
    geometry: T.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
  ) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    const c = shade(color),
      count = g.attributes.position!.count,
      rgb = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) c.toArray(rgb, i * 3);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    g.deleteAttribute('uv');
    pieces.push(g.scale(w, h, d).rotateY(-angle).translate(x, y, z));
  }
  return {
    box: (c: string, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) =>
      part(new T.BoxGeometry(), c, x, y, z, w, h, d, angle),
    round: (c: string, x: number, y: number, z: number, w: number, h: number, d: number) =>
      part(new T.IcosahedronGeometry(0.5, 1), c, x, y, z, w, h, d),
    cone: (c: string, x: number, y: number, z: number, r: number, h: number, top = 0) =>
      part(new T.CylinderGeometry(top, r, h, 10), c, x, y, z, 1, 1, 1),
    finish() {
      const geo = mergeGeometries(pieces);
      pieces.forEach((p) => p.dispose());
      const m = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 }));
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    },
  };
}

function environment(p: TableCanvasProps, scene: SpatialScene, quality: Quality) {
  const { cell, pixel } = spatialScale(p.gridSize, p.unitsPerCell);
  const w = p.sceneWidth * pixel,
    h = p.sceneHeight * pixel;
  const s = sculpture();
  const density = budget[quality].foliage;
  // A decorative margin outside the playable rectangle. No visual prop here changes collision.
  s.box('#365c64', w / 2, -0.44, h / 2, w * 4, 0.14, h * 4);
  s.box('#544233', w / 2, -0.22, h / 2, w + 0.22, 0.4, h + 0.22);
  s.box('#737e52', w / 2, -0.04, h / 2, w, 0.08, h);
  let seed = 762;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function tree(x: number, z: number, k: number) {
    s.cone('#533a29', x, 0.59 * k, z, 0.16 * k, 1.18 * k, 0.1 * k);
    for (let j = 0; j < density + 1; j++)
      s.cone(
        ['#254636', '#33533c', '#456644', '#52704a'][j]!,
        x,
        (1.18 + j * 0.45) * k,
        z,
        (0.93 - j * 0.13) * k,
        1.67 * k,
      );
  }
  // Ground inlay in the public ford demo. Keep the grid legible above the paving.
  for (let i = 0; i < 30; i++) {
    const x = ((i + 0.5) * cell) / 3;
    const z = (7.5 + 0.88 * Math.sin((i * Math.PI) / 30)) * cell;
    for (let j = -2; j <= 2; j++) {
      if (Math.abs(j) === 2 && rand() < 0.28) continue;
      s.box(
        ['#918260', '#958662', '#867952'][Math.floor(rand() * 3)]!,
        x,
        0.001,
        z + j * 0.47,
        0.49,
        0.004,
        0.45,
        rand() * 0.16,
      );
    }
  }
  for (let i = 0; i < 32; i++) {
    const x = ((i + 0.5) * w) / 32,
      z = ((i + 0.5) * h) / 32;
    s.round('#615542', x, -0.21, h + 0.4, 1.4, 0.51, 1.14);
    s.round('#736653', w + 0.34, -0.16, z, 1.07, 0.42, 1.24);
    if (i % 2 === 0) {
      tree(x, -0.48, 0.65 + rand() * 0.63);
      tree(-0.62, z, 0.61 + rand() * 0.45);
    }
  }
  for (let i = 0; i < 84 * density; i++)
    s.box(
      rand() > 0.5 ? '#7b895b' : '#6d784d',
      rand() * w,
      0.001,
      rand() * h,
      0.04 + rand() * 0.24,
      0.004,
      0.03 + rand() * 0.14,
      rand() * 4,
    );
  for (let i = 0; i < 60 * density; i++)
    s.box('#729692', rand() * w, -0.36, h + rand() * 5 + 0.65, 0.12 + rand() * 0.57, 0.025, 0.035);
  if (p.gridEnabled) {
    for (let x = 0; x <= w; x += cell) s.box('#999571', x, 0.007, h / 2, 0.016, 0.009, h);
    for (let z = 0; z <= h; z += cell) s.box('#999571', w / 2, 0.007, z, w, 0.009, 0.016);
  }
  for (const wall of scene.segments) {
    const { start: a, end: b } = wall;
    const x = ((a.x + b.x) * pixel) / 2,
      z = ((a.y + b.y) * pixel) / 2,
      len = Math.hypot(a.x - b.x, a.y - b.y) * pixel,
      rot = Math.atan2(b.y - a.y, b.x - a.x);
    const door = wall.kind === 'DOOR',
      height = door ? 1.38 : wall.kind === 'WINDOW' ? 0.73 : 1.24;
    if (!wall.open) {
      s.box(door ? '#82472a' : '#ab9374', x, height / 2, z, len, height, 0.18, rot);
      s.box(door ? '#e1ae55' : '#654834', x, height, z, len + 0.04, 0.105, 0.23, rot);
      if (!door) {
        const posts = Math.ceil(len / 2);
        for (let j = 0; j < posts; j++) {
          const along = (j / posts - 0.5) * len;
          s.box(
            '#654834',
            x + Math.cos(rot) * along,
            height / 2,
            z + Math.sin(rot) * along,
            0.15,
            height,
            0.23,
            rot,
          );
        }
      }
      if (wall.kind === 'WINDOW') s.box('#79c4d4', x, height + 0.31, z, len, 0.55, 0.09, rot);
    }
    if (door) {
      for (const at of [a, b]) s.box('#492d21', at.x * pixel, 0.81, at.y * pixel, 0.22, 1.62, 0.26, rot);
      if (wall.open) s.box('#73d1ab', x, 0.025, z, len, 0.04, 0.22, rot);
    }
  }
  for (const o of p.objects) {
    if (o.sceneId !== p.sceneId || !o.visible || o.opacity <= 0) continue;
    const x = (o.x + o.width / 2) * pixel,
      z = (o.y + o.height / 2) * pixel,
      dx = o.width * pixel,
      dz = o.height * pixel,
      rot = (o.rotation * Math.PI) / 180;
    const asset = o.mapAppearance?.asset;
    if (asset === 'roof') continue; // open floor view
    if (asset === 'oak' || asset === 'pine') tree(x, z, Math.min(1.7, Math.max(0.45, dx / 2)));
    else if (asset === 'steps')
      for (let j = 0; j < 5; j++)
        s.box('#b19975', x, (j + 1) * 0.063, z + (dz * (j - 2)) / 5, dx, (j + 1) * 0.126, dz / 5);
    else if (asset === 'table' || asset === 'chair') {
      s.box('#835a38', x, 0.59, z, dx, 0.1, dz, rot);
      s.cone('#4c301b', x, 0.28, z, 0.2, 0.56, 0.14);
    } else s.box(o.color ?? '#b28a5b', x, 0.048, z, dx, 0.075, dz, rot);
  }
  return s.finish();
}
function figure(t: PublicToken) {
  const s = sculpture();
  const cloak = t.color,
    metal = '#ae8b53';
  s.cone('#33261e', 0, 0.055, 0, 0.49, 0.11, 0.46);
  s.cone(t.borderColor, 0, 0.12, 0, 0.46, 0.038, 0.46);
  for (const i of [-1, 1]) {
    s.box('#49372e', i * 0.123, 0.37, 0, 0.16, 0.51, 0.22);
    s.round('#473023', i * 0.123, 0.2, 0.057, 0.21, 0.17, 0.35);
    s.round(cloak, i * 0.253, 0.96, 0, 0.19, 0.52, 0.24);
    s.round('#d49a6a', i * 0.266, 0.72, 0.066, 0.132, 0.21, 0.15);
  }
  s.cone(cloak, 0, 0.86, 0, 0.335, 0.74, 0.216);
  s.cone('#4d3326', 0, 0.875, 0, 0.292, 0.11, 0.29);
  s.box(metal, 0, 0.88, 0.289, 0.13, 0.087, 0.033);
  s.round('#e4b390', 0, 1.41, 0.03, 0.35, 0.45, 0.36);
  s.round('#492f21', 0, 1.51, -0.015, 0.393, 0.338, 0.379);
  s.round('#67432c', 0, 1.38, -0.13, 0.36, 0.33, 0.2);
  s.cone(metal, 0, 1.22, 0, 0.279, 0.055, 0.23);
  const model = s.finish();
  model.scale.set(Math.min(2, t.width), 1, Math.min(2, t.height));
  model.rotation.y = (-t.rotation * Math.PI) / 180;
  return model;
}

export function startBoard(
  canvas: HTMLCanvasElement,
  p: TableCanvasProps,
  scene: SpatialScene,
  q: Quality,
  project: (positions: Map<string, ScenePoint>) => void,
  onFailure: () => void,
) {
  const scale = spatialScale(p.gridSize, p.unitsPerCell);
  const opts = budget[q];
  const renderer = new T.WebGLRenderer({ canvas, antialias: q !== 'low', powerPreference: 'default' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, opts.resolution));
  renderer.shadowMap.enabled = !!opts.shadow;
  const world = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 600);
  world.background = shade('#233d41');
  const w = p.sceneWidth * scale.pixel,
    h = p.sceneHeight * scale.pixel;
  const focus = new T.Vector3(w / 2, 0, h / 2);
  const sun = new T.DirectionalLight('#fff0cb', 2.2);
  sun.position.copy(focus).add(new T.Vector3(-15, 22, 10));
  sun.target.position.copy(focus);
  sun.castShadow = !!opts.shadow;
  if (opts.shadow) {
    sun.shadow.mapSize.setScalar(opts.shadow);
    const r = Math.hypot(w, h) * 0.56;
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: 90 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = 0.04;
  }
  world.add(new T.HemisphereLight('#fff7e2', '#e1b583', 1.72), sun, sun.target);
  let terrain = environment(p, scene, q),
    zoom = 1,
    angle = 0.46,
    raf = 0,
    previous = 0;
  world.add(terrain);
  const tokens = new Map<string, { model: T.Mesh; to: T.Vector3; key: string }>();
  const ray = new T.Raycaster(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const screen = (at: ScenePoint) => {
    const v = new T.Vector3(at.x * scale.pixel, 0, at.y * scale.pixel).project(camera);
    return { x: ((1 + v.x) * canvas.clientWidth) / 2, y: ((1 - v.y) * canvas.clientHeight) / 2 };
  };
  const projection = {
    screen,
    world(at: ScenePoint) {
      ray.setFromCamera(
        new T.Vector2((at.x / canvas.clientWidth) * 2 - 1, 1 - (at.y / canvas.clientHeight) * 2),
        camera,
      );
      return scale.scenePoint(ray.ray.intersectPlane(plane, new T.Vector3())!);
    },
  };
  function schedule() {
    if (!raf) raf = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    raf = 0;
    if (now - previous < 1000 / opts.fps - 1) {
      schedule();
      return;
    }
    const dt = Math.min(0.09, (now - previous) / 1000);
    previous = now;
    const positions = new Map<string, ScenePoint>();
    for (const [id, { model, to }] of tokens) {
      const d = model.position.distanceTo(to);
      if (d > 0.005) {
        model.position.lerp(to, Math.min(1, (dt * 7) / d));
        schedule();
      } else model.position.copy(to);
      positions.set(id, screen(scale.scenePoint(model.position)));
    }
    project(positions);
    renderer.render(world, camera);
    canvas.dataset.spatialReady = 'true';
  }
  function view() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    const aspect = width / height,
      s = Math.abs(Math.sin(angle)),
      c = Math.abs(Math.cos(angle));
    const range = (Math.max(w * c + h * s, (h * c + w * s) * 0.72 * aspect) * 0.56) / zoom;
    camera.left = -range;
    camera.right = range;
    camera.top = range / aspect;
    camera.bottom = -camera.top;
    camera.position.set(65 * Math.sin(angle), 62, 65 * Math.cos(angle)).add(focus);
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const o = screen({ x: 0, y: 0 }),
      dx = screen({ x: p.gridSize, y: 0 }),
      dy = screen({ x: 0, y: p.gridSize });
    Object.assign(canvas.dataset, {
      originX: o.x,
      originY: o.y,
      axisXx: dx.x - o.x,
      axisXy: dx.y - o.y,
      axisYx: dy.x - o.x,
      axisYy: dy.y - o.y,
    });
    schedule();
  }
  const observer = new ResizeObserver(view);
  observer.observe(canvas);
  view();
  const lost = (e: Event) => {
    e.preventDefault();
    onFailure();
  };
  canvas.addEventListener('webglcontextlost', lost);
  const sight=visionMesh(world,n=>n*scale.pixel,()=>0);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = p.objects,
    lastScene = scene;
  return {
    projection,
    update(next: TableCanvasProps, projection: SpatialScene, instant: boolean) {
      if (last !== next.objects || lastScene !== projection) {
        world.remove(terrain);
        release(terrain);
        terrain = environment(next, projection, q);
        world.add(terrain);
        last = next.objects;
        lastScene = projection;
      }
      sight(next.stealthZones,next.tokens);
      const present = new Set<string>();
      for (const t of next.tokens) {
        if (t.sceneId !== next.sceneId) continue;
        present.add(t.id);
        const target = scale.token(t),
          to = new T.Vector3(target.x, 0, target.z);
        const key = JSON.stringify([t.color, t.borderColor, t.rotation, t.width, t.height]);
        const old = tokens.get(t.id);
        if (!old || old.key !== key) {
          if (old) {
            world.remove(old.model);
            release(old.model);
          }
          const model = figure(t);
          model.position.copy(to);
          world.add(model);
          tokens.set(t.id, { model, to, key });
        } else {
          old.to = to;
          if (instant || reduce || old.model.position.distanceTo(to) > 6 * scale.cell)
            old.model.position.copy(to);
        }
      }
      for (const [id, { model }] of tokens)
        if (!present.has(id)) {
          world.remove(model);
          release(model);
          tokens.delete(id);
        }
      schedule();
    },
    pan(dx: number, dy: number) {
      const a = projection.world({ x: 0, y: 0 }),
        b = projection.world({ x: dx, y: dy });
      focus.x = T.MathUtils.clamp(focus.x + (a.x - b.x) * scale.pixel, 0, w);
      focus.z = T.MathUtils.clamp(focus.z + (a.y - b.y) * scale.pixel, 0, h);
      view();
    },
    orbit(delta:number){angle+=delta;view()},
    camera(action: string) {
      if (action === 'fit') {
        zoom = 1;
        angle = 0.46;
        focus.set(w / 2, 0, h / 2);
      } else if (action === 'rotate') angle += Math.PI / 2;
      else zoom = T.MathUtils.clamp(zoom * (action === 'in' ? 1.25 : 0.8), 0.6, 6);
      view();
    },
    dispose() {
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      cancelAnimationFrame(raf);
      release(world);
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}
