import * as T from 'three';
import { same, type Point } from './world';
import type { Effect } from './encounter';
export function pose(g: T.Group, at: Point, e: Effect | undefined, t: number, wolf: boolean) {
  const source = e && e.kind !== 'run' && same(e.from, at),
    target = e && same(e.to, at) && ['flare', 'ice', 'bite', 'shot', 'strike'].includes(e.kind);
  const swing = source ? Math.sin(Math.PI * Math.min(1, t / 0.8)) : 0;
  const recoil = target && !source ? Math.sin(Math.PI * Math.max(0, (t - 0.44) / 0.56)) : 0;
  const u = g.userData;
  u.recoil = recoil;
  u.swing = e?.kind === 'strike' ? swing : 0;
  u.ranged = e?.kind === 'shot' ? swing : 0;
  u.cast = e?.kind === 'guard' ? 0 : swing - u.swing - u.ranged;
  u.block = e?.kind === 'guard' ? swing : 0;
  u.face = source && !same(e.from, e.to) ? Math.atan2(e.to.x - e.from.x, e.to.z - e.from.z) : undefined;
  if (wolf) {
    if (u.face !== undefined) g.rotation.y = u.face;
    g.rotation.x = 0.24 * swing - 0.28 * recoil;
    g.rotation.z = 0.14 * recoil;
  }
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
      v.y += wolf ? 0.38 : 0.62;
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
