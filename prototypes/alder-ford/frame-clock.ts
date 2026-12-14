// A deadline is independent of the last vsync. Keep fractional phase, but
// never queue catch-up frames after a blocked main thread or a hidden tab.
export function frameClock() {
  let due = 0,
    last = -Infinity,
    period = 0;
  return {
    reset() {
      due = 0;
      last = -Infinity;
    },
    tick(now: number, fps: number) {
      const interval = 1000 / fps;
      if (interval !== period || now < last || now - last > 3 * interval) due = now;
      period = interval;
      if (now + 0.1 < due) return false;
      last = now;
      due += (Math.floor((now + 0.1 - due) / interval) + 1) * interval;
      return true;
    },
  };
}
