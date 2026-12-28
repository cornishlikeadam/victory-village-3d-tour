// Everything around the rooms: dusk sky, ground, floor slabs, glazing, the
// parking deck, the lift, and the hall you walk through.
import * as THREE from 'three';
import type { BuildingLayout, FloorLayout, PlacedRoom, Point } from './layout.ts';

export const FLOOR_STEP = 9.5; // metres between floors as drawn; pulled apart so you can see in
/** Metres from one floor to the next when the building stands at its real height, for walking and cameras. */
export const REAL_STEP = 3.3;
export const ROOM_HEIGHT = 2.9;
export const HALL_HEIGHT = 2.62;
export const HORIZON = new THREE.Color('#3a3036');

export const floorY = (index: number) => index * FLOOR_STEP;

export const canvasTexture = (width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
};

export function makeSky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: new THREE.Vector3(-0.72, 0.02, -0.69).normalize() } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 sun; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -1.0, 1.0);
        vec3 low = vec3(0.225, 0.150, 0.130);
        vec3 mid = vec3(0.092, 0.092, 0.128);
        vec3 high = vec3(0.016, 0.026, 0.050);
        vec3 c = mix(low, mid, smoothstep(0.0, 0.16, h));
        c = mix(c, high, smoothstep(0.10, 0.62, h));
        float s = max(dot(d, sun), 0.0);
        c += vec3(0.85, 0.36, 0.13) * pow(s, 7.0) * 0.55 * (1.0 - smoothstep(0.0, 0.34, h));
        c = mix(c, vec3(0.030, 0.026, 0.027), smoothstep(0.0, -0.10, h));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), material);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}

function shapeOf(outline: Point[], holes: Point[][]): THREE.Shape {
  // Shapes live in x/y; laid flat, their y points toward -z.
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
  return shape;
}

export function makeGround(layout: BuildingLayout): THREE.Mesh {
  const reach = Math.max(layout.halfWidth, layout.halfDepth) * 2.4;
  const outline = layout.floors[0].outline;
  const holes = layout.floors[0].holes;
  const size = 1024;
  const texture = canvasTexture(size, size, (ctx) => {
    const at = ([x, z]: Point): Point => [((x / reach) * 0.5 + 0.5) * size, ((z / reach) * 0.5 + 0.5) * size];
    const back = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    back.addColorStop(0, '#3b3530');
    back.addColorStop(0.55, '#28241f');
    back.addColorStop(1, 'rgba(20,18,17,0)');
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, size, size);
    const trace = (points: Point[]) => {
      points.forEach((p, i) => { const [x, y] = at(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.closePath();
    };
    // Lit rooms spill onto the ground, then the building's own shade sits on top. shadowBlur, because Safari has no canvas filter.
    for (const [colour, blur, alpha] of [['#ffb978', 120, 0.55], ['#000000', 34, 0.85]] as const) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = colour;
      ctx.shadowBlur = blur;
      ctx.fillStyle = '#16130f';
      ctx.beginPath();
      trace(outline);
      for (const hole of holes) trace(hole);
      ctx.fill('evenodd');
      ctx.restore();
    }
  });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(reach * 2, reach * 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  ground.position.y = -0.42;
  ground.renderOrder = -5;
  return ground;
}

const GLASS_VERTEX = `
  varying vec3 vNormalW; varying vec3 vView; varying float vUp;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vView = cameraPosition - world.xyz;
    vUp = uv.y;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
/** Window glass: clear face-on, reflecting the dusk sky at a glancing angle. */
export function makeGlass(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uAlpha: { value: 1 }, uWarm: { value: 0 } },
    vertexShader: GLASS_VERTEX,
    fragmentShader: `
      uniform float uAlpha; uniform float uWarm;
      varying vec3 vNormalW; varying vec3 vView; varying float vUp;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vView))), 3.0);
        vec3 cool = mix(vec3(0.10, 0.15, 0.20), vec3(0.46, 0.42, 0.46), vUp);
        vec3 c = mix(cool, vec3(0.92, 0.62, 0.38), uWarm * (1.0 - vUp) * 0.5);
        // Pearl: the hue runs with the angle you see the pane from, so it shimmers as the building turns.
        float ang = abs(dot(normalize(vNormalW), normalize(vView)));
        vec3 pearl = 0.62 + 0.38 * cos(6.2832 * (ang * 1.7 + vUp * 0.35 + vec3(0.0, 0.33, 0.67)));
        float sheen = 0.16 + 0.5 * (1.0 - ang);
        c = mix(c, pearl, 0.72);
        gl_FragColor = vec4(c, (0.10 + 0.5 * f + 0.26 * sheen) * uAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

const edgesOf = (floor: FloorLayout): [Point, Point][] => [floor.outline, ...floor.holes].flatMap((ring) => ring.map((p, i): [Point, Point] => [p, ring[(i + 1) % ring.length]]));

export function glazingGeometry(floor: FloorLayout): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  for (const [[ax, az], [bx, bz]] of edgesOf(floor)) {
    const length = Math.hypot(bx - ax, bz - az) || 1;
    const n = [(bz - az) / length, 0, -(bx - ax) / length];
    for (const [x, y, z, u, v] of [[ax, 0, az, 0, 0], [bx, 0, bz, 1, 0], [bx, 1, bz, 1, 1], [ax, 0, az, 0, 0], [bx, 1, bz, 1, 1], [ax, 1, az, 0, 1]]) {
      position.push(x, y * ROOM_HEIGHT, z);
      normal.push(...n);
      uv.push(u, v);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geometry;
}

const box = new THREE.BoxGeometry(1, 1, 1);
/** Unit shapes used by many meshes at once: box, cylinder, ball. Never disposed with a group. */
export const SHAPES: THREE.BufferGeometry[] = [box, new THREE.CylinderGeometry(0.5, 0.5, 1, 14), new THREE.SphereGeometry(0.5, 14, 10)];
/** Many thin boxes in one draw call: [x, y, z, width, height, depth, yaw]. */
export function bars(list: number[][], material: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(box, material, Math.max(1, list.length));
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  list.forEach(([x, y, z, w, h, d, yaw = 0], i) => mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(x, y, z), turn.setFromAxisAngle(up, yaw), new THREE.Vector3(w, h, d))));
  mesh.count = list.length;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Window posts and rails along the outer walls. */
export function frameBars(floor: FloorLayout): number[][] {
  const list: number[][] = [];
  for (const [[ax, az], [bx, bz]] of edgesOf(floor)) {
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.3) continue;
    const yaw = Math.atan2(-(bz - az), bx - ax);
    const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
    list.push([mx, ROOM_HEIGHT, mz, length + 0.1, 0.16, 0.16, yaw], [mx, 0.05, mz, length + 0.1, 0.1, 0.12, yaw]);
    const count = Math.max(1, Math.round(length / 3.4));
    for (let i = 0; i < count; i++) list.push([ax + ((bx - ax) * i) / count, ROOM_HEIGHT / 2, az + ((bz - az) * i) / count, 0.07, ROOM_HEIGHT, 0.1, yaw]);
  }
  return list;
}

export const slabGeometry = (floor: FloorLayout) =>
  new THREE.ExtrudeGeometry(shapeOf(floor.outline, floor.holes), { depth: 0.34, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.42, 0);

/** Floor finish along the halls, just above the slab. */
export function hallFloorGeometry(layout: BuildingLayout, floor: FloorLayout): THREE.BufferGeometry {
  const position: number[] = [];
  const half = layout.hallWidth / 2;
  for (const [a, b] of floor.halls) {
    const [x0, x1] = [Math.min(a[0], b[0]) - half, Math.max(a[0], b[0]) + half];
    const [z0, z1] = [Math.min(a[1], b[1]) - half, Math.max(a[1], b[1]) + half];
    position.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const FT = 0.3048;
/** Parking deck with its painted bays, as the level 2 to 5 sheets show it. */
export function makeGarage(corners: Point[]): THREE.Mesh {
  const xs = corners.map((p) => p[0]);
  const zs = corners.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const [w, d] = [x1 - x0, z1 - z0];
  const scale = 16;
  const texture = canvasTexture(Math.round(w * scale), Math.round(d * scale), (ctx) => {
    ctx.fillStyle = '#4b4946';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.strokeStyle = 'rgba(236,230,215,0.75)';
    ctx.lineWidth = 2;
    const bay = 8 * FT * scale;
    const from = 27.5 * FT * scale;
    const to = 164 * FT * scale;
    for (const [a, b] of [[1.6, 18], [44.6, 62], [62.5, 80], [106, 123.6]]) {
      for (let x = from; x <= to; x += bay) { ctx.beginPath(); ctx.moveTo(x, a * FT * scale); ctx.lineTo(x, b * FT * scale); ctx.stroke(); }
    }
    ctx.beginPath(); ctx.moveTo(from, 62.2 * FT * scale); ctx.lineTo(to, 62.2 * FT * scale); ctx.stroke();
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95, transparent: true }));
  mesh.position.set((x0 + x1) / 2, 0.012, (z0 + z1) / 2);
  return mesh;
}

const corners = (room: PlacedRoom, inset: number): Point[] => {
  const [w, d] = [room.width / 2 - inset, room.depth / 2 - inset];
  return [[room.x - w, room.z - d], [room.x + w, room.z - d], [room.x + w, room.z + d], [room.x - w, room.z + d]];
};

/** Rooms with nothing on file: just the edges of a glass box. */
export function emptyRoomEdges(rooms: PlacedRoom[], height = 2.4): THREE.BufferGeometry {
  const position: number[] = [];
  for (const room of rooms) {
    const ring = corners(room, 0.18);
    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % 4];
      position.push(ax, 0.02, az, bx, 0.02, bz, ax, height, az, bx, height, bz, ax, 0.02, az, ax, height, az);
    });
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
}

/* ---------- the hall ---------- */

const BRONZE = '#2b2521';

/** Signs that stick out from the wall by each door, so numbers read as you walk toward them. */
function makeSigns(floor: FloorLayout): THREE.Mesh {
  const columns = 6;
  const rows = Math.ceil(floor.rooms.length / columns);
  const [cw, ch] = [256, 112];
  const texture = canvasTexture(columns * cw, rows * ch, (ctx) => {
    floor.rooms.forEach((room, i) => {
      const x = (i % columns) * cw;
      const y = Math.floor(i / columns) * ch;
      ctx.fillStyle = '#171411';
      ctx.fillRect(x, y, cw, ch);
      ctx.fillStyle = room.source === 'model' ? '#f3b562' : room.source === 'estimate' ? '#e5533d' : '#8d99a1';
      ctx.fillRect(x, y + ch - 7, cw, 7);
      ctx.fillStyle = room.source === 'model' || room.source === 'estimate' ? '#f7f0e4' : '#c3cbd0';
      ctx.font = "500 72px Oswald, 'Arial Narrow', sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(room.number, x + cw / 2, y + ch / 2 - 1);
    });
  });
  const position: number[] = [];
  const uv: number[] = [];
  const [w, h] = [0.62, 0.27];
  floor.rooms.forEach((room, i) => {
    const [fx, fz] = room.front;
    // Beside the door on the hall side, both faces readable.
    const [x, z] = [room.door[0] + fx * (0.06 + w / 2) + fz * 0.62, room.door[1] + fz * (0.06 + w / 2) + fx * 0.62];
    const y = 2.12;
    const [u0, u1] = [(i % columns) / columns, ((i % columns) + 1) / columns];
    const v1 = 1 - Math.floor(i / columns) / rows;
    const v0 = v1 - 1 / rows;
    for (const face of [1, -1]) {
      const [ax, az] = [x - (Math.abs(fx) * w * face) / 2, z - (Math.abs(fz) * w * face) / 2];
      const [bx, bz] = [x + (Math.abs(fx) * w * face) / 2, z + (Math.abs(fz) * w * face) / 2];
      const [y0, y1] = [y - h / 2, y + h / 2];
      position.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture, side: THREE.FrontSide }));
}

export interface HallScenery { group: THREE.Group; marker: THREE.Mesh }

/** The corridor of one floor: ceiling light, door frames, signs, glass on the room side, plaster elsewhere. */
/** Every box of the halls on one floor, worked out but not drawn. */
export function hallBoxes(layout: BuildingLayout, floor: FloorLayout) {
  const ways = [...floor.openings, ...floor.links];
  const half = layout.hallWidth / 2;
  const frames: number[][] = [];
  const plaster: number[][] = [];
  const lights: number[][] = [];
  const ceiling: number[][] = [];
  const trims: number[][] = [];

  for (const [a, b] of floor.halls) {
    const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    const [from, to] = alongX ? [Math.min(a[0], b[0]), Math.max(a[0], b[0])] : [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    const fixed = alongX ? a[1] : a[0];
    const put = (list: number[][], along: number, across: number, y: number, length: number, thick: number, height: number) =>
      list.push(alongX ? [along, y, fixed + across, length, height, thick] : [fixed + across, y, along, thick, height, length]);
    const middle = (from + to) / 2;
    const length = to - from;
    put(ceiling, middle, 0, HALL_HEIGHT + 0.05, length + half * 2, half * 2, 0.08);
    put(lights, middle, 0, HALL_HEIGHT - 0.005, length + half, 0.2, 0.03);
    for (let s = from; s <= to; s += 3.2) {
      put(frames, s, 0, HALL_HEIGHT - 0.03, 0.1, half * 2, 0.07);
      for (const side of [-1, 1]) put(frames, s, side * (half - 0.03), HALL_HEIGHT / 2, 0.1, 0.06, HALL_HEIGHT);
    }
    for (const side of [-1, 1]) {
      // Where rooms stand along this side, leave it open to look in; elsewhere build a wall.
      const open = floor.rooms
        .filter((r) => (alongX ? r.front[1] === -side && Math.abs(r.door[1] - fixed) < half + 1.6 : r.front[0] === -side && Math.abs(r.door[0] - fixed) < half + 1.6))
        .map((r) => (alongX ? [r.x - r.width / 2, r.x + r.width / 2] : [r.z - r.depth / 2, r.z + r.depth / 2]))
        .sort((p, q) => p[0] - q[0]);
      // Other halls join at the corners; keep those mouths clear too.
      for (const [c, d] of floor.halls) {
        const otherAlongX = Math.abs(d[0] - c[0]) > Math.abs(d[1] - c[1]);
        if (otherAlongX === alongX) continue;
        const cross = otherAlongX ? c[1] : c[0];
        const reach = otherAlongX ? [Math.min(c[0], d[0]), Math.max(c[0], d[0])] : [Math.min(c[1], d[1]), Math.max(c[1], d[1])];
        if (side > 0 ? reach[1] > fixed + half + 0.5 : reach[0] < fixed - half - 0.5) open.push([cross - half, cross + half]);
      }
      // So do lobbies, common rooms and the strips of corridor leading to them.
      const line = fixed + side * half;
      for (const w of ways) if (alongX ? w.z0 < line + 0.05 && w.z1 > line - 0.05 : w.x0 < line + 0.05 && w.x1 > line - 0.05) open.push(alongX ? [w.x0, w.x1] : [w.z0, w.z1]);
      open.sort((p, q) => p[0] - q[0]);
      let at = from - half;
      for (const [start, end] of [...open, [to + half, to + half]]) {
        if (start - at > 0.4) {
          put(plaster, (at + start) / 2, side * (half + 0.06), HALL_HEIGHT / 2, start - at, 0.1, HALL_HEIGHT);
          put(trims, (at + start) / 2, side * half, 0.07, start - at, 0.03, 0.14);
        }
        at = Math.max(at, end);
      }
    }
  }
  for (const room of floor.rooms) {
    const [fx, fz] = room.front;
    const [x, z] = room.door;
    const jamb = (offset: number, w: number, y: number, h: number) =>
      frames.push(fx ? [x + fx * 0.05, y, z + offset, 0.14, h, w] : [x + offset, y, z + fz * 0.05, w, h, 0.14]);
    jamb(-0.5, 0.08, 1.06, 2.12);
    jamb(0.5, 0.08, 1.06, 2.12);
    jamb(0, 1.08, 2.14, 0.08);
  }
  return { frames, plaster, lights, ceiling, trims };
}

export function makeHall(layout: BuildingLayout, floor: FloorLayout): HallScenery {
  const group = new THREE.Group();
  const { frames, plaster, lights, ceiling, trims } = hallBoxes(layout, floor);
  const bronze = new THREE.MeshStandardMaterial({ color: BRONZE, roughness: 0.45, metalness: 0.55 });
  const paint = new THREE.MeshStandardMaterial({ color: '#cfc6b6', roughness: 0.92, emissive: '#cfc6b6', emissiveIntensity: 0.1 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.85, 1.4), toneMapped: true });
  group.add(
    bars(frames, bronze), bars(plaster, paint), bars(lights, glow),
    bars(ceiling, new THREE.MeshStandardMaterial({ color: '#6d655b', roughness: 0.95 })),
    bars(trims, new THREE.MeshStandardMaterial({ color: '#8f877b', roughness: 0.8 })),
    makeSigns(floor),
  );
  const marker = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffc27a', transparent: true, opacity: 0.55, depthWrite: false, map: canvasTexture(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    }) }),
  );
  marker.position.y = 0.03;
  group.add(marker);
  return { group, marker };
}

/** Rings of light leading into a hall from outside: the tunnel. Built along -z from the origin. */
export function makeTunnel(width: number): THREE.Group {
  const group = new THREE.Group();
  const [w, h] = [width + 0.5, HALL_HEIGHT + 0.25];
  const ring: number[][] = [];
  for (let i = 0; i < 16; i++) {
    const z = -i * 2.3;
    const grow = 1 + i * 0.045;
    const [rw, rh] = [w * grow, h * grow];
    const y = HALL_HEIGHT / 2;
    ring.push([0, y + rh / 2, z, rw, 0.05, 0.05], [0, y - rh / 2, z, rw, 0.05, 0.05], [-rw / 2, y, z, 0.05, rh, 0.05], [rw / 2, y, z, 0.05, rh, 0.05]);
  }
  group.add(bars(ring, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.35, 0.8), transparent: true, opacity: 0, depthWrite: false })));
  return group;
}

/** Free everything a group owns. The shared unit box is reused, so it stays. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry && !SHAPES.includes(mesh.geometry)) mesh.geometry.dispose();
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) (mesh as THREE.InstancedMesh).dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) {
      (material as THREE.MeshBasicMaterial).map?.dispose();
      material.dispose();
    }
  });
}
