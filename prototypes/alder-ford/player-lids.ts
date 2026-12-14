import * as T from 'three';
import { anatomy } from './anatomy';
// A small spherical patch follows the eyeball. Only the free edge moves.
export function eyelids(male: boolean) {
  const { orbit } = anatomy(male);
  const g = new T.BufferGeometry(),
    indices: number[] = [],
    colors: number[] = [];
  const n = 28,
    rows = 9,
    stride = n + 1;
  const position = new T.BufferAttribute(new Float32Array(2 * stride * rows * 3), 3).setUsage(
    T.DynamicDrawUsage,
  );
  const mat = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.7, vertexColors: true });
  for (let side = 0; side < 2; side++)
    for (let row = 0; row < rows; row++)
      for (let k = 0; k <= n; k++) {
        const i = (side * rows + row) * stride + k;
        if (row && k) indices.push(i - stride - 1, i - stride, i, i - stride - 1, i, i - 1);
        const v = row === 0 ? 0.025 : row === 1 ? 0.06 : 0.41 + (0.58 * row) / rows;
        colors.push(v, v * 0.74, v * 0.61);
      }
  g.setIndex(indices);
  g.setAttribute('position', position);
  const mesh = new T.Mesh(g, mat);
  function blink(amount: number) {
    let i = 0;
    for (const side of [-1, 1])
      for (let row = 0; row < rows; row++)
        for (let k = 0; k <= n; k++) {
          const x = (2 * k) / n - 1,
            r = Math.sqrt(Math.max(0, 1 - x * x));
          const opening = 0.27 - 0.035 * Number(male) + 0.055 * x - 0.69 * amount;
          const a = opening + (1.33 - opening) * (row === 0 ? 0 : row === 1 ? 0.038 : (row - 1) / 7);
          position.setXYZ(
            i++,
            side * (orbit + 0.0243 * x),
            0.044 + 0.0247 * r * Math.sin(a),
            0.098 + 0.0218 * r * Math.cos(a),
          );
        }
    position.needsUpdate = true;
    g.computeVertexNormals();
  }
  blink(0);
  return { mesh, blink };
}
