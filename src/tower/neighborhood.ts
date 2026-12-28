// OpenStreetMap centerlines and footprints, translated onto the tower plans.
// Materials, facade details and vegetation are an illustration of the district.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import data from '../data/neighborhood.osm.json';
import { TURN } from '../room-tools/sun/bearing';
import { boundsOf, holds } from './commons';
import { makeParts, makePieces } from './commonScenery';
import type { BuildingLayout, Point } from './layout';
import { piece, type Part } from './pieces';
import { canvasTexture } from './scenery';

const { anchors, roads, rail, buildings, lawns, trees, development } = data as {
  anchors: Record<BuildingLayout['building'], Point[]>;
  roads: [string, number, Point[]][];
  rail: Point[][];
  buildings: ['house' | 'store' | 'block', number, string, Point[]][];
  lawns: Point[][];
  trees: Point[];
  development: Point[];
};

const midpoint = (pts: Point[]): Point => {
  const b = boundsOf(pts);
  return [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
};
const seed = (n: number) => {
  const value = Math.sin(n * 12.9898 + 17.23) * 43758.5453;
  return value - Math.floor(value);
};
const pick = (palette: string[], n: number) => palette[Math.floor(seed(n) * palette.length)];
const edges = (pts: Point[]) => pts.slice(1).map((b, i) => [pts[i], b] as const);
const outlineEdges = (pts: Point[]) => edges([...pts, pts[0]]);
const inside = ([x, z]: Point, pts: Point[]) => outlineEdges(pts).reduce((inPoly, [[ax, az], [bx, bz]]) =>
  (az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az) ? !inPoly : inPoly, false);

export function makeNeighborhood(layout: BuildingLayout) {
  const group = new THREE.Group();
  group.name = 'Victory Drive neighborhood';
  const angle = TURN[layout.building] * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const rotate = ([east, south]: Point): Point => [east * cos + south * sin, -east * sin + south * cos];
  const [ox, oz] = midpoint(anchors[layout.building].map(rotate));
  const base = layout.floors[0];
  const [mx, mz] = midpoint(base.outline);
  const local = (p: Point): Point => {
    const [x, z] = rotate(p);
    return [x - ox + mx, z - oz + mz];
  };

  const nearHall = boundsOf(base.outline);
  const hallPad = boundsOf([
    ...base.outline,
    ...base.commons.flatMap((c) => c.rects.flatMap((r): Point[] => [[r.x0, r.z0], [r.x1, r.z1]])),
  ]);
  const overlaps = (a: ReturnType<typeof boundsOf>, b: ReturnType<typeof boundsOf>, pad = 0) =>
    a.x1 > b.x0 - pad && a.x0 < b.x1 + pad && a.z1 > b.z0 - pad && a.z0 < b.z1 + pad;
  // Negative `by` in holds() expands the rectangle outward so nothing intrudes on the active hall or its walkways.
  const site = (p: Point, margin = 2) => holds(hallPad, p[0], p[1], -margin);
  // Outside cameras watch along these rectangles, so no added tree may plant in or near them.
  const outdoorRects = base.commons.filter((c) => c.outdoor).flatMap((c) => c.rects);
  const nearOutdoor = (p: Point) => outdoorRects.some((r) => holds(r, p[0], p[1], -5));
  const anchorBoxes = Object.values(anchors).map((pts) => ({ pts, box: boundsOf(pts) }));
  // Shift Victory 1 Garage & Boathouse together just east of Sand's east walkway when viewing Sand.
  const eastFacilityNames = new Set(['Victory 1 Garage', 'Boathouse']);
  const eastFacilitiesLocal = buildings.filter((b) => eastFacilityNames.has(b[2])).map((b) => b[3].map(local));
  const eastMinX = eastFacilitiesLocal.length ? Math.min(...eastFacilitiesLocal.flatMap((pts) => pts.map((p) => p[0]))) : Infinity;
  const eastShift = layout.building === 'sand' && eastMinX < hallPad.x1 + 2.4 ? (hallPad.x1 + 2.4) - eastMinX : 0;
  const shiftEast = (pts: Point[], name: string): Point[] =>
    eastShift > 0 && eastFacilityNames.has(name) ? pts.map(([x, z]): Point => [x + eastShift, z]) : pts;

  const onCampus = [
    ...Object.values(anchors).map((p) => p.map(local)),
    ...buildings.filter((b) => eastFacilityNames.has(b[2])).map((b) => shiftEast(b[3].map(local), b[2])),
  ];
  const roadPaths = roads.map(([name, width, points]) => ({ name, width, points: points.map(local) }));
  const railPaths = rail.map((p) => p.map(local));
  const polygon = development.map(local);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2200, 2200).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#77765d', roughness: 1 }),
  );
  ground.position.y = -0.48;
  group.add(ground);

  const parts: Part[] = [];
  const polygons: THREE.BufferGeometry[] = [];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, yaw = 0) =>
    parts.push({ shape: 0, x, y, z, w, h, d, color, yaw });
  const strip = (a: Point, b: Point, width: number, y: number, h: number, color: string, extra = 0) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    box((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, width, h, Math.hypot(dx, dz) + extra, color, Math.atan2(dx, dz));
  };
  const fill = (pts: Point[], bottom: number, height: number, wall: string, roof = wall) => {
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
    const end = geo.groups[0].count;
    geo.rotateX(-Math.PI / 2).translate(0, bottom, 0);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    const side = new THREE.Color(wall), top = new THREE.Color(roof);
    for (let i = 0; i < colors.length / 3; i++) (i < end ? top : side).toArray(colors, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    polygons.push(geo);
  };

  for (const lawn of lawns) {
    const lpts = lawn.map(local);
    if (overlaps(boundsOf(lpts), hallPad, 1.5)) continue;
    fill(lpts, -0.47, 0.024, '#637449');
  }
  for (const { name, width, points } of roadPaths) {
    const artery = /Victory Drive|Montgomery Street|Bull Street/.test(name);
    for (const [a, b] of edges(points)) {
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      if (length < 0.05) continue;
      if (holds(nearHall, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -0.4)) continue;
      strip(a, b, width + 3.2, -0.28, 0.21, '#aaa293', 0.45);
      strip(a, b, width, -0.18, 0.14, artery ? '#4e4e51' : '#595858', 0.55);
      if (artery) for (let m = 3; m < length - 2; m += 6.5) {
        const x = a[0] + dx * m / length, z = a[1] + dz * m / length;
        box(x, -0.105, z, 0.12, 0.012, 2.65, '#cfb771', Math.atan2(dx, dz));
      }
    }
  }
  for (const line of railPaths) for (const [a, b] of edges(line)) {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (!length || holds(nearHall, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -1)) continue;
    strip(a, b, 4.2, -0.23, 0.20, '#655a50', 0.4);
    for (let d = 0.33; d < length; d += 0.68) {
      box(a[0] + dx * d / length, -0.092, a[1] + dz * d / length, 2.45, 0.08, 0.20, '#413732', Math.atan2(dx, dz));
    }
    for (const side of [-0.72, 0.72]) {
      const offset = ([x, z]: Point): Point => [x + dz / length * side, z - dx / length * side];
      strip(offset(a), offset(b), 0.09, -0.010, 0.12, '#a29c93', 0.07);
    }
  }

  const sign = (name: string, a: Point, b: Point, y: number, width: number, outward: number) => {
    const texture = canvasTexture(512, 64, (ctx) => {
      ctx.fillStyle = '#242927';
      ctx.fillRect(0, 0, 512, 64);
      ctx.fillStyle = '#f2e2bc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 35px system-ui';
      ctx.fillText(name, 256, 33, 480);
    });
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 8), new THREE.MeshBasicMaterial({ map: texture }));
    mesh.rotation.y = Math.atan2(-dz, dx) + (outward < 0 ? Math.PI : 0);
    mesh.position.set((a[0] + b[0]) / 2 - dz / length * outward * 0.09, y, (a[1] + b[1]) / 2 + dx / length * outward * 0.09);
    group.add(mesh);
  };

  const facades = ['#ad9d86', '#b6aaa0', '#a18574', '#ccbea1', '#9d9e8c', '#b5b0a3'];
  const roofs = ['#605851', '#777269', '#655e5c', '#726665', '#686970'];
  const mappedBuildings: Point[][] = [];
  const drawBuilding = (pts: Point[], h: number, name: string, style: string, i: number, campusHall = false) => {
    const [cx, cz] = midpoint(pts);
    if (Math.hypot(cx, cz) > 350 || inside([cx, cz], polygon)) return;
    // Never allow any neighborhood building to overlap the active hall, its courtyard, or its perimeter walkways.
    if (overlaps(boundsOf(pts), hallPad, 2) || pts.some((p) => site(p, 2))) return;
    mappedBuildings.push(pts);
    const bottom = -0.43, top = bottom + h;
    const wall = campusHall ? '#c8bca8' : pick(facades, i);
    const cap = campusHall ? '#6f685f' : pick(roofs, i + 9);
    fill(pts, bottom, h, wall, cap);
    if (Math.hypot(cx, cz) > 190 && !campusHall) return;
    const front = outlineEdges(pts).filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 4);
    const biggest = [...front].sort(([a, b], [c, d]) => Math.hypot(d[0] - c[0], d[1] - c[1]) - Math.hypot(b[0] - a[0], b[1] - a[1]))[0];
    for (const [a, b] of front) {
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      const yaw = Math.atan2(-dz, dx), nx = -dz / length, nz = dx / length;
      const side = inside([(a[0] + b[0]) / 2 + nx * 0.2, (a[1] + b[1]) / 2 + nz * 0.2], pts) ? -1 : 1;
      const facade = (u: number, y: number, w: number, height: number, d: number, color: string, offset = 0.035) =>
        box(a[0] + dx * u + nx * side * offset, y, a[1] + dz * u + nz * side * offset, w, height, d, color, yaw);
      facade(0.5, top - 0.07, length, 0.18, 0.18, campusHall ? '#dfd3bf' : '#b4a896');
      const cols = Math.min(22, Math.ceil(length / 3.1));
      const store = style === 'store';
      for (let row = 1.62; row < h - 0.7; row += 3.05) for (let j = 0; j < cols; j++) {
        const u = (j + 0.5) / cols;
        const lit = seed(i + j + row) > (campusHall ? 0.62 : 0.79);
        const pane = lit ? (campusHall ? '#dfaf72' : '#95826a') : '#465257';
        facade(u, bottom + row, store ? 1.65 : campusHall ? 1.45 : 1.03, store ? 1.51 : 1.19, 0.08, campusHall ? '#3a322b' : '#c1b4a2');
        facade(u, bottom + row, store ? 1.46 : campusHall ? 1.28 : 0.85, store ? 1.34 : 1.01, 0.09, pane, 0.09);
      }
      if ((store || campusHall) && name && biggest?.[0] === a && length > 4.5) {
        sign(name, a, b, campusHall ? top - 1.1 : bottom + 2.85, Math.min(length * 0.8, 7.6), side);
        if (store) facade(0.5, bottom + 2.46, length * 0.94, 0.19, 0.93, pick(['#667968', '#a36252', '#c3a471'], i), 0.48);
      }
    }
  };
  buildings.forEach(([style, h, name, pts], i) => {
    // Skip duplicate or sub-footprint OSM polygons inside any Victory Village hall (e.g. Sail's inner deck block or Sand's ground-floor Forage).
    if (!eastFacilityNames.has(name)) {
      const b = boundsOf(pts);
      const insideAnyHall = anchorBoxes.some(({ pts: hallPts, box: hallBox }) =>
        overlaps(b, hallBox, -1) && (pts.some((p) => inside(p, hallPts)) || hallPts.some((p) => inside(p, pts)) || inside(midpoint(pts), hallPts) || overlaps(b, hallBox, -4)));
      if (insideAnyHall) return;
    }
    drawBuilding(shiftEast(pts.map(local), name), h, name, style, i);
  });
  const hallLabels: Record<BuildingLayout['building'], string> = { sand: 'Sand Hall', sail: 'Sail Hall', surf: 'Surf Hall' };
  Object.entries(anchors).forEach(([id, pts], i) => {
    if (id !== layout.building) {
      drawBuilding(pts.map(local), id === 'sand' ? 13.2 : 16.5, hallLabels[id as BuildingLayout['building']], 'block', i + 70, true);
    }
  });

  // The documented 45th & Bull project site, represented at an illustrative podium stage.
  fill(polygon, -0.43, 0.18, '#907a60');
  for (const [a, b] of outlineEdges(polygon)) {
    strip(a, b, 0.07, 0.72, 1.82, '#6f796f', 0.06);
    strip(a, b, 0.105, 1.65, 0.08, '#a1a593');
  }
  const [px, pz] = [polygon.reduce((sum, p) => sum + p[0], 0) / polygon.length,
    polygon.reduce((sum, p) => sum + p[1], 0) / polygon.length];
  fill(polygon.map(([x, z]) => [px + (x - px) * 0.74, pz + (z - pz) * 0.74]), -0.23, 0.55, '#b7b0a3');
  const plot = boundsOf(polygon);
  for (let x = plot.x0 + 7; x < plot.x1 - 4; x += 7.4) for (let z = plot.z0 + 6; z < plot.z1 - 4; z += 7.4) {
    if (![[x - 5, z], [x + 5, z], [x, z - 5], [x, z + 5]].every((p) => inside(p as Point, polygon))) continue;
    box(x, 1.25, z, 0.43, 3.1, 0.43, '#b4aea0');
    box(x, 2.78, z, 6.7, 0.27, 0.35, '#8d7967');
  }
  const [gateA, gateB] = outlineEdges(polygon).reduce((best, next) =>
    Math.hypot(next[0][0] - next[1][0], next[0][1] - next[1][1]) >
    Math.hypot(best[0][0] - best[1][0], best[0][1] - best[1][1]) ? next : best);
  const gateMiddle: Point = [(gateA[0] + gateB[0]) / 2, (gateA[1] + gateB[1]) / 2];
  const gateLength = Math.hypot(gateB[0] - gateA[0], gateB[1] - gateA[1]);
  const face = inside([gateMiddle[0] - (gateB[1] - gateA[1]) / gateLength, gateMiddle[1] + (gateB[0] - gateA[0]) / gateLength], polygon) ? -1 : 1;
  sign('45th & Bull · Development', gateA, gateB, 1.18, 4.8, face);

  const distanceTo = (p: Point, a: Point, b: Point) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = THREE.MathUtils.clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
  };
  const roadEdges = roadPaths.flatMap(({ points, width }) => edges(points).map(([a, b]) => ({ a, b, buffer: width / 2 + 2.3 })));
  const trackEdges = railPaths.flatMap((pts) => edges(pts));
  const foliage = trees.map(local).filter((p) => !site(p) && !inside(p, polygon) && !nearOutdoor(p));
  for (let i = 0; i < 660; i++) {
    const p: Point = [(seed(i * 2) - 0.5) * 570, (seed(i * 2 + 1) - 0.5) * 470];
    if (site(p) || nearOutdoor(p) || inside(p, polygon) || onCampus.some((pts) => inside(p, pts)) ||
        mappedBuildings.some((pts) => inside(p, pts) || outlineEdges(pts).some(([a, b]) => distanceTo(p, a, b) < 2.1)) ||
        foliage.some(([x, z]) => Math.hypot(p[0] - x, p[1] - z) < 7) ||
        roadEdges.some(({ a, b, buffer }) => distanceTo(p, a, b) < buffer) ||
        trackEdges.some(([a, b]) => distanceTo(p, a, b) < 3.5)) continue;
    foliage.push(p);
  }
  const treeGroup = makePieces(foliage.map(([x, z], i) => piece('tree', x, z, 0, 3.7 + seed(i + 1) * 3.4, 5, false)));
  treeGroup.position.y = -0.42;
  group.add(treeGroup, makeParts(parts));

  const shell = mergeGeometries(polygons);
  polygons.forEach((g) => g.dispose());
  if (shell) group.add(new THREE.Mesh(shell, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 })));
  return group;
}
