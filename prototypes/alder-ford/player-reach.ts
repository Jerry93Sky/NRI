import * as T from 'three';

// Analytic two-link IK, solved in the moving shoulder frame. The target is a
// wrist offset in rig units. The pole keeps the elbows out of the rib cage.
export function reachSolver(
  arm: T.Bone,
  twist: T.Bone,
  fore: T.Bone,
  radius: T.Bone,
  wrist: T.Bone,
  side: number,
) {
  const upper = twist.position.clone().add(fore.position).length();
  const lower = radius.position.clone().add(wrist.position).length();
  const ray = new T.Vector3(),
    elbow = new T.Vector3(),
    pole = new T.Vector3();
  const y = new T.Vector3(),
    z = new T.Vector3(),
    x = new T.Vector3();
  const basis = new T.Matrix4(),
    rotation = new T.Quaternion();
  const min = Math.sqrt(upper ** 2 + lower ** 2 + 2 * upper * lower * Math.cos(2.53));
  return (target: T.Vector3, amount: number) => {
    if (amount <= 0) return;
    const distance = T.MathUtils.clamp(target.length(), min, upper + lower - 0.0005);
    ray.copy(target).normalize();
    if (ray.lengthSq() < 0.5) return;
    pole.set(side * 0.68, -0.97, -0.24).projectOnPlane(ray);
    if (pole.lengthSq() < 1e-6) pole.set(0, 0, -1).projectOnPlane(ray);
    pole.normalize();
    const along = (upper ** 2 - lower ** 2 + distance ** 2) / (2 * distance);
    const out = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
    elbow.copy(ray).multiplyScalar(along).addScaledVector(pole, out);
    y.copy(elbow).normalize().negate();
    z.copy(ray).projectOnPlane(y).normalize();
    x.crossVectors(y, z);
    rotation.setFromRotationMatrix(basis.makeBasis(x, y, z));
    const bend = Math.acos(
      T.MathUtils.clamp((distance ** 2 - upper ** 2 - lower ** 2) / (2 * upper * lower), -1, 1),
    );
    arm.quaternion.slerp(rotation, amount);
    fore.rotation.x = T.MathUtils.lerp(fore.rotation.x, -bend, amount);
    twist.rotation.y *= 1 - amount;
  };
}

// Drivers are read after the pose and any editor overrides. Each instance has
// separate uniforms. Rigid equipment and skin use their existing transforms.
export function readFlexion(
  limbs: { fore: T.Bone; shin: T.Bone; thigh: T.Bone }[],
  flex: T.Vector4,
  hips: T.Vector2,
) {
  for (let i = 0; i < 2; i++) {
    const { fore, shin, thigh } = limbs[i];
    flex.setComponent(i, T.MathUtils.smoothstep(-fore.rotation.x, 0.16, 2.1));
    flex.setComponent(i + 2, T.MathUtils.smoothstep(shin.rotation.x, 0.12, 1.85));
    hips.setComponent(i, T.MathUtils.smoothstep(-thigh.rotation.x, 0.12, 1.58));
  }
}
export const muscleDeformation = `
  // Mesh convention: positive X is the character's left.
  float leftSide=step(0.,position.x);
  float elbow=mix(flexion.x,flexion.y,leftSide);
  float knee=mix(flexion.z,flexion.w,leftSide);
  float hip=mix(hipBend.x,hipBend.y,leftSide);
  float y=position.y;
  float x=abs(position.x);
  float panel=floor(surfaceUV.x);
  if(panel==20.){
    float arm=smoothstep(.15,.202,x);
    float biceps=exp(-pow(abs(y-1.11)/.064,2.))*smoothstep(-.032,.04,position.z);
    float triceps=exp(-pow(abs(y-1.121)/.079,2.))*(1.-smoothstep(-.04,.02,position.z));
    float hinge=exp(-pow(abs(y-1.02)/.039,2.));
    float forearm=exp(-pow(abs(y-.966)/.048,2.));
    transformed.z+=arm*(.012*biceps*elbow-.005*hinge*elbow-.004*triceps*(1.-elbow));
    transformed.x+=arm*normal.x*elbow*(.005*biceps+.007*hinge+.005*forearm);
  }
  if(panel==21.){
    float quad=exp(-pow(abs(y-.59)/.092,2.))*smoothstep(-.023,.053,position.z);
    float patella=exp(-pow(abs(y-.478)/.044,2.));
    float glute=exp(-pow(abs(y-.816)/.056,2.))*(1.-smoothstep(-.113,-.035,position.z));
    float calf=exp(-pow(abs(y-.355)/.066,2.))*(1.-smoothstep(-.041,.025,position.z));
    float seam=smoothstep(.013,.079,x);
    transformed.z+=seam*(knee*(.009*quad+.007*patella-.006*calf)-.012*hip*glute);
    transformed.x+=seam*normal.x*(knee*(.007*patella+.004*quad)+.006*hip*glute);
  }
`;
