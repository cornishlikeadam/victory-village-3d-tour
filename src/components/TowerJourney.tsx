import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpRight, Building2, Footprints, Loader2 } from 'lucide-react';
import roster from '../data/journeyRooms.json';
import renderPacks from '../data/renderPacks.json';
import bathRecords from '../data/bathRecords.json';
import { sceneForRoom } from '../data/tourRegistry';
import { ASSET_BASE, SUITE_HOME } from '../config';
import { BUILDING_NAMES, clampProgress, readTowerRoute, suiteRoomUrl, towerHash, type ExploreMode, type JourneyBuilding, type JourneyRoom, type TowerRoute } from '../lib/journey';
import {
  decodeFinishState, encodeFinishState, fitFinishState, hashWithFinish, initialFinishState, splitHash, type FinishState, type ViewId,
} from '../finish-studio/state';
import { allowedFinishes } from '../finish-studio/profiles';
import { FINISH_PROFILES } from '../finish-studio/profileRegistry';
import { compareState, type StudioInfo } from '../finish-studio/studio';
import { FinishPanel, type RecordedSize } from '../finish-studio/FinishPanel';
import { TowerStage } from './TowerStage';
import './tower-journey.css';

const ROOMS = roster.rooms as JourneyRoom[];
const PACKS = renderPacks as Record<string, { dir: string; dollhouseFile: string; glbFile: string; glbPath?: string; v: string }>;

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGL2RenderingContext && canvas.getContext('webgl2')) || Boolean(canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

class StageBoundary extends Component<{ fallback: React.ReactNode; onError?: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError?.(); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

const pad = (n: number) => String(n).padStart(2, '0');
const currentFinish = () => decodeFinishState(splitHash(window.location.hash).query);
/** First bathroom of the room, exactly as the unit record states it. */
function recordedBath(roomId: string): RecordedSize | undefined {
  const record = bathRecords.records.find((r) => r.rooms.includes(roomId));
  if (!record) return undefined;
  const { widthIn, depthIn, tapedIn } = record;
  // Most records repeat a size without saying who measured it, so never let one pass for a tape reading.
  const origin = !tapedIn ? 'how it was measured is not stated' : roomId.endsWith(tapedIn) ? 'taped' : `taped in ${tapedIn}`;
  return { label: 'the first bath', widthIn, depthIn, source: `unit record, ${origin}` };
}
const currentRoute = () => readTowerRoute(window.location.hash, ROOMS) ?? { building: 'sail' as const, floor: 1 };

export function TowerJourney({ onOpenTour }: { onOpenTour: (sceneId: string, mode: ExploreMode) => void }) {
  const [route, setRoute] = useState<TowerRoute>(currentRoute);
  const [progress, setProgress] = useState(0);
  const [reduce, setReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [finish, setFinish] = useState<FinishState>(currentFinish);
  const [comparing, setComparing] = useState(false);
  const [viewTick, setViewTick] = useState(0);
  const [ready, setReady] = useState<{ url: string; info: StudioInfo } | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [posterFailed, setPosterFailed] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const routeRef = useRef(route);
  const syncing = useRef(false);
  const webglOk = useMemo(hasWebGL, []);
  routeRef.current = route;

  const floors = useMemo(() => [...new Set(ROOMS.filter((r) => r.building === route.building).map((r) => r.floor))].sort((a, b) => a - b), [route.building]);
  const rooms = ROOMS.filter((r) => r.building === route.building && r.floor === route.floor);
  const selected = rooms.find((r) => r.id === route.roomId);
  const scene = selected ? sceneForRoom(selected.id) : undefined;
  const pack = selected ? PACKS[selected.roomNumber] : undefined;
  const poster = pack?.dollhouseFile ? `${ASSET_BASE}${pack.dir}/${pack.dollhouseFile}?${pack.v}` : undefined;
  const glbUrl = selected && pack?.glbFile ? `${ASSET_BASE}${pack.glbPath ?? `${pack.dir}/${pack.glbFile}`}?${pack.v}` : undefined;
  const inRoom = Boolean(selected && glbUrl);
  const studio = ready && ready.url === glbUrl ? ready.info : undefined;
  const shown = useMemo(() => compareState(finish, comparing), [finish, comparing]);
  const recorded = useMemo(() => (selected ? recordedBath(selected.id) : undefined), [selected]);

  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(mq.matches);
    mq.addEventListener('change', sync);
    const onHash = () => {
      const next = readTowerRoute(window.location.hash, ROOMS);
      if (!next) return;
      setRoute(next);
      setFinish(currentFinish());
      setComparing(false);
    };
    window.addEventListener('hashchange', onHash);
    return () => { mq.removeEventListener('change', sync); window.removeEventListener('hashchange', onHash); };
  }, []);
  useEffect(() => { setPosterFailed(false); }, [route.roomId]);

  // The page header sticks too and wraps to two rows on a phone; the room parks just below it.
  useLayoutEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const measure = () => section.current?.style.setProperty('--tower-header', `${header.offsetHeight}px`);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(header);
    return () => watch.disconnect();
  }, []);

  // Deep links, buttons, resizing and Back all position the same native scroller.
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const position = () => {
      syncing.current = true;
      const p = floors.indexOf(routeRef.current.floor) / Math.max(1, floors.length - 1);
      el.scrollTop = p * (el.scrollHeight - el.clientHeight);
      setProgress(p);
      syncing.current = false;
    };
    position();
    const ro = new ResizeObserver(position);
    ro.observe(el);
    return () => ro.disconnect();
  }, [route.building, floors]);

  // Finishes live in the link. Only a visitor's own change writes them, so
  // moving to another room can never carry the last room's finishes along.
  const changeFinish = useCallback((next: FinishState) => {
    setFinish(next);
    history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}${hashWithFinish(towerHash(routeRef.current), next)}`);
  }, []);
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const modelReady = useCallback((info: StudioInfo) => {
    if (glbUrl) setReady({ url: glbUrl, info });
    // A link can name a surface or lamp this room does not have. Drop it, and say so in the link.
    const fitted = fitFinishState(finishRef.current, allowedFinishes(info.profile, info.lamps.map((l) => l.id), info.views));
    if (encodeFinishState(fitted) !== encodeFinishState(finishRef.current)) changeFinish(fitted);
  }, [changeFinish, glbUrl]);
  const flyTo = (view: ViewId) => { changeFinish({ ...finish, view }); setViewTick((n) => n + 1); };
  const resetFinish = () => { setComparing(false); changeFinish(initialFinishState()); };

  const choose = (next: TowerRoute, push = true) => {
    if (next.roomId && next.roomId === routeRef.current.roomId) return;
    setRoute(next);
    setFinish(initialFinishState());
    setComparing(false);
    routeRef.current = next;
    if (push) window.location.hash = towerHash(next);
    else history.replaceState(null, '', `${window.location.pathname}${window.location.search}${towerHash(next)}`);
  };
  const rideTo = (floor: number) => {
    choose({ building: route.building, floor });
    const el = viewport.current;
    if (el) el.scrollTo({ top: floors.indexOf(floor) / Math.max(1, floors.length - 1) * (el.scrollHeight - el.clientHeight), behavior: reduce ? 'instant' : 'smooth' });
  };
  // Back/Forward within a building must also move the ride, without animating it.
  useEffect(() => {
    const sync = () => {
      const next = readTowerRoute(window.location.hash, ROOMS);
      const el = viewport.current;
      if (next?.building === route.building && el) el.scrollTop = floors.indexOf(next.floor) / Math.max(1, floors.length - 1) * (el.scrollHeight - el.clientHeight);
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [floors, route.building]);

  const fallback = (
    <div className="tower-stage-fallback">
      {poster && !posterFailed
        ? <img src={poster} alt={selected ? `${selected.roomNumber} rendered layout` : 'Room layout'} onError={() => setPosterFailed(true)} />
        : <Building2 size={34} aria-hidden="true" />}
      <p>{webglOk ? 'This 3D view could not start. The room record is still available.' : 'Interactive 3D is not available on this device. The room record is still available.'}</p>
    </div>
  );

  return (
    <section ref={section} className="tower-journey" aria-labelledby="tower-heading" data-testid="tower-journey">
      <div className="tower-hero">
        <div className="tower-hero-copy">
          <p className="tower-kicker">Victory Village · building explorer</p>
          <h2 id="tower-heading">Walk the village <em>before you move in.</em></h2>
          <p className="tower-sub">Choose a building. Ride the tower. Step inside a real room model.</p>
        </div>
        <div className="tower-buildings" role="group" aria-label="Choose a building">
          {(Object.keys(BUILDING_NAMES) as JourneyBuilding[]).map((id) => (
            <button key={id} type="button" aria-pressed={route.building === id} onClick={() => choose({ building: id, floor: 1 })}>{BUILDING_NAMES[id]}</button>
          ))}
        </div>
      </div>

      <div className={`tower-experience${inRoom ? ' is-room' : ''}`}>
        <div className="tower-stage-shell">
          <div
            ref={viewport}
            className={`tower-ride${inRoom ? ' is-room' : ''}`}
            tabIndex={0}
            role="region"
            aria-label={`${BUILDING_NAMES[route.building]} tower ride. Scroll down to ascend; use floor buttons to jump.`}
            data-testid="tower-ride"
            onScroll={() => {
              const el = viewport.current;
              if (!el || syncing.current) return;
              const p = clampProgress(el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight));
              setProgress(p);
              const floor = floors[Math.round(p * (floors.length - 1))];
              if (floor !== routeRef.current.floor) choose({ building: routeRef.current.building, floor }, false);
            }}
          >
            <div className="tower-scroll-space" style={{ height: `${Math.max(2, floors.length) * 100}%` }}>
              <div className="tower-canvas-sticky">
                {webglOk
                  ? <StageBoundary key={glbUrl ?? 'tower'} fallback={fallback} onError={() => setFailedUrl(glbUrl ?? null)}>
                      <TowerStage
                        building={route.building}
                        floors={floors}
                        floor={route.floor}
                        progress={progress}
                        reduce={reduce}
                        onSelectFloor={rideTo}
                        glbUrl={inRoom ? glbUrl : undefined}
                        finish={shown}
                        viewTick={viewTick}
                        onModelReady={modelReady}
                      />
                    </StageBoundary>
                  : fallback}
              </div>
            </div>
          </div>

          <div className="tower-stage-ui" aria-hidden={false}>
            <div className="tower-stage-top">
              <div className="tower-stage-name">
                <span>{inRoom ? 'Now inside' : 'Now riding'}</span>
                <strong>{inRoom && selected ? `${BUILDING_NAMES[route.building]} ${selected.roomNumber}` : BUILDING_NAMES[route.building]}</strong>
              </div>
              <span className="tower-stage-chip">{inRoom ? 'Room model · live' : `Floor ${pad(route.floor)}`}</span>
            </div>
            <div className="tower-stage-bottom">
              <div className="tower-floor-display">
                <span>{inRoom ? 'Room' : 'Floor'}</span>
                <strong>{inRoom && selected ? selected.roomNumber : pad(route.floor)}</strong>
                <small>{inRoom ? 'Drag to orbit · pinch to zoom' : `${rooms.length} rooms on this floor`}</small>
              </div>
              {inRoom
                ? <button type="button" className="tower-exit" onClick={() => choose({ building: route.building, floor: route.floor })}><ArrowLeft size={14} aria-hidden="true" /> Back to tower</button>
                : <p className="tower-hint">Scroll to ride <ArrowDown size={12} aria-hidden="true" /> Select a room</p>}
            </div>
            {inRoom && webglOk && !studio && failedUrl !== glbUrl && <div className="tower-model-status" role="status"><Loader2 size={14} className="tower-spin" aria-hidden="true" /> Opening {selected?.roomNumber}…</div>}
          </div>

          {!inRoom && (
            <nav className="tower-floor-rail" aria-label="Choose a floor">
              <button type="button" aria-label="Previous floor" disabled={route.floor === floors[0]} onClick={() => rideTo(floors[Math.max(0, floors.indexOf(route.floor) - 1)])}><ArrowDown size={16} /></button>
              {floors.map((floor) => <button key={floor} type="button" aria-current={route.floor === floor ? 'step' : undefined} onClick={() => rideTo(floor)} aria-label={`Floor ${floor}`}>{pad(floor)}</button>)}
              <button type="button" aria-label="Next floor" disabled={route.floor === floors[floors.length - 1]} onClick={() => rideTo(floors[Math.min(floors.length - 1, floors.indexOf(route.floor) + 1)])}><ArrowUp size={16} /></button>
            </nav>
          )}
        </div>

        <div className="tower-panel">
          <div className="tower-floor-heading">
            <p className="tower-kicker">{BUILDING_NAMES[route.building]} / Floor {pad(route.floor)}</p>
            <h3>{inRoom && selected ? `Inside ${selected.roomNumber}` : 'Find your room.'}</h3>
            <p>{inRoom ? (studio ? 'The room model is open in the stage. Drag to orbit it, or change its finishes below.' : 'The room model opens in the stage.') : 'Select a room to ride into its 3D model or walkthrough.'}</p>
          </div>
          {rooms.some((r) => r.requiresFieldCheck) && <p className="tower-notice">Floor 5 layouts require field confirmation. Models are reference layouts.</p>}
          <div className="tower-rooms" role="group" aria-label="Rooms on this floor">
            {rooms.map((room) => (
              <button key={room.id} type="button" aria-pressed={selected?.id === room.id} onClick={() => choose({ ...route, roomId: room.id })}>
                {room.roomNumber}
                {sceneForRoom(room.id) && <Footprints size={12} aria-label="Walkthrough available" />}
              </button>
            ))}
          </div>

          {selected ? (
            <div className="tower-room-detail" key={selected.id}>
              <div className="tower-room-title">
                <h4>{BUILDING_NAMES[route.building]} {selected.roomNumber}</h4>
                <span>{scene ? 'Captured walkthrough' : glbUrl ? '3D layout model' : 'Room record'}</span>
              </div>
              <div className="tower-badges">
                <span>Floor {route.floor}</span>
                {glbUrl && <span>Real GLB</span>}
                {scene && <span>Walkthrough</span>}
                {selected.requiresFieldCheck && <span className="is-warn">Field check</span>}
              </div>

              {studio && (
                <FinishPanel
                  state={finish} info={studio} grouts={FINISH_PROFILES.grouts} roomLabel={selected.roomNumber} recorded={recorded}
                  onChange={changeFinish} onReset={resetFinish} onView={flyTo}
                  comparing={comparing} onCompare={setComparing}
                  shareUrl={() => window.location.href}
                />
              )}

              {!glbUrl && (poster && !posterFailed
                ? <img className="tower-room-poster" src={poster} alt={`${BUILDING_NAMES[route.building]} ${selected.roomNumber} rendered layout`} onError={() => setPosterFailed(true)} />
                : <div className="tower-empty"><Building2 size={30} aria-hidden="true" /><p>No interior preview is registered for this room yet.</p></div>)}

              {scene && (
                <div className="tower-entry-modes" aria-label="Enter room tour">
                  {(['guided', 'scroll', 'free'] as const).map((mode) => (
                    <button key={mode} type="button" onClick={() => onOpenTour(scene.id, mode)}>
                      {mode === 'guided' ? 'Guided tour' : mode === 'scroll' ? 'Scroll to explore' : 'Free explore'}
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
              {!scene && <p className="tower-availability">A captured walkthrough is not available for this room yet.</p>}
              <a className="tower-record-link" href={suiteRoomUrl(SUITE_HOME, selected.id)}>Open this room in the Suite <ArrowUpRight size={14} aria-hidden="true" /></a>
            </div>
          ) : <div className="tower-empty"><Footprints size={28} aria-hidden="true" /><p>Your next stop starts with a room number.</p></div>}
        </div>
      </div>
    </section>
  );
}
