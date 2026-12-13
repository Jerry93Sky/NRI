import * as T from 'three';
import { Kit } from './art';
import { dressed } from './finish';
import { metre } from './units';
import { cell, type Piece, type Kind } from './world';

// Metres, origin at the waterline. The whole boat shares one instanced wood batch.
function clinker() {
  const kit = new Kit();
  const plank = (a: number[], b: number[], w: number, h: number, color: string) => {
    const start = new T.Vector3().fromArray(a),
      end = new T.Vector3().fromArray(b);
    const mid = start.clone().lerp(end, 0.5),
      dir = end.sub(start);
    const rot = new T.Euler().setFromQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), dir.clone().normalize()),
    );
    kit.add(mid.x, mid.y, mid.z, w, h, dir.length(), color, undefined, rot.x, rot.y, rot.z);
  };
  const half = 1.48;
  const beam = (t: number) => 0.57 * (1 - t * t) * (0.95 - 0.12 * t);
  for (let i = 0; i < 24; i++) {
    const t = i / 12 - 1,
      u = (i + 1) / 12 - 1;
    kit.add(
      0,
      0.01,
      (half * (t + u)) / 2,
      beam((t + u) / 2) * 1.46,
      0.06,
      half / 12 - 0.003,
      kit.pick(['#704028', '#633922', '#79452a']),
    );
    for (const s of [-1, 1]) {
      for (let j = 0; j <= 5; j++) {
        const edge = (q: number) => [
          s * beam(q) * (0.69 + 0.062 * j),
          -0.014 + 0.079 * j + 0.115 * q * q,
          half * q,
        ];
        plank(
          edge(t),
          edge(u),
          j === 5 ? 0.065 : 0.048,
          j === 5 ? 0.043 : 0.085,
          ['#35211a', '#553021', '#7a4125', '#915330', '#a26a43', '#c2915b'][j],
        );
      }
      if (i % 4 === 2)
        plank(
          [s * beam(t) * 0.61, 0.036, half * t],
          [s * beam(t) * 0.92, 0.36 + 0.115 * t * t, half * t],
          0.045,
          0.055,
          '#48291a',
        );
    }
  }
  for (const z of [-0.61, 0.27, 0.87]) kit.add(0, 0.31, z, beam(z / half) * 1.8, 0.045, 0.214, '#b68350');
  // Short paddle stored across the thwarts. Ends at -0.75 and +0.75 m.
  const paddle = (a: number, b: number, w: number, h: number, color: string) => {
    const point = (t: number) => [0.31 * t, 0.3495, t * Math.sqrt(1 - 0.31 ** 2)];
    plank(point(a), point(b), w, h, color);
  };
  paddle(-0.75, -0.345, 0.132, 0.029, '#c38d51');
  paddle(-0.35, 0.75, 0.036, 0.034, '#dcac72');
  paddle(0.702, 0.75, 0.109, 0.04, '#8e572b');
  return dressed(kit);
}
const hull = clinker();
export function skiff(p: Piece, ground?: ReadonlyMap<number, Kind>) {
  const g = hull.clone();
  g.position.set(p.x + 0.5 + (p.dx ?? 0), 0, p.z + 0.5 + (p.dz ?? 0));
  g.rotation.y = p.flip ? -0.94 : 1.75;
  // Along a sloping bank the outer half of a water tile rises to meet the land.
  // Align the keel with the channel and leave room for the beam, without editing the saved anchor.
  if (ground) {
    const id = cell(p);
    const bank = (step: number) => ground.get(id + step) !== 'water';
    const x = Number(bank(-1)) - Number(bank(1)),
      z = Number(bank(-32)) - Number(bank(32));
    const narrowX = bank(-1) || bank(1),
      narrowZ = bank(-32) || bank(32);
    if (narrowX || narrowZ) {
      g.rotation.y = (narrowX && (!narrowZ || x === 0) ? 0 : Math.PI / 2) + (p.flip ? Math.PI : 0);
      const offset = (value = 0, sign: number) => sign * Math.min(0.43, Math.max(0.19, sign * value));
      if (narrowX) g.position.x = p.x + 0.5 + offset(p.dx, x);
      if (narrowZ) g.position.z = p.z + 0.5 + offset(p.dz, z);
    }
  }
  g.scale.setScalar(metre * (p.scale ?? 1));
  return g;
}
