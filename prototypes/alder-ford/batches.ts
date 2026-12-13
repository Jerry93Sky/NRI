import * as T from 'three';

// Merge only static fragments in play. Keep original geometry for precise picking.
// The editor owns and moves each source separately, including during terrain strokes.
export function batchStatic(objects: T.Group, output: T.Group) {
  const buckets = new Map<string, T.Mesh[]>();
  objects.updateWorldMatrix(true, true);
  for (const object of objects.children) {
    const kind = object.userData.p.kind;
    if (['house', 'chapel', 'mill', 'stall'].includes(kind)) continue;
    const crown = object.userData.crown;
    const visit = (part: T.Object3D) => {
      if (part === crown || !part.visible) return;
      if (part instanceof T.Mesh && !Array.isArray(part.material)) {
        const pos = object.position;
        const sector = Math.floor(pos.x / 8) + ',' + Math.floor(pos.z / 8);
        const key = [part.geometry.id, part.material.id, part.castShadow, part.receiveShadow, sector].join(
          '/',
        );
        const group = buckets.get(key) ?? [];
        group.push(part);
        buckets.set(key, group);
      }
      part.children.forEach(visit);
    };
    visit(object);
  }
  const local = new T.Matrix4(),
    color = new T.Color();
  for (const chunks of buckets.values()) {
    if (chunks.length < 2) continue;
    const first = chunks[0];
    const count = chunks.reduce((n, m) => n + (m instanceof T.InstancedMesh ? m.count : 1), 0);
    const merged = new T.InstancedMesh(first.geometry, first.material, count);
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    let i = 0;
    for (const m of chunks) {
      m.visible = false;
      if (m instanceof T.InstancedMesh) {
        for (let j = 0; j < m.count; j++) {
          m.getMatrixAt(j, local);
          merged.setMatrixAt(i, local.premultiply(m.matrixWorld));
          color.setScalar(1);
          if (m.instanceColor) m.getColorAt(j, color);
          merged.setColorAt(i++, color);
        }
      } else {
        merged.setMatrixAt(i, m.matrixWorld);
        merged.setColorAt(i++, color.setScalar(1));
      }
    }
    output.add(merged);
  }
}
