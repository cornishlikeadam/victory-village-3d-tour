import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import type { ToolSceneProps } from '../contract';
import { bearingOf, sunInRoom } from './bearing';
import { createSunRig, type SunRig } from './rig';
import { sunOn } from './solar';
import { sunStore } from './store';

export default function SunScene({ root, studio, building, placed }: ToolSceneProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const rig = useRef<SunRig | null>(null);
  const yaw = placed?.yaw;

  useLayoutEffect(() => {
    const own = createSunRig(scene, root, studio);
    rig.current = own;
    const update = () => {
      const { day, minutes } = sunStore.get();
      const sun = sunOn(day, minutes);
      own.update(yaw === undefined ? null : sunInRoom(sun, building, yaw), sun.altitude);
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
    sunStore.set({ windows: yaw === undefined ? [] : [...new Set(own.panes.map((p) => bearingOf(p.out, building, yaw)))] });
    update();
    const stop = sunStore.subscribe(update);
    return () => {
      stop();
      rig.current = null;
      own.dispose();
      sunStore.set({ windows: undefined });
      if (scene.background === own.look.background) scene.background = studio.look.sky;
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
  }, [building, gl, invalidate, root, scene, studio, yaw]);

  // Drawing here, after every other frame callback, means the studio's exposure and
  // reflections can be set aside for this picture and are back in place on the next one.
  useFrame(({ gl: renderer, scene: world, camera }) => {
    const look = rig.current?.look;
    if (look) {
      world.background = look.background;
      world.environmentIntensity = look.reflections;
      renderer.toneMappingExposure = look.exposure;
    }
    renderer.render(world, camera);
  }, 1);
  return null;
}
