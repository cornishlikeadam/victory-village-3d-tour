// One camera picture with its labels.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { whereIs, type Camera } from './cameras';
import { followStore, followWalker, subscribe } from './followStore';
import { engine, walkerLabel, type WalkerTag } from './engine';
import './cameras.css';

export const usePlaying = () => useSyncExternalStore(engine.subscribe, engine.isPlaying);
const useBroken = () => useSyncExternalStore(engine.subscribe, engine.isBroken);
const time = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });

export function Feed({ camera, big = false, plain = false, followId, onSingleTap }: { camera: Camera; big?: boolean; plain?: boolean; followId?: string; /** One tap on a person, once a second tap can no longer follow. */ onSingleTap?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const feed = useRef<ReturnType<typeof engine.add> | null>(null);
  const latest = useRef(camera);
  latest.current = camera;
  const playing = usePlaying();
  const broken = useBroken();
  const [tags, setTags] = useState<WalkerTag[]>([]);
  const tracked = useSyncExternalStore(subscribe, followStore.tracked);
  const lastTap = useRef({ id: '', at: 0 });
  const single = useRef(0);
  useEffect(() => () => window.clearTimeout(single.current), []);
  const [now, setNow] = useState(time);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const mine = engine.add({ canvas: el, camera: latest.current, big, visible: true, followId, onTags: setTags });
    feed.current = mine;
    const seen = new IntersectionObserver(([e]) => mine.set({ visible: e.isIntersecting }));
    seen.observe(el);
    const size = new ResizeObserver(() => mine.set({}));
    size.observe(el);
    return () => { seen.disconnect(); size.disconnect(); mine.remove(); feed.current = null; };
  }, [big, followId]);
  useEffect(() => { setTags((t) => (t.length ? [] : t)); feed.current?.set({ camera }); }, [camera]);
  useEffect(() => {
    if (!playing) return;
    setNow(time());
    const id = window.setInterval(() => setNow(time()), 1000);
    return () => window.clearInterval(id);
  }, [playing]);

  return (
    <span className="cam-feed" data-big={big || undefined}>
      <canvas ref={canvas} role="img" aria-label={`Simulated view of ${camera.name}, ${whereIs(camera)}`} />
      {tags.map(({ id, x, y }) => <button key={id} type="button" className="cam-walker-tag"
        style={{ left: `${x}%`, top: `${y}%` }} data-on={id === tracked || undefined} aria-label={`Follow ${walkerLabel(id)}, a made-up person`} title="Double-tap to follow"
        onClick={(e) => {
          e.stopPropagation();
          const at = performance.now();
          window.clearTimeout(single.current);
          if (e.detail === 0 || (lastTap.current.id === id && at - lastTap.current.at < 460)) {
            engine.startOn(id, latest.current.id);
            followWalker(id);
            lastTap.current = { id: '', at: 0 };
          } else {
            lastTap.current = { id, at };
            if (onSingleTap) single.current = window.setTimeout(onSingleTap, 460);
          }
        }}>{walkerLabel(id)}</button>)}
      {broken && <span className="cam-broken">3D pictures are not available on this device.</span>}
      {!plain && <span className="cam-name"><strong>{camera.name}</strong><span>{whereIs(camera)}</span></span>}
      <span className="cam-tag">Simulation</span>
      <span className="cam-time" aria-hidden="true">{playing ? now : 'Paused'}</span>
    </span>
  );
}
