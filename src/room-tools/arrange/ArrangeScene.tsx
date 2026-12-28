// Picking up furniture in the 3D room, by mouse or finger.
//
// The room's OrbitControls listens on the canvas itself. This listens one step further out, in the
// capture phase, so it sees every press first and decides who owns it:
//   - a press on a piece is kept here and never reaches the orbit controls;
//   - the chosen piece can be picked up by its frame even where a wall hides it;
//   - a press anywhere else goes through untouched, so empty space still orbits;
//   - a second finger ends any furniture drag and hands both fingers over for a pinch.
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { ToolSceneProps } from '../contract';
import { findProblems, moveOf, placeFootprint, slideMove, snapMove, type Move } from './layout';
import { arrangedRoom } from './room';
import { arrangeStore, cancelDrag, dragPiece, endDrag, selectPiece, useArrange } from './store';

/** Pixels a press may wander and still be a tap. */
const TAP = { mouse: 4, touch: 9 };
/** A chair is about 17 px wide on a phone, so a finger landing just beside a piece still counts. */
const FINGER = 8;
const AROUND = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
const FRAME = 0.04;

interface Held { pointer: number; id: string; x: number; y: number; slop: number; moving: boolean; from: Move; grab: THREE.Vector3; plane: THREE.Plane; press: PointerEvent }

export default function ArrangeScene({ root, building, roomId }: ToolSceneProps) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const model = useMemo(() => arrangedRoom(root, building), [root, building]);

  useEffect(() => {
    const canvas = gl.domElement, outer = canvas.parentElement;
    if (!outer) return;
    const owner = new Map(model.pieces.flatMap((piece) => piece.nodes.map((node) => [node, piece.id] as const)));
    const ray = new THREE.Raycaster(), at = new THREE.Vector2(), hitPoint = new THREE.Vector3();
    const down = new Set<number>();
    let held: Held | null = null;
    /** A press on empty space that may turn out to be a tap, which lets go of the chosen piece. */
    let empty: { pointer: number; x: number; y: number; slop: number } | null = null;

    const aim = (x: number, y: number) => {
      const box = canvas.getBoundingClientRect();
      camera.updateMatrixWorld();
      ray.setFromCamera(at.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2), camera);
    };
    /** The piece in plain sight at this spot. A wall in front of it wins. */
    const pieceAt = (x: number, y: number) => {
      aim(x, y);
      const hit = ray.intersectObject(root, true)[0];
      for (let node: THREE.Object3D | null = hit?.object ?? null; node; node = node.parent) {
        const id = owner.get(node);
        if (id) return { id, point: hit.point };
      }
      return null;
    };
    /** The chosen piece, even behind a wall: its frame shows through, so this is a press on it. */
    const chosenAt = (x: number, y: number) => {
      const chosen = model.pieces.find(({ id }) => id === arrangeStore.get().selected);
      if (!chosen) return null;
      aim(x, y);
      const hit = ray.intersectObjects(chosen.nodes, true)[0];
      return hit ? { id: chosen.id, point: hit.point } : null;
    };
    const find = (event: PointerEvent) => {
      for (const [x, y] of event.pointerType === 'mouse' ? AROUND.slice(0, 1) : AROUND) {
        const spot = [event.clientX + x * FINGER, event.clientY + y * FINGER] as const;
        const found = pieceAt(...spot) ?? chosenAt(...spot);
        if (found) return found;
      }
      return null;
    };
    const point = (style: string) => { canvas.style.cursor = style; };

    const onDown = (event: PointerEvent) => {
      if (event.target !== canvas) return;
      if (event === replayed) return;
      down.add(event.pointerId);
      if (held) {
        // Two fingers are always a pinch: put the piece back and let the orbit controls have both.
        event.stopPropagation();
        const { press, pointer } = held;
        held = null;
        cancelDrag();
        point('');
        if (event.pointerType !== 'touch') return;
        const first = last.get(pointer) ?? press;
        for (const finger of [first, event]) {
          replayed = new PointerEvent('pointerdown', {
            pointerId: finger.pointerId, pointerType: 'touch', isPrimary: finger.isPrimary, button: 0, buttons: 1, bubbles: true, cancelable: true,
            clientX: finger.clientX, clientY: finger.clientY, screenX: finger.screenX, screenY: finger.screenY,
          });
          canvas.dispatchEvent(replayed);
        }
        replayed = null;
        return;
      }
      empty = null;
      // Right and middle buttons, and Shift or Ctrl with the left, slide the room.
      if (down.size > 1 || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const slop = event.pointerType === 'mouse' ? TAP.mouse : TAP.touch;
      const found = find(event);
      if (!found) { empty = { pointer: event.pointerId, x: event.clientX, y: event.clientY, slop }; return; }
      event.stopPropagation();
      selectPiece(found.id);
      canvas.setPointerCapture(event.pointerId);
      last.clear();
      held = {
        pointer: event.pointerId, id: found.id, x: event.clientX, y: event.clientY, slop, moving: false, press: event,
        from: moveOf(arrangeStore.get().layout, found.id),
        grab: found.point.clone(),
        // Level with the spot that was grabbed, so that spot stays under the finger.
        plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -found.point.y),
      };
      if (event.pointerType === 'mouse') point('grabbing');
    };
    /** The latest place of the finger holding a piece. */
    const last = new Map<number, PointerEvent>();
    let replayed: PointerEvent | null = null;

    const onMove = (event: PointerEvent) => {
      if (!held) {
        if (event.pointerType === 'mouse' && !event.buttons && event.target === canvas) point(find(event) ? 'grab' : '');
        return;
      }
      if (event.pointerId !== held.pointer) return;
      event.stopPropagation();
      last.set(event.pointerId, event);
      if (!held.moving && Math.hypot(event.clientX - held.x, event.clientY - held.y) <= held.slop) return;
      held.moving = true;
      aim(event.clientX, event.clientY);
      // Pointing above the horizon there is no floor to follow, so the piece waits where it is.
      if (!ray.ray.intersectPlane(held.plane, hitPoint)) return;
      const { plan, layout } = arrangeStore.get();
      if (!plan) return;
      const { from, grab, id } = held;
      const home = plan.pieces.find((piece) => piece.id === id);
      if (!home) return;
      const to = snapMove(plan, layout, id, { dx: from.dx + hitPoint.x - grab.x, dz: from.dz + hitPoint.z - grab.z, turn: from.turn });
      // Where the floor ends or a wall begins, a piece slides along the edge instead of leaving or vanishing into it.
      const next = slideMove(plan, home, moveOf(layout, id), to);
      if (next) dragPiece(id, next);
    };
    const finish = (event: PointerEvent, keep: boolean) => {
      down.delete(event.pointerId);
      if (empty?.pointer === event.pointerId) {
        if (keep && Math.hypot(event.clientX - empty.x, event.clientY - empty.y) <= empty.slop) selectPiece();
        empty = null;
      }
      if (held?.pointer !== event.pointerId) return;
      event.stopPropagation();
      held = null;
      if (keep) endDrag(); else cancelDrag();
      point('');
    };
    const onUp = (event: PointerEvent) => finish(event, true);
    const onCancel = (event: PointerEvent) => finish(event, false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !held) return;
      held = null;
      cancelDrag();
      point('');
    };

    outer.addEventListener('pointerdown', onDown, true);
    outer.addEventListener('pointermove', onMove, true);
    outer.addEventListener('pointerup', onUp, true);
    outer.addEventListener('pointercancel', onCancel, true);
    // Comes after pointerup, so it only matters when the browser takes the pointer away.
    outer.addEventListener('lostpointercapture', onCancel, true);
    window.addEventListener('keydown', onKey);
    return () => {
      outer.removeEventListener('pointerdown', onDown, true);
      outer.removeEventListener('pointermove', onMove, true);
      outer.removeEventListener('pointerup', onUp, true);
      outer.removeEventListener('pointercancel', onCancel, true);
      outer.removeEventListener('lostpointercapture', onCancel, true);
      window.removeEventListener('keydown', onKey);
      if (held) cancelDrag();
      point('');
    };
  }, [camera, gl, model, root]);

  const { room, plan, layout, selected } = useArrange();
  const open = room === roomId ? plan : undefined;
  const troubled = useMemo(() => new Set(open ? findProblems(open, layout).flatMap(({ id, other }) => (other ? [id, other] : [id])) : []), [open, layout]);
  const marked = open?.pieces.filter((piece) => piece.id === selected || troubled.has(piece.id)) ?? [];
  useEffect(() => { invalidate(); }, [invalidate, layout, selected, troubled]);
  useEffect(() => () => invalidate(), [invalidate]);
  return (
    <>
      {marked.map((piece) => {
        const { x, z, hx, hz, angle, high = 1 } = placeFootprint(piece, moveOf(layout, piece.id));
        const color = troubled.has(piece.id) ? '#ff525e' : '#2ee6a2';
        const w = hx * 2 + FRAME * 2, d = hz * 2 + FRAME * 2;
        return (
          <group key={piece.id} position={[x, model.floorY, z]} rotation={[0, angle, 0]}>
            <mesh position={[0, high / 2 + 0.01, 0]}>
              <boxGeometry args={[hx * 2 + 0.02, high + 0.02, hz * 2 + 0.02]} />
              <meshBasicMaterial color={color} transparent opacity={piece.id === selected ? 0.3 : 0.18} depthWrite={false} />
            </mesh>
            {/* A frame on the floor, drawn over everything so it shows behind walls too. */}
            {([[0, -hz - FRAME / 2, w, FRAME], [0, hz + FRAME / 2, w, FRAME], [-hx - FRAME / 2, 0, FRAME, d], [hx + FRAME / 2, 0, FRAME, d]] as const).map(([px, pz, sx, sz], i) => (
              <mesh key={i} position={[px, 0.02, pz]} renderOrder={5}>
                <boxGeometry args={[sx, 0.01, sz]} />
                <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
              </mesh>
            ))}
          </group>
        );
      })}
    </>
  );
}
