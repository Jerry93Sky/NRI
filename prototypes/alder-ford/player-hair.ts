import * as T from 'three';
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const { sin, cos, PI } = Math;
// Hair clumps follow a scalp part, with a second layer of loose strands.
// One draw per hair style. The skinning hierarchy moves the group as a whole.
export function groom(short: boolean, tabletop=false) {
  const position: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    ix: number[] = [];
  const joins: number[] = [];
  let seed = 821;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function lock(points: T.Vector3[], width: number, tone: number) {
    const curve = new T.CatmullRomCurve3(points);
    if(tabletop && width<0.003) return;
    const count = points.length * (tabletop?1:4),
      sides = tabletop ? 3 : width < 0.003 ? 3 : 8;
    const frames = curve.computeFrenetFrames(count, false);
    const start = position.length / 3,
      shift = random() * 12;
    for (let j = 0; j <= count; j++) {
      joins.push(position.length / 3, position.length / 3 + sides);
      const t = j / count,
        p = curve.getPointAt(t);
      const r = width * (0.32 + 0.68 * Math.min(1, t * 9)) * (1 - 0.98 * t ** 3);
      const brightness = tone * (0.51 + 0.6 * Math.sin(t * 2.35));
      for (let k = 0; k <= sides; k++) {
        const angle = (2 * PI * k) / sides;
        const sample = p
          .clone()
          .addScaledVector(frames.normals[j], r * cos(angle))
          .addScaledVector(frames.binormals[j], r * 0.72 * sin(angle));
        position.push(...sample.toArray());
        colors.push(brightness, brightness, brightness);
        uv.push(shift + k / sides, t);
        if (k && j) {
          const i = start + j * (sides + 1) + k;
          ix.push(i - sides - 2, i - sides - 1, i, i - sides - 2, i, i - 1);
        }
      }
    }
  }
  // Comb the crown back across the brow. Bury each root within the scalp.
  for (const side of [-1, 1]) {
    for (let n = 0; n < 158; n++) {
      const t = (n % 79) / 78,
        fly = n >= 79;
      const q = random(),
        w = sin(t * 10 + side);
      const lift = 0.009 * q + (fly ? 0.006 : 0);
      const paths: T.Vector3[] = [];
      const ang = t * 1.35;
      const x0 = -0.023 + 0.125 * side * sin(ang) + 0.019 * t;
      paths.push(v(0.8 * x0, 0.125 - 0.071 * t, 0.091 - 0.06 * t));
      paths.push(v(x0, 0.157 - 0.056 * t + 0.005 * w, 0.128 - 0.076 * t * t));
      paths.push(v(0.017 * side + x0 * 1.02, 0.188 - 0.068 * t + 0.009 * w + lift, 0.119 - 0.121 * t * t));
      paths.push(v(0.013 * side + x0 * 1.08, 0.227 - 0.106 * t + 0.012 * w + lift, 0.055 - 0.151 * t * t));
      const phase = 1.48 * t + 0.08 * w;
      const dx = side * sin(phase),
        dz = -cos(phase);
      paths.push(v(0.142 * dx, 0.258 - 0.136 * t + lift, -0.041 + 0.029 * dz));
      paths.push(v(0.159 * dx, 0.175 - 0.077 * t + lift, -0.048 + 0.173 * dz));
      paths.push(v(0.159 * dx, 0.031 + 0.04 * t, -0.044 + 0.196 * dz));
      for (let j = 1; j <= 6; j++) {
        const u = j / 6,
          wave = sin(7 * u + 6 * ang);
        paths.push(
          v(
            dx * (0.159 + (short ? 0.004 : 0.065) * u) + side * 0.02 * wave * u,
            0.031 + 0.04 * t - u * (short ? 0.09 + 0.05 * q : 0.46 + 0.11 * sin(8 * t) + 0.06 * q),
            -0.044 + 0.197 * dz - (short ? 0.01 : 0.163) * u + 0.03 * wave * u,
          ),
        );
      }
      lock(paths, fly ? 0.0006 + q * 0.0015 : 0.009 + q * 0.006, 0.33 + q * 0.7);
    }
    for (let j = 0; j < 104; j++) {
      const t = (j % 52) / 51,
        q = random(),
        lift = 0.015 * q,
        wind = sin(5 * t + 1);
      const start = side === 1 ? -0.033 : -0.023;
      const strand = [
        v(start, 0.138 + 0.018 * t, 0.097 - 0.013 * t),
        v(start + 0.012 * side, 0.152 + 0.034 * t + lift, 0.134 - 0.03 * t),
        v(side * 0.057, 0.144 + 0.057 * t + lift, 0.142 - 0.03 * t),
        v(side * (0.1 + 0.014 * t), 0.135 + 0.052 * t + lift, 0.114 - 0.051 * t),
        v(side * (0.125 + 0.018 * t + lift), 0.086 + 0.055 * t, 0.075 - 0.13 * t),
        v(side * (0.124 + 0.023 * t + lift), 0.038 + 0.026 * t, 0.09 - 0.176 * t),
      ];
      if (short)
        strand.push(
          v(side * 0.126, 0.004 + 0.027 * t, -0.015 - 0.14 * t),
          v(side * 0.108, -0.037 + 0.021 * q, -0.122 - 0.034 * t),
        );
      else if (t > 0.6)
        strand.push(
          v(side * 0.142, -0.034, -0.108),
          v(side * 0.155, -0.15, -0.131),
          v(side * 0.17, -0.28 - 0.085 * q, -0.23),
        );
      else {
        const sway = side === 1 ? 1 : -1;
        strand.push(
          v(side * (0.132 + 0.023 * t), -0.047, 0.089 - 0.079 * t),
          v(side * (0.184 + 0.026 * t), -0.152, 0.125 - 0.031 * t),
          v(side * (0.222 + 0.018 * wind), -0.243, 0.165 + 0.024 * t),
          v(side * (0.178 + 0.077 * t), -0.354 - 0.018 * q, 0.225 + 0.018 * t),
          v(side * (0.204 + 0.027 * wind), -0.464 - 0.024 * q, 0.221 - 0.016 * t),
          v(side * (0.171 + 0.033 * sin(t * 16)), -0.52 - 0.086 * q - 0.05 * sway, 0.222 + 0.034 * q),
        );
      }
      lock(strand, j >= 52 ? 0.00065 + 0.0009 * q : 0.006 + 0.004 * q, 0.36 + 0.59 * random());
    }
  }
  // Three plaits pass over and under each other along a lock at the temple.
  // Use the same strand batch and pigment as the crown.
  if(!short) for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const path:T.Vector3[]=[];
      const steps=tabletop?42:66;
      for(let j=0;j<=steps;j++){
        const f=j/steps, phase=f*PI*15+i*2*PI/3;
        const width=.011*(1-.38*f);
        path.push(v(side*(.109+.104*f+.014*sin(f*PI*3)+width*sin(phase)),
           .109-f*.49,
           .106+f*.132-.038*sin(f*PI*1.45)+.006*cos(phase*2)));
      }
      lock(path,.0085,.78+.17*i);
    }
  }
  // Off-centre fringe. Each wisp leaves the part and disappears behind the temple.
  for (let j = 0; j < 110; j++) {
    const t = j / 109,
      q = random(),
      d = 0.014 * q;
    lock(
      [
        v(-0.032, 0.137, 0.12),
        v(-0.024, 0.164 + 0.034 * t, 0.144 - 0.025 * t),
        v(0.027, 0.166 + 0.061 * t + d, 0.16 - 0.06 * t),
        v(0.092, 0.132 + 0.076 * t, 0.139 - 0.082 * t),
        v(0.129 + 0.012 * t, 0.091 + 0.061 * t, 0.11 - 0.12 * t),
        v(0.15, 0.077, 0.045 - 0.14 * t),
        v(0.138, 0.021, -0.08 - 0.025 * t),
      ],
      j % 4 === 0 ? 0.001 : 0.005 + q * 0.003,
      0.44 + 0.54 * q,
    );
  }
  // Fine flyaways and softer locks crossing the rigid part line.
  for (const side of [-1, 1])
    for (let i = 0; i < 67; i++) {
      const t = i / 66,
        q = random(),
        f = sin(t * 12);
      const p = [
        v(-0.025, 0.142 + 0.022 * t, 0.107),
        v(-0.023 + side * 0.016, 0.169 + 0.05 * t, 0.154 - 0.03 * t),
        v(side * (0.047 + 0.016 * f), 0.146 + 0.084 * t + 0.01 * q, 0.155 - 0.05 * t),
        v(side * 0.104, 0.122 + 0.084 * t, 0.146 - 0.108 * t),
        v(side * (0.133 + 0.027 * q), 0.083 + 0.066 * t, 0.088 - 0.126 * t),
        v(side * (0.13 + 0.024 * q), 0.03 + 0.048 * t, 0.093 - 0.159 * t),
        v(side * (0.125 + 0.027 * q), -0.01 - 0.068 * q, 0.083 - 0.164 * t),
      ];
      if (!short && t < 0.39)
        p.push(
          v(side * (0.157 + 0.034 * q), -0.153, 0.13 - 0.05 * t),
          v(side * (0.201 + 0.034 * f), -0.253 - 0.077 * q, 0.186 + 0.053 * q),
        );
      lock(p, 0.00055 + 0.0013 * q, 0.49 + 0.68 * q);
    }
  for (let i = 0; i < 85; i++) {
    const a = (i / 84) * PI * 2,
      t = cos(a),
      sx = sin(a),
      path = [];
    for (let j = 0; j <= 10; j++) {
      const f = j / 10,
        ang = f * (1.69 - 1.08 * t);
      path.push(
        v(0.016 * (1 - f) + 0.127 * sx * sin(ang), 0.048 + 0.187 * cos(ang), -0.025 + 0.19 * t * sin(ang)),
      );
    }
    lock(path, 0.012, 0.34 + random() * 0.23);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  // Keep fibre UV seams independent without faceting the highlights.
  const normal = g.attributes.normal;
  const joint = new T.Vector3(),
    other = new T.Vector3();
  for (let i = 0; i < joins.length; i += 2) {
    joint
      .fromBufferAttribute(normal, joins[i])
      .add(other.fromBufferAttribute(normal, joins[i + 1]))
      .normalize();
    normal.setXYZ(joins[i], joint.x, joint.y, joint.z);
    normal.setXYZ(joins[i + 1], joint.x, joint.y, joint.z);
  }
  const mat = new T.MeshStandardMaterial({ roughness: 0.56, vertexColors: true, side: T.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 fibre;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n fibre=uv;');
    shader.fragmentShader =
      'varying vec2 fibre;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
   #include <color_fragment>
   float u=fibre.x+.012*sin(9.*fibre.y);
   float thread=.23*sin(43.*u)+.18*sin(92.*u)+.13*sin(147.*u);
   float dye=.64+.41*smoothstep(0.,.42,fibre.y);
   diffuseColor.rgb*=dye*(.9+thread*(1.-smoothstep(.01,.1,fwidth(u))));
   `,
      );
  };
  mat.customProgramCacheKey=()=> 'woven-hair-v3';
  return new T.Mesh(g, mat);
}
