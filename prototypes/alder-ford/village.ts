import { facadeScale, sill } from './units';
import * as T from 'three';
import { dressed } from './finish';
import { Kit } from './art';
import { form } from './skin';
import { foundation, type Piece } from './world';

const beam = '#56331f',
  edge = '#ae7644',
  iron = '#463c34',
  stone = '#b69a77';
const bell = form([
  [-0.215, 0.23, 0.23],
  [-0.186, 0.232, 0.232],
  [-0.148, 0.18, 0.18],
  [0.038, 0.121, 0.121],
  [0.134, 0.115, 0.115],
  [0.174, 0.051, 0.051],
]);
const sphere = new T.SphereGeometry(0.5, 8, 6);
const block = new T.BoxGeometry();
const prototypes = new Map<string, T.Group>();
export function building(p: Piece, walls: T.Material[], masonry: T.Material, glass: T.Material) {
  const chapel = p.kind === 'chapel';
  const pad = foundation(p)!,
    w = pad.w * 2,
    d = pad.d * 2,
    extra = p.upper?.length ?? 0;
  const cacheKey = [p.kind, w, d, extra, p.pitch ?? 1, p.canopy ?? 0, p.garden ?? 0].join(':');
  let source = prototypes.get(cacheKey);
  if (!source) {
    const root = new T.Group(),
      k = new Kit(),
      b = k.add.bind(k);
    const panel = (
      m: T.Material,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      tilt = 0,
    ) => {
      const o = new T.Mesh(block, m);
      o.scale.set(w, h, d);
      o.position.set(x, y, z);
      o.rotation.z = tilt;
      o.castShadow = o.receiveShadow = true;
      root.add(o);
    };
    const roof = (x: number, y: number, z: number, w: number, d: number, rise: number) => {
      const angle = Math.atan2(rise, w * 0.5),
        len = Math.hypot(w * 0.5, rise);
      for (const s of [-1, 1]) {
        panel(walls[3], x + s * w * 0.25, y + rise * 0.5, z, len + 0.035, 0.102, d, -s * angle);
        for (const dir of [-1, 1])
          b(
            x + s * w * 0.25,
            y + rise * 0.5,
            z + dir * d * 0.5,
            len + 0.064,
            0.128,
            0.096,
            beam,
            undefined,
            0,
            0,
            -s * angle,
          );
        b(x + s * w * 0.49, y - 0.052, z, 0.116, 0.14, d + 0.1, beam);
      }
      b(x, y + rise + 0.057, z, 0.137, 0.14, d + 0.16, '#a04c2e');
      for (let j = 0; j < 13; j++)
        b(
          x,
          y + (rise * (j + 0.45)) / 13,
          z,
          w * (1 - (j + 1) / 13.6) * 0.94,
          rise / 13 + 0.001,
          d - 0.38,
          chapel ? '#aa947b' : '#d7b280',
        );
      for (const s of [-1, 1]) b(x, y + rise * 0.42, z + s * (d / 2 - 0.16), 0.109, rise * 0.92, 0.096, beam);
    };
    const arch = (x: number, y: number, z: number, r: number, w: number, paint: string) => {
      for (let j = 0; j < 13; j++) {
        const a = (Math.PI * (j + 0.5)) / 13;
        b(
          x + r * Math.cos(a),
          y + r * Math.sin(a),
          z,
          w,
          j === 6 ? 0.29 * r : 0.248 * r,
          0.148,
          j === 6 ? '#ebd0a6' : paint,
          undefined,
          0,
          0,
          a,
        );
      }
    };
    const window = (x: number, y: number, z: number, side = false) => {
      const w = chapel ? 0.354 : 0.49,
        h = chapel ? 0.895 : 0.64;
      const outer = (
        a: number,
        bY: number,
        f: number,
        width: number,
        height: number,
        depth: number,
        color: string,
      ) => {
        b(
          x + (side ? f : a),
          y + bY,
          z + (side ? a : f),
          side ? depth : width,
          height,
          side ? width : depth,
          color,
        );
      };
      outer(0, 0, 0, w + 0.124, h + 0.12, 0.104, beam);
      panel(
        glass,
        x + (side ? Math.sign(x) * 0.063 : 0),
        y,
        z + (side ? 0 : Math.sign(z) * 0.063),
        side ? 0.043 : w,
        h,
        side ? w : 0.043,
      );
      outer(0, 0, 0, 0.042, h, 0.21, iron);
      for (let j = -1; j <= 1; j++) outer(0, j * h * 0.27, 0, w, 0.035, 0.198, iron);
      outer(0, -h * 0.5 - 0.088, 0, w + 0.21, 0.085, 0.29, chapel ? stone : beam);
      if (!side) arch(x, y + h / 2, z + Math.sign(z) * 0.036, w * 0.55, 0.11, chapel ? stone : beam);
    };
    const rise = extra * 1.52,
      h = (chapel ? 2.34 : 1.88) + rise;
    for (let j = 0; j < extra; j++) {
      const y = (chapel ? 2.55 : 2.13) + j * 1.52;
      for (const sign of [-1, 1]) {
        b(0, y, (sign * d) / 2, w + 0.17, 0.16, 0.164, beam);
        b((sign * w) / 2, y, 0, 0.165, 0.16, d + 0.2, beam);
        for (const dir of [-1, 1]) {
          window(dir * w * 0.254, y + 0.714, (sign * d) / 2);
          window((sign * w) / 2, y + 0.714, dir * d * 0.244, true);
          b(dir * w * 0.363, y + 0.7, (sign * d) / 2, 0.081, 1.38, 0.096, beam, undefined, 0, 0, dir * 0.31);
        }
      }
    }
    panel(masonry, 0, -0.17, 0, w + 0.14, 1.04, d + 0.12);
    panel(chapel ? masonry : walls[0], 0, h * 0.5 + 0.28, 0, w, h, d);
    for (const s of [-1, 1]) {
      b(0, 0.35, s * d * 0.5, w + 0.18, 0.155, 0.19, stone);
      b(s * w * 0.5, 0.35, 0, 0.17, 0.155, d, stone);
      for (const dir of [-1, 1]) {
        b(s * w * 0.5, h * 0.5 + 0.32, dir * d * 0.5, 0.164, h + 0.04, 0.167, chapel ? stone : beam);
        if (chapel)
          for (let j = 0; j < 10; j++)
            b(
              s * w * 0.5,
              0.48 + j * 0.232,
              dir * d * 0.5,
              j % 2 ? 0.245 : 0.328,
              0.225,
              j % 2 ? 0.328 : 0.245,
              k.pick(['#c2af90', '#a89881', '#d1b894']),
            );
        window(s * w * 0.5, 1.32, dir * d * 0.211, true);
      }
      window(s * w * 0.355, 1.26, d / 2);
      window(s * w * 0.27, 1.23, -d / 2);
      b(s * w * 0.5, h + 0.244, 0, 0.174, 0.14, d + 0.2, beam);
    }
    const peak = chapel ? 1.15 : [0.69, 1.03, 1.49][p.pitch ?? 1];
    roof(0, h + 0.34, 0, w + 0.41, d + 0.47, peak);
    const z = d / 2 + 0.046;
    const door = chapel ? 0.69 : 0.54;
    for (let j = -4; j <= 4; j++) {
      const height = 1.018 + Math.sqrt(0.231 - (j * 0.105) ** 2);
      b(door * j * 0.104, 0.32 + height / 2, z, door * 0.101, height, 0.121, j % 2 ? '#63351a' : '#834821');
    }
    for (const s of [-1, 1]) {
      b(s * door * 0.524, 0.84, z, door * 0.152, 1.09, 0.21, chapel ? stone : beam);
      for (const y of [0.608, 1.165]) b(s * door * 0.252, y, z + 0.077, door * 0.43, 0.048, 0.036, iron);
      b(s * door * 0.074, 0.854, z + 0.103, 0.058, 0.072, 0.054, '#dca255', sphere);
    }
    arch(0, 1.61, z, 0.52 * door, 0.161 * door, chapel ? '#ceb48d' : beam);
    for (let j = 0; j < 3; j++)
      b(0, 0.053 + j * 0.105, z + 0.17 - j * 0.06, 0.68 - j * 0.045, 0.107, 0.141, stone);
    if (chapel) {
      // Pierced double belfry with a deep recess and two cast bells.
      const front = z + 0.236;
      panel(masonry, 0, 2.36 + rise, front - 0.178, 1.727, 0.813, 0.51);
      b(0, 1.977 + rise, front - 0.153, 1.79, 0.084, 0.524, '#a89278');
      for (let j = 0; j < 20; j++) {
        const a = (j * Math.PI) / 10;
        b(
          0.297 * Math.cos(a),
          2.348 + rise + 0.297 * Math.sin(a),
          front + 0.121,
          0.077,
          0.089,
          0.092,
          stone,
          undefined,
          0,
          0,
          a,
        );
        b(
          0.208 * Math.cos(a),
          2.348 + rise + 0.208 * Math.sin(a),
          front + 0.099,
          0.126,
          0.071,
          0.052,
          j % 2 ? '#9fb5bb' : '#ba9148',
          undefined,
          0,
          0,
          a,
        );
      }
      b(0, 2.348 + rise, front + 0.136, 0.287, 0.287, 0.069, '#5e3d25', sphere);
      for (const dir of [-1, 1]) {
        b(dir * 0.648, 2.34 + rise, front + 0.117, 0.093, 0.691, 0.136, '#cbb292');
        b(dir * 0.679, 1.148, z, 0.239, 1.69, 0.294, '#a5927c');
        b(dir * 0.679, 1.823, z, 0.299, 0.12, 0.362, '#d7c5a5');
        b(dir * 0.679, 1.581, z + 0.205, 0.12, 0.237, 0.125, '#ffb84e');
        for (const v of [-1, 1]) b(dir * 0.679, 1.581 + v * 0.132, z + 0.205, 0.168, 0.042, 0.17, iron);
      }
      b(0, 2.79 + rise, front, 1.964, 0.145, 0.69, '#dac3a5');
      b(0, 3.257 + rise, front - 0.165, 1.62, 1, 0.084, '#38241a');
      for (const s of [-1, 0, 1]) b(s * 0.793, 3.284 + rise, front, 0.201, 1.015, 0.491, '#d4b895');
      for (const s of [-1, 1]) {
        arch(s * 0.394, 3.501 + rise, front + 0.258, 0.367, 0.12, '#d3bf99');
        b(s * 0.393, 3.362 + rise, front + 0.168, 1, 1, 1, '#dfa547', bell);
        b(s * 0.393, 3.134 + rise, front + 0.168, 0.104, 0.104, 0.104, '#b97736', sphere);
        b(s * 0.393, 3.629 + rise, front + 0.168, 0.048, 0.292, 0.05, beam);
      }
      roof(0, 3.837 + rise, front, 2.19, 1.28, 0.831);
      b(0, 4.987 + rise, front + 0.18, 0.086, 0.76, 0.087, '#dec590');
      b(0, 5.119 + rise, front + 0.18, 0.458, 0.089, 0.092, '#dec590');
    } else {
      for (const s of [-1, 1]) {
        b(s * 0.36, 1.231, z - 0.045, 0.083, 1.813, 0.115, beam);
        b(0, 2.132 + rise, s * d * 0.5, w + 0.2, 0.128, 0.156, beam);
        // Brace each gable from the sill to the rafters.
        const span = w * 0.31,
          climb = peak * 0.55;
        b(
          s * span * 0.61,
          2.2 + rise + climb / 2,
          z - 0.015,
          0.078,
          Math.hypot(span, climb),
          0.101,
          beam,
          undefined,
          0,
          0,
          s * Math.atan2(span, climb),
        );
        const lampX = s * 0.46;
        b(lampX, 1.58, z + 0.112, 0.048, 0.045, 0.294, iron);
        panel(glass, lampX, 1.4, z + 0.219, 0.104, 0.222, 0.102);
        for (const y of [1.27, 1.535]) b(lampX, y, z + 0.218, 0.152, 0.051, 0.157, iron);
        for (const t of [-1, 1]) b(lampX + t * 0.056, 1.4, z + 0.27, 0.013, 0.235, 0.018, iron);
        if (p.canopy) b(s * 0.535, 1.791, z + 0.225, 0.05, 0.058, 0.536, beam, undefined, -0.62);
        if (p.garden) {
          const x = s * w * 0.35;
          b(x, 0.64, z + 0.114, 0.707, 0.16, 0.22, '#744225');
          b(x, 0.706, z + 0.114, 0.738, 0.05, 0.248, edge);
          for (let j = 0; j < 20; j++) {
            const u = x + (k.rand() - 0.5) * 0.615,
              v = z + 0.11 + k.rand() * 0.13;
            b(u, 0.775, v, 0.153, 0.131, 0.15, k.pick(['#567527', '#91a34b', '#395420']), sphere);
            b(
              u,
              0.81 + k.rand() * 0.099,
              v + 0.028,
              0.075,
              p.garden === 1 ? 0.176 : 0.081,
              0.079,
              k.pick(p.garden === 1 ? ['#aa8bd9', '#7655ac', '#dacaf3'] : ['#ffc14b', '#da4229', '#fb6136']),
              sphere,
            );
          }
          // Climbing stems stay on the corner post, clear of the doorway.
          for (let j = 0; j < 32; j++) {
            const y = 0.32 + j * 0.055;
            b(
              s * (w / 2 + 0.065 * Math.sin(j * 0.52)),
              y,
              z + 0.06 + k.rand() * 0.051,
              0.118 + k.rand() * 0.132,
              0.164,
              0.143,
              k.pick(['#5e742b', '#819433', '#3e5629']),
              sphere,
              0,
              0,
              j,
            );
          }
        }
      }
      if (p.canopy)
        for (let j = -4; j <= 4; j++) {
          const color = j % 2 ? '#f0ca88' : p.canopy === 1 ? '#a93024' : '#207171';
          b(j * 0.144, 1.978, z + 0.292, 0.144, 0.049, 0.677, color, undefined, 0.31);
          b(j * 0.144, 1.831, z + 0.607, 0.144, 0.115, 0.044, color);
          b(j * 0.144, 1.777, z + 0.607, 0.145, 0.108, 0.045, color, sphere);
        }
      const lift = peak - 1.03;
      panel(masonry, -0.663, 2.94 + rise + lift * 0.5, -0.438, 0.427, 1.32 + lift, 0.469);
      b(-0.663, 3.612 + rise + lift, -0.438, 0.515, 0.117, 0.557, '#a76040');
      b(-0.663, 3.684 + rise + lift, -0.438, 0.379, 0.042, 0.411, iron);
    }
    // One draw for all panels sharing a finish.
    const batches = new Map<T.Material, T.Matrix4[]>();
    for (const o of root.children)
      if (o instanceof T.Mesh) {
        o.updateMatrix();
        const group = batches.get(o.material) ?? [];
        group.push(o.matrix);
        batches.set(o.material, group);
      }
    root.clear();
    for (const [m, transforms] of batches) {
      const mesh = new T.InstancedMesh(block, m, transforms.length);
      transforms.forEach((v, j) => mesh.setMatrixAt(j, v));
      mesh.castShadow = m !== glass;
      mesh.receiveShadow = true;
      root.add(mesh);
    }
    root.add(dressed(k));
    source = root;
    if (prototypes.size >= 48) prototypes.delete(prototypes.keys().next().value!);
    prototypes.set(cacheKey, root);
  }
  const model = source.clone();
  model.position.set(p.x + 0.5 + (p.dx ?? 0), 0, p.z + 0.5 + (p.dz ?? 0));

  model.scale.y = facadeScale;
  model.position.y = sill - 0.32 * facadeScale;
  if (p.flip) model.rotation.y = Math.PI;
  return model;
}
