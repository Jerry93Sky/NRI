import { MathUtils } from 'three';

// Semi-implicit second order response, limited to 120 Hz substeps. Long
// pauses must not launch the torso when returning to the tab.
function response(frequency: number, damping: number) {
  let position = 0,
    velocity = 0;
  return (target: number, seconds: number) => {
    const elapsed = MathUtils.clamp(seconds, 0, 0.1);
    const count = Math.max(1, Math.ceil(elapsed * 120));
    const dt = elapsed / count;
    for (let i = 0; i < count; i++) {
      velocity += dt * ((target - position) * frequency ** 2 - 2 * damping * frequency * velocity);
      position += dt * velocity;
    }
    return position;
  };
}

export function weightTransfer() {
  const support = response(24, 0.81),
    ribs = response(17, 0.68),
    shoulders = response(19, 0.71),
    pitch = response(16, 0.73),
    swing = response(21, 0.76);
  let speed = 0;
  return (dt: number, phase: number, walk: number, strength: number, breath: number) => {
    // The leg in contact carries the weight. Counterbalance at the ribcage
    // and let the shoulders follow after the change of support.
    const drive = Math.sin(phase + 0.42) * walk;
    const shift = support(0.041 * drive, dt);
    const turn = shoulders(0.107 * Math.cos(phase) * walk, dt);
    const lean = ribs(-1.22 * shift + 0.008 * breath, dt);
    const acceleration = MathUtils.clamp((walk - speed) / Math.max(dt, 0.008), -4, 4);
    speed = walk;
    const tilt = pitch(0.017 * acceleration + 0.018 * walk * Math.cos(2 * phase), dt);
    const arm = swing(walk * Math.cos(phase), dt);
    return {
      shift: strength * shift,
      turn: strength * turn,
      lean: strength * lean,
      tilt: strength * tilt,
      arm: strength * arm,
    };
  };
}
