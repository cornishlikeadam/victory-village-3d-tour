import { Component, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUp, ArrowDown, ArrowUpRight, Building2, CalendarClock, Camera, Cctv, ChartNoAxesColumnIncreasing, Check, Columns2, Footprints, Hand, IdCard, Link2, Loader2, Mail, MessageCircleQuestion, MessageSquare, Move, RotateCcw, Sofa, Trees, Wrench } from 'lucide-react';
import roster from '../data/journeyRooms.json';
import renderPacks from '../data/renderPacks.json';
import { isEstimate, roomCheckUrl, useCheckedRooms } from '../lib/surfChecks';
import bathRecords from '../data/bathRecords.json';
import { sceneForRoom } from '../data/tourRegistry';
import { ASSET_BASE, SUITE_HOME } from '../config';
import { BUILDING_NAMES, readTowerRoute, suiteRoomUrl, towerHash, type ExploreMode, type JourneyBuilding, type JourneyRoom, type TowerRoute } from '../lib/journey';
import {
  decodeFinishState, encodeFinishState, fitFinishState, hashWithFinish, initialFinishState, splitHash, type FinishState, type ViewId,
} from '../finish-studio/state';
import { allowedFinishes } from '../finish-studio/profiles';
import { FINISH_PROFILES } from '../finish-studio/profileRegistry';
import { compareState, type StudioInfo } from '../finish-studio/studio';
import { FinishPanel, type RecordedSize } from '../finish-studio/FinishPanel';
import { BuildingStage, useBuildingLayout } from './BuildingStage';
import { TowerStage } from './TowerStage';
import { Swap } from './Swap';
import { Foil } from './Foil';
import { useGlide } from '../lib/glide';
import type { Picked } from '../tower/world';
import { WalkStage, type Stand, type WalkHandle } from '../tower/WalkStage';
import { MiniMap } from '../tower/FloorMap';
import { GROUP_LABELS, type CommonGroup, type PlacedCommon } from '../tower/commons';
import { cameraStore } from '../cameras/store';
import { ToolPanel, ToolScene, ToolTabs, toolById } from '../room-tools';
import type { ToolContext, ToolId } from '../room-tools/contract';
import { hashWithLayout, layoutFromHash } from '../room-tools/arrange/layout';
import { arrangeStore } from '../room-tools/arrange/store';
import { ArrangeBar } from '../room-tools/arrange/ArrangeBar';
import { closeHand, handStore, openHand, useHand } from '../room-tools/hand/store';
import { BuildingFloorOutreachCard, RoomResidentsCard } from './ResidentOutreach';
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

const currentFinish = () => decodeFinishState(splitHash(window.location.hash).query);
const HandLayer = lazy(() => import('../room-tools/hand/HandLayer').then((m) => ({ default: m.HandLayer })));
/** A link that carries a furniture layout, ?tool=arrange or ?tool=hand opens on Arrange. */
const linkedTool = (): ToolId => {
  if (layoutFromHash(window.location.hash)) return 'arrange';
  const t = new URLSearchParams(splitHash(window.location.hash).query).get('tool');
  return t === 'arrange' || t === 'hand' ? 'arrange' : t === 'wipe' ? 'wipe' : 'finish';
};
const linksHand = () => new URLSearchParams(splitHash(window.location.hash).query).get('tool') === 'hand';
/** First bathroom of the room, exactly as the unit record states it. */
function recordedBath(roomId: string): RecordedSize | undefined {
  const record = bathRecords.records.find((r) => r.rooms.includes(roomId));
  if (!record) return undefined;
  const { widthIn, depthIn, tapedIn } = record;
  const origin = !tapedIn ? 'how it was measured is not stated' : roomId.endsWith(tapedIn) ? 'taped' : `taped in ${tapedIn}`;
  return { label: 'the first bath', widthIn, depthIn, source: `unit record, ${origin}` };
}
const LIST_ORDER: CommonGroup[] = ['lobby', 'room', 'outside'];
const outsideSail = (): TowerRoute => ({ building: 'sail', floor: 1, view: 'building' });
const currentRoute = () => readTowerRoute(window.location.hash, ROOMS) ?? outsideSail();

export function TowerJourney({ onOpenTour, onOpenMaintenance }: { onOpenTour: (sceneId: string, mode: ExploreMode) => void; onOpenMaintenance?: (roomNumber: string) => void }) {
  const [route, setRoute] = useState<TowerRoute>(currentRoute);
  const [reduce, setReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [finish, setFinish] = useState<FinishState>(currentFinish);
  const [comparing, setComparing] = useState(false);
  const [viewTick, setViewTick] = useState(0);
  const [ready, setReady] = useState<{ url: string; info: StudioInfo } | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [posterFailed, setPosterFailed] = useState(false);
  const [routeNotice, setRouteNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [resetTick, setResetTick] = useState(0);
  const [modelsReady, setModelsReady] = useState(false);
  const [modelsFailed, setModelsFailed] = useState(false);
  const [tool, setTool] = useState<ToolId>(linkedTool);
  const [entering, setEntering] = useState<string | undefined>();
  /** On foot: the place underfoot, and a count that sends the visitor back to the place in the address. */
  const [underfoot, setUnderfoot] = useState<PlacedCommon | undefined>();
  const [trip, setTrip] = useState(0);
  const [saved, setSaved] = useState('');
  const walker = useRef<WalkHandle>(null);
  const you = useRef<SVGGElement>(null);
  const section = useRef<HTMLElement>(null);
  const routeRef = useRef(route);
  const webglOk = useMemo(hasWebGL, []);
  const buildingsRef = useGlide<HTMLDivElement>();
  const railRef = useGlide<HTMLElement>();
  routeRef.current = route;

  const checkedRooms = useCheckedRooms();
  const plan = useBuildingLayout(route.building, ROOMS);
  // An estimate that has been confirmed on site loses its red.
  const layout = useMemo(() => (checkedRooms.size && plan.floors.some((f) => f.rooms.some((r) => r.source === 'estimate' && checkedRooms.has(r.number)))
    ? { ...plan, floors: plan.floors.map((f) => ({ ...f, rooms: f.rooms.map((r) => (r.source === 'estimate' && checkedRooms.has(r.number) ? { ...r, source: 'model' as const } : r)) })) }
    : plan), [plan, checkedRooms]);
  const floors = useMemo(() => layout.floors.map((floor) => floor.level), [layout]);
  const floorIndex = Math.max(0, floors.indexOf(route.floor));
  const rooms = ROOMS.filter((r) => r.building === route.building && r.floor === route.floor);
  const selected = rooms.find((r) => r.id === route.roomId);
  const scene = selected ? sceneForRoom(selected.id) : undefined;
  const pack = selected ? PACKS[selected.roomNumber] : undefined;
  const poster = pack?.dollhouseFile ? `${ASSET_BASE}${pack.dir}/${pack.dollhouseFile}?${pack.v}` : undefined;
  const glbUrl = selected && pack?.glbFile ? `${ASSET_BASE}${pack.glbPath ?? `${pack.dir}/${pack.glbFile}`}?${pack.v}` : undefined;
  const planImage = selected && pack && route.building === 'sail'
    ? `${ASSET_BASE}${pack.dir}/Sail_${selected.roomNumber}_Ortho_2D.jpg?${pack.v}` : undefined;
  const showRoom = route.view === 'room' && Boolean(glbUrl);
  const onFoot = route.view === 'walk';
  const plan3d = layout.floors[floorIndex];
  const sceneView: 'building' | 'floor' | 'hall' = route.view === 'hall' || route.view === 'room' ? 'hall' : route.view === 'walk' ? 'floor' : route.view;
  const studio = ready && ready.url === glbUrl ? ready.info : undefined;
  const modelUnavailable = !webglOk || failedUrl === glbUrl;
  const activeTool = modelUnavailable && toolById(tool)?.Scene ? 'finish' : tool;
  const moving = showRoom && activeTool === 'arrange' && !modelUnavailable;
  const { phase: hand } = useHand();
  const shown = useMemo(() => compareState(finish, comparing), [finish, comparing]);
  const recorded = useMemo(() => (selected ? recordedBath(selected.id) : undefined), [selected]);
  const placed = layout.floors.flatMap((floor) => floor.rooms);
  const modelled = placed.filter((room) => room.source === 'model').length;
  const estimated = placed.filter((room) => isEstimate(room.number));
  const matched = estimated.filter((room) => checkedRooms.has(room.number)).length;
  const unchecked = estimated.length - matched;
  const selectedEstimate = Boolean(selected && isEstimate(selected.roomNumber));
  const selectedUnchecked = Boolean(selected && selectedEstimate && !checkedRooms.has(selected.roomNumber));

  const toolContext: ToolContext | null = selected && glbUrl
    ? { roomId: selected.id, number: selected.roomNumber, building: route.building, floor: route.floor, glbUrl, poster, plan: planImage, estimate: selectedEstimate, placed: placed.find((r) => r.id === selected.id), reduce }
    : null;

  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(mq.matches);
    mq.addEventListener('change', sync);
    const onHash = () => {
      const next = readTowerRoute(window.location.hash, ROOMS);
      if (!next) return;
      setRoute(next);
      setFinish(currentFinish());
      setTool(linkedTool());
      if (linksHand() && handStore.get().phase === 'off') openHand();
      setComparing(false);
      setEntering(undefined);
    };
    window.addEventListener('hashchange', onHash);
    return () => { mq.removeEventListener('change', sync); window.removeEventListener('hashchange', onHash); };
  }, []);
  useEffect(() => { if (linksHand()) openHand(); return closeHand; }, []);
  // Leaving the furniture turns the camera off.
  useEffect(() => { if (!moving) closeHand(); }, [moving]);
  useEffect(() => { setPosterFailed(false); }, [route.roomId]);
  useEffect(() => { setModelsReady(false); setModelsFailed(false); }, [route.building]);

  // A tower/room link that matches nothing is canonicalised, with a notice,
  // instead of silently rendering a different floor under the old URL.
  useEffect(() => {
    const hash = window.location.hash;
    if (!/^#\/(tower|room)\b/.test(hash)) return;
    if (readTowerRoute(hash, ROOMS)) return;
    const fallback = outsideSail();
    setRouteNotice('That link did not match a building, floor or room, so this is the start view.');
    history.replaceState(null, '', `${window.location.pathname}${window.location.search}${towerHash(fallback)}`);
    setRoute(fallback);
  }, []);

  // The tab title follows the state, so a copied link and a shared tab agree.
  useEffect(() => {
    const base = 'Victory Village · 3D Tour';
    const where = showRoom && selected
      ? `${BUILDING_NAMES[route.building]} ${selected.roomNumber}`
      : route.view === 'building'
        ? `${BUILDING_NAMES[route.building]} outside`
        : route.view === 'walk' ? `Walking ${BUILDING_NAMES[route.building]} floor ${route.floor}`
        : `${BUILDING_NAMES[route.building]} floor ${route.floor}`;
    document.title = `${where} · ${base}`;
    return () => { document.title = base; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.building, route.floor, route.view, selected?.roomNumber, showRoom]);

  /** This view, with the furniture where it stands now. */
  const shareUrl = () => {
    const { origin, pathname, search, hash, href } = window.location;
    const { room, layout: furniture } = arrangeStore.get();
    return showRoom && room === selected?.id ? `${origin}${pathname}${search}${hashWithLayout(hash, furniture)}` : href;
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  useLayoutEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const measure = () => section.current?.style.setProperty('--tower-header', `${header.offsetHeight}px`);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(header);
    return () => watch.disconnect();
  }, []);

  const changeFinish = useCallback((next: FinishState) => {
    setFinish(next);
    history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}${hashWithLayout(hashWithFinish(towerHash(routeRef.current), next), layoutFromHash(window.location.hash) ?? {})}`);
  }, []);
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const modelReady = useCallback((info: StudioInfo) => {
    if (glbUrl) setReady({ url: glbUrl, info });
    const fitted = fitFinishState(finishRef.current, allowedFinishes(info.profile, info.lamps.map((l) => l.id), info.views));
    if (encodeFinishState(fitted) !== encodeFinishState(finishRef.current)) changeFinish(fitted);
  }, [changeFinish, glbUrl]);
  const flyTo = (view: ViewId) => { changeFinish({ ...finish, view }); setViewTick((n) => n + 1); };
  const resetFinish = () => { setComparing(false); changeFinish(initialFinishState()); };

  const choose = (next: TowerRoute, push = true) => {
    const current = routeRef.current;
    if (next.building === current.building && next.floor === current.floor && next.view === current.view && next.roomId === current.roomId && next.placeId === current.placeId) {
      // Asking for the same place again walks back to its door.
      if (next.view === 'walk') setTrip((n) => n + 1);
      return;
    }
    setEntering(undefined);
    setRoute(next);
    setFinish(initialFinishState());
    setComparing(false);
    routeRef.current = next;
    if (push) window.location.hash = towerHash(next);
    else history.replaceState(null, '', `${window.location.pathname}${window.location.search}${towerHash(next)}`);
  };

  const rideTo = (floor: number) => {
    if (onFoot) { choose({ building: route.building, floor, view: 'walk' }); return; }
    const inside = route.view === 'hall' || route.view === 'room';
    choose({ building: route.building, floor, view: inside ? 'hall' : 'floor' });
  };
  const goIn = () => {
    const roomId = rooms.some((room) => room.id === route.roomId) ? route.roomId : rooms[0]?.id;
    choose({ building: route.building, floor: route.floor, view: 'hall', roomId });
  };
  const walkTo = (placeId?: string) => choose({ building: route.building, floor: route.floor, view: 'walk', ...(placeId ? { placeId } : {}) });
  const onPlace = useCallback((place: PlacedCommon | undefined) => {
    setUnderfoot(place);
    const now = routeRef.current;
    // The address follows quietly, so a copied link opens where you stand.
    if (now.view === 'walk') history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}${towerHash({ ...now, at: undefined, placeId: place?.walkable ? place.id : undefined })}`);
  }, []);
  const onMove = useCallback(({ x, z, heading }: Stand) => { you.current?.setAttribute('transform', `translate(${x.toFixed(2)} ${z.toFixed(2)}) rotate(${((-heading * 180) / Math.PI).toFixed(1)})`); }, []);
  /** Hang a camera where the visitor stands, looking the way they look. */
  const hangCamera = () => {
    const at = walker.current?.stand();
    if (!at) return;
    const camera = cameraStore.hang({ building: route.building, floor: route.floor, x: at.x, z: at.z, yaw: at.heading, pitch: at.tilt, place: underfoot });
    setSaved(camera ? camera.id : 'full');
  };
  useEffect(() => setSaved(''), [route.building, route.floor, route.view]);
  const stepInside = () => {
    if (route.view === 'hall' && route.roomId && glbUrl) setEntering(route.roomId);
  };
  const onEntered = () => {
    const roomId = routeRef.current.roomId;
    setEntering(undefined);
    if (roomId) choose({ ...routeRef.current, view: 'room', roomId });
  };
  const onPick = (picked: Picked) => {
    if (picked.kind === 'floor') {
      const floor = floors[picked.floor];
      if (floor !== undefined) rideTo(floor);
      return;
    }
    if (picked.kind === 'common') {
      const floor = floors[picked.floor];
      if (floor !== undefined) choose({ building: route.building, floor, view: 'walk', placeId: picked.placeId });
      return;
    }
    const room = ROOMS.find((item) => item.id === picked.roomId);
    if (!room) return;
    const current = routeRef.current;
    const packFor = PACKS[room.roomNumber];
    if (current.view === 'hall' && current.roomId === room.id && packFor?.glbFile) {
      setEntering(room.id);
      return;
    }
    choose({ building: room.building, floor: room.floor, view: 'hall', roomId: room.id });
  };

  const fallback = (
    <div className="tower-stage-fallback">
      {poster && !posterFailed
        ? <img src={poster} alt={selected ? `${selected.roomNumber} rendered layout` : 'Room layout'} onError={() => setPosterFailed(true)} />
        : <Building2 size={34} aria-hidden="true" />}
      <p>{webglOk ? 'This 3D view could not start. The room record is still available.' : 'Interactive 3D is not available on this device. The room record is still available.'}</p>
    </div>
  );

  const placeLabel = onFoot
    ? `${BUILDING_NAMES[route.building]}, floor ${route.floor}`
    : route.view === 'building'
    ? 'Outside'
    : route.view === 'hall'
      ? 'In the hall'
      : showRoom
        ? 'Now inside'
        : 'This floor';
  const headline = onFoot
    ? [`${BUILDING_NAMES[route.building]}, floor ${route.floor}.`, 'Walk around.']
    : showRoom && selected
    ? [`${selected.roomNumber}.`, 'Make it yours.']
    : route.view === 'hall'
      ? [`Floor ${route.floor}.`, 'Pick a door.']
      : route.view === 'building'
        ? ['Start outside.', 'Walk in.']
        : [`Floor ${route.floor}.`, 'Look around.'];
  const placeName = onFoot ? underfoot?.title ?? 'Hall' : showRoom && selected ? `${BUILDING_NAMES[route.building]} ${selected.roomNumber}` : BUILDING_NAMES[route.building];

  const placeList = !showRoom && plan3d && (
    <div className="tower-places">
      {onFoot && (
        <MiniMap floor={plan3d} hallWidth={layout.hallWidth} active={underfoot?.id} onPlace={walkTo}>
          <g ref={you} className="mini-you"><path d="M0 4.2 L2.1 -1.6 L0 -0.6 L-2.1 -1.6 Z" /></g>
        </MiniMap>
      )}
      {LIST_ORDER.map((group) => {
        const places = plan3d.commons.filter((c) => c.group === group && c.walkable);
        if (!places.length) return null;
        return (
          <div key={group} role="group" aria-label={GROUP_LABELS[group]}>
            <p className="tower-kicker">{GROUP_LABELS[group]}</p>
            <div className="tower-place-list">
              {places.map((c) => <button key={c.id} type="button" aria-pressed={onFoot && underfoot?.id === c.id} onClick={() => walkTo(c.id)}>{c.title}{c.source === 'guess' && <small>Guess</small>}</button>)}
            </div>
          </div>
        );
      })}
      {!plan3d.commons.some((c) => c.walkable) && <p className="tower-availability">No shared rooms are on file for this floor{layout.fromPlan ? '' : ', and Sand has no floor plan to check'}. You can walk the hall.</p>}
    </div>
  );

  const roomGrid = (
    <>
      {showRoom && <p className="tower-kicker tower-other-rooms">Other rooms on floor {route.floor}</p>}
      <div className="tower-rooms" key={`${route.building}-${route.floor}`} role="group" aria-label="Rooms on this floor">
        {rooms.map((room, i) => {
          const hasModel = Boolean(PACKS[room.roomNumber]?.glbFile);
          return (
            <button
              key={room.id}
              style={{ '--i': Math.min(i, 24) } as React.CSSProperties}
              type="button"
              aria-pressed={selected?.id === room.id}
              data-unchecked={isEstimate(room.roomNumber) && !checkedRooms.has(room.roomNumber) ? '' : undefined}
              aria-label={isEstimate(room.roomNumber) && !checkedRooms.has(room.roomNumber) ? `${room.roomNumber}, estimate, not checked` : undefined}
              onClick={() => {
                if (route.view === 'hall' && route.roomId === room.id && hasModel) stepInside();
                else choose({ building: route.building, floor: route.floor, view: route.view === 'room' && route.roomId === room.id ? 'room' : 'hall', roomId: room.id });
              }}
            >
              {room.roomNumber}
              {sceneForRoom(room.id) && <Footprints size={12} aria-label="Walkthrough available" />}
            </button>
          );
        })}
      </div>
    </>
  );

  const roomDetail = selected ? (
    <div className="tower-room-detail" key={selected.id}>
      <div className="tower-room-title">
        <Foil />
        <h4>{BUILDING_NAMES[route.building]} {selected.roomNumber}</h4>
        <span>{scene ? 'Captured walkthrough' : selectedEstimate ? 'Estimated layout' : glbUrl ? '3D layout model' : 'Room record'}</span>
      </div>
      <div className="tower-badges">
        <span>Floor {route.floor}</span>
        {glbUrl && !selectedEstimate && <span>3D model</span>}
        {selectedEstimate && <span className={selectedUnchecked ? "is-unchecked" : "is-done"}>{selectedUnchecked ? "Awaiting field match" : "Matched in Room Check"}</span>}
        {scene && <span className="is-scan">Walkthrough</span>}
        {selected.requiresFieldCheck && <span className="is-warn">Field check</span>}
      </div>

      {showRoom && <ToolTabs tool={activeTool} onTool={setTool} modelUnavailable={modelUnavailable} />}
      {showRoom && toolContext && activeTool !== 'finish' && <ToolPanel key={`${activeTool}-${toolContext.roomId}`} tool={activeTool} {...toolContext} />}
      {studio && showRoom && activeTool === 'finish' && (
        <FinishPanel
          state={finish} info={studio} grouts={FINISH_PROFILES.grouts} roomLabel={selected.roomNumber} recorded={recorded}
          onChange={changeFinish} onReset={resetFinish} onView={flyTo}
          comparing={comparing} onCompare={setComparing}
          shareUrl={shareUrl}
        />
      )}

      {selectedEstimate && <p className="tower-notice">Drawn from the floor plan. <a href={roomCheckUrl(selected.roomNumber)}>Open {selected.roomNumber} in Room Check</a></p>}

      {!glbUrl && (poster && !posterFailed
        ? <img className="tower-room-poster" src={poster} alt={`${BUILDING_NAMES[route.building]} ${selected.roomNumber} rendered layout`} onError={() => setPosterFailed(true)} />
        : <div className="tower-empty"><Building2 size={30} aria-hidden="true" /><p>No separate interior file is registered for this room. Its outline is still in the building.</p></div>)}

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
      <RoomResidentsCard roomId={selected.id} roomNumber={selected.roomNumber} building={route.building} floor={route.floor} />
      {onOpenMaintenance && route.building !== 'sand' && (
        <button className="tower-maintenance-link" type="button" onClick={() => onOpenMaintenance(selected.roomNumber)}>
          <Wrench size={14} aria-hidden="true" /> Log maintenance for {selected.roomNumber}
        </button>
      )}
      <a className="tower-record-link" href={suiteRoomUrl(SUITE_HOME, selected.id)}>Open this room in the Suite <ArrowUpRight size={14} aria-hidden="true" /></a>
    </div>
  ) : <div className="tower-empty"><Footprints size={28} aria-hidden="true" /><p>Go in, then pick a room number.</p></div>;

  return (
    <section ref={section} className="tower-journey" data-view={route.view} aria-labelledby="tower-heading" data-testid="tower-journey">
      <div className="tower-hero">
        <div className="tower-hero-copy">
          <h2 id="tower-heading"><Swap text={headline[0]} /> <em><Swap text={headline[1]} from={headline[0].split(' ').length} /></em></h2>
          <p className="tower-sub">
            {onFoot
              ? `Use the ${matchMedia('(pointer: coarse)').matches ? 'stick to walk and drag to look' : 'W A S D or arrow keys to walk, and drag to look'}. Tap the floor to go there, or a door to see that room.`
              : route.view === 'building'
              ? unchecked
                ? 'Rooms in red are estimated from the architect sheets and still need a check on site.'
                : `Choose a floor, then a door. The shell follows ${layout.fromPlan ? 'the architect sheets' : 'the map outline'}.`
              : route.view === 'hall'
                ? 'Models come from drawings. Confirm dimensions in person.'
                : showRoom
                  ? selectedEstimate
                    ? 'This layout is an estimate from the floor plan.'
                    : 'Change the finishes in the panel and watch the room follow.'
                  : 'Pick a room to see what is on file.'}
          </p>
        </div>
        <div ref={buildingsRef} className="tower-buildings glide" role="group" aria-label="Choose a building">
          {(Object.keys(BUILDING_NAMES) as JourneyBuilding[]).map((id) => (
            <button key={id} type="button" aria-pressed={route.building === id} onClick={() => choose({ building: id, floor: 1, view: 'building' })}>{BUILDING_NAMES[id]}</button>
          ))}
        </div>
      </div>

      {route.view === 'building' && (
        <nav className="tower-shortcuts" aria-label="Tour shortcuts">
          <a href={`#/tower/${route.building}/1/walk`}><Footprints size={17} strokeWidth={1.5} aria-hidden="true" />Walk the common areas</a>
          <a href={`#/tower/${route.building}/1/walk/${route.building}-1-north`}><Trees size={17} strokeWidth={1.5} aria-hidden="true" />Walk outside</a>
          <a href="#/cameras"><Cctv size={17} strokeWidth={1.5} aria-hidden="true" />Camera wall</a>
          <a href="#/tower/surf/4/surf-3407?tool=arrange"><Move size={17} strokeWidth={1.5} aria-hidden="true" />Move furniture</a>
          <a href="#/tower/surf/4/surf-3407?tool=hand"><Hand size={17} strokeWidth={1.5} aria-hidden="true" />Move with your hand</a>
          <a href="#/ops/wiki?ask="><MessageCircleQuestion size={17} strokeWidth={1.5} aria-hidden="true" />Ask the wiki</a>
          <a href="#/ops/contacts?residents=1"><Mail size={17} strokeWidth={1.5} aria-hidden="true" />Message residents</a>
          <a href="#/renders"><Camera size={17} aria-hidden="true" />Studio renders</a>
          <a href="#/ops"><Building2 size={17} strokeWidth={1.5} aria-hidden="true" />Operations hub</a>
          <a href="#/ops/comms"><MessageSquare size={17} strokeWidth={1.5} aria-hidden="true" />Teamchat</a>
          <a href="#/ops/shifts"><CalendarClock size={17} strokeWidth={1.5} aria-hidden="true" />RA & OA shifts</a>
          <a href="#/progress"><ChartNoAxesColumnIncreasing size={17} aria-hidden="true" />Progress replay</a>
          <a href="#/ops/inventory"><Sofa size={17} aria-hidden="true" />Inventory & stock</a>
          <a href="#/cards"><IdCard size={17} aria-hidden="true" />Door cards</a>
          <a href="#/tower/sail/2/sail-2201?tool=wipe"><Columns2 size={17} aria-hidden="true" />Before and after</a>
        </nav>
      )}

      {routeNotice && (
        <p className="tower-notice" role="status">
          {routeNotice}{' '}
          <button type="button" onClick={() => setRouteNotice('')} className="underline">Dismiss</button>
        </p>
      )}

      <div className={`tower-experience${showRoom ? ' is-room' : ''}${moving ? ' is-moving' : ''}${moving && hand !== 'off' ? ' is-hand' : ''}`}>
        <div className="tower-stage-shell">
          <div className="tower-canvas-sticky">
            {webglOk
              ? <>
                  {onFoot && (
                    <div className="tower-canvas-layer">
                      <StageBoundary fallback={fallback}>
                        <WalkStage
                          key={`${resetTick}-${route.building}`} ref={walker} layout={layout} floorIndex={floorIndex} placeId={route.placeId} spot={route.at} trip={trip} reduce={reduce}
                          label={`Walking ${BUILDING_NAMES[route.building]} floor ${route.floor}`}
                          onPlace={onPlace} onMove={onMove}
                          onRoom={(roomId) => choose({ building: route.building, floor: route.floor, view: 'hall', roomId })}
                          onLoaded={() => setModelsReady(true)} onLoadError={() => setModelsFailed(true)}
                        />
                      </StageBoundary>
                    </div>
                  )}
                  {!showRoom && !onFoot && (
                  <div className="tower-canvas-layer">
                    <StageBoundary fallback={fallback}>
                      <BuildingStage
                        key={`${resetTick}-${route.building}`}
                        label={route.view === 'building' ? `3D view of the ${BUILDING_NAMES[route.building]} building from outside` : `3D view of ${BUILDING_NAMES[route.building]} floor ${route.floor}`}
                        layout={layout}
                        active
                        view={sceneView}
                        floorIndex={floorIndex}
                        roomId={route.roomId}
                        entering={entering}
                        reduce={reduce}
                        onPick={onPick}
                        onEntered={onEntered}
                        onLoaded={() => setModelsReady(true)}
                        onLoadError={() => setModelsFailed(true)}
                      />
                    </StageBoundary>
                  </div>
                  )}
                  {showRoom && (
                    <div className="tower-canvas-layer" role="img" aria-label={`3D model of ${BUILDING_NAMES[route.building]} room ${selected?.roomNumber ?? ''} on floor ${route.floor}`}>
                      <StageBoundary key={glbUrl} fallback={fallback} onError={() => setFailedUrl(glbUrl ?? null)}>
                        <TowerStage
                          building={route.building}
                          floors={floors}
                          floor={route.floor}
                          progress={0}
                          reduce={reduce}
                          onSelectFloor={rideTo}
                          glbUrl={glbUrl}
                          finish={shown}
                          viewTick={viewTick}
                          onModelReady={modelReady}
                          extras={toolContext ? (room) => <ToolScene key={toolContext.roomId} tool={activeTool} {...toolContext} {...room} /> : undefined}
                        />
                      </StageBoundary>
                    </div>
                  )}
                </>
              : fallback}
          </div>

          <div className="tower-stage-ui">
            <div className="tower-stage-top">
              <div className="tower-stage-name">
                <span>{placeLabel}</span>
                <strong>{placeName}</strong>
              </div>
              <span className="tower-stage-actions">
                {showRoom && !modelUnavailable && (
                  <button
                    type="button"
                    className={`tower-enter tower-move-btn${activeTool === 'arrange' ? ' is-active' : ''}`}
                    aria-pressed={activeTool === 'arrange'}
                    onClick={() => setTool(activeTool === 'arrange' ? 'finish' : 'arrange')}
                  >
                    <Move size={15} aria-hidden="true" />
                    <span className="tower-move-full">{activeTool === 'arrange' ? 'Done moving' : 'Move furniture'}</span>
                    <span className="tower-move-short">{activeTool === 'arrange' ? 'Done' : 'Move'}</span>
                  </button>
                )}
                <button type="button" className="tower-exit lit" onClick={() => (showRoom ? setViewTick : setResetTick)((n) => n + 1)} aria-label="Reset the 3D view"><RotateCcw size={15} aria-hidden="true" /><span>Reset view</span></button>
                <button type="button" className="tower-exit lit" onClick={() => void copyLink()} aria-live="polite">{copied ? <Check size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}<span>{copied ? 'Link copied' : 'Copy link'}</span></button>
                {onFoot
                  ? <>
                      <button type="button" className="tower-exit lit" onClick={() => choose({ building: route.building, floor: route.floor, view: 'building' })}><ArrowLeft size={14} aria-hidden="true" /> <span>Outside view</span></button>
                      <button type="button" className="tower-enter lit" onClick={hangCamera}><Cctv size={15} aria-hidden="true" /> <span className="tower-move-full">Hang a camera here</span><span className="tower-move-short">Camera</span></button>
                    </>
                  : showRoom
                  ? <button type="button" className="tower-exit lit" onClick={() => choose({ building: route.building, floor: route.floor, view: 'hall', roomId: route.roomId })}><ArrowLeft size={14} aria-hidden="true" /> <span>Hall</span></button>
                  : route.view === 'hall'
                    ? <>
                        <button type="button" className="tower-exit lit" onClick={() => choose({ building: route.building, floor: route.floor, view: 'building' })}><ArrowLeft size={14} aria-hidden="true" /> <span>Outside</span></button>
                        {glbUrl && <button type="button" className="tower-enter lit" onClick={stepInside}>Step inside</button>}
                      </>
                    : <>
                        <button type="button" className="tower-exit lit is-worded" onClick={() => walkTo()}><Footprints size={15} aria-hidden="true" /> <span>Walk</span></button>
                        <button type="button" className="tower-enter lit" onClick={goIn}>Go in</button>
                      </>}
              </span>
            </div>
            <div className="tower-stage-bottom">
              <div className="tower-floor-display" hidden={onFoot}>
                <span>{showRoom ? 'Room' : route.view === 'building' ? BUILDING_NAMES[route.building] : 'Floor'}</span>
                <strong key={showRoom ? route.roomId : route.floor}>{showRoom && selected ? selected.roomNumber : route.view === 'building' ? 'All' : route.floor}</strong>
                <small>
                  {showRoom ? toolById(tool)?.hint ?? 'Drag to orbit · pinch to zoom' : route.view === 'hall' ? 'Drag to look around' : 'Drag to turn and tilt · pinch to zoom'}
                </small>
              </div>
              {moving && selected && <ArrangeBar roomId={selected.id} />}
            </div>
            {onFoot && saved && (
              <p className="tower-saved" role="status">{saved === 'full' ? 'You have 24 cameras of your own, the most this keeps. Remove one first.' : <>Camera added. <a href={`#/cameras/${saved}`}>See its picture</a></>}</p>
            )}
            {showRoom && webglOk && !studio && failedUrl !== glbUrl && <div className="tower-model-status" role="status"><Loader2 size={14} className="tower-spin" aria-hidden="true" /> Opening {selected?.roomNumber}…</div>}
            {!showRoom && !modelsReady && !modelsFailed && <div className="tower-model-status" role="status"><Loader2 size={14} className="tower-spin" aria-hidden="true" /> Placing the room models…</div>}
            {modelsFailed && !showRoom && <div className="tower-model-status" role="status">The room models did not load. The building shell is still here.</div>}
          </div>

          {moving && selected && studio && hand !== 'off' && <Suspense fallback={null}><HandLayer roomId={selected.id} /></Suspense>}

          {!showRoom && (
            <nav ref={railRef} className="tower-floor-rail glide" aria-label="Choose a floor">
              <button type="button" aria-label="Previous floor" disabled={route.floor === floors[0]} onClick={() => rideTo(floors[Math.max(0, floors.indexOf(route.floor) - 1)])}><ArrowDown size={16} /></button>
              {floors.map((floor) => <button key={floor} type="button" aria-current={route.view !== 'building' && route.floor === floor ? 'step' : undefined} onClick={() => rideTo(floor)} aria-label={`Floor ${floor}`}>{floor}</button>)}
              <button type="button" aria-label="Next floor" disabled={route.floor === floors[floors.length - 1]} onClick={() => rideTo(floors[Math.min(floors.length - 1, floors.indexOf(route.floor) + 1)])}><ArrowUp size={16} /></button>
            </nav>
          )}
        </div>

        <div className="tower-panel glass">
          <div className="tower-floor-heading">
            <p className="tower-kicker">{BUILDING_NAMES[route.building]}, {route.view === 'building' ? 'outside' : `floor ${route.floor}`}</p>
            <h3>{onFoot ? underfoot?.title ?? 'In the hall' : showRoom && selected ? `Inside ${selected.roomNumber}` : route.view === 'hall' ? 'Pick a door' : route.view === 'floor' ? 'Pick a room' : 'The whole building'}</h3>
            <p>
              {onFoot
                ? underfoot?.note || 'Doors on both sides. Tap one to see that room.'
                : showRoom
                ? (activeTool === 'arrange'
                  ? 'Drag any piece to move it, or drag empty space to turn the room. Unlock everything to move the kitchen and bathroom too, or use your hand through the camera.'
                  : studio
                    ? 'The room model is open. Tap Move furniture to rearrange it, or drag to orbit.'
                    : 'The room model opens in the stage.')
                : route.view === 'hall'
                  ? 'You are in the hall. Choose a room, then step inside when that room has its own model.'
                  : estimated.length
                    ? `${estimated.length} floor-plan models. ${matched} matched in Room Check. ${unchecked} awaiting a field match.`
                    : modelled === placed.length
                      ? `All ${placed.length} rooms in this building have a 3D layout model.`
                      : `${modelled} of ${placed.length} rooms in this building have a 3D layout model. The rest are empty outlines.`}
            </p>
            {!layout.fromPlan && <p className="tower-notice">Sand’s U shape comes from the map and aerial photo. Room positions follow the door numbers, site photos and scanned room sizes, not an architect sheet.</p>}
          </div>
          {rooms.some((r) => r.requiresFieldCheck) && <p className="tower-notice">Floor 5 layouts require field confirmation. Models are reference layouts.</p>}
          {!selected && !onFoot && (
            <BuildingFloorOutreachCard building={route.building} floor={route.floor} isBuildingView={route.view === 'building'} />
          )}
          {showRoom ? <>{roomDetail}{roomGrid}</> : onFoot ? placeList : selected ? <>{roomGrid}{roomDetail}{placeList}</> : <>{roomGrid}{placeList}{roomDetail}</>}
        </div>
      </div>
    </section>
  );
}
