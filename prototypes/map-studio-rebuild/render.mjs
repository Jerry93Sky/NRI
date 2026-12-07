import { inside, nearestWall, onWall, wallPieces, wallsFor, world } from './building.mjs';
import { findMaterial } from './materials.mjs';

const elevations = [0, 1.65, 3.3, 4.95];
const surface = {
  timber: { floor: '#6f4a32', room: '#9a6b45', seam: '#563a2c', light: '#b98352' },
  stone: { floor: '#575a56', room: '#757a70', seam: '#393d3b', light: '#9ca090' },
  tiles: { floor: '#8a5843', room: '#a06b53', seam: '#573f37', light: '#bc8360' },
};
const roofColor = {
  terracotta: ['#9f5948', '#613f38', '#db8c6b'], slate: ['#54656a', '#35444b', '#93a4a2'], straw: ['#9b7952', '#695637', '#c4a676'],
};

const square = (x, y, width, depth = width) => [{ x, y }, { x: x + width, y }, { x: x + width, y: y + depth }, { x, y: y + depth }];
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const numberAt = (x, y) => ((Math.imul(x + 127, 2654435761) ^ Math.imul(y + 17, 1597334677)) >>> 0) % 17;

export function camera(width, height, view) {
  const isometric = view === 'dimetric';
  const scale = isometric ? Math.min((width - 100) / 40, (height - 24) / 26) : Math.min((width - 110) / 24, (height - 110) / 16);
  const unit = Math.max(6, scale);
  const centerX = width / 2, centerY = height / 2 + (isometric ? 36 : 5);
  function project(point, z = 0) {
    const x = point.x - world.width / 2, y = point.y - world.depth / 2;
    return isometric ? { x: centerX + (x - y) * unit, y: centerY + ((x + y) * 0.48 - z) * unit }
      : { x: centerX + x * unit, y: centerY + y * unit };
  }
  function worldPoint(point, z = 0) {
    const x = (point.x - centerX) / unit, y = (point.y - centerY) / unit;
    return isometric ? { x: ((y + z) / 0.48 + x) / 2 + world.width / 2, y: ((y + z) / 0.48 - x) / 2 + world.depth / 2 }
      : { x: x + world.width / 2, y: y + world.depth / 2 };
  }
  return { project, worldPoint, unit, isometric };
}

export const floorElevation = index => elevations[index] ?? 0;

function path(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.closePath();
}

function polygon(ctx, points, fill, stroke, weight = 1) {
  if (points.length < 3) return;
  path(ctx, points);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = weight; ctx.strokeStyle = stroke; ctx.stroke(); }
}

function paintMaterial(ctx, points, reference, imageFor, project, tint) {
  const material = findMaterial(reference);
  const image = material && imageFor?.(material);
  if (!image || points.length < 3) return false;
  const pattern = ctx.createPattern(image, 'repeat');
  if (!pattern) return false;
  const origin = project({ x: 0, y: 0 });
  const u = project({ x: material.worldCells[0], y: 0 });
  const v = project({ x: 0, y: material.worldCells[1] });
  pattern.setTransform(new DOMMatrix([
    (u.x - origin.x) / image.naturalWidth, (u.y - origin.y) / image.naturalWidth,
    (v.x - origin.x) / image.naturalHeight, (v.y - origin.y) / image.naturalHeight,
    origin.x, origin.y,
  ]));
  polygon(ctx, points, pattern);
  if (tint) polygon(ctx, points, tint);
  return true;
}

function segment(ctx, a, b, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function bounds(points) {
  return { minX: Math.min(...points.map(point => point.x)), maxX: Math.max(...points.map(point => point.x)),
    minY: Math.min(...points.map(point => point.y)), maxY: Math.max(...points.map(point => point.y)) };
}

function label(ctx, point, text, tone = '#e6d3ac') {
  ctx.font = '600 12px Georgia, serif';
  ctx.textAlign = 'center';
  const width = Math.min(140, ctx.measureText(text).width + 18);
  ctx.fillStyle = '#171d19e8';
  ctx.beginPath();
  ctx.roundRect(point.x - width / 2, point.y - 12, width, 22, 4);
  ctx.fill();
  ctx.fillStyle = tone;
  ctx.fillText(text, point.x, point.y + 3, width - 12);
}

function terrain(ctx, cam, width, height, reference, imageFor) {
  const halo = ctx.createRadialGradient(width * 0.5, height * 0.49, 25, width * 0.5, height * 0.5, width * 0.65);
  halo.addColorStop(0, '#2b3529');
  halo.addColorStop(1, '#161b17');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);
  const corners = square(0, 0, world.width, world.depth).map(point => cam.project(point));
  ctx.save();
  ctx.shadowColor = '#111810'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 12;
  polygon(ctx, corners, '#303a2c');
  ctx.restore();
  const textured = paintMaterial(ctx, corners, reference, imageFor, point => cam.project(point), '#18211b32');
  for (let x = 0; !textured && x < world.width; x++) {
    for (let y = 0; y < world.depth; y++) {
      const shade = numberAt(x, y);
      polygon(ctx, square(x, y, 1).map(point => cam.project(point)), shade % 2 ? '#f0dbc00b' : '#121a180c');
      const dot = cam.project({ x: x + (shade + 2) / 21, y: y + (shade % 6 + 2) / 10 });
      ctx.fillStyle = shade % 3 ? '#aa99702b' : '#11181055';
      ctx.fillRect(dot.x, dot.y, 1.5, 1.5);
    }
  }
  for (let x = 0; x <= world.width; x++) segment(ctx, cam.project({ x, y: 0 }), cam.project({ x, y: world.depth }), x % 4 === 0 ? '#ada88330' : '#a9aa821a');
  for (let y = 0; y <= world.depth; y++) segment(ctx, cam.project({ x: 0, y }), cam.project({ x: world.width, y }), y % 4 === 0 ? '#ada88330' : '#a9aa821a');
  polygon(ctx, corners, null, '#8b8b6474');
}

function renderSurface(ctx, cam, points, z, kind, isRoom, imageFor) {
  const projection = point => cam.project(point, z);
  const coordinates = points.map(projection);
  if (paintMaterial(ctx, coordinates, kind, imageFor, projection, isRoom ? '#f5d6b019' : '#1f1b1229')) return;
  const palette = surface[kind] ?? surface.stone;
  const sizes = bounds(points);
  polygon(ctx, coordinates, isRoom ? palette.room : palette.floor);
  ctx.save();
  path(ctx, coordinates); ctx.clip();
  const step = kind === 'timber' ? 0.38 : 0.74;
  for (let y = sizes.minY; y <= sizes.maxY; y += step) {
    segment(ctx, cam.project({ x: sizes.minX, y }, z), cam.project({ x: sizes.maxX, y }, z), `${palette.seam}aa`);
    for (let x = sizes.minX + (Math.round(y / step) % 2 ? 0.4 : 1.2); x < sizes.maxX; x += kind === 'timber' ? 2.1 : 0.95) {
      segment(ctx, cam.project({ x, y }, z), cam.project({ x, y: y + step }, z), `${palette.seam}98`);
      const streak = cam.project({ x: x + 0.16, y: y + step * 0.34 }, z);
      ctx.fillStyle = `${palette.light}77`; ctx.fillRect(streak.x, streak.y, 2.2, 1);
    }
  }
  ctx.restore();
}

function drawFloor(ctx, cam, building, selected, index, state) {
  const z = floorElevation(index), contour = building.contour;
  if (cam.isometric) {
    const upper = contour.map(point => cam.project(point, z));
    for (const [i, a] of contour.entries()) {
      const j = (i + 1) % contour.length;
      polygon(ctx, [upper[i], upper[j], cam.project(contour[j], z - 0.38), cam.project(a, z - 0.38)], index === 0 ? '#625747' : '#815b42', '#332921');
    }
    if (index > 0) polygon(ctx, contour.map(point => cam.project(point, z - 1.64)), '#251e1758', '#775b4566');
  }
  renderSurface(ctx, cam, contour, z, selected.material, false, state.imageFor);
  for (const room of selected.rooms) {
    const shape = square(room.x, room.y, room.width, room.depth);
    renderSurface(ctx, cam, shape, z, room.material ?? selected.material, true, state.imageFor);
    if (state.selection?.id === room.id) polygon(ctx, shape.map(point => cam.project(point, z)), '#ddb37720', '#f1c979', 2);
  }
  const ordered = wallsFor(building, selected).flatMap(wall => wallPieces(wall, selected)).sort((a, b) => {
    return cam.project(midpoint(a.a, a.b), z).y - cam.project(midpoint(b.a, b.b), z).y;
  });
  for (const piece of ordered) {
    const a = cam.project(piece.a, z), b = cam.project(piece.b, z);
    if (piece.opening) {
      const focused = state.selection?.id === piece.opening.id;
      const door = piece.opening.kind === 'door';
      const color = door ? '#e5b173' : '#9edad4';
      const raised = cam.isometric && !door ? z + 0.22 : z;
      segment(ctx, cam.project(piece.a, raised), cam.project(piece.b, raised), color, focused ? 7 : 3.4);
      for (const end of [a, b]) segment(ctx, { x: end.x - 2, y: end.y - 2 }, { x: end.x + 2, y: end.y + 2 }, color, 3);
      if (door && !cam.isometric) {
        const rotation = (b.x - a.x) * (b.x - a.x) > (b.y - a.y) * (b.y - a.y);
        segment(ctx, a, rotation ? { x: a.x, y: a.y + 14 } : { x: a.x + 14, y: a.y }, '#ad7441', 2);
      }
      continue;
    }
    if (cam.isometric) {
      const upperA = cam.project(piece.a, z + 0.55), upperB = cam.project(piece.b, z + 0.55);
      polygon(ctx, [a, b, upperB, upperA], '#b18e67', '#5b4332', 1);
      segment(ctx, upperA, upperB, '#e3bd89', 2.4);
    } else {
      segment(ctx, a, b, '#342821', 7);
      segment(ctx, a, b, '#c2a17a', 3.4);
    }
  }
  for (const stair of building.stairs.filter(item => item.from === selected.id || item.to === selected.id)) {
    const mark = square(stair.x - 0.42, stair.y - 0.5, 0.84, 1);
    const stroke = state.selection?.id === stair.id ? '#f8d08b' : '#ca9b64';
    polygon(ctx, mark.map(point => cam.project(point, z + 0.03)), '#342a20', stroke, 2);
    for (let row = 1; row < 5; row++) {
      segment(ctx, cam.project({ x: stair.x - 0.4, y: stair.y - 0.5 + row * 0.2 }, z + 0.05),
        cam.project({ x: stair.x + 0.4, y: stair.y - 0.5 + row * 0.2 }, z + 0.05), stroke);
    }
    const target = building.floors.findIndex(floor => floor.id === (stair.from === selected.id ? stair.to : stair.from));
    label(ctx, cam.project({ x: stair.x, y: stair.y + 0.8 }, z), target > index ? '↑ наверх' : '↓ вниз', stroke);
  }
  if (state.view === 'top' || !state.showRoof) {
    for (const room of selected.rooms) label(ctx, cam.project({ x: room.x + room.width / 2, y: room.y + room.depth / 2 }, z), room.name);
  }
}

function visibleFacades(contour, floor, building, cam) {
  const winding = contour.reduce((area, point, index) => {
    const next = contour[(index + 1) % contour.length];
    return area + point.x * next.y - next.x * point.y;
  }, 0);
  return wallsFor(building, floor).filter(wall => wall.owner === 'shell' && Math.sign(winding) * (wall.b.y - wall.a.y - wall.b.x + wall.a.x) > 0)
    .sort((a, b) => cam.project(midpoint(a.a, a.b)).y - cam.project(midpoint(b.a, b.b)).y);
}

function wallFace(ctx, cam, a, b, low, high, color, line) {
  polygon(ctx, [cam.project(a, low), cam.project(b, low), cam.project(b, high), cam.project(a, high)], color, line);
}

function drawExterior(ctx, cam, building) {
  for (const [index, floor] of building.floors.entries()) {
    const bottom = floorElevation(index), top = bottom + 1.65;
    for (const wall of visibleFacades(building.contour, floor, building, cam)) {
      const vertical = wall.a.x === wall.b.x;
      const color = vertical ? '#a98158' : '#826748';
      const timber = '#583d2d';
      for (const piece of wallPieces(wall, floor)) {
        if (!piece.opening) {
          wallFace(ctx, cam, piece.a, piece.b, bottom, top, color, timber);
          for (let height = 0.19; height < 1.65; height += 0.24) {
            segment(ctx, cam.project(piece.a, bottom + height), cam.project(piece.b, bottom + height), '#624933');
          }
          continue;
        }
        const door = piece.opening.kind === 'door';
        const threshold = bottom + (door ? 0 : 0.5);
        const lintel = bottom + (door ? 1.27 : 1.23);
        wallFace(ctx, cam, piece.a, piece.b, lintel, top, color, timber);
        if (!door) wallFace(ctx, cam, piece.a, piece.b, bottom, threshold, color, timber);
        wallFace(ctx, cam, piece.a, piece.b, threshold, lintel, door ? '#47352c' : '#5a7775', '#352925');
        segment(ctx, cam.project(piece.a, lintel), cam.project(piece.b, lintel), '#dfb38a', 2.5);
        if (!door) {
          const middle = midpoint(piece.a, piece.b);
          segment(ctx, cam.project(middle, threshold), cam.project(middle, lintel), '#b2c4ac', 1.6);
        }
      }
      if (index === 0) wallFace(ctx, cam, wall.a, wall.b, bottom - 0.25, bottom, '#635b4d', '#302b23');
      segment(ctx, cam.project(wall.a, bottom), cam.project(wall.b, bottom), '#4a392d', 4);
      segment(ctx, cam.project(wall.a, top), cam.project(wall.b, top), '#d5a678', 3);
    }
  }
}

function roofHalf(points, dimension, middle, sign) {
  const side = point => sign * (point[dimension] - middle);
  const result = [];
  for (const [index, a] of points.entries()) {
    const b = points[(index + 1) % points.length];
    const start = side(a), end = side(b);
    if (start >= 0) result.push(a);
    if (start * end < 0) {
      const t = start / (start - end);
      result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return result;
}

function drawRoof(ctx, cam, building, floorIndex, state) {
  const { roof, contour } = building;
  const box = bounds(contour);
  const shorter = box.maxX - box.minX < box.maxY - box.minY ? 'x' : 'y';
  const min = shorter === 'x' ? box.minX : box.minY;
  const max = shorter === 'x' ? box.maxX : box.maxY;
  const center = (max + min) / 2;
  const slopeAt = point => {
    if (roof.kind === 'flat') return 0;
    if (roof.kind === 'shed') return 1.4 * (point[shorter] - min) / (max - min);
    return 1.75 * (1 - 2 * Math.abs(point[shorter] - center) / (max - min));
  };
  const z = floorElevation(floorIndex) + (cam.isometric ? 1.65 : 1.15);
  const positions = roof.kind === 'gable' ? [roofHalf(contour, shorter, center, -1), roofHalf(contour, shorter, center, 1)] : [contour];
  const roofPalette = roofColor[roof.material] ?? roofColor.slate;
  if (cam.isometric) {
    for (const wall of visibleFacades(contour, building.floors[floorIndex], building, cam)) {
      const crossesRidge = (wall.a[shorter] - center) * (wall.b[shorter] - center) < 0;
      const profile = roof.kind === 'gable' && crossesRidge ? [wall.a, midpoint(wall.a, wall.b), wall.b] : [wall.a, wall.b];
      if (profile.length === 3) profile[1][shorter] = center;
      polygon(ctx, [cam.project(wall.a, z), ...profile.map(point => cam.project(point, z + slopeAt(point))), cam.project(wall.b, z)], '#856345', '#b4906a', 1.5);
    }
  }
  const surfaces = positions.map((poly, index) => ({ poly, index, mapped: poly.map(point => cam.project(point, z + slopeAt(point))) }));
  for (const face of surfaces) {
    if (face.mapped.length < 3) continue;
    const edge = state.selection?.kind === 'roof' ? '#f3c886' : roofPalette[2];
    const pitch = roof.kind === 'flat' ? 0
      : (roof.kind === 'shed' ? 1.4 : face.index === 0 ? 3.5 : -3.5) / (max - min);
    const base = slopeAt(face.poly[0]) - face.poly[0][shorter] * pitch;
    const roofPlane = point => cam.project(point, z + base + point[shorter] * pitch);
    if (paintMaterial(ctx, face.mapped, roof.material, state.imageFor, roofPlane, face.index === 1 ? '#10171b38' : null)) {
      polygon(ctx, face.mapped, null, edge, 2.4);
      continue;
    }
    polygon(ctx, face.mapped, roofPalette[face.index], edge, 2.4);
    ctx.save();
    path(ctx, face.mapped); ctx.clip();
    const sections = bounds(face.poly);
    for (let y = sections.minY; y <= sections.maxY; y += 0.44) {
      const a = { x: sections.minX, y }, b = { x: sections.maxX, y };
      segment(ctx, roofPlane(a), roofPlane(b), `${roofPalette[2]}66`, 1);
      for (let x = sections.minX + (Math.round(y * 3) % 2 ? 0.35 : 0.7); x < sections.maxX; x += 0.85) {
        const c = { x, y }, d = { x, y: y + 0.44 };
        segment(ctx, roofPlane(c), roofPlane(d), `${roofPalette[2]}55`);
      }
    }
    ctx.restore();
  }
}

function drawDraft(ctx, cam, selected, z, state) {
  const { corners, hover, anchor, tool } = state;
  if (tool === 'contour') {
    const points = corners.map(point => cam.project(point));
    if (points.length > 2) polygon(ctx, points, '#d6a86a29');
    for (let index = 1; index < points.length; index++) segment(ctx, points[index - 1], points[index], '#e9bd7a', 2.5);
    if (points.length && hover) {
      ctx.setLineDash([6, 4]); segment(ctx, points.at(-1), cam.project(hover.snapped), '#dc9f62', 2); ctx.setLineDash([]);
    }
    for (const point of points) {
      ctx.beginPath(); ctx.arc(point.x, point.y, 4.5, 0, 2 * Math.PI);
      ctx.fillStyle = '#f0c482'; ctx.fill();
    }
  }
  if (!hover || tool === 'select') return;
  if (tool === 'room' && anchor) {
    const a = { x: Math.min(anchor.x, hover.snapped.x), y: Math.min(anchor.y, hover.snapped.y) };
    const shape = square(a.x, a.y, Math.abs(anchor.x - hover.snapped.x), Math.abs(anchor.y - hover.snapped.y));
    polygon(ctx, shape.map(point => cam.project(point, z)), '#f2be6e40', '#efbe75', 2);
  }
  if (tool === 'door' || tool === 'window') {
    const wall = selected && nearestWall(hover.raw, wallsFor(state.building, selected));
    if (!wall) return;
    const position = cam.project(onWall(wall.wall, wall.t), z);
    ctx.beginPath(); ctx.arc(position.x, position.y, 6, 0, Math.PI * 2); ctx.strokeStyle = '#eecc95'; ctx.lineWidth = 2; ctx.stroke();
    return;
  }
  const selectedPoint = cam.project(hover.snapped, z);
  segment(ctx, { x: selectedPoint.x - 6, y: selectedPoint.y }, { x: selectedPoint.x + 6, y: selectedPoint.y }, '#f1c684', 1.5);
  segment(ctx, { x: selectedPoint.x, y: selectedPoint.y - 6 }, { x: selectedPoint.x, y: selectedPoint.y + 6 }, '#f1c684', 1.5);
}

export function sceneHit(building, floor, point) {
  const stair = building.stairs.find(item => (item.from === floor.id || item.to === floor.id) && Math.hypot(item.x - point.x, item.y - point.y) < 0.48);
  if (stair) return { kind: 'stairs', id: stair.id };
  const wall = nearestWall(point, wallsFor(building, floor), 0.30);
  const opening = wall && floor.openings.find(item => item.wallId === wall.wall.id && wall.t >= item.from && wall.t <= item.to);
  if (opening) return { kind: opening.kind, id: opening.id };
  const room = floor.rooms.find(item => inside(point, square(item.x, item.y, item.width, item.depth)));
  return room ? { kind: 'room', id: room.id } : null;
}

export function render(canvas, state) {
  const bounds = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(1, bounds.width), height = Math.max(1, bounds.height);
  const pixelsX = Math.floor(width * dpr), pixelsY = Math.floor(height * dpr);
  if (canvas.width !== pixelsX) canvas.width = pixelsX;
  if (canvas.height !== pixelsY) canvas.height = pixelsY;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cam = camera(width, height, state.view);
  const index = state.building.floors.findIndex(floor => floor.id === state.floorId);
  const floor = state.building.floors[index];
  terrain(ctx, cam, width, height, state.building.ground, state.imageFor);
  if (floor) {
    const roofVisible = state.showRoof && state.building.roof && index === state.building.floors.length - 1;
    if (roofVisible && cam.isometric) drawExterior(ctx, cam, state.building);
    else drawFloor(ctx, cam, state.building, floor, index, state);
    if (roofVisible) drawRoof(ctx, cam, state.building, index, state);
  }
  drawDraft(ctx, cam, floor, floorElevation(index), state);
  return cam;
}
