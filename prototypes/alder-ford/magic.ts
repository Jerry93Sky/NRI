import { graphics } from './graphics';
import * as T from 'three';
import type { Effect } from './encounter';
import type { Point } from './world';

const hues = {
  impact: 0xff8a59,
  ice: 0x198bff,
  heal: 0x0ae76c,
  guard: 0xffdd85,
  calm: 0xb692ff,
  flare: 0xff620a,
  strike: 0xffe6af,
  shot: 0xffcb73,
  bite: 0xff4b34,
  flee: 0,
  run: 0,
};
export function magic(scene: T.Scene, enemy: T.Group, ground: (p: Point) => T.Vector3) {
  const batch = new T.Group();
  scene.add(batch);
  const mat = new T.MeshBasicMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const mist = document.createElement('canvas');
  mist.width = mist.height = 128;
  const c = mist.getContext('2d')!,
    gradient = c.createRadialGradient(64, 64, 1, 64, 64, 64);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(0.24, '#ffffffaa');
  gradient.addColorStop(1, '#ffffff00');
  c.fillStyle = gradient;
  c.fillRect(0, 0, 128, 128);
  const aura = new T.Sprite(
    new T.SpriteMaterial({
      map: new T.CanvasTexture(mist),
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  batch.add(aura);
  const core = new T.Mesh(new T.OctahedronGeometry(0.043), new T.MeshBasicMaterial({ color: 0xe6fcff }));
  const wave = new T.Mesh(new T.RingGeometry(0.91, 1, 64), mat);
  wave.rotation.x = -Math.PI / 2;
  const particles = new T.InstancedMesh(new T.OctahedronGeometry(0.023), mat, 54);
  particles.frustumCulled = false;
  const pose = new T.Object3D();
  batch.add(core, wave, particles);
  batch.visible = false;
  const glow=new T.PointLight(0xffdb94,0,2.1);
  // Three keys lighting shaders by light count. Keep the light in the scene
  // so the first spell doesn't rebuild every lit material in the village.
  scene.add(glow);
  const tail=new T.PlaneGeometry(1,1,16,1);
  const trail=new T.Mesh(tail,mat);
  const cast=new T.Mesh(new T.RingGeometry(.92,1,8,1),mat);
  const inner=new T.Mesh(new T.RingGeometry(.71,.74,32),mat);
  cast.add(inner);
  trail.frustumCulled=false;
  batch.add(trail,cast);
  const knot=new T.Vector3();
  const queue: Effect[] = [];
  let clock = 0,
    progress = 0;
  return {
    dispose(){
      batch.removeFromParent();
      tail.dispose();cast.geometry.dispose();inner.geometry.dispose();
      particles.dispose();particles.geometry.dispose();
      core.geometry.dispose();core.material.dispose();wave.geometry.dispose();
      mat.dispose();aura.material.map?.dispose();aura.material.dispose();glow.removeFromParent();glow.dispose();
    },
    get active() {
      return queue[0];
    },
    get progress() {
      return progress;
    },
    push: (effect: Effect) => queue.push(effect),
    get busy() {
      return !!queue.length;
    },
    reset() {
      queue.length = 0;
      progress = 0;
      clock = 0;
      batch.visible = false;
      glow.intensity = 0;
    },
    frame(dt: number) {
      const e = queue[0];
      if (!e) return;
      const walk = e.kind === 'run',
        duration = walk ? 0.68 : 1.16;
      clock += dt;
      const t = Math.min(1, clock / duration),
        a = ground(e.from),
        b = ground(e.to);
      progress = t;
      if (walk) {
        enemy.position.lerpVectors(a, b, t);
        enemy.position.y += Math.sin(t * Math.PI) * 0.052;
      } else {
        batch.visible = true;
        const melee = e.kind === 'strike' || e.kind === 'bite' || e.kind === 'impact';
        if (e.miss) {
          b.x += 0.22;
          b.z -= 0.14;
        }
        mat.color.setHex(e.critical&&t>.45?0xffbe29:e.tint??hues[e.kind]);
        mat.opacity = Math.min(1, (1 - t) * 3.3) * (melee&&!e.critical ? 0.48 : 1);
        const hit = Math.max(0, (t - 0.45) / 0.55),
          fly = T.MathUtils.smoothstep(t, melee ? 0.23 : 0.12, 0.48);
        wave.visible = !e.miss && (Boolean(e.critical)||(!melee && e.kind !== 'shot'));
        particles.visible = !melee || (!e.miss && t > 0.39 && t < 0.69);
        core.visible = !melee;
        aura.visible = !melee || (!e.miss && hit > 0 && hit < 0.43);
        a.y += e.kind === 'bite' ? 0.21 : e.kind === 'flare' ? 0.46 : 0.39;
        b.y += e.kind === 'bite' || e.kind === 'heal' ? 0.33 : 0.215;
        const path = (p: T.Vector3, u: number) => {
          p.lerpVectors(a, b, u);
          if (melee) {
            p.x += 0.1 * Math.sin(Math.PI * u);
            p.z -= 0.15 * Math.sin(Math.PI * u);
          }
          p.y += (e.kind === 'shot' ? 0.035 : e.kind === 'strike' ? 0.12 : 0.32) * Math.sin(Math.PI * u);
        };
        path(core.position, fly);
        const spell=!melee&&e.kind!=='shot'&&graphics.settings.magic>0;
        cast.visible=spell&&t<.39;
        cast.position.copy(a);
        cast.rotation.set(Math.PI/2,0,t*6);
        cast.scale.setScalar(.24*Math.sin(Math.PI*Math.min(1,t/.39)));
        trail.visible=spell&&fly>0&&hit<.44;
        if(trail.visible){
          const vertices=tail.attributes.position;
          for(let j=0;j<=16;j++){
            const fraction=j/16;
            path(knot,Math.max(0,fly-(1-fraction)*.45*(1-hit/.44)));
            const width=.037*fraction*(1-hit/.44);
            vertices.setXYZ(j,knot.x,knot.y+width,knot.z);
            vertices.setXYZ(j+17,knot.x,knot.y-width,knot.z);
          }
          vertices.needsUpdate=true;
        }
        glow.position.copy(core.position);glow.color.copy(mat.color);
        glow.intensity=(e.critical ? 2.2 : melee ? .16 : 1.55)*mat.opacity*Math.sin(Math.PI*t);
        aura.position.copy(core.position);
        aura.material.color.copy(mat.color);
        aura.scale.setScalar(melee ? 0.34 : 0.68 + hit * 0.72);
        aura.material.opacity = mat.opacity * 0.83;
        core.lookAt(b);
        core.scale.set(1 - hit, 1 - hit, (e.kind === 'shot' ? 4 : e.kind === 'ice' ? 2.9 : 1) * (1 - hit));
        wave.position.copy(b);
        wave.position.y -= 0.14;
        wave.scale.setScalar((e.critical ? .92 : .61) * Math.sqrt(hit));
        particles.count = graphics.settings.magic;
        for (let j = 0; j < particles.count; j++) {
          const h = j * 2.39996,
            u = j / particles.count,
            r = 0.016 + u * 0.104 + (e.miss ? 0 : melee ? 0.15 : 0.38) * hit * (0.3 + u);
          path(pose.position, melee ? fly : Math.max(0, fly - u * 0.43 * (1 - hit)));
          pose.position.x += Math.cos(h) * r;
          pose.position.z += Math.sin(h) * r;
          pose.position.y +=
            hit * (e.kind === 'heal' ? 0.66 * u : 0.27 * Math.sin(h * 3)) + 0.03 * Math.sin(h * 5 + t * 12);
          pose.rotation.set(h + t * 6, h, 0);
          pose.scale.set(0.55 - u * 0.39, (e.kind === 'ice' ? 1.9 : 1) * (1 - u * 0.8), 0.42);
          pose.updateMatrix();
          particles.setMatrixAt(j, pose.matrix);
        }
        particles.instanceMatrix.needsUpdate = true;
      }
      if (t === 1) {
        progress = 0;
        queue.shift();
        clock = 0;
        batch.visible = false;
        glow.intensity = 0;
      }
    },
  };
}
