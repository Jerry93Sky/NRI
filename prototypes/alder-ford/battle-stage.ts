import * as T from 'three';
import type { Unit } from './tactics';
import type { Effect } from './encounter';
import type { Point } from './world';

// Overlay the action on the user's view. Never write into pan, zoom or orbit targets.
export function director() {
  const center = new T.Vector3(),
    axis = new T.Vector3(),
    side = new T.Vector3();
  let weight = 0,
    span = 0,
    arc = 0,
    blocked: Effect | undefined;
  let current: Effect | undefined;
  return {
    get active() {
      return weight > 0;
    },
    cancel() {
      blocked = current;
      weight = 0;
    },
    track(effect: Effect | undefined, t: number, ground: (p: Point) => T.Vector3, enable: boolean) {
      current = effect;
      if (!enable || !effect || effect === blocked || effect.kind === 'run') {
        weight = 0;
        return;
      }
      const a = ground(effect.from),
        b = ground(effect.to);
      const phase = T.MathUtils.smoothstep(t, 0.12, 0.76);
      span = a.distanceTo(b);
      center.lerpVectors(a, b, 0.42 + 0.14 * phase);
      center.y += 0.21;
      weight = T.MathUtils.smoothstep(t, 0, 0.37) * (1 - T.MathUtils.smoothstep(t, 0.61, 1));
      arc = (phase - 0.42) * 0.29 * (a.x <= b.x ? 1 : -1);
    },
    apply(camera: T.OrthographicCamera, focus: T.Vector3, w: number, angle: number, elevation: number) {
      if (!weight) return;
      const aspect = innerWidth / innerHeight;
      const fit = Math.max(2.45, span + 1.6, (span * 0.86 + 1.42) * aspect);
      const frame = T.MathUtils.lerp(w, fit, weight);
      const yaw = angle + arc * weight;
      side.set(Math.cos(yaw), 0, -Math.sin(yaw));
      axis.lerpVectors(focus, center, weight).addScaledVector(side, -0.068 * weight * frame);
      camera.left = -frame / 2;
      camera.right = frame / 2;
      camera.top = frame / (2 * aspect);
      camera.bottom = -camera.top;
      camera.position
        .set(Math.sin(yaw) * 35, T.MathUtils.lerp(elevation, 22, weight), Math.cos(yaw) * 35)
        .add(axis);
      camera.lookAt(axis);
      // Keep foreground roofs out of a close-up, with extra depth for both ends of a long cast.
      camera.near = Math.max(
        0.1,
        Math.hypot(35, camera.position.y - axis.y) - span * 0.5 - 1.08 - (1 - weight) * 48,
      );
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    },
  };
}

// One instance buffer for every active condition on the board.
export function conditions(group: T.Group) {
  const mesh = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.87, depthWrite: false }),
    1600,
  );
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  group.add(mesh);
  const obj = new T.Object3D(),
    color = new T.Color();
  const gem = (x: number, y: number, z: number, r: number, h: number, twist: number, c: number) => {
    obj.position.set(x, y, z);
    obj.scale.set(r, h, r);
    obj.rotation.set(0, twist, twist);
    obj.updateMatrix();
    mesh.setColorAt(mesh.count, color.setHex(c));
    mesh.setMatrixAt(mesh.count++, obj.matrix);
  };
  return (units: Unit[], figures: T.Group[], time: number) => {
    mesh.count = 0;
    units.forEach((u, i) => {
      if (!u.hp) return;
      const state = u.states,
        g = figures[i];
      if (!state && !u.shield && !u.blur) return;
      const { x, y, z } = g.position,
        scale = g.userData.down > 0.7 ? 0.36 : u.form === 'wolf' ? 0.62 : 1;
      const t = time + i * 0.83;
      if (state?.root)
        for (let k = 0; k < 32; k++) {
          const a = k * 0.52 + t * 0.19,
            r = 0.138 - 0.0018 * k;
          gem(
            x + r * Math.cos(a),
            y + 0.015 + 0.006 * k * scale,
            z + r * Math.sin(a),
            0.019,
            0.044,
            1.12 * Math.cos(a),
            k % 4 ? 0x527439 : 0xc2ec70,
          );
        }
      if (state?.burn)
        for (let k = 0; k < 22; k++) {
          const a = k * 2.39,
            p = (k * 0.713 + t * 1.48) % 1,
            r = 0.087 + 0.043 * Math.sin(p * 4 + k);
          gem(
            x + Math.cos(a) * r,
            y + (0.04 + 0.45 * p) * scale,
            z + Math.sin(a) * r,
            0.023 * (1 - p) + 0.005,
            0.035 + 0.033 * (1 - p),
            0.2 * Math.sin(a + t * 4),
            p > 0.66 ? 0xff4920 : k % 2 ? 0xff9f14 : 0xffdf6c,
          );
        }
      if (state?.poison)
        for (let k = 0; k < 14; k++) {
          const a = k * 2.4 + t * 2,
            p = (k * 0.413 + t * 0.54) % 1;
          gem(
            x + 0.124 * Math.sin(a),
            y + (0.1 + 0.42 * p) * scale,
            z + 0.124 * Math.cos(a),
            0.016,
            0.022,
            a,
            k % 2 ? 0x99ec2d : 0xc0ff82,
          );
        }
      if (state?.ward || u.shield || u.blur)
        for (let k = 0; k < 40; k++) {
          const a = (k * Math.PI) / 20 + t * 1.35,
            r = 0.197;
          gem(
            x + r * Math.cos(a),
            y + (0.26 + 0.16 * Math.sin(a - t * 2)) * scale,
            z + r * Math.sin(a),
            0.009,
            k % 5 ? 0.016 : 0.041,
            0.31 * Math.cos(a),
            u.shield ? 0xffdb75 : u.blur ? 0xc0a1ff : 0x77edff,
          );
        }
    });
    mesh.visible = mesh.count > 0;
    if (mesh.visible) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  };
}
