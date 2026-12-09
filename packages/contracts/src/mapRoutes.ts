type Point = { x: number; y: number };

export function mapRouteSamples(points: Point[], smooth: boolean) {
  if (!smooth || points.length < 3) return points;
  const samples = [points[0]!];
  let start = points[0]!;
  for (let i = 1; i < points.length - 1; i++) {
    const b = points[i]!, next = points[i + 1]!;
    const end = { x: (b.x + next.x) / 2, y: (b.y + next.y) / 2 };
    for (let step = 1; step <= 5; step++) {
      const t = step / 5, u = 1 - t;
      samples.push({ x: u * u * start.x + 2 * t * u * b.x + t * t * end.x, y: u * u * start.y + 2 * t * u * b.y + t * t * end.y });
    }
    start = end;
  }
  samples.push(points.at(-1)!);
  return samples;
}

export function mapRouteWidths(samples: Point[], startWidth: number, endWidth: number) {
  const lengths = [0];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]!, b = samples[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = lengths.at(-1) || 1;
  return lengths.map(length => startWidth + (endWidth - startWidth) * length / total);
}

export function mapRouteRibbon(samples: Point[], widths: number[], addition: number) {
  const edges = samples.map((p, index) => {
    const previous = samples[Math.max(0, index - 1)]!, next = samples[Math.min(samples.length - 1, index + 1)]!;
    const dx = next.x - previous.x, dy = next.y - previous.y;
    const r = (widths[index]! / 2 + addition) / (Math.hypot(dx, dy) || 1);
    return [{ x: p.x - dy * r, y: p.y + dx * r }, { x: p.x + dy * r, y: p.y - dx * r }] as const;
  });
  return [...edges.map(pair => pair[0]), ...edges.reverse().map(pair => pair[1])];
}
