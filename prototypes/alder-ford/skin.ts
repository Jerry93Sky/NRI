import * as T from 'three';
import { Kit } from './art';
import { attachSight } from './sight';

// Cross-sections from bottom to top: height, half-width, depth, forward offset.
type Ring = [number, number, number, number?];
export function form(rings: Ring[], folds = 0, n = 24) {
  const v: number[] = [],
    ix: number[] = [];
  rings.forEach(([y, w, d, z = 0], r) => {
    for (let j = 0; j < n; j++) {
      const u = (2 * Math.PI * j) / n,
        pleat = 1 + folds * Math.sin(7 * u + r * 0.18);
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
export function mantle(color: string, trim: string) {
  const k = new Kit(),
    v: number[] = [],
    ix: number[] = [];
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
      const motif = Math.abs(j - cols / 2) + Math.abs(r - 14) === 6 || (r === rows - 4 && j % 4 === 0);
      if (border || motif)
        k.add(x, y, z - 0.007, 0.018, 0.026, 0.014, trim, undefined, 0, 0, motif ? 0.785 : 0);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  g.userData.cloth = true;
  k.add(0, 0, 0, 1, 1, 1, color, g);
  return k;
}

// Bake decoration into the same indexed skin as the anatomy. Bind space is relative to the figure.
export function bindFigure(root: T.Group, parts: Map<T.Bone, Kit>) {
  root.updateMatrixWorld(true);
  const bones: T.Bone[] = [];
  root.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o);
  });
  const pos: number[] = [],
    normal: number[] = [],
    colors: number[] = [],
    ix: number[] = [],
    skinMask: number[] = [],
    weights: number[] = [],
    indices: number[] = [];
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
          m.multiplyMatrices(bone.matrixWorld, local);
          nm.getNormalMatrix(m);
          for (let j = 0; j < g.attributes.position.count; j++) {
            x.fromBufferAttribute(g.attributes.position, j);
            const blend = g.userData.cloth ? 0.74 * T.MathUtils.smoothstep(x.y, -0.35, 0) : 0;
            x.applyMatrix4(m);
            pos.push(x.x, x.y, x.z);
            x.fromBufferAttribute(g.attributes.normal, j).applyNormalMatrix(nm);
            normal.push(x.x, x.y, x.z);
            const shade = 0.86 + 0.19 * x.y;
            skinMask.push(g.userData.skin ? 1 : 0);
            const pigment = g.attributes.color;
            if (pigment)
              colors.push(pigment.getX(j) * shade, pigment.getY(j) * shade, pigment.getZ(j) * shade);
            else colors.push(color.r * shade, color.g * shade, color.b * shade);
            indices.push(id, parent, 0, 0);
            weights.push(1 - blend, blend, 0, 0);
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
  geometry.setAttribute('complexion', new T.Float32BufferAttribute(skinMask, 1));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  geometry.setIndex(ix);
  const mat = new T.MeshStandardMaterial({ roughness: 0.71, vertexColors: true, side: T.DoubleSide });
  attachSight(mat);
  const sight = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    sight.call(mat, shader, renderer);
    // Bind-space grain follows the bones. Fade subpixel weave to avoid shimmer.
    shader.vertexShader =
      'attribute float complexion; varying float skinLight; varying vec3 restPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n restPoint=position;skinLight=complexion;',
      );
    shader.fragmentShader =
      'varying float skinLight; varying vec3 restPoint;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
   #include <color_fragment>
   vec3 cloth=restPoint*vec3(57.,78.,61.);
   vec3 detail=sin(cloth+sin(cloth.zxy*0.68));
   float weave=sin(cloth.x*3.+cloth.z*2.)*cos(cloth.y*3.);
   float seam=sin(17.*restPoint.y+2.*sin(restPoint.x*22.));
   diffuseColor.rgb*=.91+.09*seam;
   float fade=1.-smoothstep(.3,1.4,length(fwidth(cloth)));
   diffuseColor.rgb*=1.+dot(detail,vec3( .079,.056,.067))*fade+.13*weave*fade*fade;
   `,
      );
  };
  const shade = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    shade.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      'float sight=texture2D',
      `
      float edgeGlow=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
      outgoingLight=mix(outgoingLight,diffuseColor.rgb*(.85+.24*length(irradiance)),.41*skinLight);
      outgoingLight+=edgeGlow*.32*reflectedLight.indirectDiffuse;
      float sight=texture2D`,
    );
  };
  const mesh = new T.SkinnedMesh(geometry, mat);
  mesh.receiveShadow = mesh.castShadow = true;
  mesh.bind(new T.Skeleton(bones));
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 0.84, 0), 1.2);
  root.add(mesh);
}
