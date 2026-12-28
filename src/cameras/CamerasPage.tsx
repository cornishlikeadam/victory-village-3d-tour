// The camera wall: several simulated pictures at once, around and inside the three buildings.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bookmark, Check, ChevronLeft, ChevronRight, Footprints, LayoutGrid, Minus, Move3d, Pause, Play, Plus, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react';
import { Swap } from '../components/Swap';
import { useGlide } from '../lib/glide';
import { towerHash, type JourneyBuilding } from '../lib/journey';
import { padStore } from '../pad/store';
import { MiniMap } from '../tower/FloorMap';
import { AREA_LABELS, CAMERA_AREAS, ZOOM, nudge, tidyAngle, whereIs, type Camera, type CameraArea } from './cameras';
import { engine } from './engine';
import { Following } from './Follow';
import { Feed, usePlaying } from './Feed';
import { cameraStore, layoutOf, useCameras } from './store';
import './cameras.css';

type Scope = 'wall' | 'all' | JourneyBuilding;
const SCOPES: { id: Scope; label: string }[] = [{ id: 'wall', label: 'My wall' }, { id: 'all', label: 'All' }, { id: 'surf', label: 'Surf' }, { id: 'sail', label: 'Sail' }, { id: 'sand', label: 'Sand' }];
const SIZES = [1, 4, 9] as const;
const CYCLE = 8000;
const readId = () => /^#\/cameras\/([a-z0-9-]+)/.exec(window.location.hash)?.[1];
const go = (id?: string) => { window.location.hash = id ? `#/cameras/${id}` : '#/cameras'; };

export default function CamerasPage() {
  const state = useCameras();
  const playing = usePlaying();
  const [openId, setOpenId] = useState(readId);
  const [scope, setScope] = useState<Scope>('wall');
  const [area, setArea] = useState<CameraArea | 'any'>('any');
  const [size, setSize] = useState<(typeof SIZES)[number]>(9);
  const [page, setPage] = useState(0);
  const [cycling, setCycling] = useState(false);
  const scopeRef = useGlide<HTMLDivElement>();
  const back = useRef<string | null>(null);

  useEffect(() => {
    const sync = () => setOpenId(readId());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, []);

  const list = useMemo(() => {
    const from = scope === 'wall' ? cameraStore.wall().flatMap((id) => cameraStore.find(id) ?? []) : cameraStore.all().filter((c) => scope === 'all' || c.building === scope);
    return from.filter((c) => area === 'any' || c.area === area);
    // The list only changes with what the visitor keeps, not with every turn of a camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, area, state.mine, state.wall]);
  const pages = Math.max(1, Math.ceil(list.length / size));
  const at = Math.min(page, pages - 1);
  const shown = list.slice(at * size, at * size + size);
  const open = openId ? cameraStore.find(openId) : undefined;

  useEffect(() => { setPage(0); }, [scope, area, size]);
  useEffect(() => {
    if (!cycling || open || pages < 2) return;
    const id = window.setInterval(() => setPage((p) => (Math.min(p, pages - 1) + 1) % pages), CYCLE);
    return () => window.clearInterval(id);
  }, [cycling, playing, open, pages]);
  useEffect(() => {
    const was = document.title;
    document.title = `${open ? open.name : 'Cameras'} · Victory Village`;
    return () => { document.title = was; };
  }, [open]);
  // Coming back to the wall puts the keyboard on the picture that was opened.
  useEffect(() => {
    if (open) { back.current = open.id; return; }
    if (back.current) document.querySelector<HTMLElement>(`[data-camera="${back.current}"]`)?.focus({ preventScroll: true });
    back.current = null;
  }, [open]);

  return (
    <section className="cam-page" aria-labelledby="cam-heading">
      <div className="vv-title cam-title">
        <h2 id="cam-heading"><Swap text="Cameras." /> <em><Swap text="See it from anywhere." from={1} /></em></h2>
        <p>This is a simulation drawn from the 3D model. No real camera is connected, the people are made up, and no view looks into an apartment. Double-tap a person to follow them from camera to camera. Camera spots are suggestions. In Sand, which has no floor plan, the shared rooms are guesses too.</p>
      </div>

      {openId && !open && <p className="tower-notice" role="status">That camera is not on this device, so here is the wall.</p>}

      {open ? <OneCamera key={open.id} camera={open} list={list.some((c) => c.id === open.id) ? list : cameraStore.all().filter((c) => c.building === open.building && c.floor === open.floor)} /> : (
        <>
          <div className="cam-bar">
            <div ref={scopeRef} className="cam-scopes glide" role="group" aria-label="Which cameras">
              {SCOPES.map((s) => <button key={s.id} type="button" aria-pressed={scope === s.id} onClick={() => setScope(s.id)}>{s.label}</button>)}
            </div>
            <label className="cam-select">
              <span>Area</span>
              <select value={area} onChange={(e) => setArea(e.target.value as CameraArea | 'any')}>
                <option value="any">Every area</option>
                {CAMERA_AREAS.map((a) => <option key={a} value={a}>{AREA_LABELS[a]}</option>)}
              </select>
            </label>
            <div className="cam-sizes" role="group" aria-label="Pictures at once">
              {SIZES.map((n) => <button key={n} type="button" aria-pressed={size === n} aria-label={n === 1 ? 'One picture' : `${n} pictures`} onClick={() => setSize(n)}>{n}</button>)}
            </div>
            <button type="button" className="cam-button" aria-pressed={cycling} onClick={() => setCycling((c) => !c)} disabled={pages < 2}><RefreshCw size={16} aria-hidden="true" /> Cycle</button>
            <button type="button" className="cam-button" onClick={() => engine.play(!playing)}>{playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />} {playing ? 'Pause' : 'Play'}</button>
          </div>

          {shown.length ? (
            <div className="cam-wall" data-size={size}>
              {shown.map((c) => (
                <div key={c.id} className="cam-tile cam-tagged-tile"><Feed camera={c} big={size === 1} onSingleTap={() => go(c.id)} /><button type="button" className="cam-tile-open" data-camera={c.id} aria-label={`Open ${c.name}, ${whereIs(c)}`} onClick={() => go(c.id)} /></div>
              ))}
            </div>
          ) : (
            <div className="cam-none">
              <p>{scope === 'wall' ? 'Nothing from this area is on your wall yet. Open a camera and choose Keep on my wall.' : `There is no ${area === 'any' ? 'camera' : AREA_LABELS[area as CameraArea].toLowerCase()} view here.`}</p>
              <button type="button" className="cam-button" onClick={() => { setArea('any'); if (scope === 'wall') setScope('all'); }}>Show every camera</button>
            </div>
          )}

          <div className="cam-pager">
            <button type="button" className="cam-round" aria-label="Previous cameras" disabled={pages < 2} onClick={() => setPage((at - 1 + pages) % pages)}><ChevronLeft size={18} aria-hidden="true" /></button>
            <p role="status">{list.length ? `${at * size + 1} to ${at * size + shown.length} of ${list.length}` : 'None'}</p>
            <button type="button" className="cam-round" aria-label="Next cameras" disabled={pages < 2} onClick={() => setPage((at + 1) % pages)}><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
        </>
      )}
      <Following />
    </section>
  );
}

function OneCamera({ camera, list }: { camera: Camera; list: Camera[] }) {
  const state = useCameras();
  const playing = usePlaying();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const angle = cameraStore.angle(camera);
  const moving = !angle.still;
  const onWall = cameraStore.wall().includes(camera.id);
  const saved = state.saved.filter((s) => s.cameraId === camera.id);
  const layout = layoutOf(camera.building);
  const floor = layout.floors.find((f) => f.level === camera.floor) ?? layout.floors[0];
  const beside = cameraStore.all().filter((c) => c.building === camera.building && c.floor === camera.floor);
  const at = Math.max(0, list.findIndex((c) => c.id === camera.id));
  const step = (by: number) => { const next = list[(at + by + list.length) % list.length]; if (next) go(next.id); };
  const stage = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); stage.current?.closest('.cam-one')?.scrollIntoView({ block: 'start' }); }, []);

  /** Turning a camera by hand stops its slow sweep, so it stays where you leave it. */
  const turn = (dx: number, dy: number, zoom = 1) => cameraStore.turn(camera.id, nudge(engine.angleOf(camera), dx, dy, zoom), true);
  const hold = useRef<{ id: number; x: number; y: number } | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const spread = useRef(0);
  const capture = (e: React.PointerEvent) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } };
  const drag = {
    onPointerDown(e: React.PointerEvent) {
      if ((e.target as HTMLElement).closest('button:not(.cam-walker-tag)')) return;
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      hold.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      spread.current = 0;
      // A press on a person may still be a tap, so the drag takes over only once it moves.
      if (!(e.target as HTMLElement).closest('button')) capture(e);
    },
    onPointerMove(e: React.PointerEvent) {
      const mine = touches.current.get(e.pointerId);
      if (!mine) return;
      Object.assign(mine, { x: e.clientX, y: e.clientY });
      if (touches.current.size > 1) {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) capture(e);
        const [a, b] = [...touches.current.values()];
        const now = Math.hypot(a.x - b.x, a.y - b.y);
        if (spread.current) turn(0, 0, now / spread.current);
        spread.current = now;
        return;
      }
      if (!hold.current || hold.current.id !== e.pointerId) return;
      const [dx, dy] = [e.clientX - hold.current.x, e.clientY - hold.current.y];
      const held = e.currentTarget.hasPointerCapture(e.pointerId);
      if (Math.abs(dx) + Math.abs(dy) < (held ? 2 : 6)) return;
      if (!held) capture(e);
      hold.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      turn(dx * 0.0028, -dy * 0.0028);
    },
    onPointerUp(e: React.PointerEvent) { touches.current.delete(e.pointerId); hold.current = null; spread.current = 0; },
    onPointerCancel(e: React.PointerEvent) { touches.current.delete(e.pointerId); hold.current = null; spread.current = 0; },
    onKeyDown(e: React.KeyboardEvent) {
      if (e.target !== e.currentTarget) return;
      const by: Record<string, [number, number, number]> = { ArrowLeft: [0.09, 0, 1], ArrowRight: [-0.09, 0, 1], ArrowUp: [0, -0.07, 1], ArrowDown: [0, 0.07, 1], '+': [0, 0, 1.2], '=': [0, 0, 1.2], '-': [0, 0, 1 / 1.2] };
      if (!by[e.key]) return;
      e.preventDefault();
      turn(...by[e.key]);
    },
  };
  const half = ((62 / angle.zoom) * 0.8 * Math.PI) / 180;
  const cone = (from: number) => `${camera.x + Math.sin(angle.yaw + from) * 14},${camera.z + Math.cos(angle.yaw + from) * 14}`;

  return (
    <div className="cam-one">
      <div className="cam-stage-side">
        <div className="cam-above">
          <button type="button" className="cam-button" onClick={() => go()}><LayoutGrid size={16} aria-hidden="true" /> All pictures</button>
          <span>
            <button type="button" className="cam-round" aria-label="Previous camera" onClick={() => step(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
            <button type="button" className="cam-round" aria-label="Next camera" onClick={() => step(1)}><ChevronRight size={18} aria-hidden="true" /></button>
          </span>
        </div>
        <div ref={stage} className="cam-stage" tabIndex={0} role="group" aria-label={`${camera.name}. Drag or use the arrow keys to turn it, plus and minus zoom.`} {...drag}>
          <Feed camera={camera} big />
        </div>
      </div>

      <aside className="cam-panel" aria-label="Camera controls">
        <h3 ref={heading} tabIndex={-1}>{camera.name}</h3>
        <p className="cam-where">{camera.outdoors ? `${whereIs(camera)}.` : `${whereIs(camera)}. ${AREA_LABELS[camera.area]}.`}{camera.mine ? ' Hung by you.' : ''}</p>

        <div className="cam-turn">
          <div className="cam-pad" role="group" aria-label="Turn the camera">
            <button type="button" aria-label="Tilt up" onClick={() => turn(0, -0.12)}><ArrowUp size={18} /></button>
            <button type="button" aria-label="Turn left" onClick={() => turn(0.16, 0)}><ArrowLeft size={18} /></button>
            <button type="button" aria-label="Turn right" onClick={() => turn(-0.16, 0)}><ArrowRight size={18} /></button>
            <button type="button" aria-label="Tilt down" onClick={() => turn(0, 0.12)}><ArrowDown size={18} /></button>
          </div>
          <div className="cam-side">
            <label className="cam-zoom"><span>Zoom <b>{angle.zoom.toFixed(1)}×</b></span>
              <span className="cam-zoom-row"><Minus size={14} aria-hidden="true" /><input type="range" aria-label="Zoom" min={ZOOM[0]} max={ZOOM[1]} step={0.1} value={angle.zoom} onChange={(e) => cameraStore.turn(camera.id, { ...cameraStore.angle(camera), zoom: Number(e.target.value) }, angle.still)} /><Plus size={14} aria-hidden="true" /></span>
            </label>
            <button type="button" className="cam-button" aria-pressed={moving} onClick={() => cameraStore.turn(camera.id, moving ? engine.angleOf(camera) : engine.restOf(camera, angle), moving)}><Move3d size={16} aria-hidden="true" /> Sweep</button>
            <button type="button" className="cam-button" onClick={() => cameraStore.straighten(camera.id)} disabled={!state.angles[camera.id]}><RotateCcw size={16} aria-hidden="true" /> Reset</button>
          </div>
        </div>

        <form className="cam-save" onSubmit={(e) => { e.preventDefault(); cameraStore.saveAngle(camera, name, engine.angleOf(camera)); setName(''); }}>
          <label htmlFor="cam-angle">Saved angles</label>
          {saved.length > 0 && <ul>{saved.map((s) => (
            <li key={s.id}>
              <button type="button" className="cam-angle" onClick={() => cameraStore.turn(camera.id, tidyAngle(s), true)}><Bookmark size={14} aria-hidden="true" /> {s.name}</button>
              <button type="button" className="cam-round is-small" aria-label={`Delete ${s.name}`} onClick={() => cameraStore.dropAngle(s.id)}><X size={15} aria-hidden="true" /></button>
            </li>
          ))}</ul>}
          <div className="cam-save-row"><input id="cam-angle" value={name} maxLength={40} placeholder="Name this angle" onChange={(e) => setName(e.target.value)} /><button type="submit" className="cam-main">Save</button></div>
        </form>

        <div className="cam-actions">
          <button type="button" className="cam-button" aria-pressed={onWall} onClick={() => { setNote(cameraStore.keepOnWall(camera.id, !onWall) ? '' : 'Your wall has nine pictures, the most it holds. Take one off first.'); }}>{onWall ? <Check size={16} aria-hidden="true" /> : <LayoutGrid size={16} aria-hidden="true" />} {onWall ? 'On my wall' : 'Keep on my wall'}</button>
          <button type="button" className="cam-button" onClick={() => { setNote(padStore.putOnPad({ kind: 'cameras', cams: [camera.id] }) ? 'Added to the Directory pad.' : 'The pad has nine panels, the most it holds. Close one first.'); }}><Plus size={16} aria-hidden="true" /> Add to pad</button>
          <a className="cam-button" href={towerHash({ building: camera.building, floor: camera.floor, view: 'walk', at: [camera.x, camera.z, engine.angleOf(camera).yaw] })}><Footprints size={16} aria-hidden="true" /> Walk there</a>
          <button type="button" className="cam-button" onClick={() => engine.play(!playing)}>{playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />} {playing ? 'Pause' : 'Play'}</button>
        </div>
        {note && <p className="cam-note" role="status">{note}{note.startsWith('Added') && <> <a href="#/pad">Open the pad</a></>}</p>}

        {camera.mine && (
          <div className="cam-mine">
            <label htmlFor="cam-name">Camera name</label>
            <div className="cam-save-row"><input id="cam-name" value={camera.name} maxLength={40} onChange={(e) => cameraStore.rename(camera.id, e.target.value)} /><button type="button" className="cam-button" onClick={() => { cameraStore.remove(camera.id); go(); }}><Trash2 size={16} aria-hidden="true" /> Remove</button></div>
          </div>
        )}

        <div className="cam-map">
          <p>Cameras on this floor</p>
          <MiniMap floor={floor} hallWidth={layout.hallWidth}>
            <polygon points={`${camera.x},${camera.z} ${cone(half)} ${cone(-half)}`} fill="#0a5bd3" opacity={0.22} />
            {beside.map((c) => <circle key={c.id} cx={c.x} cy={c.z} r={c.id === camera.id ? 1.9 : 1.4} fill={c.id === camera.id ? '#0a5bd3' : '#1d1d1f'} stroke="#fff" strokeWidth={0.5} />)}
          </MiniMap>
          <label className="cam-select is-wide"><span>Switch to</span>
            <select value={camera.id} onChange={(e) => go(e.target.value)}>{beside.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </label>
        </div>
        {!camera.mine && <p className="cam-note is-plain">To add a camera of your own, use Walk there, stand where you want it, then choose Hang a camera here.</p>}
      </aside>
    </div>
  );
}
