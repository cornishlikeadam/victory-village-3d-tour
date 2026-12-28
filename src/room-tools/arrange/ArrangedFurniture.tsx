// Keeps the furniture where the visitor put it, whichever tool is open. The Arrange tool only
// changes the store; this is the one place that moves anything in the model.
import { useThree } from '@react-three/fiber';
import { useLayoutEffect } from 'react';
import type { ToolSceneProps } from '../contract';
import { layoutFromHash } from './layout';
import { arrangedRoom } from './room';
import { arrangeStore, cancelDrag, openRoom } from './store';

export function ArrangedFurniture({ root, roomId, building }: ToolSceneProps) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);

  // Before the first picture, so a saved room never jumps into place.
  useLayoutEffect(() => {
    const room = arrangedRoom(root, building);
    let shown: object | undefined;
    const draw = () => {
      const { room: open, layout } = arrangeStore.get();
      if (open !== roomId || layout === shown) return;
      shown = layout;
      room.apply(layout);
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
    const open = () => openRoom(roomId, room.plan, layoutFromHash(window.location.hash));
    const stop = arrangeStore.subscribe(draw);
    open();
    draw();
    window.addEventListener('hashchange', open);
    return () => {
      window.removeEventListener('hashchange', open);
      stop();
      cancelDrag();
      // Rooms can share one loaded model, so the next one must find it as it was.
      room.restore();
    };
  }, [building, gl, invalidate, root, roomId]);
  return null;
}
