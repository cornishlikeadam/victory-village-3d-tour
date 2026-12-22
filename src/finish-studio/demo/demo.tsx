// The smallest useful host: a canvas, a panel and a link. Copy this to start.
import { Canvas } from '@react-three/fiber';
import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {
  FINISH_PROFILES, FinishModel, FinishPanel, allowedFinishes, compareState, decodeFinishState, fitFinishState, hashWithFinish,
  initialFinishState, splitHash, type FinishState, type StudioInfo,
} from '../index';
import { sampleRoom } from './sampleRoom';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function Demo() {
  const [url, setUrl] = useState(() => new URLSearchParams(location.search).get('glb') ?? '');
  const [label, setLabel] = useState('sample');
  const [loaded, setLoaded] = useState<THREE.Object3D | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState<StudioInfo | null>(null);
  const [state, setState] = useState<FinishState>(() => decodeFinishState(splitHash(location.hash).query));
  const [comparing, setComparing] = useState(false);
  const [viewTick, setViewTick] = useState(0);
  const sample = useMemo(sampleRoom, []);

  useEffect(() => {
    if (!url) return;
    let stale = false;
    loader.loadAsync(url).then(
      (gltf) => { if (!stale) { setLoaded(gltf.scene); setLabel('loaded'); } },
      () => { if (!stale) setError('That file could not be opened. It needs to be a .glb, and a web address must allow cross-origin reads.'); },
    );
    return () => { stale = true; };
  }, [url]);

  const change = useCallback((next: FinishState) => {
    setState(next);
    history.replaceState(null, '', hashWithFinish(location.hash.split('?')[0] || '#', next));
  }, []);
  const ready = useCallback((next: StudioInfo) => {
    setInfo(next);
    setState((s) => fitFinishState(s, allowedFinishes(next.profile, next.lamps.map((l) => l.id), next.views)));
  }, []);

  const scene = loaded ?? sample;
  const shown = useMemo(() => compareState(state, comparing), [state, comparing]);
  return (
    <main className="demo">
      <div className="demo-stage">
        <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 40, near: 0.05, far: 200 }}>
          <FinishModel key={scene.uuid} scene={scene} state={shown} viewTick={viewTick} reduceMotion={reduceMotion} onReady={ready} />
        </Canvas>
      </div>
      <div className="demo-panel">
        <h1>Point it at any GLB</h1>
        <p>Surfaces are found by material name. The sample is a made-up room; open your own file to replace it.</p>
        <label className="demo-file">Open a .glb (stays on this device)
          <input type="file" accept=".glb" onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (url.startsWith('blob:')) URL.revokeObjectURL(url);
            setError('');
            change(initialFinishState());
            setUrl(URL.createObjectURL(file));
          }} />
        </label>
        {error && <p className="demo-error" role="alert">{error}</p>}
        {info && (
          <ul className="demo-report" data-testid="demo-report">
            <li>Matched by: {info.profile.label}</li>
            <li>Surfaces: {info.profile.slots.map((s) => `${s.label} (${s.materials.join(', ')})`).join('; ') || 'none'}</li>
            <li>No surface found for: {[...info.profile.unresolved, ...info.profile.unknown].join(', ') || 'nothing'}</li>
          </ul>
        )}
        {info && (
          <FinishPanel
            state={state} info={info} grouts={FINISH_PROFILES.grouts} roomLabel={label}
            onChange={change} onReset={() => { setComparing(false); change(initialFinishState()); }}
            onView={(view) => { change({ ...state, view }); setViewTick((n) => n + 1); }}
            comparing={comparing} onCompare={setComparing} shareUrl={() => location.href}
          />
        )}
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Demo /></StrictMode>);
