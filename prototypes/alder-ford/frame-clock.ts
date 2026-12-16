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

// Ignore isolated pauses and hidden tabs. Only lower supersampling after
// several consecutive slow frames. Demand sustained headroom to restore it.
export function framePressure(){
  let level=0, slow=0, stable=0;
  function reset(){level=slow=stable=0}
  return {
    reset,
    sample(ms:number){
      if(ms<=0||ms>1000){slow=stable=0;return level}
      slow=ms>58?slow+1:Math.max(0,slow-2);
      stable=ms<44?stable+ms:ms>58?0:stable;
      if(slow>=5 && level<2){
        level=ms>110?2:level+1;
        slow=stable=0;
      }else if(level>0&&stable>=4000){
        level--;slow=stable=0;
      }
      return level;
    }
  };
}
