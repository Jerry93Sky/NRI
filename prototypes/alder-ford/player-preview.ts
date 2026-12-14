import { fitBoots,pigmentHero,type Look } from './player-appearance';
import { eyelids } from './player-lids';
import { tailor } from './player-costume';
import { playerMaterial } from './player-finishes';
import { groom } from './player-hair';
import * as T from 'three';
import { traveller } from './actors';
import { frameClock } from './frame-clock';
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
        fitBoots(mesh,s);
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
      const palette=pigmentHero(s,actor,mesh,original,dye,hair);
      details=palette.details;
      lids.mesh.material.color.copy(palette.skin);
      eyeColor.copy(palette.iris);
      styles.get(s.cut)?.material.color.copy(palette.locks);
      paint(zoom);
    },
  };
}
