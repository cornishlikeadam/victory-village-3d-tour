import { useEffect, useState, useSyncExternalStore } from 'react';
import { engine, walkerLabel } from './engine';
import { Feed, usePlaying } from './Feed';
import type { Camera } from './cameras';

import { followWalker, followStore, subscribe, togglePin } from './followStore';

function FollowPanel({ id, directory }: { id: string; directory: boolean }) {
  const [camera, setCamera] = useState<Camera>();
  const [previous, setPrevious] = useState<Camera>();
  const playing = usePlaying();
  const [, refresh] = useState(0);
  useEffect(() => subscribe(() => refresh((n) => n + 1)), []);
  useEffect(() => {
    const unwatch = engine.watchWalker();
    let last: Camera | undefined;
    const sample = () => {
      const next = engine.coverage(id, last);
      setCamera(next);
      if (next && next !== last) { last = next; setPrevious(next); }
    };
    sample();
    const timer = window.setInterval(sample, 260);
    return () => { window.clearInterval(timer); unwatch(); };
  }, [id]);
  return <section className="cam-follow" aria-label={`Follow ${walkerLabel(id)}`}>
    <header><strong>{walkerLabel(id)}</strong><span>Simulation</span></header>
    <p role="status">{camera?.name ?? (previous ? `Outside camera coverage · Last seen at ${previous.name}` : 'Outside camera coverage')}</p>
    {camera && <Feed camera={camera} big plain followId={id} />}
    {!playing && <button type="button" className="cam-button" onClick={() => engine.play(true)}>Play simulation</button>}
    <button type="button" className="cam-button" onClick={() => togglePin(id)}>{followStore.pinned().includes(id) ? 'Remove from Directory' : 'Add to Directory'}</button>
    {directory ? <a href="#/cameras">Camera wall</a> : <button type="button" className="cam-button" onClick={() => followWalker('')}>Stop following</button>}
    {!directory && followStore.pinned().includes(id) && <a href="#/pad?tab=incident">Open Directory</a>}
  </section>;
}

export function Following() {
  const id = useSyncExternalStore(subscribe, followStore.tracked);
  return id ? <FollowPanel key={id} id={id} directory={false} /> : null;
}

export function PinnedWalkers() {
  const ids = useSyncExternalStore(subscribe, followStore.pinned);
  return <section className="incident-section"><h3>Followed characters</h3>
    {ids.length ? ids.map((id) => <FollowPanel key={id} id={id} directory />) : <p>Double-tap a character tag on a camera and add it to Directory.</p>}
    {!ids.length && <a href="#/cameras">Open cameras</a>}
  </section>;
}
