import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Imperative OrbitControls (three examples) — avoids pulling drei/three-stdlib
 * into the mobile bundle and supports frameloop="demand" invalidation.
 */
export function VControls({
  enableDamping = false,
  target = [0, 0, 0],
  onChange,
  minDistance,
  maxDistance,
  controlsRef,
  lockTarget = false,
  level = false,
}: {
  enableDamping?: boolean;
  target?: [number, number, number];
  onChange?: () => void;
  minDistance?: number;
  maxDistance?: number;
  lockTarget?: boolean;
  level?: boolean;
  /** Receives the live controls (e.g. so a camera flight can move the target). */
  controlsRef?: React.MutableRefObject<OrbitControls | null>;
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useMemo(() => new OrbitControls(camera, gl.domElement), [camera, gl]);

  useEffect(() => {
    controls.enableDamping = enableDamping;
    controls.enablePan = !lockTarget;
    if (level) controls.minPolarAngle = controls.maxPolarAngle = Math.PI / 2;
    controls.dampingFactor = 0.08;
    if (minDistance !== undefined) controls.minDistance = minDistance;
    if (maxDistance !== undefined) controls.maxDistance = maxDistance;
    if (controlsRef) controlsRef.current = controls;
    const handleChange = () => {
      invalidate();
      onChange?.();
    };
    controls.addEventListener('change', handleChange);
    controls.update();
    invalidate();
    return () => {
      controls.removeEventListener('change', handleChange);
      if (controlsRef && controlsRef.current === controls) controlsRef.current = null;
      controls.dispose();
    };
  }, [controls, controlsRef, enableDamping, invalidate, level, lockTarget, maxDistance, minDistance, onChange]);

  const tx = target[0];
  const ty = target[1];
  const tz = target[2];
  useEffect(() => {
    controls.target.set(tx, ty, tz);
    controls.update();
    invalidate();
  }, [controls, invalidate, tx, ty, tz]);

  useFrame(() => {
    if (enableDamping && controls.enabled && controls.update()) {
      invalidate();
    }
  });

  return null;
}
