import type { Prop } from '@nri/contracts/spatial';
type Kind = Prop['kind'];
export type Point = { x: number; y: number };
export const labels = [
  'Лагерь',
  'Рынок',
  'Кузница',
  'Причал',
  'Сад',
  'Конюшня',
  'Палатка',
  'Костёр',
  'Ящик',
  'Фонарь',
  'Бочка',
  'Ковёр',
  'Дуб',
  'Дом',
  'Колодец',
  'Стол',
];
export const singles: Kind[] = [
  'tent',
  'fire',
  'crates',
  'lamp',
  'barrel',
  'rug',
  'oak',
  'house',
  'well',
  'table',
];
const layouts: [Kind, number, number, number?, number?][][] = [
  [
    ['tent', -44, -28, 14, 1.05],
    ['tent', 54, -26, -26, 0.82],
    ['fire', 8, 38],
    ['crates', -57, 31],
    ['lamp', -29, 23],
    ['barrel', 66, 20],
    ['rug', -10, 6],
  ],
  [
    ['stall', -48, -26],
    ['stall', 45, -26],
    ['crates', -52, 15],
    ['barrel', 44, 25],
    ['table', 0, 35],
  ],
  [
    ['house', -45, -37],
    ['hearth', 55, 15],
    ['fire', 45, 43],
    ['crates', -30, 60],
  ],
  [
    ['boat', 10, 0, 45],
    ['lamp', -56, -12],
    ['crates', -48, 20],
    ['barrel', -26, 42],
  ],
  [
    ['fountain', 0, 0],
    ['flowers', -39, 25],
    ['flowers', 36, 24],
    ['bench', -51, -20, 90],
    ['oak', 40, -45],
  ],
  [
    ['house', -38, -54],
    ['horse', 57, 27],
    ['hay', -10, 50],
    ['barrel', -40, 46],
  ],
];
export function pieces(i: number, p: Point): Prop[] {
  const group = crypto.randomUUID();
  const parts = layouts[i] ?? [[singles[i - 6]!, 0, 0] as [Kind, number, number]];
  return parts.map(([kind, x, y, angle = 0, scale = 1]) => ({
    id: crypto.randomUUID(),
    group,
    kind,
    x: p.x + x,
    y: p.y + y,
    angle,
    scale,
    material: 0,
  }));
}
export function center(parts: Prop[]) {
  return {
    x: parts.reduce((s, p) => s + p.x, 0) / parts.length,
    y: parts.reduce((s, p) => s + p.y, 0) / parts.length,
  };
}
export function transform(parts: Prop[], target = center(parts), turn = 0, copy = false) {
  const c = center(parts),
    a = (turn * Math.PI) / 180,
    group = crypto.randomUUID();
  return parts.map((p) => ({
    ...p,
    ...(copy ? { id: crypto.randomUUID(), group } : {}),
    angle: (p.angle + turn) % 360,
    x: target.x + (p.x - c.x) * Math.cos(a) - (p.y - c.y) * Math.sin(a),
    y: target.y + (p.y - c.y) * Math.cos(a) + (p.x - c.x) * Math.sin(a),
  }));
}

export function clearing(origin: Point): Prop[] {
  const parts: Prop[] = [];
  const group = crypto.randomUUID();
  const add = (kind: Kind, x: number, y: number, scale = 1, angle = 0) =>
    parts.push({
      kind,
      x: origin.x + x,
      y: origin.y + y,
      angle,
      scale,
      material: 0,
      id: crypto.randomUUID(),
      group,
    });
  for (let j = -5; j <= 5; j++) add('road', j * 64, 115 - j * 13);
  for (const [x, y] of [
    [-255, -140],
    [55, -215],
    [235, -175],
    [288, 35],
    [-242, 195],
    [70, 262],
  ] as const) {
    add(x > 0 ? 'pine' : 'oak', x, y, 0.85);
    add('rock', x + 35, y + 18, 0.65);
    add('flowers', x - 24, y + 26);
    add('flowers', x - 48, y - 8, 0.72);
  }
  add('house', -135, -198, 0.86);
  add('lamp', -123, -67);
  add('lamp', 181, 38);
  add('well', 184, -78);
  return parts;
}
