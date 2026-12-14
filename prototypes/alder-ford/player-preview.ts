import { anatomy } from './anatomy';
import { eyelids } from './player-lids';
import { tailor } from './player-costume';
import { playerMaterial } from './player-finishes';
import { groom } from './player-hair';
import * as T from 'three';
import { traveller } from './actors';
import { frameClock } from './frame-clock';
type Look = {
  gender: number;
  race: number;
  outfit: number;
  hair: number;
  skin: number;
  eyes: number;
  cut: number;
  face: number;
  circlet: number;
};
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
function ancestry(head: T.Bone, race: number, skin: T.Color, circlet: number) {
  const accents = new T.Group();
  head.add(accents);
  const gold = new T.MeshStandardMaterial({ color: '#e4b66b', roughness: 0.36, metalness: 0.48 });
  for (const s of [-1, 1]) {
    if (race !== 1) {
      // A folded pinna tapers from the jaw to the tip.
      const surface = new T.BufferGeometry();
      const p: number[] = [],
        ix: number[] = [],
        colors: number[] = [];
      const rings = 28,
        steps = 18;
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        for (let i = 0; i < rings; i++) {
          const a = (i * 2 * Math.PI) / rings;
          const radius = Math.pow(1 - t, 0.87);
          p.push(
            s * (0.083 + 0.15 * t),
            0.013 + 0.113 * t * t + 0.052 * radius * Math.sin(a),
            -0.034 - 0.05 * t + 0.019 * radius * Math.cos(a) - 0.023 * radius * Math.max(0, Math.cos(a)) ** 4,
          );
          colors.push(
            ...skin
              .clone()
              .multiplyScalar(0.53 + 0.47 * Math.sin(a) ** 2)
              .toArray(),
          );
          if (j) {
            const k = j * rings + i,
              n = j * rings + ((i + 1) % rings);
            ix.push(k - rings, n - rings, k, k, n - rings, n);
          }
        }
      }
      surface.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      surface.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      surface.setIndex(ix);
      surface.computeVertexNormals();
      accents.add(
        new T.Mesh(surface, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide })),
      );
      const hoop = new T.Mesh(new T.TorusGeometry(0.023, 0.003, 8, 24), gold);
      hoop.position.set(0.125 * s, -0.023, -0.039);
      accents.add(hoop);
    }
    if (race === 2) {
      const curve = new T.CatmullRomCurve3([
        v(s * 0.084, 0.144, 0.048),
        v(s * 0.16, 0.205, 0.03),
        v(s * 0.202, 0.264, -0.06),
        v(s * 0.179, 0.304, -0.14),
        v(s * 0.134, 0.345, -0.172),
      ]);
      const horn = new T.TubeGeometry(curve, 64, 0.055, 20);
      const points = horn.getAttribute('position');
      for (let j = 0; j <= 64; j++) {
        const center = curve.getPointAt(j / 64),
          scale = (1 - j / 64) ** 0.74 * (1 + 0.07 * Math.sin(j * 1.65));
        for (let i = 0; i <= 20; i++) {
          const k = j * 21 + i;
          const point = new T.Vector3().fromBufferAttribute(points, k).lerp(center, 1 - scale);
          points.setXYZ(k, point.x, point.y, point.z);
        }
      }
      horn.computeVertexNormals();
      accents.add(new T.Mesh(horn, new T.MeshStandardMaterial({ color: '#482934', roughness: 0.48 })));
      const band = new T.Mesh(new T.TorusGeometry(0.04, 0.004, 8, 32), gold);
      band.position.copy(curve.getPointAt(0.35));
      band.quaternion.setFromUnitVectors(v(0, 0, 1), curve.getTangentAt(0.35));
      accents.add(band);
    }
  }
  if (circlet) {
    const jewel = new T.MeshStandardMaterial({ color: '#3ba99e', metalness: 0.28, roughness: 0.13 });
    const chain = (points: T.Vector3[], r: number) =>
      accents.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), 32, r, 8), gold));
    for (const sign of [-1, 1]) {
      chain(
        [
          v(0, 0.098, 0.143),
          v(0.05 * sign, 0.126, 0.132),
          v(0.1 * sign, 0.14, 0.106),
          v(0.155 * sign, 0.117, 0.045),
          v(0.155 * sign, 0.093, -0.055),
        ],
        0.004,
      );
      chain([v(0, 0.12, 0.143), v(0.055 * sign, 0.113, 0.135), v(0.096 * sign, 0.137, 0.106)], 0.0018);
      for (let j = 1; j < 5; j++) {
        const bead = new T.Mesh(new T.SphereGeometry(0.003, 10, 6), gold);
        bead.position.set(sign * 0.016 * j, 0.108 + j * 0.002, 0.145 - j * 0.002);
        accents.add(bead);
      }
    }
    const stone = new T.Mesh(new T.OctahedronGeometry(0.012), jewel);
    stone.scale.y = 1.5;
    stone.position.set(0, 0.104, 0.148);
    accents.add(stone);
  }
  return accents;
}
export function preview(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, Math.max(1.4, devicePixelRatio)));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(26, 1, 0.02, 16);
  const pivot = new T.Group();
  scene.add(pivot);
  scene.add(new T.HemisphereLight('#fff1dc', '#b5b4aa', 1.05));
  for (const [color, power, x, y, z] of [
    ['#fff1d9', 2.75, 4, 4, 4],
    ['#ffcf91', 4.2, 1, 2, -3],
    ['#abd9ff', 1.38, -3, 1, 0.6],
  ] as const) {
    const l = new T.DirectionalLight(color, power);
    l.position.set(x, y, z);
    if (x === 4) {
      l.castShadow = true;
      l.shadow.mapSize.set(1024, 1024);
      l.shadow.normalBias = 0.0025;
      l.shadow.bias = -0.00032;
      l.target.position.set(0, 1, 0);
      scene.add(l.target);
      Object.assign(l.shadow.camera, { left: -1, right: 1, top: 1.18, bottom: -1.18, near: 3, far: 10 });
      l.shadow.camera.updateProjectionMatrix();
    }
    scene.add(l);
  }
  let yaw = -0.31,
    drag = false,
    pressed = false,
    start = 0,
    base = 0;
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = false;
    pressed = true;
    start = e.clientX;
    base = yaw;
  };
  canvas.onpointermove = (e) => {
    if (pressed && Math.abs(e.clientX - start) > 3) drag = true;
    if (pressed && drag) yaw = base + (e.clientX - start) * 0.014;
  };
  canvas.onlostpointercapture = () => {
    pressed = false;
  };
  let actor: ReturnType<typeof traveller> | undefined,
    mesh: T.SkinnedMesh,
    original: T.BufferAttribute | T.InterleavedBufferAttribute,
    signature = '',
    portrait = false;
  let details: T.Group | undefined;
  let eyeColor: T.Color, gaze: T.Vector2, lids: ReturnType<typeof eyelids>;
  let shut = -1;
  const styles = new Map<number, ReturnType<typeof groom>>();
  const clock = frameClock();
  let previous = 0,
    time = 0,
    lastLook = '',
    zoom = 0;
  function frame(now: number) {
    requestAnimationFrame(frame);
    if (!actor || document.hidden || !clock.tick(now, 30)) return;
    const dt = Math.min(0.09, (now - previous) / 1000);
    previous = now;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) time += dt;
    actor.update(time, dt, 0, 0);
    actor.root.rotation.y = 0;
    for (const limb of actor.limbs) {
      limb.foot.rotation.y = limb.side * 0.24;
      limb.arm.rotation.z += limb.side * 0.063;
    }
    actor.head.rotation.x = -0.045;
    actor.head.rotation.y = 0.04 * Math.sin(time * 0.73);
    const phase = time % 4.73;
    const blink = Math.max(0, 1 - Math.abs(phase - 3.3) / 0.115);
    if (blink !== shut) {
      lids.blink(blink);
      shut = blink;
    }
    gaze.set(-0.0016 * Math.sin(yaw) + 0.00085 * Math.sin(time * 0.91), 0.00031 * Math.sin(time * 1.35));
    pivot.rotation.y = yaw;
    zoom = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? Number(portrait)
      : T.MathUtils.damp(zoom, Number(portrait), 12, dt);
    paint(zoom);
  }
  function paint(close: number) {
    if (!actor) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (
      Math.abs(canvas.width - w * renderer.getPixelRatio()) > 1 ||
      Math.abs(canvas.height - h * renderer.getPixelRatio()) > 1
    )
      renderer.setSize(w, h, false);
    const size = actor.root.scale.y;
    camera.aspect = w / h;
    const y = (0.82 + 0.61 * close) * size;
    camera.position.set(0, y + 0.13 - 0.09 * close, (3.98 - 2.77 * close) * size);
    camera.lookAt(0, y, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
  return {
    turn(n: number) {
      yaw += n;
    },
    dragged() {
      return drag;
    },
    portrait(ctx: CanvasRenderingContext2D) {
      pivot.rotation.y = -0.12;
      paint(1);
      const side = Math.min(canvas.width, canvas.height);
      ctx.drawImage(
        canvas,
        (canvas.width - side) / 2,
        (canvas.height - side) / 2,
        side,
        side,
        0,
        0,
        480,
        480,
      );
      pivot.rotation.y = yaw;
      paint(zoom);
    },
    show(s: Look, dye: string, hair: string, close: boolean) {
      if (close !== portrait) yaw = -0.31;
      portrait = close;
      const state = [
        s.race,
        s.gender,
        s.outfit,
        s.cut,
        s.face,
        s.eyes,
        s.skin,
        s.circlet,
        dye,
        hair,
        s.hair,
      ].join('/');
      if (state === lastLook) return;
      lastLook = state;
      const id = [s.gender, s.outfit, s.cut].join('/');
      if (!actor || signature !== id) {
        if (actor) {
          actor.root.removeFromParent();
          mesh.geometry.dispose();
          (mesh.material as T.Material).dispose();
          mesh.skeleton.dispose();
          lids.mesh.geometry.dispose();
          lids.mesh.material.dispose();
        }
        actor = traveller(s.outfit ? 2 : s.gender, undefined, false, {male:!!s.gender,cut:s.cut,costume:tailor});
        signature = id;
        pivot.add(actor.root);
        mesh = actor.root.children.find((n) => n instanceof T.SkinnedMesh) as T.SkinnedMesh;
        original = mesh.geometry.attributes.color;
        mesh.geometry = mesh.geometry.clone();
        // Remove covered feet below the boot cuffs. Retain the ankles and the separate garment.
        const triangles = mesh.geometry.index!.array,
          pos = mesh.geometry.attributes.position;
        const keep: number[] = [],
          bodyCount = anatomy(!!s.gender).body.triangles.length;
        for (let j = 0; j < triangles.length; j += 3) {
          if (
            j < bodyCount &&
            Math.max(pos.getY(triangles[j]), pos.getY(triangles[j + 1]), pos.getY(triangles[j + 2])) < 0.22
          )
            continue;
          keep.push(triangles[j], triangles[j + 1], triangles[j + 2]);
        }
        mesh.geometry.setIndex(keep);
        const base = mesh.material as T.MeshStandardMaterial;
        const finish = playerMaterial(base);
        mesh.material = finish.mat;
        eyeColor = finish.iris;
        gaze = finish.gaze;
        lids = eyelids(!!s.gender);
        actor.head.add(lids.mesh);
        shut = -1;
        if (s.cut !== 2) {
          let hair = styles.get(s.cut);
          if (!hair) {
            hair = groom(s.cut === 1);
            styles.set(s.cut, hair);
          }
          hair.castShadow = true;
          actor.head.add(hair);
        }
      }
      if (details) {
        details.removeFromParent();
        details.traverse((n) => {
          if (n instanceof T.Mesh) {
            n.geometry.dispose();
            n.material.dispose();
          }
        });
      }
      const skin = new T.Color(s.race === 2 ? '#bd4750' : s.race === 1 ? '#ab7158' : '#f6d5bd');
      const pigment = new T.Color(s.race === 2 ? '#d77686' : s.race === 1 ? '#bc8b73' : '#fff5ee');
      const shade = new T.Color(['#ffeadb', '#ffffff', '#e9b18f', '#b77f63', '#83523e'][s.skin]);
      skin.multiply(shade).multiplyScalar(0.69);
      lids.mesh.material.color.copy(skin);
      pigment.multiply(shade);
      details = ancestry(actor.head, s.race, skin, s.circlet);
      actor.head.scale.set([0.88, 0.96, 0.81][s.face], [0.7, 0.69, 0.74][s.face], 0.779);
      const iris = new T.Color(['#477961', '#4891ac', '#875b35', '#bc8938', '#865ba7'][s.eyes]);
      eyeColor.copy(iris);
      const attrs = mesh.geometry.attributes,
        colors = attrs.color;
      const cloth = new T.Color(dye),
        locks = new T.Color(s.hair ? hair : s.race === 0 ? '#ddc6a6' : '#34252d');
      styles.get(s.cut)?.material.color.copy(locks);
      for (let i = 0; i < colors.count; i++) {
        const c = new T.Color(original.getX(i), original.getY(i), original.getZ(i));
        const mask = attrs.complexion.getX(i);
        if (mask === 1) c.multiply(pigment);
        if (mask === 2 && c.r < 0.24 && c.r + c.g + c.b > 0.035)
          c.copy(iris.clone().multiplyScalar(0.5 + 2 * c.g));
        if (mask === -1) c.copy(locks.clone().multiplyScalar(0.15 + Math.min(1, c.r * 5)));
        if (
          mask === 0 &&
          ((c.r > c.g * 4 && c.g < c.b * 1.1) ||
            (c.b > c.r * 1.48 && c.g > c.r * 1.3) ||
            (s.outfit && c.g > c.r * 1.28 && c.g > c.b * 1.6))
        ) {
          c.copy(cloth.clone().multiplyScalar(Math.min(1.6, 0.33 + (c.r + c.g + c.b) * 2.5)));
        }
        colors.setXYZ(i, c.r, c.g, c.b);
      }
      colors.needsUpdate = true;
      paint(zoom);
    },
  };
}
