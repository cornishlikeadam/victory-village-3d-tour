// React side of the see-through building: loads the baked rooms, runs the
// camera, reports what was clicked, and keeps the room tags over their rooms.
// It only asks for frames while something is moving.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import * as THREE from 'three';
import type { BuildingLayout } from './layout';
import { useResidentOutreach } from '../lib/residentStore';
import { loadBakedRooms } from './models';
import { TowerWorld, type CameraPose, type Picked } from './world';
import { floorY } from './scenery';
import { dragLook, glideTurn, panLook, shortTurn, straight, zoomLook, type Look } from './orbit';

/** Live numbers written by scrolling and dragging, read every frame without re-rendering React. */
export interface TowerDrive extends Look {
  /** 0 = whole building, 1 = first floor open, 2 = second floor open… */
  ride: number;
  /** Fractional position among the doors of the open floor. */
  stop: number;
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

const LOOK_KEYS = ['turn', 'tilt', 'zoom', 'panX', 'panZ'] as const;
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
  const live = useRef({ ride: drive.current.ride, stop: drive.current.stop, ...straight(), hallLook: straight(), held: false, dive: view === 'hall' ? 1 : 0, enter: 0, hallFloor: floorIndex, entered: false });
  const hover = useRef<string | null>(null);
  /** The point the camera is looking at right now. */
  const aim = useRef(new THREE.Vector3());
  const latest = useRef({ view, floorIndex, entering, onEntered, onPick, onLoaded, onLoadError, selectedRoom });
  latest.current = { view, floorIndex, entering, onEntered, onPick, onLoaded, onLoadError, selectedRoom };
  const types = useMemo(() => [...new Set(layout.floors.flatMap((f) => f.rooms.flatMap((r) => (r.type ? [r.type] : []))))], [layout]);

  // Rooms with people picked to message are outlined, so a whole stack or floor shows as one shape.
  const { roster, selectedSet } = useResidentOutreach();
  const picked = useMemo(() => [...new Set(roster.filter((r) => selectedSet.has(r.id)).map((r) => r.roomId))], [roster, selectedSet]);
  useEffect(() => { world?.markPicked(picked); invalidate(); }, [world, picked, invalidate]);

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

  // Going in, coming out, or another door starts from its own best view. Between floors the visitor's angle is kept.
  const spotKey = view === 'hall' ? `hall ${floorIndex} ${selectedRoom ?? ''}` : 'outside';
  const lastSpot = useRef(spotKey);
  useLayoutEffect(() => {
    if (lastSpot.current === spotKey) return;
    lastSpot.current = spotKey;
    live.current.turn = shortTurn(live.current.turn);
    Object.assign(drive.current, straight());
    invalidate();
  }, [drive, invalidate, spotKey]);

  // The glass panel covers one side of the picture and the canvas is widened by as much on the other,
  // so the building is framed for the part in the middle that stays clear.
  const clear = useMemo(() => {
    const panel = parseFloat(getComputedStyle(gl.domElement).getPropertyValue('--tower-panel-w')) || 0;
    return Math.max(size.width - 2 * panel, size.width * 0.3);
  }, [gl, size]);

  /** On the way out the visitor's own angle in the hall straightens smoothly; on the way in there is none yet. */
  const leaving = (): Look => {
    const { hallLook, dive } = live.current;
    const keep = smooth(0.6, 1, dive);
    return { ...hallLook, turn: hallLook.turn * keep, tilt: hallLook.tilt * keep, zoom: 1 + (hallLook.zoom - 1) * keep };
  };

  const pose = (): CameraPose => {
    const now = live.current;
    const aspect = clear / Math.max(size.height, 1);
    const w = world!;
    const focus = Math.min(1, now.ride);
    const outside = w.towerPose(Math.max(0, now.ride - 1), focus, now, aspect);
    if (now.dive <= 0) return outside;
    const hall = w.divePose(ease(now.dive), outside, now.hallFloor, now.stop, now.dive >= 1 ? now : leaving(), aspect);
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
    const busy = () => (live.current.dive > 0 && live.current.dive < 1) || Boolean(latest.current.entering);
    const place = () => (live.current.dive >= 1 ? 'hall' : 'outside') as 'hall' | 'outside';
    const touches = new Map<number, { x: number; y: number }>();
    /** Where the hand and the view were when this movement began. */
    let hold: { x: number; y: number; spread: number; look: Look } | null = null;
    let press: { id: number; x: number; y: number } | null = null;
    let mode: 'idle' | 'press' | 'turn' | 'two' | 'rest' = 'idle';
    /** When a pinch lost a finger. The other one is usually lifting too, so it must start a clear new drag to turn. */
    let rested = 0;
    let trail: { x: number; t: number }[] = [];

    const centre = () => {
      const points = [...touches.values()];
      const x = points.reduce((n, p) => n + p.x, 0) / points.length;
      const y = points.reduce((n, p) => n + p.y, 0) / points.length;
      return { x, y, spread: points.length > 1 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0 };
    };
    // A finger added or lifted starts a new movement from here, so the picture never jumps.
    const take = () => { const { turn, tilt, zoom, panX, panZ } = drive.current; hold = { ...centre(), look: { turn, tilt, zoom, panX, panZ } }; trail = []; };
    /** How much ground one pixel covers with the view at rest. */
    const metresAt = (zoom: number) => (camera.position.distanceTo(aim.current) * (live.current.zoom / zoom) * 2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, canvas.clientHeight);
    const slide = (from: Look, dx: number, dy: number) => {
      if (place() === 'hall') return;
      const metres = metresAt(from.zoom);
      Object.assign(drive.current, panLook(from, dx, dy, world.azimuth(Math.max(0, live.current.ride - 1), live.current.turn), metres, { x: layout.halfWidth, z: layout.halfDepth }));
    };

    // Zoom goes toward the fingers or the pointer, not always to the middle of the building.
    const fromMiddle = (x: number, y: number) => { const box = canvas.getBoundingClientRect(); return [x - box.left - box.width / 2, y - box.top - box.height / 2]; };

    const onDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 2) return;
      if (busy() || touches.size > 1) return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      // Touching a building that is still gliding stops it under the finger.
      drive.current.turn = live.current.turn;
      take();
      // Held from the first moment, so letting go outside the picture is still heard.
      try { canvas.setPointerCapture(event.pointerId); } catch { /* the pointer is already gone */ }
      if (touches.size === 2) { mode = 'two'; press = null; return; }
      press = { id: event.pointerId, x: event.clientX, y: event.clientY };
      mode = 'press';
      if (event.button === 2 || event.shiftKey) { mode = 'two'; press = null; }
    };
    const onMove = (event: PointerEvent) => {
      const mine = touches.get(event.pointerId);
      if (mine && event.pointerType === 'mouse' && event.buttons === 0) { release(event, false); return; }
      if (mine) {
        mine.x = event.clientX; mine.y = event.clientY;
        if (!hold || busy()) return;
        const at = centre();
        if (mode === 'press' && Math.hypot(at.x - hold.x, at.y - hold.y) > 6) {
          mode = 'turn'; live.current.held = true; take();
          canvas.style.cursor = 'grabbing';
          return;
        }
        if (mode === 'rest' && event.timeStamp - rested > 150 && Math.hypot(at.x - hold.x, at.y - hold.y) > 14) { mode = 'turn'; take(); return; }
        if (mode === 'turn') {
          Object.assign(drive.current, dragLook(hold.look, at.x - hold.x, at.y - hold.y, place()));
          trail.push({ x: drive.current.turn, t: event.timeStamp });
          while (trail.length > 2 && event.timeStamp - trail[0].t > 90) trail.shift();
        } else if (mode === 'two') {
          live.current.held = true;
          if (hold.spread > 0) drive.current.zoom = zoomLook(hold.look.zoom, at.spread / hold.spread, place());
          const [ox, oy] = fromMiddle(hold.x, hold.y);
          const closer = 1 - hold.look.zoom / drive.current.zoom;
          slide(hold.look, (at.x - hold.x) * (1 - closer) - ox * closer, (at.y - hold.y) * (1 - closer) - oy * closer);
        }
        invalidate();
        return;
      }
      if (event.pointerType !== 'mouse' || busy()) return;
      const picked = pickAt(event);
      const id = picked?.kind === 'room' ? picked.roomId : null;
      canvas.style.cursor = picked ? 'pointer' : 'grab';
      if (id !== hover.current) { hover.current = id; invalidate(); }
    };
    const release = (event: PointerEvent, lifted: boolean) => {
      if (!touches.delete(event.pointerId)) return;
      const tapped = lifted && mode === 'press' && press?.id === event.pointerId;
      if (lifted && mode === 'turn' && trail.length > 1 && !reduceMotion) {
        const first = trail[0], last = trail[trail.length - 1];
        const seconds = (last.t - first.t) / 1000;
        // A hand that stopped before letting go wants the view to stay put.
        if (seconds > 0.01 && event.timeStamp - last.t < 60) drive.current.turn += glideTurn((last.x - first.x) / seconds);
      }
      if (touches.size) { mode = 'rest'; rested = event.timeStamp; take(); } else { mode = 'idle'; hold = null; live.current.held = false; canvas.style.cursor = 'grab'; }
      invalidate();
      if (!tapped || busy()) return;
      const picked = pickAt(event);
      if (picked) latest.current.onPick(picked);
    };
    const onUp = (event: PointerEvent) => release(event, true);
    const onCancel = (event: PointerEvent) => release(event, false);
    const onLeave = () => { if (hover.current) { hover.current = null; invalidate(); } };
    const onWheel = (event: WheelEvent) => {
      if (busy()) return;
      const pinch = event.ctrlKey;
      const step = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const before = drive.current.zoom;
      let next = zoomLook(before, Math.exp(-Math.max(-120, Math.min(120, step)) * (pinch ? 0.01 : 0.0016)), place());
      // Scrolling stops at the framed view and hands the page back; a pinch may go further out.
      if (!pinch && step > 0) next = Math.max(Math.min(before, 1), next);
      if (next === before && !pinch) return;
      event.preventDefault();
      if (next !== before) {
        const [ox, oy] = fromMiddle(event.clientX, event.clientY);
        const closer = 1 - before / next;
        const { turn, tilt, panX, panZ } = drive.current;
        slide({ turn, tilt, zoom: before, panX, panZ }, -ox * closer, -oy * closer);
        drive.current.zoom = next;
        // Back at the framed view, the building is back in the middle too.
        if (next <= 1) Object.assign(drive.current, { panX: 0, panZ: 0 });
      }
      invalidate();
    };
    const onMenu = (event: Event) => event.preventDefault();
    const onKey = (event: KeyboardEvent) => {
      if (event.target !== keys || busy() || event.metaKey || event.ctrlKey || event.altKey) return;
      const now = drive.current;
      const turnBy: Record<string, [number, number]> = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -50], ArrowDown: [0, 50] };
      if (turnBy[event.key]) Object.assign(now, dragLook(now, ...turnBy[event.key], place()));
      else if (event.key === '+' || event.key === '=') now.zoom = zoomLook(now.zoom, 1.25, place());
      else if (event.key === '-') now.zoom = zoomLook(now.zoom, 0.8, place());
      else if (event.key === '0') Object.assign(now, straight());
      else return;
      event.preventDefault();
      invalidate();
    };
    const keys = canvas.closest<HTMLElement>('.tower-building');
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onMenu);
    keys?.addEventListener('keydown', onKey);
    return () => {
      canvas.style.cursor = '';
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onMenu);
      keys?.removeEventListener('keydown', onKey);
      live.current.held = false;
    };
  }, [active, camera, drive, gl, invalidate, layout, reduceMotion, world]);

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
      const room = tag.dataset.common ? layout.floors[index]?.commons.find((c) => c.id === tag.dataset.common) : layout.floors[index]?.rooms.find((r) => r.id === tag.dataset.room);
      if (!room) { tag.style.visibility = 'hidden'; continue; }
      spot.set(room.x, floorY(index) + 1.9, room.z).project(camera);
      const x = (spot.x * 0.5 + 0.5) * size.width;
      const y = (-spot.y * 0.5 + 0.5) * size.height;
      const clear = spot.z < 1 && x > 18 && x < size.width - 18 && y > 60 && y < size.height - 20 && !taken.some(([tx, ty]) => Math.abs(tx - x) < (tag.dataset.common ? 74 : 56) && Math.abs(ty - y) < 30);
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
    if (now.dive >= 1) now.hallLook = { turn: shortTurn(now.turn), tilt: now.tilt, zoom: now.zoom, panX: 0, panZ: 0 };
    else if (now.dive <= 0) now.hallLook = straight();
    const rideGoal = settle(want.ride);
    if (reduceMotion) {
      Object.assign(now, { ride: rideGoal, stop: want.stop, turn: want.turn, tilt: want.tilt, zoom: want.zoom, panX: want.panX, panZ: want.panZ, dive: inside ? 1 : 0, enter: entering ? 1 : 0 });
    } else {
      now.ride = Math.abs(rideGoal - now.ride) < 0.001 ? rideGoal : THREE.MathUtils.damp(now.ride, rideGoal, 4.6, dt);
      now.stop = Math.abs(want.stop - now.stop) < 0.001 ? want.stop : THREE.MathUtils.damp(now.stop, want.stop, 4.2, dt);
      // Close behind the hand while it holds, then a soft glide to rest.
      const follow = now.held ? 20 : 6.5;
      for (const key of LOOK_KEYS) now[key] = Math.abs(want[key] - now[key]) < 0.0005 ? want[key] : THREE.MathUtils.damp(now[key], want[key], follow, dt);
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
    aim.current.copy(p.look);
    if (camera.fov !== p.fov || camera.near !== 0.08) { camera.fov = p.fov; camera.near = 0.08; camera.far = 900; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    gl.toneMappingExposure = 1.16;
    placeTags(floorIndex, now.dive === 0 && now.ride > 0.9 && Math.abs(ride - floorIndex) < 0.2);

    if (entering && now.enter === 1 && !now.entered) { now.entered = true; latest.current.onEntered(); }
    const moving = now.ride !== rideGoal || now.stop !== want.stop || LOOK_KEYS.some((key) => now[key] !== want[key]) || now.dive !== (inside ? 1 : 0) || (entering && now.enter < 1);
    if (moving) invalidate();
  });

  return null;
}
