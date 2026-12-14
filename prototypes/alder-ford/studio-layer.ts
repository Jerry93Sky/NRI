import * as T from 'three';
import { model, studioPaths } from './scenery';
import { outdoorScale } from './dimensions';
import { foundation, terrain, type Kind } from './world';
import { sill } from './units';

type Part = { id: string; kind: Kind; x: number; y: number; scale: number; angle: number; material: number };
export type Layout = {
  props: Part[];
  dusk: boolean;
  highlight?: string[];
  area?: { x: number; y: number; radius: number } | null;
};
export function studioLayer(
  scene: T.Scene,
  floor: (x: number, z: number) => number,
  sun: T.DirectionalLight,
) {
  const paintPaths = studioPaths();
  let oldPath = '';
  let lastLayout = '';
  const nodes = new Map<string, T.Group>(),
    templates = new Map<string, T.Group>();
  const outline = new T.BufferGeometry();
  const line = new T.LineLoop(
    outline,
    new T.LineBasicMaterial({ color: 0xffcb53, depthTest: false, transparent: true }),
  );
  line.renderOrder = 90;
  line.visible = false;
  scene.add(line);
  const fire = new T.PointLight(0xff9f40, 0, 3.8, 1.8);
  scene.add(fire);
  const sky = scene.children.find((n) => n instanceof T.HemisphereLight) as T.HemisphereLight;
  let previous: Layout | undefined;
  const palette = [0xffffff, 0x88af69, 0xe25b45, 0x669de2];
  const tinted = new Set<T.Material>();
  function template(p: Part) {
    const key = p.kind + '/' + p.material;
    const cached = templates.get(key);
    if (cached) return cached;
    const root = new T.Group();
    const piece = { kind: p.kind, x: 0, z: 0, side: false };
    const g = model(piece);
    if (terrain(p.kind)) g.position.set(-0.5, 0, -0.5);
    else {
      g.scale.multiplyScalar(outdoorScale(p.kind));
      g.position.set(0, foundation(piece) ? sill - 0.32 * g.scale.y : 0, 0);
    }
    if (p.material)
      g.traverse((n) => {
        if (n instanceof T.Mesh && n.material instanceof T.MeshStandardMaterial) {
          const m = n.material.clone();
          m.color.multiply(new T.Color(palette[p.material]));
          tinted.add(m);
          n.material = m;
        }
      });
    root.add(g);
    root.userData.key = key;
    templates.set(key, root);
    return root;
  }
  // Prime expensive shared meshes in idle slices, outside pointer handlers.
  const queue: Kind[] = ['tent', 'house', 'pine', 'oak', 'flowers', 'well'];
  let idle: number | undefined;
  function prime() {
    const kind = queue.shift();
    if (kind) template({ kind, id: '', angle: 0, x: 0, y: 0, material: 0, scale: 1 });
    if (queue.length) idle = requestIdleCallback(prime);
  }
  if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(prime);
  function sync(doc?: Layout) {
    if (doc === previous || !doc) return;
    previous = doc;
    const key = JSON.stringify([doc.props, doc.dusk, doc.highlight, doc.area]);
    if (key === lastLayout) return;
    lastLayout = key;
    sun.intensity = doc.dusk ? 0.66 : 3.13;
    sun.color.set(doc.dusk ? 0xff9958 : 0xffe0ae);
    sky.intensity = doc.dusk ? 0.72 : 1.04;
    sky.color.set(doc.dusk ? 0x93aaff : 0xd8e6ff);
    const keep = new Set<string>(),
      box = new T.Box3();
    fire.intensity = 0;
    const paths = doc.props.filter((p) => p.kind === 'road');
    const hash = paths.map((p) => [p.x, p.y].join(',')).join('/');
    if (hash !== oldPath) {
      paintPaths(paths);
      oldPath = hash;
    }
    for (const p of doc.props) {
      if (terrain(p.kind)) {
        if (doc.highlight?.includes(p.id)) {
          const x = Math.floor(p.x / 64) - 15,
            z = Math.floor(p.y / 64) - 15;
          box.expandByPoint(new T.Vector3(x, 0, z));
          box.expandByPoint(new T.Vector3(x + 1, 0, z + 1));
        }
        continue;
      }
      keep.add(p.id);
      let g = nodes.get(p.id);
      if (!g || g.userData.key !== p.kind + '/' + p.material) {
        g?.removeFromParent();
        g = template(p).clone();
        nodes.set(p.id, g);
        scene.add(g);
      }
      const x = p.x / 64 - 15,
        z = p.y / 64 - 15;
      g.position.set(x, floor(x, z) + 0.008, z);
      g.scale.setScalar(p.scale);
      g.rotation.y = (-p.angle * Math.PI) / 180;
      if (p.kind === 'fire') {
        fire.position.copy(g.position);
        fire.position.y += 0.33;
        fire.intensity = doc.dusk ? 2.3 : 1.75;
      }
      if (doc.highlight?.includes(p.id)) box.expandByObject(g);
    }
    for (const [id, g] of nodes)
      if (!keep.has(id)) {
        g.removeFromParent();
        nodes.delete(id);
      }
    const pts: T.Vector3[] = [];
    const point = (x: number, z: number) => pts.push(new T.Vector3(x, floor(x, z) + 0.03, z));
    if (doc.area) {
      const a = doc.area;
      for (let i = 0; i < 64; i++)
        point(
          (a.x + Math.cos((i * Math.PI) / 32) * a.radius) / 64 - 15,
          (a.y + Math.sin((i * Math.PI) / 32) * a.radius) / 64 - 15,
        );
    } else if (!box.isEmpty()) {
      box.expandByScalar(0.08);
      const a = box.min,
        b = box.max;
      point(a.x, a.z);
      point(b.x, a.z);
      point(b.x, b.z);
      point(a.x, b.z);
    }
    line.visible = pts.length > 0;
    if (line.visible) {
      line.geometry.dispose();
      line.geometry = new T.BufferGeometry().setFromPoints(pts);
    }
  }
  return {
    sync,
    dispose() {
      if (idle !== undefined) cancelIdleCallback(idle);
      line.geometry.dispose();
      line.material.dispose();
      tinted.forEach((m) => m.dispose());
      templates.clear();
      nodes.clear();
    },
  };
}
