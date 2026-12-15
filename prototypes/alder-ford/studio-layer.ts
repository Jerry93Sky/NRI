import { assemble } from './kit-assembly';
import { buildingScale, type House } from '../../packages/contracts/src/spatial';
import { furnishing } from './ford-catalog';
import { furnitureBounds } from '../../packages/contracts/src/furnitureBounds';
import { coverCorners, furnishingScale } from '../../packages/contracts/src/spatial';
import * as T from 'three';
import { model, studioPaths } from './scenery';
import { outdoorScale } from './dimensions';
import { foundation, terrain, type Kind } from './world';
import { sill } from './units';

type Part = { house?:House|undefined; asset?: keyof typeof furnitureBounds | undefined; lit?: boolean | undefined; elevation?: number | undefined; coverWidth?:number | undefined; id: string; kind: Kind; x: number; y: number; scale: number; angle: number; material: number };
export type Layout = {
  props: Part[];
  dusk: boolean;
  atmosphere?: import('../../packages/contracts/src/spatial').Atmosphere | undefined;
  highlight?: string[];
  area?: { x: number; y: number; radius: number } | null;
};
export function studioLayer(
  scene: T.Scene,
  floor: (x: number, z: number) => number,
  _sun: T.DirectionalLight,
  refresh:()=>void = ()=>{},
  hasInn=false,
  canvas?:HTMLCanvasElement,
) {
  const paintPaths = studioPaths();
  let oldPath = '';
  const applied = new Map<string, Part>();
  const nodes = new Map<string, T.Group>(),
    templates = new Map<string, T.Group>();
  const outline = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(64 * 3), 3).setUsage(T.DynamicDrawUsage);
  outline.setAttribute('position', positions);
  const line = new T.LineLoop(
    outline,
    new T.LineBasicMaterial({ color: 0xffcb53, depthTest: false, transparent: true }),
  );
  line.renderOrder = 90;
  line.frustumCulled = false;
  line.visible = false;
  scene.add(line);
  const fire = new T.PointLight(0xff9f40, 0, 3.8, 1.8);
  scene.add(fire);

  let previous: Layout | undefined;
  const palette = [0xffffff, 0x88af69, 0xe25b45, 0x669de2];
  const originals = new WeakMap<T.Mesh, T.MeshStandardMaterial>();
  const variants = new Map<T.MeshStandardMaterial, Map<number, T.MeshStandardMaterial>>();
  function tint(root: T.Group, index: number) {
    root.traverse((n) => {
      if (!(n instanceof T.Mesh) || !(n.material instanceof T.MeshStandardMaterial)) return;
      const base = originals.get(n) ?? n.material;
      originals.set(n, base);
      if (!index) {
        n.material = base;
        return;
      }
      let colors = variants.get(base);
      if (!colors) {
        colors = new Map();
        variants.set(base, colors);
      }
      let m = colors.get(index);
      if (!m) {
        m = base.clone();
        m.color.multiply(new T.Color(palette[index]));
        colors.set(index, m);
      }
      n.material = m;
    });
  }
  function detach(root: T.Group) {
    root.removeFromParent();
    // Only the instance attributes belong to a clone. Its geometry and textures are shared.
    root.traverse((n) => {
      if (n instanceof T.InstancedMesh) n.dispose();
    });
  }
  function template(p: Part) {
    const key = p.kind;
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
    // The local grove's crown pointer is a subtree, not serializable clone metadata.
    delete g.userData.crown;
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
  function report(){
    if(!canvas)return;
    let count=0,calls=0,stalls=0;
    for(const node of nodes.values())if(node.userData.kit){
      count+=node.children[0]?.userData.components??0;
      calls+=node.children[0]?.children.length??0;
    }
    for(const node of nodes.values())if(node.userData.stall&&node.children.length)stalls++;
    canvas.dataset.loadedStalls=String(stalls);
    canvas.dataset.kitParts=String(count);
    canvas.dataset.kitBatches=String(calls);
  }
  function sync(doc?: Layout) {
    if (doc === previous) return;
    previous = doc;
    doc ??= { props: [], dusk: false };
    line.material.depthTest=doc.props.some(p=>!!p.house&&!!doc?.highlight?.includes(p.id));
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
      const old = applied.get(p.id);
      const changed=!old || old.kind!==p.kind || old.asset!==p.asset || old.lit!==p.lit ||
        (old.house!==p.house && JSON.stringify(old.house)!==JSON.stringify(p.house));
      if (!g || changed) {
        if (g) detach(g);
        g = p.asset||p.house ? new T.Group() : template(p).clone();
        if(p.house){
          const mount=g;
          mount.userData.kit=true;
          assemble(p.house,()=>nodes.get(p.id)===mount).then(mesh=>{
            if(!mesh||nodes.get(p.id)!==mount)return;
            mount.add(mesh);
            tint(mount,applied.get(p.id)?.material??0);
            report();refresh();
          }).catch(()=>{
            if(nodes.get(p.id)===mount&&canvas)canvas.dispatchEvent(new CustomEvent('kit-error',{bubbles:true}));
          });
        }else if(p.asset){
          const mount=g;
          mount.userData.stall=['Baker','Butcher','Fisher','Orchard','Smith','Apothecary','Armourer','Merchant'].includes(p.asset);
          furnishing(p.asset,p.lit).then(mesh=>{
            if(nodes.get(p.id)!==mount)return;
            mount.add(mesh);
            tint(mount,applied.get(p.id)?.material??0);
            if(mount.userData.stall)report();
            refresh();
          }).catch(()=>console.warn('Missing furniture',p.asset));
        }
        nodes.set(p.id, g);
        scene.add(g);
      }
      if (!old || old.kind !== p.kind || old.material !== p.material) tint(g, p.material);
      if (
        !old ||
        changed || p.elevation!==old.elevation ||
        p.x !== old.x ||
        p.y !== old.y ||
        p.scale !== old.scale ||
        p.angle !== old.angle
      ) {
        const x = p.x / 64 - 15,
          z = p.y / 64 - 15;
        const factor=p.asset?furnishingScale(p,hasInn):1;
        g.position.set(x, floor(x, z) + 0.008 + factor*(p.elevation??0)/2, z);
        g.scale.setScalar(p.scale*factor);
        g.rotation.y = (-p.angle * Math.PI) / 180;
      }
      applied.set(p.id, p);
      if (p.kind === 'fire') {
        fire.position.copy(g.position);
        fire.position.y += 0.33;
        fire.intensity = doc.dusk ? 2.3 : 1.75;
      }
      if (doc.highlight?.includes(p.id)) {
        if(p.house){
          for(const {xyz:[x,y]} of p.house.parts)
            box.expandByPoint(g.localToWorld(new T.Vector3(x*buildingScale/2,0,-y*buildingScale/2)));
        }else if(p.asset){
          const b=furnitureBounds[p.asset];
          for(const dx of [-1,1]) for(const dz of [-1,1])
            box.expandByPoint(g.localToWorld(new T.Vector3(dx*b.width/4,0,dz*b.depth/4)));
        }else box.expandByObject(g);
      }
    }
    for (const [id, g] of nodes)
      if (!keep.has(id)) {
        detach(g);
        applied.delete(id);
        nodes.delete(id);
      }
    report();
    const pts: T.Vector3[] = [];
    const point = (x: number, z: number) => pts.push(new T.Vector3(x, floor(x, z) + 0.03, z));
    const selected=doc.highlight?.length===1?doc.props.find(p=>p.id===doc.highlight?.[0]):undefined;
    if(selected?.coverWidth){
      for(const p of coverCorners(selected))point(p.x/64-15,p.y/64-15);
    }else if (doc.area) {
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
      pts.forEach((v, i) => positions.setXYZ(i, v.x, v.y, v.z));
      positions.needsUpdate = true;
      outline.setDrawRange(0, pts.length);
    }
  }
  return {
    sync,
    dispose() {
      if (idle !== undefined) cancelIdleCallback(idle);
      line.geometry.dispose();
      line.material.dispose();
      line.removeFromParent();
      fire.removeFromParent();
      nodes.forEach(detach);
      applied.clear();
      variants.forEach((colors) => colors.forEach((m) => m.dispose()));
      variants.clear();
      previous = undefined;
      // Only dispose per-template geometry after every dependent clone is detached.
      templates.forEach((root) =>
        root.traverse((n) => {
          if (n instanceof T.Mesh && n.userData.unique) n.geometry.dispose();
        }),
      );
      templates.clear();
      nodes.clear();
    },
  };
}
