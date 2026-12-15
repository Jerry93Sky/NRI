import type { Body } from './anatomy';
import * as T from 'three';
import { miraSkin, yanSkin, linen, linenNormals } from './surfaces';
import { Kit } from './art';
import { attachSight } from './sight';

// Cross-sections from bottom to top: height, half-width, depth, forward offset.
type Ring = [number, number, number, number?];
export function form(rings: Ring[], folds = 0, n = 24) {
  const v: number[] = [],
    ix: number[] = [];
  if (folds) {
    n = Math.max(n, 36);
    rings = rings.flatMap(([y, w, d, z = 0], i) => {
      if (!i) return [[y, w, d, z] as Ring];
      const [py, pw, pd, pz = 0] = rings[i - 1];
      const steps = Math.max(1, Math.ceil(Math.abs(y - py) / 0.012));
      return Array.from({ length: steps }, (_, j): Ring => {
        const t = (j + 1) / steps;
        return [py + (y - py) * t, pw + (w - pw) * t, pd + (d - pd) * t, pz + (z - pz) * t];
      });
    });
  }
  rings.forEach(([y, w, d, z = 0], r) => {
    for (let j = 0; j < n; j++) {
      const u = (2 * Math.PI * j) / n,
        pleat =
          1 +
          folds *
            (0.8 * Math.sin(7 * u + y * 6) +
              0.46 * Math.cos(11 * u - y * 9) +
              0.72 * Math.sin(y * 94 + 3 * Math.sin(u * 2 + y * 7)));
      v.push(w * Math.sin(u) * pleat, y, z + d * Math.cos(u) * pleat);
      const a = r * n + j,
        b = r * n + ((j + 1) % n);
      if (r) ix.push(a - n, b - n, a, b - n, b, a);
    }
  });
  const end = n * (rings.length - 1);
  for (let j = 1; j < n - 1; j++) ix.push(0, j + 1, j, end, end + j, end + j + 1);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}
export function mantle(color: string, trim: string, heraldry = false) {
  const k = new Kit(),
    v: number[] = [],
    ix: number[] = [];
  const thread: number[] = [];
  const dye = new T.Color(color),
    edging = new T.Color(trim);
  const rows = 32,
    cols = 40;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    for (let j = 0; j <= cols; j++) {
      const u = (2 * j) / cols - 1,
        fold = Math.cos(u * 16 + t * 0.92);
      const x = u * (0.205 + 0.117 * t),
        y = -t * (0.96 - 0.12 * u * u) + 0.014 * t * fold,
        z = -0.087 - 0.197 * t + 0.149 * u * u + (0.012 + 0.022 * t) * fold;
      v.push(x, y, z);
      const a = r * (cols + 1) + j;
      if (j && r) ix.push(a - cols - 2, a - cols - 1, a, a - cols - 2, a, a - 1);
      // Inlaid border and diamond motif follow the folds and skin weights.
      const border = r === rows - 1 || j === 1 || j === cols - 1;
      const motif =
        Math.abs(j - cols / 2) + Math.abs(r - 14) === 6 ||
        (r === rows - 4 && j % 4 === 0) ||
        (r > 4 &&
          r < 27 &&
          (j === 4 + Math.round(Math.sin(r * 0.77)) || j === cols - 4 - Math.round(Math.sin(r * 0.77)))) ||
        (j === cols / 2 && r >= 8 && r <= 25);
      if (!heraldry) {
        thread.push(...(border || motif ? edging : dye).toArray());
      } else {
        // A woven eight-point compass rose. Keep the centre crisp as the cloth bends.
        const dx = (j - 20) * 0.69,
          dy = r - 14,
          radius = Math.hypot(dx, dy);
        const theta = Math.atan2(dy, dx);
        const star = radius < 2.2 + 5.4 * Math.pow(Math.cos(4 * theta), 6);
        const braid = r > 2 && r < 29 && Math.abs(Math.abs(j - 20) - 16 - Math.sin(r * 0.9)) < 0.72;
        const arc = Math.abs(radius - 8.3) < 0.52 || (r === 28 && j % 4 === 0);
        const accent = border || star || arc || braid;
        const light = 0.84 + 0.14 * fold + 0.11 * Math.cos(u * 8 + t * 4) - 0.16 * t;
        const tone = (accent ? edging : dye).clone().multiplyScalar(light);
        if (radius < 1.6) tone.set('#339e92');
        thread.push(...tone.toArray());
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  g.setAttribute('color', new T.Float32BufferAttribute(thread, 3));
  g.userData.cloth = true;
  k.add(0, 0, 0, 1, 1, 1, color, g);
  return k;
}

// Directional hair fibres follow the sweep of each lock.
const yarn = new Uint8Array(128 * 128);
const random = new Kit();
for (let x = 0; x < 128; x++) {
  const base = 55 + random.rand() * 128;
  for (let y = 0; y < 128; y++)
    yarn[y * 128 + x] = base + 28 * Math.sin(0.049 * y + 4 * x) + 31 * random.rand();
}
const fibre = new T.DataTexture(yarn, 128, 128, T.RedFormat);
fibre.wrapS = fibre.wrapT = T.RepeatWrapping;
fibre.magFilter = T.LinearFilter;
fibre.minFilter = T.LinearMipmapLinearFilter;
fibre.generateMipmaps = true;
fibre.needsUpdate = true;

// Bake decoration into the same indexed skin as the anatomy. Bind space is relative to the figure.
// Immutable bind-space streams and rendering materials are shared. Each actor owns all joints.
const bodies = new Map<string, { geometry: T.BufferGeometry; material: T.Material }>();
export function bindFigure(
  root: T.Group,
  parts: Map<T.Bone, Kit>,
  male: boolean,
  baseMesh: Body,
  rig: T.Bone[],
  keeper: boolean,
  template: string,
) {
  root.updateMatrixWorld(true);
  const bones: T.Bone[] = [];
  root.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o);
  });
  function attach(geometry: T.BufferGeometry, material: T.Material) {
    const mesh = new T.SkinnedMesh(geometry, material);
    mesh.receiveShadow = mesh.castShadow = true;
    mesh.bind(new T.Skeleton(bones));
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 0.84, 0), 1.2);
    root.add(mesh);
  }
  const cached = bodies.get(template);
  if (cached) return attach(cached.geometry, cached.material);
  const pos = baseMesh.pos.slice(),
    normal = Array.from(baseMesh.normals),
    colors: number[] = [],
    ix = baseMesh.triangles.slice(),
    surfaceUV = baseMesh.uv.slice(),
    skinMask = baseMesh.visible.slice(),
    weights: number[] = [],
    indices: number[] = [];
  const joints = rig.map((b) => bones.indexOf(b));
  const fabric = new T.Color('#473533'),
    shirt = new T.Color('#735539');
  for (let i = 0; i < skinMask.length; i++) {
    const start = i * 4;
    let sum = 0;
    for (let k = start; k < start + 4; k++) sum += baseMesh.weights[k];
    for (let k = start; k < start + 4; k++) {
      weights.push(baseMesh.weights[k] / sum);
      indices.push(joints[baseMesh.slots[k]]);
    }
    if (skinMask[i]) {
      if (keeper && pos[i * 3 + 1] > 1.31) {
        const jaw = 1 - T.MathUtils.smoothstep(pos[i * 3 + 1], 1.39, 1.46);
        pos[i * 3] *= 1 + 0.13 * jaw;
        pos[i * 3 + 1] += 0.008 * jaw;
        pos[i * 3 + 2] -= 0.003 * jaw;
      }
      colors.push(1, keeper ? 0.86 : 1, keeper ? 0.78 : 1);
    } else colors.push(...(pos[i * 3 + 1] > 0.8 ? shirt : fabric).toArray());
  }
  if (keeper) {
    const altered = new T.BufferGeometry();
    altered.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    altered.setIndex(ix);
    altered.computeVertexNormals();
    altered.attributes.normal.array.forEach((value, i) => (normal[i] = value));
  }
  const x = new T.Vector3(),
    m = new T.Matrix4(),
    nm = new T.Matrix3();
  for (const [bone, kit] of parts) {
    const id = bones.indexOf(bone),
      parent = Math.max(0, bones.indexOf(bone.parent as T.Bone));
    for (const [g, batch] of kit.batches)
      for (const pieces of batch.values())
        for (const [local, color] of pieces) {
          const base = pos.length / 3;
          const bend = g.attributes.bend;
          const child = bend ? bones.indexOf(g.userData.seam) : parent;
          const other = g.userData.other ? bones.indexOf(g.userData.other) : 0;
          m.multiplyMatrices(bone.matrixWorld, local);
          nm.getNormalMatrix(m);
          for (let j = 0; j < g.attributes.position.count; j++) {
            x.fromBufferAttribute(g.attributes.position, j);
            const split = bend?.getY(j) ?? 0;
            const blend = bend
              ? bend.getX(j)
              : g.userData.cloth
                ? 0.74 * T.MathUtils.smoothstep(x.y, -0.35, 0)
                : 0;
            x.applyMatrix4(m);
            pos.push(x.x, x.y, x.z);
            x.fromBufferAttribute(g.attributes.normal, j).applyNormalMatrix(nm);
            normal.push(x.x, x.y, x.z);
            const shade = 0.84 + 0.24 * x.y;
            skinMask.push(g.userData.eye ? 2 : g.userData.hair ? -1 : 0);
            const uv = g.attributes.uv;
            surfaceUV.push(uv?.getX(j) ?? 0, uv?.getY(j) ?? 0);
            const pigment = g.attributes.color;
            if (pigment)
              colors.push(pigment.getX(j) * shade, pigment.getY(j) * shade, pigment.getZ(j) * shade);
            else colors.push(color.r * shade, color.g * shade, color.b * shade);
            indices.push(id, child, other, 0);
            weights.push(1 - blend - split, blend, split, 0);
          }
          if (g.index) for (const j of g.index.array) ix.push(base + j);
          else for (let j = 0; j < g.attributes.position.count; j++) ix.push(base + j);
        }
  }
  const geometry = new T.BufferGeometry();
  for (const [name, data] of [
    ['position', pos],
    ['normal', normal],
    ['color', colors],
  ] as const)
    geometry.setAttribute(name, new T.Float32BufferAttribute(data, 3));
  geometry.setAttribute('surfaceUV', new T.Float32BufferAttribute(surfaceUV, 2));
  geometry.setAttribute('complexion', new T.Float32BufferAttribute(skinMask, 1));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  geometry.setIndex(ix);
  const mat = new T.MeshStandardMaterial({ roughness: 0.71, vertexColors: true, side: T.DoubleSide });
  attachSight(mat);
  const sight = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    sight.call(mat, shader, renderer);
    Object.assign(shader.uniforms, {
      beard: { value: Number(male) },
      yarn: { value: fibre },
      complexionMap: { value: male ? yanSkin : miraSkin },
      clothMap: { value: linen },
      clothN: { value: linenNormals },
    });
    // Bind-space grain follows the bones. Fade subpixel weave to avoid shimmer.
    shader.vertexShader =
      'attribute vec2 surfaceUV; varying vec2 uvDetail; attribute float complexion; varying float skinLight; varying vec3 restPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n uvDetail=surfaceUV;restPoint=position;skinLight=complexion;',
      );
    shader.fragmentShader =
      'uniform float beard; uniform sampler2D yarn,complexionMap,clothMap,clothN; varying vec2 uvDetail; varying float skinLight; varying vec3 restPoint;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
   #include <color_fragment>
   vec2 weaveUV=vec2(restPoint.x+.75*restPoint.z,restPoint.y-.38*restPoint.z)*3.69;
   float wool=max(0.,1.-abs(skinLight));
   float eye=step(1.5,skinLight);
   float skin=clamp(skinLight,0.,1.)*(1.-eye);
   float hair=max(0.,-skinLight);
   vec3 albedo=texture2D(complexionMap,uvDetail).rgb;
   vec2 face=vec2(abs(restPoint.x)/.88,(restPoint.y-1.438)/.70);
   float browLine=.077+.006*sin(face.x*39.-.74);
   float brow=1.-smoothstep(.42,1.,length(vec2((face.x-.047)/.038,(face.y-browLine)/(.006+beard*.002))));
   float stubble=1.-smoothstep(-.072,-.02,face.y-.066*smoothstep(.04,.11,face.x));
   float mouth=1.-smoothstep(.53,1.,length(vec2(face.x/.045,(face.y+.055)/.026)));
   float whisker=texture2D(yarn,face*vec2(4.,2.)).r;
   vec2 local=vec2(restPoint.x/.88,face.y);
   float frontal=smoothstep(.03,.086,restPoint.z);
   float cheek=exp(-dot((face-vec2(.064,-.002))*vec2(23.,38.),(face-vec2(.064,-.002))*vec2(23.,38.)));
   float socket=1.-smoothstep(.29,1.,length((face-vec2(.044,.045))*vec2(23.,42.)));
   float grain=fract(52.982*fract(dot(floor(local*1060.),vec2(.06711,.005837))));
   float closeup=1.-smoothstep(.0012,.004,length(fwidth(local)));
   albedo*=vec3(.81,.698,.642)*(1.+.128*(grain-.5)*closeup);
   albedo*=mix(vec3(1.),vec3(1.08,.835,.79),cheek*frontal);
   albedo*=1.-.39*socket*frontal;
   albedo*=mix(vec3(1.),vec3(1.,.75,.76),mouth*frontal);
   albedo*=1.-.39*smoothstep(.87,.99,grain)*cheek*closeup;
   float hairline=smoothstep(.143,.161,face.y+.016*cos(face.x*46.));
   albedo=mix(albedo,vec3(.043,.024,.016),hairline);
   albedo=mix(albedo,vec3(.063,.029,.019)*(.64+.82*whisker),brow*.49);
   albedo=mix(albedo,vec3(.061,.033,.021)*(.49+whisker),beard*stubble*(1.-mouth)*smoothstep(1.265,1.35,restPoint.y)*(.59+.25*grain*closeup));
   diffuseColor.rgb*=mix(vec3(1.),albedo,skin);
   float linenGrain=texture2D(clothMap,weaveUV).g;
   diffuseColor.rgb*=1.+wool*clamp((linenGrain-.67)*2.65,-.53,.61);
   diffuseColor.rgb*=1.+eye*.12;
   diffuseColor.rgb*=1.+max(0.,-skinLight)*(texture2D(yarn,uvDetail).r-.52)*1.6;
   vec3 cloth=restPoint*vec3(57.,78.,61.);
   vec3 detail=sin(cloth+sin(cloth.zxy*0.68));
   float weave=sin(cloth.x*3.+cloth.z*2.)*cos(cloth.y*3.);
   float seam=sin(17.*restPoint.y+2.*sin(restPoint.x*22.));
   diffuseColor.rgb*=mix(1.,.92+.08*seam,wool);
   float fade=1.-smoothstep(.3,1.4,length(fwidth(cloth)));
   diffuseColor.rgb*=1.+wool*fade*(.074*weave*fade+.105*sin(cloth.y*1.6+detail.x+1.4*detail.z)+.057*detail.x);
   `,
      );
  };
  const shade = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    shade.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
      roughnessFactor=clamp(.86-.33*skin-.41*hair-.68*eye+.16*wool*(linenGrain-.5),.17,.98);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
       vec2 thread=texture2D(clothN,weaveUV).xy-.5;
       vec3 tangent=dFdx(-vViewPosition),bitangent=dFdy(-vViewPosition);
       vec2 du=dFdx(weaveUV),dv=dFdy(weaveUV);
       vec3 warp=tangent*dv.y-bitangent*du.y;
       vec3 weft=bitangent*du.x-tangent*dv.x;
       float invLen=inversesqrt(max(1.e-19,max(dot(warp,warp),dot(weft,weft))));
       normal=normalize(normal+(warp*thread.x+weft*thread.y)*invLen*wool*.8);`,
      )
      .replace(
        'float sight=texture2D',
        `
      float edgeGlow=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
      outgoingLight=mix(outgoingLight,diffuseColor.rgb*(.85+.24*length(irradiance)),.12*skin);
      outgoingLight+=edgeGlow*(.29+hair*.68+wool*.19)*reflectedLight.indirectDiffuse;
      vec3 key=vec3(1.,.72,.41)*pow(max(0.,dot(normal,normalize(vec3(-.5,.9,-.35)))),2.);
      outgoingLight+=key*(.06+.23*edgeGlow)*(.24+diffuseColor.rgb);
      outgoingLight*=.92+.19*smoothstep(.15,1.52,restPoint.y);
      outgoingLight+=skin*edgeGlow*diffuseColor.rgb*vec3(.12,.046,.031);
      float sight=texture2D`,
      );
  };
  bodies.set(template, { geometry, material: mat });
  attach(geometry, mat);
}
