// One camera picture with its labels.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { whereIs, type Camera } from './cameras';
import { engine } from './engine';
import './cameras.css';

export const usePlaying = () => useSyncExternalStore(engine.subscribe, engine.isPlaying);
const useBroken = () => useSyncExternalStore(engine.subscribe, engine.isBroken);
const time = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });

export function Feed({ camera, big = false, plain = false }: { camera: Camera; big?: boolean; plain?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const feed = useRef<ReturnType<typeof engine.add> | null>(null);
  const latest = useRef(camera);
  latest.current = camera;
  const playing = usePlaying();
  const broken = useBroken();
  const [now, setNow] = useState(time);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const mine = engine.add({ canvas: el, camera: latest.current, big, visible: true });
    feed.current = mine;
    const seen = new IntersectionObserver(([e]) => mine.set({ visible: e.isIntersecting }));
    seen.observe(el);
    const size = new ResizeObserver(() => mine.set({}));
    size.observe(el);
    return () => { seen.disconnect(); size.disconnect(); mine.remove(); feed.current = null; };
  }, [big]);
  useEffect(() => { feed.current?.set({ camera }); }, [camera]);
  useEffect(() => {
    if (!playing) return;
    setNow(time());
    const id = window.setInterval(() => setNow(time()), 1000);
    return () => window.clearInterval(id);
  }, [playing]);

  return (
    <span className="cam-feed" data-big={big || undefined}>
      <canvas ref={canvas} role="img" aria-label={`Simulated view of ${camera.name}, ${whereIs(camera)}`} />
      {broken && <span className="cam-broken">3D pictures are not available on this device.</span>}
      {!plain && <span className="cam-name"><strong>{camera.name}</strong><span>{whereIs(camera)}</span></span>}
      <span className="cam-tag">Simulation</span>
      <span className="cam-time" aria-hidden="true">{playing ? now : 'Paused'}</span>
    </span>
  );
}
