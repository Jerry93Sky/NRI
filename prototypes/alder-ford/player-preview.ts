import { insignia } from './player-class';
import { trims, robeCut, fitBoots, pigmentHero, type Look } from './player-appearance';
import { eyelids, expression } from './player-lids';
import { tailor } from './player-costume';
import { playerMaterial } from './player-finishes';
import { groom } from './player-hair';
import * as T from 'three';
import { traveller } from './actors';
import { frameClock } from './frame-clock';
export function preview(canvas: HTMLCanvasElement) {
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  let portrait = false;
  const density = () =>
    renderer.setPixelRatio(Math.min(2, Math.max(quiet.matches && !portrait ? 1 : 1.5, devicePixelRatio)));
  density();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(26, 1, 0.02, 16);
  const pivot = new T.Group();
  scene.add(pivot);
  scene.add(new T.HemisphereLight('#fff0d9', '#c4b8af', 1.05));
  for (const [color, power, x, y, z] of [
    ['#fff1e0', 2.75, 4, 5, 4],
    ['#ffdbab', 3.1, 1, 2, -3],
    ['#b4d6ff', 1.82, -3, 1, 1.35],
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
    if (pressed && drag) {
      yaw = base + (e.clientX - start) * 0.014;
      schedule();
    }
  };
  canvas.onlostpointercapture = () => {
    pressed = false;
  };
  let actor: ReturnType<typeof traveller> | undefined,
    mesh: T.SkinnedMesh,
    original: T.BufferAttribute | T.InterleavedBufferAttribute,
    signature = '';
  let ornaments: ReturnType<typeof insignia>,
    lastStyle = -1;
  let details: T.Group | undefined;
  let trim: T.Color, eyeColor: T.Color, gaze: T.Vector2, lids: ReturnType<typeof eyelids>;
  let shut = -1;
  const styles = new Map<number, ReturnType<typeof groom>>();
  const clock = frameClock();
  let previous = 0,
    time = 0,
    lastLook = '',
    zoom = 0;
  let pending = false;
  function schedule() {
    if (pending || document.hidden) return;
    pending = true;
    requestAnimationFrame(frame);
  }
  function frame(now: number) {
    pending = false;
    if (!actor || document.hidden) return;
    if (!quiet.matches) {
      schedule();
      if (!clock.tick(now, 30)) return;
    }
    const dt = Math.min(0.09, (now - previous) / 1000);
    previous = now;
    if (!quiet.matches) time += dt;
    actor.update(time, dt, 0, 0);
    actor.root.rotation.y = 0;
    for (const limb of actor.limbs) {
      limb.foot.rotation.y = limb.side * 0.24;
      limb.arm.rotation.z += limb.side * 0.063;
    }
    actor.head.rotation.x = -0.02 + 0.012 * Math.sin(time * 0.96);
    actor.head.rotation.y = 0.04 * Math.sin(time * 0.73);
    const blink = expression(gaze, time, yaw + actor.head.rotation.y);
    if (blink !== shut) {
      lids.blink(blink);
      shut = blink;
    }
    pivot.rotation.y = yaw;
    zoom = quiet.matches ? Number(portrait) : T.MathUtils.damp(zoom, Number(portrait), 12, dt);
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
    // Anchor feet to the plinth. Changing height must change the size on
    // screen rather than having the camera exactly cancel the adjustment.
    const framing = Math.max(1.125, size * 0.963);
    const y = T.MathUtils.lerp(0.82 * framing, 1.43 * size, close);
    camera.position.set(
      0,
      y + 0.13 - 0.09 * close,
      T.MathUtils.lerp(3.98 * framing, 1.21 * Math.max(size, 1.055), close),
    );
    camera.lookAt(0, y, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const mode = close > 0.99 ? 'portrait' : close < 0.01 ? 'full' : 'transition';
    if (canvas.dataset.framing !== mode) canvas.dataset.framing = mode;
  }
  new ResizeObserver(schedule).observe(canvas);
  document.addEventListener('visibilitychange', schedule);
  quiet.addEventListener('change', () => {
    density();
    schedule();
  });
  schedule();
  return {
    turn(n: number) {
      yaw += n;
      schedule();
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
      if (close !== portrait) {
        yaw = -0.31;
        portrait = close;
        density();
      }
      schedule();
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
        s.style,
        s.hair,
        s.stature,
        s.build,
        s.cheeks,
        s.jaw,
        s.chin,
        s.nose,
        s.brows,
        s.lips,
        s.trim,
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
        actor = traveller(robeCut(s.outfit) ? 2 : s.gender, undefined, false, {
          male: !!s.gender,
          cut: s.cut,
          outfit: s.outfit,
          costume: tailor,
        });
        signature = id;
        pivot.add(actor.root);
        mesh = actor.root.children.find((n) => n instanceof T.SkinnedMesh) as T.SkinnedMesh;
        original = mesh.geometry.attributes.color;
        fitBoots(mesh, s);
        const base = mesh.material as T.MeshStandardMaterial;
        const finish = playerMaterial(base);
        mesh.material = finish.mat;
        finish.outfit.value = s.outfit;
        eyeColor = finish.iris;
        trim = finish.trim;
        gaze = finish.gaze;
        lids = eyelids(!!s.gender);
        actor.head.add(lids.mesh);
        shut = -1;
        if (s.cut < 2) {
          let hair = styles.get(s.cut);
          if (!hair) {
            hair = groom(s.cut === 1);
            styles.set(s.cut, hair);
          }
          hair.castShadow = true;
          actor.head.add(hair);
        }
      }
      if (lastStyle !== (s.style ?? 0)) {
        ornaments?.removeFromParent();
        ornaments?.geometry.dispose();
        ornaments?.material.dispose();
        lastStyle = s.style ?? 0;
        ornaments = insignia(lastStyle);
      }
      if (ornaments && ornaments.parent !== actor.head.parent) actor.head.parent!.add(ornaments);
      if (details) {
        details.removeFromParent();
        details.traverse((n) => {
          if (n instanceof T.Mesh) {
            n.geometry.dispose();
            n.material.dispose();
          }
        });
      }
      const palette = pigmentHero(s, actor, mesh, original, dye, hair);
      details = palette.details;
      lids.mesh.material.color.copy(palette.skin);
      eyeColor.copy(palette.iris);
      trim.set(trims[s.trim ?? 0]);
      styles.get(s.cut)?.material.color.copy(palette.locks);
    },
  };
}
