// Following one made-up walker from camera to camera: a small panel on the camera
// pages, and the same panel kept in the Directory's incident wire.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pin, PinOff, Play, X } from 'lucide-react';
import type { Camera } from './cameras';
import { engine, walkerLabel } from './engine';
import { Feed, usePlaying } from './Feed';
import { MOST, followStore, followWalker, noteStop, subscribe, togglePin } from './followStore';

function FollowPanel({ id, kept = false }: { id: string; kept?: boolean }) {
  const [camera, setCamera] = useState<Camera>();
  const playing = usePlaying();
  const pins = useSyncExternalStore(subscribe, followStore.pinned), pinned = pins.includes(id), full = pins.length >= MOST;
  const trail = useSyncExternalStore(subscribe, () => followStore.trail(id));
  useEffect(() => {
    const unwatch = engine.watchWalker();
    const sample = () => {
      const next = engine.coverage(id);
      if (next) noteStop(id, next);
      setCamera(next);
    };
    sample();
    const timer = window.setInterval(sample, 260);
    return () => { window.clearInterval(timer); unwatch(); };
  }, [id]);
  const name = walkerLabel(id), last = trail[0]?.camera, shown = camera ?? last;
  return (
    <section data-walker={kept ? id : undefined} className={kept ? 'cam-follow is-kept' : 'cam-follow glass'} aria-label={`Following ${name}`}>
      <div className="cam-follow-view">
        {shown && <Feed camera={shown} plain followId={camera ? id : undefined} />}
        {!playing && <button type="button" className="cam-follow-play" onClick={() => engine.play(true)}><Play size={16} strokeWidth={1.5} aria-hidden="true" />Play</button>}
      </div>
      <div className="cam-follow-say">
        <h3>{name}</h3>
        <p role="status">{camera ? camera.name : last ? `Between cameras, last at ${last.name}` : 'Not near a camera yet'}</p>
        {trail.length > 1 && (
          <ol aria-label={`Cameras ${name} passed, newest first`}>
            {trail.slice(1, 5).map((s) => <li key={`${s.camera.id}${s.time}`}><a href={`#/cameras/${s.camera.id}`}>{s.camera.name}</a><time>{s.time}</time></li>)}
          </ol>
        )}
        <div className="cam-follow-do">
          {!pinned && full ? <span className="cam-follow-full">The Directory holds {MOST} people. <a href="#/pad?tab=incident">Remove one</a> to add {name}.</span> : !pinned ? <button type="button" className="cam-button" onClick={() => togglePin(id)}><Pin size={16} strokeWidth={1.5} aria-hidden="true" />Add to Directory</button> : <>
            {!kept && <a className="cam-button" href="#/pad?tab=incident">Open in Directory</a>}
            <button type="button" className="cam-round" aria-label={`Remove ${name} from the Directory`} title="Remove from Directory" onClick={() => togglePin(id)}><PinOff size={16} strokeWidth={1.5} aria-hidden="true" /></button>
          </>}
        </div>
      </div>
      {!kept && <button type="button" className="cam-round is-small cam-follow-x" aria-label="Stop following" onClick={() => followWalker('')}><X size={18} strokeWidth={1.5} aria-hidden="true" /></button>}
    </section>
  );
}

/** The floating panel. On the incident wire a kept person already has a panel, so that one comes into view instead. */
export function Following({ onWire = false }: { onWire?: boolean }) {
  const id = useSyncExternalStore(subscribe, followStore.tracked);
  const listed = useSyncExternalStore(subscribe, followStore.pinned).includes(id) && onWire;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (listed) document.querySelector(`[data-walker="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [id, listed]);
  return id && !listed ? <FollowPanel key={id} id={id} /> : null;
}

export function PinnedWalkers() {
  const ids = useSyncExternalStore(subscribe, followStore.pinned);
  return (
    <section className="wire-people" aria-labelledby="wire-people">
      <header><h3 id="wire-people">Followed characters</h3><p>Made-up people in the camera simulation.</p></header>
      {ids.length ? <div>{ids.map((id) => <FollowPanel key={id} id={id} kept />)}</div>
        : <p className="wire-empty">Nobody yet. On a camera, double-tap a person and choose Add to Directory. <a href="#/cameras">Open cameras</a></p>}
    </section>
  );
}
