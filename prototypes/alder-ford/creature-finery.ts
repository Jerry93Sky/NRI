import * as T from 'three';
import { Kit } from './art';
import { form } from './skin';
import type { CreatureLook } from './powers';

// Original costume geometry. Attached to bones before the clothing is baked into the body.
const brass = '#bb8846',
  copper = '#814428',
  silver = '#a6babf';
const bead = new T.SphereGeometry(0.5, 8, 5),
  stem = new T.CylinderGeometry(0.31, 0.5, 1, 7);
const leaf = new T.OctahedronGeometry(0.5),
  hoop = new T.TorusGeometry(0.5, 0.028, 5, 24);
export const cloth: Record<CreatureLook, string> = {
  witch: '#42204c',
  dew: '#246b70',
  bell: '#782e1a',
  reed: '#38402e',
  ash: '#412a23',
  thorn: '#454328',
};
export function robes(look: CreatureLook, head: Kit, chest: Kit, pendants: Kit) {
  const robe = cloth[look];
  if (look === 'witch') {
    // An asymmetrical felt crown, folded brim, moonstone pins and a feathered collar.
    const hat = form(
      [
        [0.114, 0.355, 0.343],
        [0.145, 0.387, 0.36],
        [0.161, 0.242, 0.235],
        [0.165, 0.192, 0.191],
        [0.246, 0.173, 0.172],
        [0.4, 0.118, 0.115],
        [0.54, 0.063, 0.071, -0.042],
        [0.55, 0.026, 0.026, -0.095],
        [0.5, 0.004, 0.004, -0.109],
      ],
      0,
      32,
    );
    const pos = hat.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const h = pos.getY(j);
      pos.setX(j, pos.getX(j) + Math.max(0, h - 0.3) ** 2 * 2.7);
      if (h < 0.16) pos.setY(j, h + 0.029 * Math.sin((j * Math.PI) / 8));
    }
    hat.computeVertexNormals();
    head.add(0, 0, 0, 1, 1, 1, '#291c32', hat);
    head.add(0, 0.222, 0, 0.378, 0.087, 0.374, '#704665', new T.CylinderGeometry(0.47, 0.51, 1, 24));
    head.add(0, 0.22, 0.187, 0.055, 0.093, 0.041, '#81d6b8', leaf);
    for (let n = 0; n < 17; n++) {
      const a = (n * Math.PI) / 8;
      chest.add(
        0.223 * Math.sin(a),
        0.475,
        0.168 * Math.cos(a),
        0.068,
        0.183,
        0.072,
        n % 2 ? '#292035' : '#483450',
        leaf,
        0.58 * Math.cos(a),
        a,
        -0.74 * Math.sin(a),
      );
    }
    for (const s of [-1, 1]) {
      pendants.add(s * 0.214, 0.345, 0.198, 0.013, 0.224, 0.013, brass, stem);
      pendants.add(s * 0.214, 0.22, 0.198, 0.045, 0.081, 0.043, '#76dfbe', leaf);
    }
  } else if (look === 'dew') {
    // Back-swept lily circlet, mother of pearl pauldrons and a draped double necklace.
    head.add(0, 0.102, 0, 0.292, 0.29, 0.315, silver, hoop, Math.PI / 2);
    for (let j = -5; j <= 5; j++) {
      const a = j * 0.34;
      head.add(
        0.165 * Math.sin(a),
        0.17,
        0.145 * Math.cos(a),
        0.066,
        0.15 + 0.145 * Math.abs(Math.sin(a)),
        0.044,
        j % 2 ? '#e7d99d' : '#94efde',
        leaf,
        -0.38,
        a,
        -a * 0.5,
      );
      head.add(0.152 * Math.sin(a), 0.114, 0.15 * Math.cos(a), 0.032, 0.04, 0.031, silver, bead);
    }
    for (const s of [-1, 1])
      for (let n = 0; n < 5; n++) {
        chest.add(
          s * (0.19 + n * 0.018),
          0.505 - n * 0.013,
          -0.025 + n * 0.021,
          0.094,
          0.224,
          0.084,
          n % 2 ? '#aabfaf' : '#449f91',
          bead,
          -0.8,
          0,
          -s * 0.86,
        );
      }
    for (let n = 0; n < 18; n++) {
      const d = (n - 8.5) * 0.021;
      pendants.add(
        d,
        0.313 + d * d * 3.3,
        0.194 - 0.8 * d * d,
        0.022,
        0.03,
        0.021,
        n % 2 ? silver : '#f1e4ce',
        bead,
      );
    }
    pendants.add(0, 0.272, 0.2, 0.068, 0.107, 0.04, '#8ad6e1', leaf);
  } else if (look === 'bell') {
    // Domed bronze helm, articulated lamellar shoulder plates and three hanging bronze bells.
    head.add(
      0,
      0,
      0,
      1,
      1,
      1,
      copper,
      form([
        [0.105, 0.202, 0.202],
        [0.159, 0.198, 0.197],
        [0.24, 0.16, 0.152],
        [0.299, 0.087, 0.078],
        [0.318, 0.014, 0.014],
      ]),
    );
    head.add(0, 0.121, 0, 0.433, 0.041, 0.417, brass, new T.CylinderGeometry(0.46, 0.51, 1, 20));
    for (let n = 0; n < 18; n++) {
      const a = (n * Math.PI) / 9;
      head.add(0.204 * Math.sin(a), 0.149, 0.204 * Math.cos(a), 0.019, 0.024, 0.019, '#ebc889', bead);
    }
    head.add(0, 0.33, 0, 0.088, 0.12, 0.085, brass, bead);
    for (const s of [-1, 1]) {
      head.add(0.155 * s, -0.013, 0.044, 0.057, 0.245, 0.144, '#6e391f', bead);
      for (let j = 0; j < 3; j++) {
        chest.add(
          s * (0.241 + 0.035 * j),
          0.49 - 0.046 * j,
          0,
          0.194,
          0.098,
          0.3,
          j % 2 ? '#744323' : '#9d6c3e',
          bead,
          0,
          0,
          -0.17 * s,
        );
      }
    }
    const bell = form(
      [
        [-0.055, 0.059, 0.059],
        [-0.045, 0.061, 0.061],
        [-0.018, 0.043, 0.043],
        [0.039, 0.034, 0.034],
        [0.057, 0.011, 0.011],
      ],
      0,
      14,
    );
    for (let i = -1; i <= 1; i++) {
      pendants.add(i * 0.123, 0.357 + 0.037 * Math.abs(i), 0.205, 0.013, 0.143, 0.013, brass, stem);
      pendants.add(i * 0.123, 0.248 + 0.037 * Math.abs(i), 0.209, 1, 1, 1, brass, bell);
      pendants.add(i * 0.123, 0.195 + 0.037 * Math.abs(i), 0.209, 0.033, 0.031, 0.033, copper, bead);
    }
  } else if (look === 'reed') {
    head.add(
      0,
      0,
      0,
      1,
      1,
      1,
      '#8b6432',
      form(
        [
          [0.05, 0.364, 0.352],
          [0.086, 0.353, 0.35],
          [0.208, 0.182, 0.183],
          [0.247, 0.137, 0.138],
          [0.265, 0.015, 0.015],
        ],
        0,
        30,
      ),
    );
    head.add(0, 0.071, 0, 0.705, 0.7, 0.714, '#453a28', hoop, Math.PI / 2);
    head.add(
      0,
      -0.077,
      0.018,
      1,
      1,
      1,
      robe,
      form([
        [-0.096, 0.142, 0.135],
        [-0.046, 0.151, 0.152],
        [0.014, 0.148, 0.156],
        [0.034, 0.142, 0.159],
      ]),
    );
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      head.add(
        0.241 * Math.sin(a),
        0.171,
        0.241 * Math.cos(a),
        0.009,
        0.187,
        0.01,
        '#c89d60',
        stem,
        -0.96 * Math.cos(a),
        0,
        0.96 * Math.sin(a),
      );
    }
    for (let n = 0; n < 33; n++) {
      const a = n * 2.4,
        r = 0.305 + 0.027 * Math.sin(n);
      pendants.add(
        r * Math.sin(a),
        0.343,
        0.207 * Math.cos(a),
        0.046,
        0.316 + 0.208 * Math.sin(n * 2),
        0.052,
        ['#997138', '#564c2a', '#616039'][n % 3],
        leaf,
        0.38 * Math.cos(a),
        a,
        -0.43 * Math.sin(a),
      );
    }
    for (let n = 0; n < 5; n++) {
      const h = 0.29 + n * 0.045;
      chest.add(-0.28, 0.53, -0.154, 0.013, h, 0.013, '#ad935e', stem, -0.12, 0, 0.12 * n);
      chest.add(
        -0.28 - 0.5 * h * Math.sin(0.12 * n),
        0.53 + 0.5 * h * Math.cos(0.12 * n),
        -0.17,
        0.038,
        0.115,
        0.038,
        '#72452b',
        bead,
        -0.12,
        0,
        0.12 * n,
      );
    }
  }
}

// Animal adornments are pooled with the rig, never added to the terrain or collision map.
// Tapered, recurved tufts. The same geometry is reused across each animated mane.
const tuft=form([[-.52,.25,.23],[-.23,.47,.42],[.07,.39,.33,.06],[.35,.17,.19,.2],[.52,.01,.01,.36]],0,9);
export function crown(look: CreatureLook, neck: T.Bone, body: T.Bone) {
  const head = new Kit(),
    back = new Kit();
  if (look === 'thorn') {
    for (const side of [-1, 1]) {
      for (let n = 0; n < 4; n++) {
        head.add(
          side * (0.13 + 0.042 * n),
          0.274 + 0.088 * n,
          0.174 - 0.035 * n,
          0.046 - 0.007 * n,
          0.15,
          0.042 - 0.006 * n,
          '#86603b',
          stem,
          -0.36,
          0,
          -side * 0.44,
        );
        if (n > 0)
          head.add(
            side * (0.124 + 0.044 * n),
            0.345 + 0.079 * n,
            0.164 - 0.034 * n,
            0.026,
            0.13,
            0.025,
            '#b39969',
            stem,
            0.12,
            0,
            side * 0.37,
          );
      }
      for(let j=0;j<68;j++){
        const along=back.rand(), down=back.rand();
        const fur=back.pick(['#3f392d','#57533a','#473d31','#63603d','#62563d','#332d26']);
        back.add(side*(.09+down*.068),.259-.198*down-.15*along,.273-along*.53,
          .019+.024*back.rand(),.089+.059*back.rand(),.024,fur,tuft,
          -1.72-.43*down,side*.13,-side*(.21+back.rand()*.23));
      }
      for (let j = 0; j < 9; j++) {
        back.add(
          0.162 * side,
          0.128 - 0.063 * (j % 3),
          0.253 - 0.059 * j,
          0.056,
          0.207,
          0.062,
          j % 3 ? '#756340' : '#aea471',
          tuft,
          -1.02,
          0,
          -side * 0.77,
        );
      }
    }
  } else if (look === 'ash') {
    for (const side of [-1, 1]) {
      head.add(0.098 * side, 0.205, 0.29, 0.05, 0.023, 0.039, '#ffb748', bead, 0, 0, 0, true);
      for (let n = 0; n < 7; n++) {
        back.add(
          0.085 * side,
          0.21 - 0.008 * n,
          0.293 - 0.1 * n,
          0.126,
          0.23 - 0.016 * n,
          0.133,
          '#302825',
          leaf,
          -0.88,
          0,
          -side * 0.43,
        );
        back.add(
          0.131 * side,
          0.154 - 0.008 * n,
          0.279 - 0.1 * n,
          0.026,
          0.124,
          0.05,
          '#ff7426',
          leaf,
          -0.48,
          0,
          -side * 0.49,
          true,
        );
      }
    }
  }
  neck.add(head.build());
  body.add(back.build());
}
