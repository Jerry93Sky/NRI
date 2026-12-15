import * as T from 'three';

// Editor diagnostic, built directly from the live skin. Joint locations
// include the fitted head and the current pose, never a second skeleton.
export function jointView() {
  const group = new T.Group();
  const links = new T.BufferGeometry(),
    dots = new T.BufferGeometry();
  const line = new T.LineSegments(
    links,
    new T.LineBasicMaterial({
      color: 0xffdd97,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.93,
    }),
  );
  const joints = new T.Points(
    dots,
    new T.PointsMaterial({
      color: 0x9de8db,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      size: 3.5,
      sizeAttenuation: false,
    }),
  );
  group.add(line, joints);
  group.visible = false;
  line.renderOrder = 90;
  joints.renderOrder = 91;
  line.frustumCulled = joints.frustumCulled = false;
  let last: T.Skeleton | undefined;
  const start = new T.Vector3(),
    end = new T.Vector3();
  function update(skeleton: T.Skeleton) {
    if (!group.visible) return;
    if (skeleton !== last) {
      last = skeleton;
      links.dispose();
      dots.dispose();
      const length = skeleton.bones.length;
      links.setAttribute(
        'position',
        new T.BufferAttribute(
          new Float32Array(
            (length * 2 + skeleton.bones.reduce((n, b) => n + (b.userData.arc?.length ?? 0), 0)) * 6,
          ),
          3,
        ),
      );
      dots.setAttribute('position', new T.BufferAttribute(new Float32Array(length * 3), 3));
    }
    let n = 0;
    function segment() {
      links.attributes.position.setXYZ(n++, start.x, start.y, start.z);
      links.attributes.position.setXYZ(n++, end.x, end.y, end.z);
    }
    for (const [i, b] of skeleton.bones.entries()) {
      start.setFromMatrixPosition(b.matrixWorld);
      dots.attributes.position.setXYZ(i, start.x, start.y, start.z);
      if (b.parent instanceof T.Bone) {
        end.setFromMatrixPosition(b.parent.matrixWorld);
        segment();
      }
      const { tip, arc } = b.userData;
      if (tip) {
        end.fromArray(tip).applyMatrix4(b.matrixWorld);
        segment();
      }
      if (arc)
        for (const p of arc) {
          end.fromArray(p).applyMatrix4(b.matrixWorld);
          segment();
          start.copy(end);
        }
    }
    links.setDrawRange(0, n);
    links.attributes.position.needsUpdate = dots.attributes.position.needsUpdate = true;
  }
  return { group, update };
}
