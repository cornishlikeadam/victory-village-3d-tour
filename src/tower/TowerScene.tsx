// React side of the see-through building: loads the baked rooms, runs the
// camera, reports what was clicked, and keeps the room tags over their rooms.
// It only asks for frames while something is moving.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import * as THREE from 'three';
import type { BuildingLayout } from './layout';
import { loadBakedRooms } from './models';
import { TowerWorld, type CameraPose, type Picked } from './world';
import { floorY } from './scenery';

/** Live numbers written by scrolling and dragging, read every frame without re-rendering React. */
export interface TowerDrive {
  /** 0 = whole building, 1 = first floor open, 2 = second floor open… */
  ride: number;
  /** Fractional position among the doors of the open floor. */
  stop: number;
  /** The visitor's own turn of the camera, radians. */
  turn: number;
}

export interface TowerSceneProps {
  layout: BuildingLayout;
  /** false while a room is open: the building stays loaded but is not drawn. */
  active: boolean;
  view: 'building' | 'floor' | 'hall';
  floorIndex: number;
  drive: MutableRefObject<TowerDrive>;
  /** Set to fly through this room's door; onEntered fires when the camera is inside. */
  entering?: string;
  onEntered: () => void;
  selectedRoom?: string;
  reduceMotion: boolean;
  onPick: (picked: Picked) => void;
  onLoaded?: () => void;
  onLoadError?: () => void;
  tags: RefObject<HTMLDivElement>;
}

const DIVE_IN = 2.3;
const DIVE_OUT = 1.5;
const ENTER = 0.85;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Scrolling eases into each floor and rests there, instead of stopping between two. */
const settle = (v: number) => { const whole = Math.floor(v); return whole + smooth(0.22, 0.78, v - whole); };

export function TowerScene({ layout, active, view, floorIndex, drive, entering, onEntered, selectedRoom, reduceMotion, onPick, onLoaded, onLoadError, tags }: TowerSceneProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const [world, setWorld] = useState<TowerWorld | null>(null);
  const live = useRef({ ride: drive.current.ride, stop: drive.current.stop, turn: 0, dive: view === 'hall' ? 1 : 0, enter: 0, hallFloor: floorIndex, entered: false });
  const hover = useRef<string | null>(null);
  const latest = useRef({ view, floorIndex, entering, onEntered, onPick, onLoaded, onLoadError, selectedRoom });
  latest.current = { view, floorIndex, entering, onEntered, onPick, onLoaded, onLoadError, selectedRoom };
  const types = useMemo(() => [...new Set(layout.floors.flatMap((f) => f.rooms.flatMap((r) => (r.type ? [r.type] : []))))], [layout]);

  // The glass building appears at once; the rooms join it when their file arrives.
  useLayoutEffect(() => {
    const next = new TowerWorld(layout);
    let live_ = true;
    scene.add(next.root);
    setWorld(next);
    loadBakedRooms(types).then((models) => {
      if (!live_) { models.forEach((m) => { m.solid.dispose(); m.walls.dispose(); }); return; }
      next.setModels(models);
      latest.current.onLoaded?.();
      invalidate();
    }).catch(() => { if (live_) latest.current.onLoadError?.(); });
    return () => { live_ = false; scene.remove(next.root); next.dispose(); };
  }, [invalidate, layout, scene, types]);

  useLayoutEffect(() => {
    if (world) world.root.visible = active;
    if (active) { live.current.enter = 0; live.current.entered = false; invalidate(); }
  }, [active, invalidate, world]);

  // Another floor's hall is another place: cut there, never slide through the ceiling.
  useLayoutEffect(() => {
    const now = live.current;
    if (now.hallFloor !== floorIndex) {
      if (now.dive > 0 && view === 'hall') { now.dive = 0; now.stop = drive.current.stop; now.ride = floorIndex + 1; }
      now.hallFloor = floorIndex;
    }
    if (view === 'hall' && now.dive === 0) now.stop = drive.current.stop;
    invalidate();
  }, [drive, floorIndex, invalidate, view, entering, selectedRoom, size]);

  // The glass panel covers one side of the picture and the canvas is widened by as much on the other,
  // so the building is framed for the part in the middle that stays clear.
  const clear = useMemo(() => {
    const panel = parseFloat(getComputedStyle(gl.domElement).getPropertyValue('--tower-panel-w')) || 0;
    return Math.max(size.width - 2 * panel, size.width * 0.3);
  }, [gl, size]);

  const pose = (): CameraPose => {
    const now = live.current;
    const aspect = clear / Math.max(size.height, 1);
    const w = world!;
    const focus = Math.min(1, now.ride);
    const outside = w.towerPose(Math.max(0, now.ride - 1), focus, now.turn, aspect);
    if (now.dive <= 0) return outside;
    const hall = w.divePose(ease(now.dive), outside, now.hallFloor, now.stop, now.dive >= 1 ? now.turn : 0, aspect);
    const room = layout.floors[now.hallFloor].rooms.find((r) => r.id === latest.current.entering);
    return now.enter > 0 && room ? w.enterPose(ease(now.enter), hall, now.hallFloor, room) : hall;
  };

  // Clicks and hover. A press that turns into a drag is a look around, not a click.
  useEffect(() => {
    if (!world || !active) return;
    const canvas = gl.domElement;
    const caster = new THREE.Raycaster();
    const point = new THREE.Vector2();
    const pickAt = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      point.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
      caster.setFromCamera(point, camera);
      const now = live.current;
      return world.pick(caster.ray, Math.max(0, now.ride - 1), Math.min(1, now.ride), now.hallFloor);
    };
    let down: { id: number; x: number; y: number; turn: number; dragging: boolean } | null = null;
    const busy = () => (live.current.dive > 0 && live.current.dive < 1) || Boolean(latest.current.entering);
    const onDown = (event: PointerEvent) => { if (event.isPrimary && event.button === 0) down = { id: event.pointerId, x: event.clientX, y: event.clientY, turn: drive.current.turn, dragging: false }; };
    const onMove = (event: PointerEvent) => {
      if (down && event.pointerId === down.id) {
        const dx = event.clientX - down.x;
        if (!down.dragging && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(event.clientY - down.y)) { down.dragging = true; canvas.setPointerCapture?.(event.pointerId); }
        if (down.dragging) {
          const inHall = live.current.dive >= 1;
          const limit = inHall ? 1.3 : Infinity;
          drive.current.turn = Math.max(-limit, Math.min(limit, down.turn + (dx / canvas.clientWidth) * (inHall ? 1.9 : -3.2)));
          invalidate();
        }
        return;
      }
      if (event.pointerType !== 'mouse' || busy()) return;
      const picked = pickAt(event);
      const id = picked?.kind === 'room' ? picked.roomId : null;
      canvas.style.cursor = picked ? 'pointer' : 'grab';
      if (id !== hover.current) { hover.current = id; invalidate(); }
    };
    const onUp = (event: PointerEvent) => {
      const press = down;
      down = null;
      if (!press || press.dragging || press.id !== event.pointerId || busy()) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) return;
      const picked = pickAt(event);
      if (picked) latest.current.onPick(picked);
    };
    const onCancel = () => { down = null; };
    const onLeave = () => { if (hover.current) { hover.current = null; invalidate(); } };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    canvas.addEventListener('pointerleave', onLeave);
    return () => {
      canvas.style.cursor = '';
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('pointerleave', onLeave);
    };
  }, [active, camera, drive, gl, invalidate, world]);

  const spot = useMemo(() => new THREE.Vector3(), []);
  const placeTags = (index: number, show: boolean) => {
    const layer = tags.current;
    if (!layer) return;
    // Not visibility: each tag sets its own, which would show it through a hidden layer.
    layer.style.display = show ? '' : 'none';
    if (!show) return;
    const taken: [number, number][] = [];
    for (const child of layer.children) {
      const tag = child as HTMLElement;
      const room = layout.floors[index]?.rooms.find((r) => r.id === tag.dataset.room);
      if (!room) { tag.style.visibility = 'hidden'; continue; }
      spot.set(room.x, floorY(index) + 1.9, room.z).project(camera);
      const x = (spot.x * 0.5 + 0.5) * size.width;
      const y = (-spot.y * 0.5 + 0.5) * size.height;
      const clear = spot.z < 1 && x > 18 && x < size.width - 18 && y > 60 && y < size.height - 20 && !taken.some(([tx, ty]) => Math.abs(tx - x) < 38 && Math.abs(ty - y) < 30);
      tag.style.visibility = clear ? 'visible' : 'hidden';
      if (clear) { taken.push([x, y]); tag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`; }
    }
  };

  useFrame((_, delta) => {
    if (!world || !active) return;
    const now = live.current;
    const want = drive.current;
    const dt = Math.min(delta, 0.05);
    const inside = view === 'hall' || Boolean(entering);
    const rideGoal = settle(want.ride);
    if (reduceMotion) {
      Object.assign(now, { ride: rideGoal, stop: want.stop, turn: want.turn, dive: inside ? 1 : 0, enter: entering ? 1 : 0 });
    } else {
      now.ride = Math.abs(rideGoal - now.ride) < 0.001 ? rideGoal : THREE.MathUtils.damp(now.ride, rideGoal, 4.6, dt);
      now.stop = Math.abs(want.stop - now.stop) < 0.001 ? want.stop : THREE.MathUtils.damp(now.stop, want.stop, 4.2, dt);
      now.turn = Math.abs(want.turn - now.turn) < 0.0005 ? want.turn : THREE.MathUtils.damp(now.turn, want.turn, 9, dt);
      now.dive = Math.max(0, Math.min(1, now.dive + (inside ? dt / DIVE_IN : -dt / DIVE_OUT)));
      if (entering && now.dive === 1 && Math.abs(want.stop - now.stop) < 0.35) now.enter = Math.min(1, now.enter + dt / ENTER);
    }

    const t = ease(now.dive);
    const inHall = t > 0.56;
    const ride = Math.max(0, now.ride - 1);
    world.showHall(now.dive > 0 || view === 'hall' ? now.hallFloor : null);
    world.setHallVisible(t > 0.3);
    world.update(ride, Math.min(1, now.ride), inHall, now.hallFloor);
    world.setTunnel(now.hallFloor, now.stop, now.dive < 1 ? smooth(0.1, 0.4, t) * (1 - smooth(0.7, 0.95, t)) : 0);
    const floor = layout.floors[now.hallFloor];
    const near = floor.rooms.find((r) => r.id === floor.stations[Math.round(now.stop)]?.roomId);
    world.markDoor(now.dive === 1 ? near : undefined);
    const marked = hover.current ?? (now.dive === 0 ? selectedRoom : undefined);
    const markedFloor = layout.floors.findIndex((f) => f.rooms.some((r) => r.id === marked));
    world.markRoom(Math.max(0, markedFloor), marked && !(now.dive > 0 && now.dive < 1) ? layout.floors[markedFloor]?.rooms.find((r) => r.id === marked) : undefined);

    const p = pose();
    camera.position.copy(p.position);
    camera.up.set(0, 1, 0);
    camera.lookAt(p.look);
    if (camera.fov !== p.fov || camera.near !== 0.08) { camera.fov = p.fov; camera.near = 0.08; camera.far = 900; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    gl.toneMappingExposure = 1.16;
    placeTags(floorIndex, now.dive === 0 && now.ride > 0.9 && Math.abs(ride - floorIndex) < 0.2);

    if (entering && now.enter === 1 && !now.entered) { now.entered = true; latest.current.onEntered(); }
    const moving = now.ride !== rideGoal || now.stop !== want.stop || now.turn !== want.turn || now.dive !== (inside ? 1 : 0) || (entering && now.enter < 1);
    if (moving) invalidate();
  });

  return null;
}
