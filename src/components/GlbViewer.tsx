import { Canvas, useLoader, useThree } from '@react-three/fiber';
import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { VControls } from './VControls';

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGL2RenderingContext && c.getContext('webgl2')) || Boolean(c.getContext('webgl'));
  } catch {
    return false;
  }
}

class GlbErrorBoundary extends Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function isBackdropName(name: string): boolean {
  return /studio_backdrop_plane|backdrop|ground_plane/i.test(name);
}

/**
 * Orbit viewer for a room's dollhouse GLB.
 * Auto-frames the apartment bounding box (ignoring/shrinking any large studio
 * backdrop plane so the unit fills the viewport) and supports Meshopt GLBs.
 */
function Model({ url, onReady }: { url: string; onReady: () => void }) {
  const gltf = useLoader(GLTFLoader, url, (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder);
  });
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const framedUrl = useRef<string>('');
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  const { scene, center, boxSize } = useMemo(() => {
    const root = gltf.scene;
    root.updateMatrixWorld(true);

    const unitBox = new THREE.Box3();
    const fullBox = new THREE.Box3();
    const backdropMeshes: THREE.Object3D[] = [];

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      mesh.geometry.computeBoundingBox();
      const gbox = mesh.geometry.boundingBox;
      if (!gbox) return;
      const worldBox = gbox.clone().applyMatrix4(mesh.matrixWorld);
      fullBox.union(worldBox);
      if (isBackdropName(mesh.name)) {
        backdropMeshes.push(mesh);
      } else {
        unitBox.union(worldBox);
      }
    });

    const effectiveBox = unitBox.isEmpty() ? fullBox : unitBox;
    const c = effectiveBox.isEmpty() ? new THREE.Vector3() : effectiveBox.getCenter(new THREE.Vector3());
    const s = effectiveBox.isEmpty() ? new THREE.Vector3(6, 2.5, 6) : effectiveBox.getSize(new THREE.Vector3());

    // Shrink any oversized runtime backdrop plane around the apartment footprint.
    for (const bm of backdropMeshes) {
      const m = bm as THREE.Mesh;
      m.geometry.computeBoundingBox();
      const gb = m.geometry.boundingBox;
      if (!gb) continue;
      const gSize = gb.getSize(new THREE.Vector3());
      const w = Math.max(gSize.x * Math.abs(m.scale.x), 0.01);
      const d = Math.max(gSize.z * Math.abs(m.scale.z), 0.01);
      if (w > s.x * 1.35 || d > s.z * 1.35) {
        const targetW = s.x + 0.8;
        const targetD = s.z + 0.8;
        m.scale.set(
          m.scale.x * (targetW / w),
          m.scale.y,
          m.scale.z * (targetD / d),
        );
        m.position.x = c.x;
        m.position.z = c.z;
      }
    }

    return { scene: root, center: c, boxSize: s };
  }, [gltf.scene]);

  useEffect(() => {
    if (framedUrl.current === url) return;
    framedUrl.current = url;
    if (camera instanceof THREE.PerspectiveCamera) {
      const maxHorizontal = Math.max(boxSize.x, boxSize.z, 1);
      const maxDim = Math.max(boxSize.x, boxSize.y, boxSize.z, 1);
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const aspect = Math.max(size.width / Math.max(size.height, 1), 0.5);
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
      const distV = (maxDim * 0.55) / Math.tan(vFov / 2);
      const distH = (maxHorizontal * 0.62) / Math.tan(hFov / 2);
      const dist = Math.max(distV, distH, 3.2);
      const dir = new THREE.Vector3(0.58, 0.72, 0.68).normalize();
      camera.position.copy(dir.multiplyScalar(dist));
      camera.near = Math.max(0.02, dist / 200);
      camera.far = Math.max(200, dist * 40);
      camera.updateProjectionMatrix();
      camera.lookAt(0, 0, 0);
    }
    invalidate();
    onReadyRef.current();
  }, [boxSize, camera, invalidate, size.height, size.width, url]);

  return (
    <group position={[-center.x, -center.y, -center.z]}>
      <primitive object={scene} />
    </group>
  );
}

export function GlbViewer({ url, posterUrl, roomLabel }: { url: string; posterUrl?: string; roomLabel?: string }) {
  const [ready, setReady] = useState(false);
  const phone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches);
  const webglOk = useMemo(() => (typeof window !== 'undefined' ? hasWebGL() : true), []);

  const fallbackView = posterUrl ? (
    <div className="space-y-2">
      <p className="rounded-[8px] border hairline-border bg-[rgb(var(--c-232325))] px-3 py-2 text-[0.8125rem] text-[rgb(var(--c-a1a1a6))]">
        Interactive 3D view isn’t available on this device — showing the 3D floor-plan cutaway.
      </p>
      <img
        src={posterUrl}
        alt={roomLabel ? `3D cutaway of ${roomLabel}` : '3D floor-plan cutaway'}
        className="w-full rounded-[14px] border hairline-border object-contain"
      />
    </div>
  ) : (
    <div className="flex h-[320px] items-center justify-center rounded-[14px] border hairline-border bg-[rgb(var(--c-232325))] p-4 text-center">
      <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">Interactive 3D view isn’t available on this device.</p>
    </div>
  );

  if (!webglOk) return fallbackView;

  return (
    <GlbErrorBoundary fallback={fallbackView}>
      <div className="relative h-[320px] sm:h-[420px] w-full overflow-hidden rounded-[14px] border hairline-border bg-[#161617]" aria-label="3D model viewer">
        {!ready && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#161617]/80" role="status">
            <p className="text-[0.8125rem] text-white/75">Loading 3D apartment model…</p>
          </div>
        )}
        <Canvas
          frameloop="demand"
          dpr={phone ? 1 : [1, 1.5]}
          gl={{ antialias: true, alpha: false }}
          camera={{ fov: 42, near: 0.05, far: 500, position: [7, 8, 7] }}
          style={{ width: '100%', height: '100%', display: 'block' }}
          onCreated={({ gl }) => gl.setClearColor('#161617')}
        >
          <ambientLight intensity={0.95} />
          <directionalLight position={[8, 12, 6]} intensity={1.15} />
          <directionalLight position={[-8, 6, -6]} intensity={0.45} />
          <Suspense fallback={null}>
            <Model url={url} onReady={() => setReady(true)} />
          </Suspense>
          <VControls target={[0, 0, 0]} />
        </Canvas>
        <p className="pointer-events-none absolute bottom-2 left-3 rounded bg-[#161617]/75 px-2 py-0.5 text-[0.6875rem] text-white/80">
          Drag to orbit · scroll or pinch to zoom
        </p>
      </div>
    </GlbErrorBoundary>
  );
}
