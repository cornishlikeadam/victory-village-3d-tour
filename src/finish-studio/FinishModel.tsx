// React Three Fiber bridge: put a loaded GLB scene in a <Canvas>, wired to a
// FinishState. Works with frameloop="demand" and only asks for frames while a
// light or the camera is moving, so an idle room costs a phone nothing.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { FinishState } from './state';
import type { FinishProfiles } from './profiles';
import type { CameraView } from './surfaces';
import { createFinishStudio, prepareModel, type FinishStudio, type StudioInfo } from './studio';
import { FINISH_PROFILES } from './profileRegistry';

const FLIGHT_SECONDS = 0.9;
const smooth = (t: number) => t * t * (3 - 2 * t);

export interface FinishModelProps {
  /** A loaded GLB scene. It is cloned; the original is never changed. */
  scene: THREE.Object3D;
  state: FinishState;
  profiles?: FinishProfiles;
  /** Change this to fly back to `state.view` after the visitor has orbited away. */
  viewTick?: number;
  /** Lights and camera jump instead of easing. */
  reduceMotion?: boolean;
  onReady?: (info: StudioInfo) => void;
  /** Drawn in the same scene, for tools that work on the open room. */
  extras?: (room: { root: THREE.Object3D; studio: FinishStudio }) => ReactNode;
}

export function FinishModel({ scene: source, state, profiles = FINISH_PROFILES, viewTick = 0, reduceMotion = false, onReady, extras }: FinishModelProps) {
  const { root, studio } = useMemo(() => {
    const model = prepareModel(source);
    return { root: model.root, studio: createFinishStudio(model, { profiles }) };
  }, [source, profiles]);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const set = useThree((s) => s.set);
  const controls = useRef<OrbitControls | null>(null);
  const flight = useRef<{ from: CameraView; to: CameraView; t: number } | null>(null);
  const framed = useRef<object | null>(null);
  const aspect = useRef(1);
  aspect.current = size.width / Math.max(size.height, 1);
  const ready = useRef(onReady);
  ready.current = onReady;

  // A small neutral light box, so gloss has something to reflect.
  useLayoutEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const box = new RoomEnvironment();
    const target = generator.fromScene(box, 0.04);
    scene.environment = target.texture;
    return () => {
      scene.environment = null;
      target.dispose();
      box.dispose();
      generator.dispose();
    };
  }, [gl, scene]);

  // The sun's shadow map is redrawn only while the light moves, not every frame.
  useLayoutEffect(() => {
    const { enabled, autoUpdate, type } = gl.shadowMap;
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => { Object.assign(gl.shadowMap, { enabled, autoUpdate, type }); };
  }, [gl, studio]);

  useLayoutEffect(() => {
    scene.background = studio.look.sky;
    return () => { scene.background = null; };
  }, [scene, studio]);

  useLayoutEffect(() => {
    studio.apply(state);
    invalidate();
  }, [studio, state, invalidate]);
  useEffect(() => () => studio.dispose(), [studio]);

  useLayoutEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    orbit.enableDamping = !reduceMotion;
    orbit.dampingFactor = 0.09;
    // Two fingers slide the room as well as zoom it.
    orbit.enablePan = true;
    orbit.panSpeed = 0.8;
    orbit.zoomSpeed = 0.8;
    orbit.minDistance = 0.8;
    orbit.maxDistance = 26;
    orbit.minPolarAngle = 0.12;
    orbit.maxPolarAngle = Math.PI * 0.49;
    // The visitor's hand always wins over a camera flight.
    const cancel = () => {
      flight.current = null;
      // The library turns by share of the picture's height, which is twitchy on a short phone stage. This is per pixel.
      orbit.rotateSpeed = (0.0055 * gl.domElement.clientHeight) / (2 * Math.PI);
    };
    // Sliding stops at the room's own edges, so it can never be pushed off the picture.
    const room = new THREE.Box3().setFromObject(root);
    const kept = new THREE.Vector3();
    const redraw = () => {
      if (!flight.current && !room.isEmpty()) {
        room.clampPoint(orbit.target, kept).sub(orbit.target);
        if (kept.lengthSq() > 1e-8) { orbit.target.add(kept); camera.position.add(kept); }
      }
      invalidate();
    };
    orbit.addEventListener('start', cancel);
    orbit.addEventListener('change', redraw);
    if (controls.current) orbit.target.copy(controls.current.target);
    controls.current = orbit;
    // Where React Three Fiber keeps the controls in charge, for tools that turn the room themselves.
    set({ controls: orbit as unknown as THREE.EventDispatcher });
    return () => {
      set({ controls: null });
      orbit.removeEventListener('start', cancel);
      orbit.removeEventListener('change', redraw);
      orbit.dispose();
    };
  }, [camera, gl, invalidate, reduceMotion, root, set]);

  useLayoutEffect(() => {
    const orbit = controls.current;
    if (!orbit || !(camera instanceof THREE.PerspectiveCamera)) return;
    const to = studio.view(state.view, camera.fov, aspect.current);
    if (framed.current !== studio || reduceMotion) {
      framed.current = studio;
      flight.current = null;
      camera.position.copy(to.position);
      orbit.target.copy(to.target);
      orbit.update();
    } else {
      flight.current = { from: { position: camera.position.clone(), target: orbit.target.clone() }, to, t: 0 };
    }
    invalidate();
  }, [camera, invalidate, reduceMotion, state.view, studio, viewTick]);

  useEffect(() => { ready.current?.(studio.info); }, [studio]);

  useFrame((_, dt) => {
    const orbit = controls.current;
    let moving = studio.step(dt, reduceMotion);
    // <Canvas> switches shadows back to its own `shadows` prop whenever its parent
    // re-renders, which is on every finish change, so claim them again before drawing.
    if (!gl.shadowMap.enabled || moving) gl.shadowMap.needsUpdate = true;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.toneMappingExposure = studio.look.exposure;
    scene.environmentIntensity = studio.look.environment;
    const fly = flight.current;
    if (fly && orbit) {
      fly.t = Math.min(1, fly.t + Math.min(dt, 0.05) / FLIGHT_SECONDS);
      const k = smooth(fly.t);
      camera.position.lerpVectors(fly.from.position, fly.to.position, k);
      orbit.target.lerpVectors(fly.from.target, fly.to.target, k);
      if (fly.t === 1) {
        // Land exactly on the view, so flying there and opening there look the same.
        camera.position.copy(fly.to.position);
        orbit.target.copy(fly.to.target);
        flight.current = null;
      }
      moving = true;
    }
    if (orbit?.update()) moving = true;
    if (moving) invalidate();
  });

  return (
    <>
      <primitive object={studio.lights} />
      <primitive object={root} />
      {extras?.({ root, studio })}
    </>
  );
}
