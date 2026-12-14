import * as T from 'three';
import { Kit } from './art';
import { dressed } from './finish';
import { soft } from './weather';
import { attachSight } from './sight';
import type { Piece } from './world';

const oak = '#713b1e',
  dark = '#402118',
  gold = '#d4a044',
  iron = '#36302d',
  linen = '#e0cba3',
  red = '#932d24';
const woods = ['#92512b', '#754023', '#844929', '#aa6633'];
const tube = new T.CylinderGeometry(0.5, 0.5, 1, 16),
  orb = new T.SphereGeometry(0.5, 8, 6);
const shade = new T.MeshBasicMaterial({
  map: soft,
  color: '#170b08',
  transparent: true,
  opacity: 0.76,
  depthWrite: false,
});
attachSight(shade);
const plane = new T.PlaneGeometry();
export function contact(w: number, d: number) {
  const shadow = new T.Mesh(plane, shade);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.019;
  shadow.scale.set(w, d, 1);
  shadow.raycast = () => {};
  return shadow;
}
const models = new Map<string, T.Group>();
export function furnishing(p: Piece, active: boolean) {
  const { kind } = p,
    id = kind + Number(active);
  if (!models.has(id)) {
    const k = new Kit(),
      b = k.add.bind(k);
    const legs = (w: number, h: number, d: number) => {
      for (const x of [-w, w])
        for (const z of [-d, d]) {
          b(x, h / 2, z, 0.085, h, 0.085, dark);
          for (const y of [0.067, h - 0.098]) b(x, y, z, 0.114, 0.064, 0.114, oak);
        }
    };
    const candle = (x: number, y: number, z: number) => {
      b(x, y, z, 0.135, 0.038, 0.135, gold, tube);
      b(x, y + 0.101, z, 0.064, 0.199, 0.064, linen, tube);
      if (!active) b(x, y + 0.248, z, 0.064, 0.124, 0.062, '#ffb747', orb, 0, 0, 0.13, true);
    };
    const folio = (y: number) => {
      b(0, y, 0, 0.47, 0.045, 0.36, '#823323');
      for (const s of [-1, 1]) {
        b(0.112 * s, y + 0.04, 0, 0.217, 0.049, 0.317, linen, undefined, 0, 0, s * 0.109);
        for (let j = 0; j < 5; j++)
          b(0.112 * s, y + 0.067, j * 0.041 - 0.096, 0.143, 0.005, 0.009, oak, undefined, 0, 0, s * 0.109);
      }
    };
    let w = 1.5,
      d = 1.3;
    switch (kind) {
      case 'table':
      case 'bar':
      case 'round': {
        const bar = kind === 'bar',
          round = kind === 'round',
          h = bar ? 0.99 : 0.74;
        if (round) {
          b(0, h, 0, 1.29, 0.109, 1.29, oak, tube);
          b(0, h - 0.065, 0, 1.27, 0.035, 1.27, gold, tube);
          b(0, 0.348, 0, 0.25, 0.675, 0.25, dark, tube);
          b(0, 0.091, 0, 0.79, 0.093, 0.79, oak, tube);
          folio(h + 0.078);
        } else {
          const width = bar ? 1.79 : 1.32;
          legs(width * 0.41, h, 0.289);
          for (let j = -2; j <= 2; j++) b(0, h, j * 0.162, width, 0.093, 0.158, k.pick(woods));
          if (bar) for (let j = -5; j <= 5; j++) b(j * 0.143, h / 2, 0.27, 0.139, h, 0.091, k.pick(woods));
          b(0, h - 0.103, 0.319, width - 0.12, 0.121, 0.092, oak);
          b(-0.362, h + 0.078, 0.11, 0.29, 0.035, 0.29, linen, tube);
          b(0.31, h + 0.165, -0.173, 0.115, 0.23, 0.115, '#547351', tube);
          b(0.31, h + 0.32, -0.173, 0.053, 0.106, 0.053, '#445839', tube);
          b(0.22, h + 0.124, 0.099, 0.108, 0.142, 0.108, gold, tube);
        }
        w = 2;
        break;
      }
      case 'bench':
      case 'chair': {
        const span = kind === 'chair' ? 0.49 : 1.47;
        legs(span * 0.413, 0.421, 0.18);
        for (let j = -1; j <= 1; j++) b(0, 0.442, j * 0.168, span, 0.085, 0.164, k.pick(woods));
        for (const s of [-1, 1]) {
          b(s * span * 0.414, 0.716, -0.215, 0.063, 0.583, 0.08, dark);
          b(s * span * 0.414, 1.025, -0.215, 0.087, 0.094, 0.087, gold, orb);
        }
        for (const y of [0.703, 0.92]) b(0, y, -0.217, span, 0.131, 0.071, oak);
        if (kind === 'chair') b(0, 0.506, 0.028, 0.468, 0.096, 0.419, red);
        w = span * 1.6;
        d = 1;
        break;
      }
      case 'bed':
        legs(0.424, 0.665, 0.72);
        b(0, 0.315, 0, 0.95, 0.214, 1.54, oak);
        b(0, 0.455, 0, 0.93, 0.196, 1.49, linen);
        b(0, 0.595, -0.719, 0.94, 0.561, 0.087, dark);
        b(0, 0.582, -0.463, 0.755, 0.201, 0.424, '#f3d9b8', orb);
        for (const s of [-1, 1]) {
          b(0.43 * s, 0.681, -0.714, 0.082, 0.862, 0.084, dark);
          b(0.43 * s, 1.129, -0.714, 0.104, 0.104, 0.104, gold, orb);
          b(0.426 * s, 0.421, 0.719, 0.086, 0.738, 0.084, dark);
          b(0.426 * s, 0.804, 0.719, 0.097, 0.097, 0.097, gold, orb);
        }
        b(0, 0.977, -0.714, 0.838, 0.078, 0.073, oak);
        for (let n = -4; n <= 4; n++)
          b(0.101 * n, 0.641, 0.432, 0.044, 0.014, 0.044, '#c1a865', undefined, 0, 0.785);
        b(0, 0.547, 0.203, 0.964, 0.146, 1.04, '#36515b');
        for (const z of [-0.22, 0.55]) b(0, 0.624, z, 0.955, 0.018, 0.042, gold);
        d = 2.19;
        break;
      case 'books':
      case 'closet':
      case 'nightstand': {
        const tall = kind !== 'nightstand',
          h = tall ? 1.86 : 0.63,
          width = tall ? 0.995 : 0.646;
        b(0, h / 2, -0.188, width, h, 0.078, dark);
        for (const s of [-1, 1]) b(s * width * 0.46, h / 2, 0, 0.085, h, 0.49, oak);
        for (const y of [0.12, h]) b(0, y, 0, width + 0.085, 0.12, 0.547, k.pick(woods));
        if (kind === 'books') {
          for (let j = 0; j < 4; j++) {
            b(0, 0.187 + j * 0.42, 0, 0.94, 0.06, 0.47, dark);
            for (let a = -4; a <= 4; a++) {
              const x = 0.089 * a,
                y = 0.224 + 0.42 * j,
                hh = 0.218 + k.rand() * 0.146;
              b(
                x,
                y + hh / 2,
                0.024,
                0.084,
                hh,
                0.293,
                k.pick(['#863d32', '#45545d', '#5b6331', '#b07b43', '#573b39']),
              );
              b(x, y + 0.075, 0.174, 0.078, 0.016, 0.018, gold);
            }
          }
        } else
          for (const s of [-1, 1]) {
            const x = s * width * 0.216;
            b(x, h / 2 + 0.065, 0.216, width * 0.421, h - 0.212, 0.067, oak);
            b(x, h / 2 + 0.065, 0.252, width * 0.312, h - 0.325, 0.02, dark);
            b(s * 0.084, h / 2, 0.286, 0.07, 0.07, 0.055, gold, orb);
          }
        break;
      }
      case 'hearth':
        b(0, 0.832, -0.159, 1.265, 1.66, 0.35, '#736254');
        b(0, 0.462, 0.035, 0.935, 0.827, 0.07, '#1c110e');
        for (let j = 0; j < 6; j++)
          for (const s of [-1, 1])
            b(0.54 * s, 0.131 + j * 0.256, 0, 0.235, 0.244, 0.63, k.pick(['#957965', '#64564d', '#ad9279']));
        b(0, 1.12, 0, 1.45, 0.143, 0.745, oak);
        b(0, 0.069, 0.154, 1.39, 0.138, 0.855, '#68594e');
        for (let j = -2; j <= 2; j++) {
          b(j * 0.137, 0.204, 0.174, 0.095, 0.56, 0.091, dark, tube, 1.35, 0.2 * j);
          if (!active)
            b(
              j * 0.127,
              0.331,
              0.172,
              0.165,
              0.298 + k.rand() * 0.273,
              0.162,
              '#ff922d',
              orb,
              0.14,
              0,
              0.1 * j,
              true,
            );
        }
        w = 2;
        break;
      case 'candles':
      case 'chandelier': {
        const hanging = kind === 'chandelier',
          y = hanging ? 1.79 : 0.82;
        if (!hanging) b(0, 0, 0, 0.43, 0.119, 0.43, oak, tube);
        b(0, hanging ? 2.16 : 0.425, 0, 0.071, 0.82, 0.071, iron, tube);
        b(0, y, 0, hanging ? 0.988 : 0.514, 0.06, hanging ? 0.988 : 0.514, dark, tube);
        const n = hanging ? 8 : 3,
          r = hanging ? 0.423 : 0.187;
        for (let j = 0; j < n; j++)
          candle(Math.sin((j * 6.283) / n) * r, y + 0.051, Math.cos((j * 6.283) / n) * r);
        w = d = 0.82;
        break;
      }
      case 'rug':
        b(0, 0.021, 0, 0.991, 0.024, 0.998, red);
        for (const s of [-1, 1]) {
          b(s * 0.408, 0.036, 0, 0.036, 0.009, 0.998, gold);
          b(s * 0.35, 0.037, 0, 0.012, 0.008, 0.997, '#dc9e52');
          for (let j = -2; j <= 2; j++) {
            b(s * 0.292, 0.039, j * 0.19, 0.052, 0.009, 0.052, '#efc173', undefined, 0, 0.785);
            b(s * 0.466, 0.037, j * 0.19, 0.038, 0.009, 0.082, '#ce8435');
          }
          b(0, 0.039, s * 0.389, 0.114, 0.009, 0.114, '#c18239', undefined, 0, 0.785);
          b(0, 0.046, s * 0.389, 0.061, 0.008, 0.061, '#603222', undefined, 0, 0.785);
        }
        b(0, 0.038, 0, 0.361, 0.01, 0.361, gold, undefined, 0, 0.785);
        b(0, 0.06, 0, 0.116, 0.01, 0.116, '#e2a966', undefined, 0, 0.785);
        b(0, 0.049, 0, 0.24, 0.01, 0.24, red, undefined, 0, 0.785, 0);
        break;
      case 'chest':
        b(0, 0.303, 0, 0.899, 0.534, 0.606, oak);
        b(0, 0.573, 0, 0.762, 0.014, 0.477, dark);
        b(
          0,
          active ? 0.873 : 0.635,
          active ? -0.275 : 0,
          0.913,
          0.131,
          0.614,
          '#99532b',
          undefined,
          active ? 1.48 : 0,
        );
        for (const x of [-0.321, 0.321]) b(x, 0.327, 0, 0.061, 0.55, 0.633, iron);
        b(0, 0.457, 0.311, 0.163, 0.161, 0.044, gold);
        if (active)
          for (let j = 0; j < 16; j++)
            b(
              k.rand() * 0.64 - 0.32,
              0.599 + k.rand() * 0.029,
              k.rand() * 0.33 - 0.165,
              0.075,
              0.016,
              0.075,
              gold,
              tube,
            );
        break;
      case 'barrel':
      case 'casks':
        for (const x of kind === 'barrel' ? [0] : [-0.319, 0.319]) {
          b(x, 0.408, 0, 0.586, 0.8, 0.586, oak, tube);
          for (const y of [0.09, 0.3, 0.715]) b(x, y, 0, 0.606, 0.055, 0.606, iron, tube);
        }
        break;
      case 'crates':
        b(0,.387,0,.794,.718,.71,dark);
        for(let i=0;i<6;i++){
          const x=(i-2.5)*.135;
          b(x,.752,0,.131,.035,.758,i%2?oak:'#8f5b38');
          for(const s of [-1,1]){
            b(x,.38,s*.367,.131,.69,.038,i%2?oak:'#865035');
            b(s*.403,.38,x*.91,.032,.69,.117,i%2?'#875536':oak);
          }
        }
        for(const s of [-1,1]){
          b(0,.391,s*.412,.086,.937,.04,'#b17f4b',undefined,0,0,.85);
          b(s*.436,.391,0,.043,.909,.075,'#9b6c48',undefined,.78);
          for(const a of [-1,1]){
            b(a*.38,.396,s*.387,.073,.77,.085,'#aa7852');
            b(0,.38+a*.34,s*.402,.78,.073,.053,'#996238');
            b(s*.421,.38+a*.34,0,.059,.073,.77,'#996238');
            for(const h of [.052,.727])b(a*.38,h,s*.435,.026,.026,.016,dark);
          }
        }
        break;
    }
    const root = dressed(k);
    if (kind !== 'rug' && kind !== 'chandelier') root.add(contact(w, d));
    models.set(id, root);
  }
  const g = models.get(id)!.clone();
  g.position.set(p.x + 0.5 + (p.dx ?? 0), 0, p.z + 0.5 + (p.dz ?? 0));
  g.scale.setScalar(p.scale ?? 1);
  if (kind === 'bed') g.scale.z *= 1.28;
  g.rotation.y = p.flip ? Math.PI : 0;
  return g;
}
