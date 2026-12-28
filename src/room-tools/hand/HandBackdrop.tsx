// Puts the live camera picture behind the 3D room, so the room stands in front of the visitor.
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import type { ToolSceneProps } from '../contract';
import { coverFit } from './rules';
import { useHand } from './store';

const isBackdrop = (object: THREE.Object3D) => /studio_?backdrop/i.test(object.name);

export function HandBackdrop({ root, studio }: Pick<ToolSceneProps, 'root' | 'studio'>) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const { phase, hidden, mirrored, video, frame } = useHand();
  const shown = phase === 'on' && !hidden ? video : undefined;

  useEffect(() => {
    if (!shown || !frame) return;
    const picture = new THREE.VideoTexture(shown);
    picture.colorSpace = THREE.SRGBColorSpace;
    const place = () => {
      // The canvas runs on under the glass panel, so the picture is fitted to the part people see.
      const all = gl.domElement.getBoundingClientRect(), seen = frame.getBoundingClientRect();
      const fit = coverFit({ width: shown.videoWidth, height: shown.videoHeight }, seen, mirrored);
      const wide = all.width / fit.width, tall = all.height / fit.height;
      const left = (all.left - seen.left - fit.left) / fit.width, top = (all.top - seen.top - fit.top) / fit.height;
      picture.repeat.set(mirrored ? -wide : wide, tall);
      picture.offset.set(mirrored ? 1 - left : left, 1 - top - tall);
      invalidate();
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(gl.domElement);
    watch.observe(frame);
    shown.addEventListener('resize', place);
    const away: THREE.Object3D[] = [];
    root.traverse((object) => { if (object.visible && isBackdrop(object)) { object.visible = false; away.push(object); } });
    scene.background = picture;
    return () => {
      watch.disconnect();
      shown.removeEventListener('resize', place);
      scene.background = studio.look.sky;
      away.forEach((object) => { object.visible = true; });
      picture.dispose();
      invalidate();
    };
  }, [frame, gl, invalidate, mirrored, root, scene, shown, studio]);
  return null;
}
