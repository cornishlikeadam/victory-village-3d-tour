// On foot through the halls, lobbies, common rooms and the ground outside, at eye
// height and real scale. The page owns the route; this reports where the visitor is.
// It draws only while something moves.
import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as THREE from 'three';
import type { BuildingLayout } from './layout';
import { loadBakedRooms } from './models';
import { nearestSpot, placeAt, stepTo, walkStart, type PlacedCommon } from './commons';
import { TowerWorld } from './world';

const EYE = 1.66;
const PACE = 2.1; // metres a second, a relaxed walk
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The walking keys need the picture focused. Someone moving through the page by keyboard keeps their place. */
function focusStage(host: HTMLElement) {
  const on = document.activeElement;
  if (document.hasFocus() && (!on || on === document.body || !on.matches(':focus-visible'))) host.focus({ preventScroll: true });
}

export interface Stand { x: number; z: number; heading: number; tilt: number }
export interface WalkHandle { stand: () => Stand; goTo: (x: number, z: number) => void }

export const WalkStage = forwardRef<WalkHandle, {
  layout: BuildingLayout; floorIndex: number; placeId?: string; /** An exact spot to start from: x, z, heading. */ spot?: [number, number, number]; /** Changes when the visitor asks for a place again. */ trip: number;
  reduce: boolean; label: string;
  onPlace: (place: PlacedCommon | undefined) => void; onRoom: (roomId: string) => void; onMove?: (at: Stand) => void; onLoaded?: () => void; onLoadError?: () => void;
}>(function WalkStage(props, handle) {
  const { layout, floorIndex, placeId, trip, label } = props;
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const api = useRef<{ jump: (floorIndex: number, placeId?: string, spot?: [number, number, number]) => void; stand: () => Stand; goTo: (x: number, z: number) => void } | null>(null);
  const [failed, setFailed] = useState(false);
  const last = useRef<(Stand & { index: number }) | null>(null);
  useImperativeHandle(handle, () => ({ stand: () => api.current?.stand() ?? { x: 0, z: 0, heading: 0, tilt: 0 }, goTo: (x, z) => api.current?.goTo(x, z) }), []);

  useEffect(() => {
    const host = box.current;
    if (!host) return;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab';
    let gl: THREE.WebGLRenderer;
    try { gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { setFailed(true); return; }
    host.prepend(canvas);
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.16;
    gl.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    gl.setClearColor('#12100e');
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(68, 1, 0.08, 900);
    const world = new TowerWorld(layout, true);
    scene.add(world.root);

    const me = { x: 0, z: 0, heading: 0, tilt: 0.04, turnGoal: 0, tiltGoal: 0.04 };
    let index = latest.current.floorIndex;
    let target: { x: number; z: number } | null = null;
    let under: string | null | undefined;
    let alive = true, frame = 0, before = 0;
    const keys = new Set<string>();
    const push = { x: 0, y: 0 };

    const wake = () => { if (!frame && alive) { before = performance.now(); frame = requestAnimationFrame(tick); } };
    const draw = () => {
      const floor = layout.floors[index];
      const place = placeAt(floor.commons, me.x, me.z);
      if ((place?.id ?? null) !== under) { under = place?.id ?? null; latest.current.onPlace(place); }
      latest.current.onMove?.(me);
      world.standOn(index, floor.level === 1 || Boolean(place?.outdoor));
      const y = world.y(index) + EYE;
      camera.position.set(me.x, y, me.z);
      camera.lookAt(me.x + Math.sin(me.heading), y - Math.tan(me.tilt), me.z + Math.cos(me.heading));
      gl.render(scene, camera);
    };
    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.05, (now - before) / 1000);
      before = now;
      const down = (...names: string[]) => names.some((k) => keys.has(k));
      const forward = clamp((down('w', 'arrowup') ? 1 : 0) - (down('s', 'arrowdown') ? 1 : 0) - push.y, -1, 1);
      const side = clamp((down('d') ? 1 : 0) - (down('a') ? 1 : 0) + push.x, -1, 1);
      me.turnGoal -= ((down('arrowright', 'e') ? 1 : 0) - (down('arrowleft', 'q') ? 1 : 0)) * dt * 1.9;
      const speed = PACE * (keys.has('shift') ? 1.9 : 1) * dt;
      let moving = Boolean(forward || side);
      if (moving) {
        target = null;
        const [sin, cos] = [Math.sin(me.heading), Math.cos(me.heading)];
        [me.x, me.z] = stepTo(layout.floors[index], [me.x, me.z], [me.x + (sin * forward - cos * side) * speed, me.z + (cos * forward + sin * side) * speed]);
      } else if (target) {
        const [dx, dz] = [target.x - me.x, target.z - me.z];
        const far = Math.hypot(dx, dz);
        const t = Math.min(1, latest.current.reduce ? 1 : (speed * 1.5) / Math.max(far, 1e-6));
        const [x, z] = stepTo(layout.floors[index], [me.x, me.z], [me.x + dx * t, me.z + dz * t]);
        if (t === 1 || Math.hypot(x - me.x, z - me.z) < speed * 0.3) target = null;
        [me.x, me.z] = [x, z];
        moving = Boolean(target);
      }
      const ease = latest.current.reduce ? 1 : 1 - Math.exp(-16 * dt);
      me.heading += (me.turnGoal - me.heading) * ease;
      me.tilt += (me.tiltGoal - me.tilt) * ease;
      draw();
      if (moving || keys.size || Math.abs(me.turnGoal - me.heading) > 0.0006 || Math.abs(me.tiltGoal - me.tilt) > 0.0006) { frame = requestAnimationFrame(tick); }
    };

    const jump = (next: number, id?: string, spot?: [number, number, number]) => {
      index = next;
      const near = spot && nearestSpot(layout.floors[index], spot[0], spot[1]);
      const at = near && spot ? { x: near[0], z: near[1], heading: spot[2] } : walkStart(layout.floors[index], id);
      Object.assign(me, { x: at.x, z: at.z, heading: at.heading, turnGoal: at.heading, tilt: 0.04, tiltGoal: 0.04 });
      target = null;
      under = undefined;
      wake();
    };
    api.current = { jump, stand: () => ({ x: me.x, z: me.z, heading: me.heading, tilt: me.tilt }), goTo: (x, z) => { target = { x, z }; me.turnGoal = me.heading + Math.atan2(Math.sin(Math.atan2(x - me.x, z - me.z) - me.heading), Math.cos(Math.atan2(x - me.x, z - me.z) - me.heading)); wake(); } };
    // A room marked as checked meanwhile rebuilds the building; stay where the visitor stood.
    const was = last.current;
    if (was && was.index === index) { Object.assign(me, was, { turnGoal: was.heading, tiltGoal: was.tilt }); wake(); } else jump(index, latest.current.placeId, latest.current.spot);
    focusStage(host);

    const size = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      gl.setSize(w, h, false);
      camera.aspect = w / h;
      // The panel covers one side; a tall phone needs a wider view to see the walls.
      camera.fov = w / h < 1 ? 76 : 66;
      camera.updateProjectionMatrix();
      wake();
    };
    const watch = new ResizeObserver(size);
    watch.observe(host);
    size();

    const types = [...new Set(layout.floors.flatMap((f) => f.rooms.flatMap((r) => (r.type ? [r.type] : []))))];
    loadBakedRooms(types).then((models) => {
      if (!alive) { models.forEach((m) => { m.solid.dispose(); m.walls.dispose(); }); return; }
      world.setModels(models);
      latest.current.onLoaded?.();
      wake();
    }).catch(() => { if (alive) latest.current.onLoadError?.(); });

    /* Looking with a finger or the mouse; a tap walks there or opens the door. */
    let hold: { id: number; x: number; y: number; turn: number; tilt: number; moved: boolean } | null = null;
    const ray = new THREE.Raycaster();
    const onDown = (e: PointerEvent) => {
      if (hold || (e.pointerType === 'mouse' && e.button !== 0)) return;
      hold = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: me.turnGoal, tilt: me.tiltGoal, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      host.focus({ preventScroll: true });
    };
    const onMove = (e: PointerEvent) => {
      if (!hold || hold.id !== e.pointerId) return;
      const [dx, dy] = [e.clientX - hold.x, e.clientY - hold.y];
      if (!hold.moved && Math.hypot(dx, dy) < 6) return;
      hold.moved = true;
      canvas.style.cursor = 'grabbing';
      me.turnGoal = hold.turn + dx * 0.0042;
      me.tiltGoal = clamp(hold.tilt - dy * 0.003, -0.9, 0.9);
      wake();
    };
    const onUp = (e: PointerEvent) => {
      if (!hold || hold.id !== e.pointerId) return;
      const tapped = !hold.moved && e.type === 'pointerup';
      hold = null;
      canvas.style.cursor = 'grab';
      if (!tapped) return;
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
      const ground = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -world.y(index)), new THREE.Vector3());
      const picked = world.pick(ray.ray, index, 0, index);
      const room = picked?.kind === 'room' ? layout.floors[index].rooms.find((o) => o.id === picked.roomId) : undefined;
      // The front of a room counts when it is met before the floor is.
      const first = picked && (!ground || picked.distance <= ground.distanceTo(ray.ray.origin));
      if (room && first && Math.hypot(room.door[0] - me.x, room.door[1] - me.z) < 9) { latest.current.onRoom(room.id); return; }
      if (ground && Math.hypot(ground.x - me.x, ground.z - me.z) < 40) { target = { x: ground.x, z: ground.z }; wake(); }
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);

    const WALK_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift']);
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      // macOS sends no key-up for letters let go while Command is down.
      if (key === 'meta') keys.clear();
      if (e.target !== host || !WALK_KEYS.has(key) || e.metaKey || e.ctrlKey || e.altKey) return;
      keys.add(key);
      if (key !== 'shift') { e.preventDefault(); wake(); }
    };
    const onKeyUp = (e: KeyboardEvent) => { keys.delete(e.key.toLowerCase()); };
    const letGo = () => { keys.clear(); push.x = 0; push.y = 0; };
    host.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', letGo);
    host.addEventListener('blur', letGo);

    /* The thumb stick. */
    const pad = stick.current;
    let thumb: number | null = null;
    const lean = (e: PointerEvent) => {
      if (!pad) return;
      const r = pad.getBoundingClientRect();
      const [dx, dy] = [(e.clientX - r.left - r.width / 2) / (r.width / 2), (e.clientY - r.top - r.height / 2) / (r.height / 2)];
      const len = Math.max(1, Math.hypot(dx, dy));
      push.x = Math.abs(dx) < 0.14 ? 0 : dx / len;
      push.y = Math.abs(dy) < 0.14 ? 0 : dy / len;
      pad.style.setProperty('--sx', `${(dx / len) * 28}px`);
      pad.style.setProperty('--sy', `${(dy / len) * 28}px`);
      wake();
    };
    const padDown = (e: PointerEvent) => { if (thumb !== null) return; thumb = e.pointerId; try { pad?.setPointerCapture(e.pointerId); } catch { /* gone */ } keepWalking(); lean(e); };
    const padMove = (e: PointerEvent) => { if (thumb === e.pointerId) lean(e); };
    const padUp = (e: PointerEvent) => { if (thumb !== e.pointerId) return; thumb = null; push.x = 0; push.y = 0; pad?.style.setProperty('--sx', '0px'); pad?.style.setProperty('--sy', '0px'); };
    /** While the stick is held the loop must not fall asleep between moves. */
    const keepWalking = () => { if (thumb === null || !alive) return; wake(); requestAnimationFrame(keepWalking); };
    pad?.addEventListener('pointerdown', padDown);
    pad?.addEventListener('pointermove', padMove);
    pad?.addEventListener('pointerup', padUp);
    pad?.addEventListener('pointercancel', padUp);

    const lost = (e: Event) => { if (canvas.isConnected) { e.preventDefault(); setFailed(true); } };
    canvas.addEventListener('webglcontextlost', lost);
    return () => {
      alive = false;
      last.current = { x: me.x, z: me.z, heading: me.heading, tilt: me.tilt, index };
      cancelAnimationFrame(frame);
      watch.disconnect();
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', letGo);
      host.removeEventListener('keydown', onKey);
      host.removeEventListener('blur', letGo);
      pad?.removeEventListener('pointerdown', padDown);
      pad?.removeEventListener('pointermove', padMove);
      pad?.removeEventListener('pointerup', padUp);
      pad?.removeEventListener('pointercancel', padUp);
      canvas.remove();
      world.dispose();
      gl.dispose();
      gl.forceContextLoss();
      api.current = null;
    };
  }, [layout]);

  // Another place in the list, or another floor.
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } api.current?.jump(floorIndex, placeId, latest.current.spot); if (box.current) focusStage(box.current); }, [floorIndex, placeId, trip]);

  return (
    <div ref={box} className="walk-stage" tabIndex={0} role="group" aria-label={`${label}. W, A, S and D or the up and down arrows walk, the left and right arrows turn.`}>
      {failed && <p className="walk-failed" role="alert">The 3D view stopped. Reload the page to start it again.</p>}
      <div ref={stick} className="walk-stick" aria-hidden="true"><i /></div>
    </div>
  );
});
