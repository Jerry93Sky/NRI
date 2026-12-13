import * as T from 'three';
import { same, type Point } from './world';
import type { Effect } from './encounter';
const ease = T.MathUtils.smoothstep;
export function pose(g: T.Group, at: Point, e: Effect | undefined, t: number, wolf: boolean) {
  const source = e && e.kind !== 'run' && e.kind !== 'impact' && same(e.from, at);
  const target = e && same(e.to, at);
  const struck = e?.hits
    ? e.hits.some((p) => same(p, at))
    : target && !e?.miss && ['flare', 'ice', 'bite', 'shot', 'strike'].includes(e!.kind);
  const u = g.userData;

  const attack = source ? ease(t, 0.18, 0.46) * (1 - ease(t, 0.5, 0.98)) : 0;
  u.windup = source ? ease(t, 0, 0.2) * (1 - ease(t, 0.2, 0.4)) : 0;
  u.recoil = struck ? ease(t, 0.43, 0.58) * (1 - ease(t, 0.58, 0.98)) : 0;
  u.evade = e?.miss && target ? ease(t, 0.23, 0.48) * (1 - ease(t, 0.49, 0.86)) : 0;
  u.swing = e?.kind === 'strike' || e?.kind === 'bite' ? attack : 0;
  u.ranged = e?.kind === 'shot' ? attack : 0;
  u.block = e?.kind === 'guard' ? attack : 0;
  u.cast =
    source && !u.swing && !u.ranged && !u.block && !['strike', 'shot', 'bite', 'guard'].includes(e.kind)
      ? ease(t, 0, 0.38) * (1 - ease(t, 0.53, 1))
      : 0;
  u.healing = e?.kind === 'heal' ? u.cast : 0;
  u.face = source && !same(e.from, e.to) ? Math.atan2(e.to.x - e.from.x, e.to.z - e.from.z) : undefined;
  if (wolf && !u.rigged) {
    if (u.face !== undefined) g.rotation.y = u.face;
    g.rotation.x = 0.24 * u.swing - 0.28 * u.recoil;
    g.rotation.z = 0.14 * u.recoil;
  }
}
export function posture(g: T.Group, down: boolean, dt: number, instant: boolean, delay = false) {
  const d = g.userData;
  const end = Number(down);
  if (instant || d.collapse === undefined) d.collapse = end;
  else if (!delay) d.collapse = T.MathUtils.clamp(d.collapse + ((down ? 1 : -1) * dt) / 0.55, 0, 1);
  d.down = ease(d.collapse, 0, 1);
  return d.collapse !== end;
}
export function resetPose(g: T.Group) {
  pose(g, { x: 0, z: 0 }, undefined, 0, false);
  Object.assign(g.userData, { collapse: undefined, down: 0, style: 0, combat: false });
}
let hide = 0;
export function announce(log: string[], previous: string[]) {
  let start = Math.min(log.length, previous.length);
  while (start && !previous.slice(-start).every((v, i) => log[i] === v)) start--;
  const fresh = log.slice(start);
  const rolls = fresh.filter(
    (s) =>
      s.includes('d20') ||
      s.includes(' · ЛОВ ') ||
      s.includes(' · ТЕЛ ') ||
      s.includes(' · Щит ') ||
      s.includes(' · −'),
  );
  if (!rolls.length) return;
  const out =
    document.getElementById('rollResult') ?? document.body.appendChild(document.createElement('output'));
  out.id = 'rollResult';
  out.textContent = rolls.slice(0, 2).join('\n');
  out.hidden = false;
  window.clearTimeout(hide);
  hide = window.setTimeout(() => (out.hidden = true), 3400);
}
// HTML labels reuse a small pool and never intercept a map hit.
export function health(camera: T.Camera) {
  const host = document.createElement('div');
  host.className = 'health';
  document.body.append(host);
  const labels = Array.from({ length: 10 }, () => host.appendChild(document.createElement('div')));
  const v = new T.Vector3();
  let count = 0;
  const rows: { x: number; y: number }[] = [];
  return {
    begin() {
      count = 0;
      rows.length = 0;
    },
    add(g: T.Group, hp: number, max: number, enemy: boolean, wolf = false) {
      if (!g.visible) return;
      v.copy(g.position);
      v.y += g.userData.down > 0.7 ? 0.22 : wolf ? 0.38 : 0.62;
      v.project(camera);
      if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || Math.abs(v.z) > 1) return;
      const x = Math.round(((1 + v.x) * innerWidth) / 2);
      let y = Math.round(((1 - v.y) * innerHeight) / 2);
      while (rows.some((r) => Math.abs(x - r.x) < 74 && Math.abs(y - r.y) < 26)) y -= 26;
      rows.push({ x, y });
      const el = labels[count++],
        s = hp + ' / ' + max + ' ♥';
      el.hidden = false;
      if (el.textContent !== s || el.dataset.side !== String(enemy)) {
        el.textContent = s;
        el.dataset.side = String(enemy);
        el.style.setProperty('--hp', (100 * hp) / max + '%');
      }
      el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    },
    end() {
      for (let i = count; i < labels.length; i++) labels[i].hidden = true;
    },
  };
}
