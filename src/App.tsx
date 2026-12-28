import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Building2, Check, KeyRound, Maximize2, PictureInPicture2, Search, X } from 'lucide-react';
import { LOCAL_ONLY, STATE_API, TOUR_API, TOUR_READ_API } from './config';
import { TOUR_FLOORS, type TourFloor, type TourItem, type TourItemKind } from './data/tour3dPlan';
import { TOUR, TOUR_STOPS, sceneById, sceneForRoom } from './data/tourRegistry';
import renderPacks from './data/renderPacks.json';
import { isEstimate, useCheckedRooms } from './lib/surfChecks';
import type { TourBuilding } from './lib/tour3d';
import {
  MODEL_CHECK,
  SKIP_LABEL,
  canSkip,
  checksFor,
  describePlanType,
  emptyTourState,
  normalizeTourState,
  floorId,
  itemComplete,
  mergeTourUpdate,
  type TourState,
  type TourUpdate,
} from './lib/tour3d';
import { FloorMap, itemTitle } from './components/FloorMap';
import { MaintenanceBoard } from './components/MaintenanceBoard';
import { PLANS } from './data/floorplanRegistry';
import { parseStudioHash, studioHash, type StudioRoute } from './lib/studioRoute';
import { RoomVisual } from './components/RoomVisual';
import { Swap } from './components/Swap';
import { sceneBadge } from './lib/spatialData';
import { readTowerRoute, towerHash, type ExploreMode, type JourneyRoom } from './lib/journey';
import journeyRoster from './data/journeyRooms.json';
import { EMBED } from './pad/embed';
import { popStore, usePop } from './pad/pop';
import { useGlide } from './lib/glide';
import { Foil } from './components/Foil';
import { startFoil, startLight } from './lib/light';
import { ResidentOutreachPortal } from './components/ResidentOutreach';
import './pad/embed.css';

/** The seven places, each with its own colour. */
const PLACES = [
  { id: 'tower', label: 'Tower', full: 'Tower explorer', tint: '#ff9500' },
  { id: 'progress', label: 'Progress', full: 'Progress', tint: '#5ac8fa' },
  { id: 'cameras', label: 'Cameras', short: 'Cams', full: 'Camera wall', tint: '#0a84ff' },
  { id: 'ops', label: 'Operations', short: 'Ops', full: 'Operations and property management', tint: '#ff3b30' },
  { id: 'pad', label: 'Directory', short: 'Pad', full: 'Directory pad', tint: '#af52de' },
  { id: 'checklist', label: 'Rooms', full: 'Floor map and rooms', tint: '#34c759' },
  { id: 'walk', label: 'Maintenance', short: 'Repairs', full: 'Maintenance map', tint: '#ffcc00' },
] satisfies { id: Mode; label: string; short?: string; full: string; tint: string }[];

const TourViewer = lazy(() => import('./components/TourViewer').then((m) => ({ default: m.TourViewer })));
const SpatialStudio = lazy(() => import('./components/SpatialStudio').then((m) => ({ default: m.SpatialStudio })));
const DataReport = lazy(() => import('./components/DataReport').then((m) => ({ default: m.DataReport })));
const TowerJourney = lazy(() => import('./components/TowerJourney').then((m) => ({ default: m.TowerJourney })));
const PadPage = lazy(() => import('./pad/PadPage').then((m) => ({ default: m.PadPage })));
const ProgressPage = lazy(() => import('./progress/ProgressPage'));
const FurniturePage = lazy(() => import('./furniture/FurniturePage'));
const CardsPage = lazy(() => import('./cards/CardsPage'));
const RendersPage = lazy(() => import('./renders/RendersPage'));
const CamerasPage = lazy(() => import('./cameras/CamerasPage'));
const OpsPage = lazy(() => import('./ops/OpsPage'));
const PopBox = lazy(() => import('./pad/PopBox').then((m) => ({ default: m.PopBox })));
const JOURNEY_ROOMS = journeyRoster.rooms as JourneyRoom[];

type SlimPack = { dir: string; code: string; v: string; dollhouseFile: string; glbFile: string; glbPath?: string; estimate?: boolean };
const PACKS = renderPacks as Record<string, SlimPack>;

type Mode = 'tower' | 'progress' | 'furniture' | 'cards' | 'renders' | 'cameras' | 'ops' | 'pad' | 'checklist' | 'walk';
/** Pages with an address of their own. Anything after the name belongs to the page. */
const pageOf = (hash: string): Mode | null => {
  const name = /^#\/(progress|furniture|cards|renders|cameras|ops)(?:[/?]|$)/.exec(hash)?.[1];
  return (name as Mode | undefined) ?? null;
};

const EDIT_KEY_STORAGE = 'vv3d-edit-key';
// Ticks saved without an editor key (or while offline) live here so a reload keeps them.
const LOCAL_PROGRESS_STORAGE = 'vv3d-local-progress';
const readLocalProgress = (): TourState => {
  try {
    return normalizeTourState(JSON.parse(localStorage.getItem(LOCAL_PROGRESS_STORAGE) || 'null'));
  } catch {
    return emptyTourState();
  }
};
const writeLocalProgress = (state: TourState) => {
  try {
    if (Object.keys(state.items).length) localStorage.setItem(LOCAL_PROGRESS_STORAGE, JSON.stringify(state));
    else localStorage.removeItem(LOCAL_PROGRESS_STORAGE);
  } catch {
    /* storage blocked: kept for this visit only */
  }
};
/** Cloud state with this device's newer local ticks laid on top. */
const overlayLocal = (cloud: TourState, local: TourState): TourState => {
  const items = { ...cloud.items };
  for (const [id, mine] of Object.entries(local.items)) {
    if (!items[id] || mine.updatedAt > items[id].updatedAt) items[id] = mine;
  }
  return { items, updatedAt: cloud.updatedAt > local.updatedAt ? cloud.updatedAt : local.updatedAt };
};
const BUILDINGS: Array<{ id: TourBuilding; label: string }> = [
  { id: 'sail', label: 'Sail' },
  { id: 'surf', label: 'Surf' },
];
/** Any tower/room-looking hash mounts the tower, which canonicalises bad ones. */
const towerHashLike = (hash: string) => /^#\/(tower|room)\b/.test(hash);
const KIND_ORDER: TourItemKind[] = ['unit', 'scan', 'hallway', 'staff', 'plan', 'stair', 'elevator'];
const KIND_LABEL: Record<TourItemKind, string> = {
  unit: 'Apartments',
  scan: 'Common spaces',
  hallway: 'Corridors',
  staff: 'Staff spaces',
  plan: 'Utility rooms',
  stair: 'Stairs',
  elevator: 'Elevators',
};

type BridgeStatus = 'connecting' | 'linked' | 'offline';

export function App() {
  const [building, setBuilding] = useState<TourBuilding>('sail');
  const [level, setLevel] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [progress, setProgress] = useState<TourState>(() => readLocalProgress());
  const [roomStatus, setRoomStatus] = useState<Record<string, string>>({});
  const [bridge, setBridge] = useState<BridgeStatus>('connecting');
  const [saveMsg, setSaveMsg] = useState('');
  const [hasKey, setHasKey] = useState(() => {
    try {
      return Boolean(localStorage.getItem(EDIT_KEY_STORAGE));
    } catch {
      return false;
    }
  });
  const showEditControls = useMemo(() => {
    if (hasKey) return true;
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('edit') === '1';
  }, [hasKey]);

  const checkedRooms = useCheckedRooms();
  const [query, setQuery] = useState('');
  // Simple checker: one room at a time for a walking review. Sticky per device.
  const [simpleCheck, setSimpleCheck] = useState(() => {
    try {
      return localStorage.getItem('vv3d-checker-simple') !== '0';
    } catch {
      return true;
    }
  });
  const setSimple = (on: boolean) => {
    setSimpleCheck(on);
    try {
      localStorage.setItem('vv3d-checker-simple', on ? '1' : '0');
    } catch {
      /* storage blocked: kept for this visit */
    }
  };
  // Deep link: #/tour/<sceneId> opens the full-screen tour over the checklist.
  const readTourHash = () => {
    const m = /^#\/tour\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(window.location.hash);
    return m && sceneById(m[1]) ? m[1] : null;
  };
  const [dataRoute, setDataRoute] = useState(() => window.location.hash === '#/data');
  const tourOpenerRef = useRef<HTMLElement | null>(null);
  const [tourScene, setTourScene] = useState<string | null>(() => (typeof window === 'undefined' ? null : readTourHash()));
  useEffect(() => {
    const onHash = () => {
      // Record what opened the tour (a hash link or button) before the viewer mounts and the
      // page behind it goes inert; focus returns there on close.
      const a = document.activeElement as HTMLElement | null;
      if (readTourHash() && a && a !== document.body && !a.closest('[data-testid=tour-viewer]')) tourOpenerRef.current = a;
      setTourScene(readTourHash());
      setDataRoute(window.location.hash === '#/data');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // While the tour is open, the page behind it is inert: no Tab stops, clicks or
  // screen-reader reading under the full-screen dialog.
  // Layout effect so inert is lifted in the same commit, before closeTour's rAF focus.
  useLayoutEffect(() => {
    const els = [document.querySelector('header'), document.querySelector('main')].filter(Boolean) as HTMLElement[];
    els.forEach((el) => { if (tourScene) el.setAttribute('inert', ''); else el.removeAttribute('inert'); });
    return () => els.forEach((el) => el.removeAttribute('inert'));
  }, [tourScene]);
  // The Spatial Studio route stays set while a full-screen tour opened from it is up,
  // so closing the tour returns to the same stop (and the studio isn't unmounted).
  const studioRef = useRef<StudioRoute | null>(null);
  const towerBackRef = useRef<string>('#/tower/sail/1');
  const openTour = useCallback((sceneId: string, explore?: ExploreMode) => {
    if (readTowerRoute(window.location.hash, JOURNEY_ROOMS)) towerBackRef.current = window.location.hash;
    const url = new URL(window.location.href);
    if (explore) url.searchParams.set('explore', explore);
    else url.searchParams.delete('explore');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    tourOpenerRef.current = document.activeElement as HTMLElement | null;
    window.location.hash = `#/tour/${sceneId}`;
  }, []);
  const closeTour = useCallback(() => {
    const back = studioRef.current;
    const room = JOURNEY_ROOMS.find((r) => r.id === sceneById(tourScene)?.roomKey);
    const hash = back?.planId ? studioHash(back.planId, back.poiId) : room && (towerBackRef.current === '#/tower/sail/1' || towerBackRef.current === '#/tower/sail') ? towerHash({ building: room.building, floor: room.floor, view: 'room', roomId: room.id }) : towerBackRef.current;
    history.pushState(null, '', window.location.pathname + window.location.search + hash);
    setTourScene(null);
    if (!back) setMode('tower');
    requestAnimationFrame(() => tourOpenerRef.current?.focus?.());
  }, [tourScene]);
  const [mode, setMode] = useState<Mode>(() => {
    const hash = window.location.hash;
    const page = pageOf(hash);
    if (page) return page;
    if (/^#\/pad(\?|$)/.test(hash)) return 'pad';
    if (hash === '#/map') return 'checklist';
    if (hash === '#/maintenance') return 'walk';
    if (towerHashLike(hash)) return 'tower';
    return !hash ? 'tower' : 'checklist';
  });
  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash;
      const page = pageOf(hash);
      if (page) setMode(page);
      else if (/^#\/pad(\?|$)/.test(hash)) setMode('pad');
      else if (hash === '#/map') setMode('checklist');
      else if (hash === '#/maintenance') setMode('walk');
      // No address at all is the front page, which is the tower.
      else if (!hash || towerHashLike(hash)) setMode('tower');
    };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, []);
  // Spatial Studio route: #/studio/<planId>/<poiId>. ?poi=<id> on first load also opens it.
  const [studio, setStudio] = useState<StudioRoute | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const poi = params.get('poi');
    const fromHash = parseStudioHash(window.location.hash);
    if (poi) {
      const plan = PLANS.find((p) => p.id === fromHash?.planId && p.pois.some((q) => q.id === poi)) ?? PLANS.find((p) => p.pois.some((q) => q.id === poi));
      if (plan) {
        params.delete('poi');
        const qs = params.toString();
        history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${studioHash(plan.id, poi)}`);
        return { planId: plan.id, poiId: poi };
      }
    }
    return fromHash;
  });
  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash;
      const route = parseStudioHash(hash);
      // A tour opened from inside the studio (header Tour button or the panel link):
      // keep the studio route, and remember what opened it for focus on close.
      if (!route && /^#\/tour\//.test(hash) && studioRef.current) return;
      setStudio(route);
    };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, []);
  const goStudio = useCallback((planId: string, poiId: string | null, replace = false) => {
    const url = `${window.location.pathname}${window.location.search}${studioHash(planId, poiId)}`;
    if (replace) history.replaceState(null, '', url);
    else if (window.location.hash !== studioHash(planId, poiId)) history.pushState(null, '', url);
    setStudio({ planId, poiId });
  }, []);
  studioRef.current = studio;
  const view: Mode | 'studio' = studio ? 'studio' : mode;
  const navRef = useGlide<HTMLElement>();
  useEffect(() => { startLight(); startFoil(); }, []);
  const chooseView = (v: Mode | 'studio') => {
    if (v === 'studio') {
      if (!studio && PLANS[0]) goStudio(PLANS[0].id, PLANS[0].pois[0]?.id ?? null);
      return;
    }
    if (studio) setStudio(null);
    if (v === 'tower') { window.location.hash = towerBackRef.current; }
    // The Directory has tabs in its address, so it has to hear that the address changed.
    else if (v === 'pad') window.location.hash = '#/pad';
    else {
      const hash = v === 'checklist' ? '#/map' : v === 'walk' ? '#/maintenance' : `#/${v}`;
      if (window.location.hash !== hash) history.pushState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
    }
    setMode(v);
  };
  const pop = usePop();
  const detailRef = useRef<HTMLDivElement | null>(null);

  /** Tower room → its floor on the maintenance map. */
  const openMaintenance = (roomNumber: string) => {
    for (const f of TOUR_FLOORS) {
      const item = [...f.units, ...f.spaces, ...f.vertical].find((i) => i.id === roomNumber);
      if (!item) continue;
      chooseView('walk');
      setBuilding(f.building);
      setLevel(f.level);
      setSelectedId(item.id);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
  };

  useEffect(() => {
    if (LOCAL_ONLY) {
      setBridge('offline');
      return;
    }
    let dead = false;
    (async () => {
      try {
        const res = await fetch(TOUR_READ_API);
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { data?: TourState };
        if (!body.data) throw new Error('no records');
        if (!dead) {
          setProgress(overlayLocal(normalizeTourState(body.data), readLocalProgress()));
          setBridge('linked');
        }
      } catch {
        if (!dead) setBridge('offline');
      }
      try {
        const res = await fetch(STATE_API);
        if (res.ok) {
          const body = (await res.json()) as { data?: { rooms?: Array<{ building?: string; roomNumber?: string; status?: string }> } };
          const rooms = body.data?.rooms ?? [];
          if (!dead) {
            const map: Record<string, string> = {};
            for (const r of rooms) if (r.building && r.roomNumber) map[`${r.building}-${r.roomNumber}`] = r.status ?? '';
            setRoomStatus(map);
          }
        }
      } catch {
        /* fallback silently */
      }
    })();
    return () => {
      dead = true;
    };
  }, []);

  const floorsOf = useCallback((b: TourBuilding) => TOUR_FLOORS.filter((f) => f.building === b), []);
  const buildingFloors = floorsOf(building);
  const maxLevel = Math.max(...buildingFloors.map((f) => f.level));
  const effLevel = Math.min(level, maxLevel);
  const floor: TourFloor = buildingFloors.find((f) => f.level === effLevel) ?? buildingFloors[0];

  const items = useMemo(() => [...floor.units, ...floor.spaces, ...floor.vertical], [floor]);
  const selected: TourItem | null = items.find((i) => i.id === selectedId) ?? null;

  const modelDone = useCallback(
    (item: TourItem) => item.kind === 'unit' && (roomStatus[`${floor.building}-${item.id}`] === 'rendered_uploaded' || (Boolean(PACKS[item.id]?.glbFile) && (!isEstimate(item.id) || checkedRooms.has(item.id)))),
    [floor.building, roomStatus, checkedRooms],
  );

  const buildingTotals = useCallback(
    (b: TourBuilding) => {
      let done = 0;
      let total = 0;
      for (const f of floorsOf(b)) {
        for (const item of [...f.units, ...f.spaces, ...f.vertical]) {
          total += 1;
          const md = item.kind === 'unit' && (roomStatus[`${b}-${item.id}`] === 'rendered_uploaded' || (Boolean(PACKS[item.id]?.glbFile) && (!isEstimate(item.id) || checkedRooms.has(item.id))));
          if (itemComplete(item, f.level, progress.items[item.id], md) || progress.items[item.id]?.skip) done += 1;
        }
      }
      return { done, total };
    },
    [floorsOf, progress, roomStatus],
  );

  const ensureKey = useCallback((): string => {
    try {
      const saved = localStorage.getItem(EDIT_KEY_STORAGE) ?? '';
      if (saved.length >= 24) return saved;
    } catch {
      /* storage blocked */
    }
    if (!showEditControls) return '';
    const typed = (window.prompt('Paste the editor key to save updates:') || '').trim();
    if (typed.length >= 24) {
      try {
        localStorage.setItem(EDIT_KEY_STORAGE, typed);
      } catch {
        /* kept for this visit only */
      }
      setHasKey(true);
    }
    return typed;
  }, [showEditControls]);

  const save = useCallback(
    async (update: TourUpdate) => {
      setProgress((s) => mergeTourUpdate(s, update));
      const keepLocal = () => writeLocalProgress(mergeTourUpdate(readLocalProgress(), update));
      if (LOCAL_ONLY) {
        keepLocal();
        setSaveMsg('Saved on this device.');
        return;
      }
      const key = ensureKey();
      if (key.length < 24) {
        keepLocal();
        if (showEditControls) setSaveMsg('Saved on this device only.');
        return;
      }
      try {
        const res = await fetch(TOUR_API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Edit-Key': key },
          body: JSON.stringify(update),
        });
        if (res.status === 401) {
          keepLocal();
          setSaveMsg('Editor key was rejected. Kept on this device only.');
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { data?: TourState };
        const local = readLocalProgress();
        delete local.items[update.itemId];
        writeLocalProgress(local);
        if (body.data) setProgress(overlayLocal(normalizeTourState(body.data), local));
        setBridge('linked');
        setSaveMsg('Saved.');
      } catch {
        keepLocal();
        setSaveMsg('Saved on this device only.');
      }
    },
    [ensureKey, showEditControls],
  );

  const select = useCallback((id: string, scroll = false) => {
    setSelectedId(id);
    if (scroll) {
      requestAnimationFrame(() => {
        const el = detailRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const inView = rect.top >= 64 && rect.top < window.innerHeight - 120;
        if (!inView) {
          const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
        }
      });
    }
  }, []);

  useEffect(() => {
    // Keep a selection that exists on the new floor (tower → maintenance link),
    // drop one that does not.
    setSelectedId((id) => (id && items.some((i) => i.id === id) ? id : null));
  }, [building, effLevel, items]);

  // The simple checker always keeps one room open: the first unfinished one,
  // else the first on the floor.
  useEffect(() => {
    if (view !== 'checklist' || !simpleCheck) return;
    if (selectedId && items.some((i) => i.id === selectedId)) return;
    const firstTodo = items.find((i) => !(itemComplete(i, floor.level, progress.items[i.id], modelDone(i)) || progress.items[i.id]?.skip));
    setSelectedId((firstTodo ?? items[0])?.id ?? null);
  }, [view, simpleCheck, selectedId, items, floor.level, progress, modelDone]);

  const q = query.trim().toLowerCase();
  const visibleItems = q ? items.filter((i) => itemTitle(i).toLowerCase().includes(q) || (i.planType ?? '').toLowerCase().includes(q)) : items;
  const stepRoom = (dir: -1 | 1) => {
    if (!visibleItems.length) return;
    const index = selectedId ? visibleItems.findIndex((item) => item.id === selectedId) : -1;
    select(visibleItems[(index + dir + visibleItems.length) % visibleItems.length].id, true);
  };
  /** Jump to the next room on this floor that still needs a tick. */
  const nextUnchecked = () => {
    const start = selected ? items.findIndex((i) => i.id === selected.id) : -1;
    const ordered = [...items.slice(start + 1), ...items.slice(0, start + 1)];
    const next = ordered.find((i) => !(itemComplete(i, floor.level, progress.items[i.id], modelDone(i)) || progress.items[i.id]?.skip));
    if (next) select(next.id, true);
  };
  /** Answers travel between devices as a small JSON file (no backend needed). */
  const exportAnswers = () => {
    const payload = { app: 'victory-village-3d-tour', version: 1, exportedAt: new Date().toISOString(), items: progress.items };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `victory-village-answers-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const importAnswers = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      const incoming = normalizeTourState('items' in parsed ? parsed : { items: parsed });
      const merged = overlayLocal(progress, incoming);
      setProgress(merged);
      writeLocalProgress(merged);
      setSaveMsg('Answers imported on this device.');
    } catch {
      setSaveMsg('That file is not a Victory Village answers export.');
    }
  };
  const groups = KIND_ORDER.map((kind) => ({ kind, list: visibleItems.filter((i) => i.kind === kind) })).filter((g) => g.list.length > 0);
  const floorChecks = checksFor('floor', floor.level);
  const floorProgress = progress.items[floorId(floor)];

  if (dataRoute) {
    return <Suspense fallback={<p role="status">Loading data…</p>}><DataReport /></Suspense>;
  }

  return (
    <div data-view={view} className={`vv-app ${view === 'pad' ? 'flex h-dvh flex-col overflow-hidden' : 'min-h-dvh'} bg-[rgb(var(--c-141415))] text-[rgb(var(--c-ededed))]`}>
      {!EMBED && <div className="vv-pearl"><Foil soft /></div>}
      {!EMBED && <header className="vv-header">
        <div className="vv-bar glass">
          <h1 className="vv-brand"><span className="vv-seal"><Foil /></span>Victory Village <span>3D Tour</span></h1>
          <nav ref={navRef} className="vv-nav glide" aria-label="Tour views">
            {PLACES.map((place) => (
              <button
                key={place.id}
                type="button"
                aria-label={place.full}
                aria-pressed={view === place.id || (place.id === 'progress' && (view === 'furniture' || view === 'cards' || view === 'renders'))}
                onClick={() => chooseView(place.id)}
                data-testid={`view-${place.id}`}
                style={{ '--dot-tint': place.tint } as React.CSSProperties}
              >
                {place.short ? <><span className="vv-long">{place.label}</span><span className="vv-short">{place.short}</span></> : place.label}
              </button>
            ))}
          </nav>
          <span className="vv-tools">
            {showEditControls && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.75rem] ${
                  bridge === 'linked'
                    ? 'border-[rgb(var(--c-4cc38a)/0.5)] text-[rgb(var(--c-6ee7b7))]'
                    : 'hairline-border-strong text-[rgb(var(--c-a1a1a6))]'
                }`}
                role="status"
              >
                <span className={`h-2 w-2 rounded-full ${bridge === 'linked' ? 'bg-[rgb(var(--c-4cc38a))]' : 'bg-[rgb(var(--c-f7931a))]'}`} aria-hidden="true" />
                {bridge === 'linked' ? 'Sync active' : bridge === 'connecting' ? 'Connecting…' : 'Offline mode'}
              </span>
            )}
            {showEditControls && (
              <button
                type="button"
                onClick={() => {
                  const typed = (window.prompt('Paste the editor key (stored on this device):') || '').trim();
                  if (typed.length >= 24) {
                    try {
                      localStorage.setItem(EDIT_KEY_STORAGE, typed);
                    } catch {
                      /* ignore */
                    }
                    setHasKey(true);
                    setSaveMsg('Editor key saved on this device.');
                  }
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border hairline-border-strong bg-[rgb(var(--c-232325))] px-3 text-[0.8125rem] font-medium hover:bg-[rgb(var(--c-2e2e32))]"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                {hasKey ? 'Edit key set' : 'Add edit key'}
              </button>
            )}
            {!tourScene && view !== 'pad' && !pop.open && (
              <button type="button" data-pop-open data-testid="pop-open" className="vv-icon" aria-label="Pop out tower" title="Pop out tower" onClick={() => popStore.set({ open: true })}>
                <PictureInPicture2 className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            )}
            {TOUR.scenes.length > 0 && (
              <button
                type="button"
                onClick={() => openTour(TOUR_STOPS[0]?.sceneId ?? TOUR.scenes[0].id)}
                className="vv-cta"
                data-testid="open-tour-header"
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
                Tour
              </button>
            )}
          </span>
        </div>
      </header>}

      {view === 'pad' ? (
        <Suspense fallback={<p className="p-6 text-[0.875rem]" role="status">Opening the directory pad…</p>}><PadPage /></Suspense>
      ) : (
      <div key={view} data-theme={view === 'studio' ? 'studio' : undefined}>
      <main className="vv-main vv-view mx-auto max-w-[1480px] space-y-6 px-4 pb-6 pt-8 sm:px-6">
        {!EMBED && (view === 'checklist' || view === 'walk') && (
          <div className="vv-title">
            <h2><Swap text={view === 'walk' ? 'Maintenance.' : 'Every room.'} /> <em><Swap text={view === 'walk' ? 'Log\u00a0it. Track\u00a0it. Done.' : 'Check them off.'} from={1} /></em></h2>
            <p>{view === 'walk' ? 'Pick a room on the map to log and track work.' : 'Use Next room, or swipe the picture left and right.'}</p>
          </div>
        )}

        {view === 'tower' && <Suspense fallback={<p role="status">Opening building explorer…</p>}><TowerJourney onOpenTour={openTour} onOpenMaintenance={openMaintenance} /></Suspense>}

        {view === 'progress' && !tourScene && <Suspense fallback={<p role="status">Opening progress…</p>}><ProgressPage /></Suspense>}
        {view === 'furniture' && <Suspense fallback={<p role="status">Opening furniture…</p>}><FurniturePage /></Suspense>}
        {view === 'cards' && <Suspense fallback={<p role="status">Opening cards…</p>}><CardsPage /></Suspense>}
        {view === 'renders' && <Suspense fallback={<p role="status">Opening studio renders…</p>}><RendersPage /></Suspense>}
        {view === 'cameras' && !tourScene && <Suspense fallback={<p role="status">Opening cameras…</p>}><CamerasPage /></Suspense>}
        {view === 'ops' && <Suspense fallback={<p role="status">Opening operations…</p>}><OpsPage /></Suspense>}

        {/* Unmounted while the tour is open so its WASD listeners and canvas don't run under it. */}
        {view === 'studio' && (
          <Suspense fallback={<p className="text-[0.875rem]" role="status">Opening Spatial Studio…</p>}>
            <SpatialStudio planId={studio?.planId ?? null} poiId={studio?.poiId ?? null} go={goStudio} />
          </Suspense>
        )}

        {view === 'walk' && !tourScene && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Building">
                {BUILDINGS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    aria-pressed={building === b.id}
                    onClick={() => { setBuilding(b.id); setLevel(1); }}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[0.875rem] font-medium ${
                      building === b.id ? 'border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)]' : 'hairline-border-strong bg-[rgb(var(--c-232325))] text-[rgb(var(--c-a1a1a6))]'
                    }`}
                  >
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    {b.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:gap-1.5" role="group" aria-label="Floor">
                {buildingFloors.map((f) => (
                  <button
                    key={f.level}
                    type="button"
                    aria-pressed={effLevel === f.level}
                    onClick={() => setLevel(f.level)}
                    className={`min-h-11 min-w-11 rounded-full border px-3 max-sm:flex-1 max-sm:whitespace-nowrap max-sm:px-1 max-sm:text-[0.8125rem] text-[0.875rem] font-medium ${
                      effLevel === f.level ? 'border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)]' : 'hairline-border-strong bg-[rgb(var(--c-232325))] text-[rgb(var(--c-a1a1a6))]'
                    }`}
                  >
                    Floor {f.level}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[0.75rem] text-[rgb(var(--c-85858b))]">~{floor.widthFt} × {floor.depthFt} ft</span>
            </div>
            <MaintenanceBoard floor={floor} selected={selected} onSelect={(id) => select(id, true)} progress={progress.items} modelDone={modelDone} onGoToRoom={openMaintenance} />
          </div>
        )}

        {view === 'checklist' && simpleCheck && (() => {
          const floorDone = items.filter((i) => itemComplete(i, floor.level, progress.items[i.id], modelDone(i)) || progress.items[i.id]?.skip).length;
          const totals = buildingTotals(building);
          const position = selected ? items.findIndex((i) => i.id === selected.id) + 1 : 0;
          return (
            <section aria-labelledby="simple-checker-title" className="mx-auto w-full max-w-[760px] space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="simple-checker-title" className="text-[1.05rem] font-semibold">Simple checker</h2>
                <span className="font-mono text-[0.75rem] text-[rgb(var(--c-85858b))]">Sail to finish today · Surf next</span>
                <button type="button" onClick={() => setSimple(false)} className="ml-auto min-h-11 rounded-full border hairline-border-strong bg-[rgb(var(--c-232325))] px-4 text-[0.8125rem]">
                  Full view
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Building and floor">
                {BUILDINGS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    aria-pressed={building === b.id}
                    onClick={() => { setBuilding(b.id); setLevel(1); }}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[0.875rem] font-medium ${
                      building === b.id
                        ? 'border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)]'
                        : 'hairline-border-strong bg-[rgb(var(--c-232325))] text-[rgb(var(--c-a1a1a6))]'
                    }`}
                  >
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    {b.label}
                  </button>
                ))}
                <span className="mx-1 h-6 w-px bg-[rgb(var(--c-ededed)/0.12)] max-sm:mx-0 max-sm:h-0 max-sm:w-auto max-sm:basis-full" aria-hidden="true" />
                {buildingFloors.map((f) => (
                  <button
                    key={f.level}
                    type="button"
                    aria-pressed={effLevel === f.level}
                    onClick={() => setLevel(f.level)}
                    className={`min-h-11 min-w-11 rounded-full border px-3 text-[0.875rem] font-medium ${
                      effLevel === f.level
                        ? 'border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)]'
                        : 'hairline-border-strong bg-[rgb(var(--c-232325))] text-[rgb(var(--c-a1a1a6))]'
                    }`}
                  >
                    F{f.level}
                  </button>
                ))}
              </div>

              <div className="vv-card rounded-[22px] border hairline-border bg-[rgb(var(--c-19191b))] p-4 sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-mono text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
                    {building === 'sail' ? 'Sail' : 'Surf'} · Floor {floor.level} · {floorDone}/{items.length} this floor
                  </p>
                  <p className="font-mono text-[0.75rem] text-[rgb(var(--c-85858b))]">{totals.done} of {totals.total} checked in this building</p>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${building === 'sail' ? 'Sail' : 'Surf'} floor ${floor.level} checked`}
                  aria-valuemin={0}
                  aria-valuemax={items.length}
                  aria-valuenow={floorDone}
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-[rgb(var(--c-ededed)/0.08)]"
                >
                  <div className="vv-fill h-full rounded-full bg-[#34c759]" style={{ transform: `scaleX(${items.length ? floorDone / items.length : 0})` }} />
                </div>

                {selected ? (
                  <div className="mt-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-[1.35rem] font-semibold leading-tight">{itemTitle(selected)}</h3>
                        <p className="mt-0.5 text-[0.8125rem] text-[rgb(var(--c-85858b))]">
                          {KIND_LABEL[selected.kind]}
                          {selected.planType ? ` · ${describePlanType(selected.planType)}` : ''}
                          {position ? ` · ${position} of ${items.length}` : ''}
                        </p>
                      </div>
                      {selected.kind === 'unit' && (
                        <span className={`shrink-0 rounded-full border px-2.5 py-1 font-mono text-[0.6875rem] ${modelDone(selected) ? 'border-[rgb(var(--c-4cc38a)/0.5)] text-[rgb(var(--c-6ee7b7))]' : 'hairline-border text-[rgb(var(--c-85858b))]'}`}>
                          {modelDone(selected) ? '3D ready' : 'No model'}
                        </span>
                      )}
                    </div>

                    <div className="mt-3 space-y-1.5">
                      {checksFor(selected.kind, floor.level).map((c) => {
                        const on = progress.items[selected.id]?.checks[c.key] === true;
                        return (
                          <label key={c.key} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-[14px] border px-3 text-[0.9375rem] ${on ? 'border-[rgb(var(--c-4cc38a)/0.45)] bg-[rgb(var(--c-4cc38a)/0.1)]' : 'hairline-border bg-[rgb(var(--c-232325))]'}`}>
                            <input
                              type="checkbox"
                              className="h-5 w-5 shrink-0 accent-[#248a3d]"
                              checked={on}
                              onChange={(e) => void save({ itemId: selected.id, checks: { [c.key]: e.target.checked } })}
                            />
                            {c.label}
                          </label>
                        );
                      })}
                      {canSkip(selected.id) && (
                        <label className="flex min-h-12 items-center gap-3 rounded-[14px] border hairline-border px-3 text-[0.9375rem] text-[rgb(var(--c-a1a1a6))]">
                          <input
                            type="checkbox"
                            className="h-5 w-5 shrink-0 accent-[#248a3d]"
                            checked={progress.items[selected.id]?.skip === true}
                            onChange={(e) => void save({ itemId: selected.id, skip: e.target.checked })}
                          />
                          {SKIP_LABEL}
                        </label>
                      )}
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <button type="button" onClick={() => stepRoom(-1)} className="min-h-12 rounded-[14px] border hairline-border-strong bg-[rgb(var(--c-232325))] px-3 text-[0.875rem] font-medium">Previous</button>
                      <button type="button" onClick={() => stepRoom(1)} className="min-h-12 rounded-[14px] border hairline-border-strong bg-[rgb(var(--c-232325))] px-3 text-[0.875rem] font-medium">Next room</button>
                      <button type="button" onClick={nextUnchecked} className="col-span-2 min-h-12 rounded-[14px] border border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)] px-4 text-[0.875rem] font-medium sm:col-span-1">Next unchecked</button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">Tap a room below to start.</p>
                )}
                {saveMsg && (
                  <p role="status" className="mt-3 text-[0.8125rem] text-[rgb(var(--c-e9b44c))]">{saveMsg}</p>
                )}
              </div>

              <ul className="flex flex-wrap gap-1.5" aria-label="Rooms on this floor">
                {items.map((i) => {
                  const done = itemComplete(i, floor.level, progress.items[i.id], modelDone(i)) || progress.items[i.id]?.skip;
                  const isSel = selected?.id === i.id;
                  return (
                    <li key={i.id}>
                      <button
                        type="button"
                        aria-pressed={isSel}
                        onClick={() => select(i.id)}
                        className={`min-h-9 rounded-full border px-2.5 font-mono text-[0.6875rem] ${
                          isSel
                            ? 'border-[rgb(var(--c-f59e0b)/0.7)] bg-[rgb(var(--c-f59e0b)/0.16)]'
                            : done
                              ? 'border-[rgb(var(--c-4cc38a)/0.4)] text-[rgb(var(--c-6ee7b7))]'
                              : 'hairline-border text-[rgb(var(--c-a1a1a6))]'
                        }`}
                      >
                        {i.kind === 'unit' ? i.id : (i.number ?? i.id)}{done ? ' ✓' : ''}
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="flex flex-wrap items-center gap-2">
                <p className="mr-auto font-mono text-[0.6875rem] leading-relaxed text-[rgb(var(--c-85858b))]">
                  Answers save on this device. Export to move them to another one.
                </p>
                <button type="button" onClick={exportAnswers} className="min-h-10 rounded-full border hairline-border-strong bg-[rgb(var(--c-232325))] px-4 text-[0.8125rem]">Export answers</button>
                <label className="inline-flex min-h-10 cursor-pointer items-center rounded-full border hairline-border-strong bg-[rgb(var(--c-232325))] px-4 text-[0.8125rem]">
                  Import answers
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void importAnswers(file);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </section>
          );
        })()}

        {view === 'checklist' && !simpleCheck && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(420px,520px)] lg:items-start">
          <div className="min-w-0 space-y-5">
            <section aria-labelledby="picker-title" className="space-y-4">
              <h2 id="picker-title" className="sr-only">
                Building and floor
              </h2>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Building">
                {BUILDINGS.map((b) => {
                  const t = buildingTotals(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={building === b.id}
                      onClick={() => {
                        setBuilding(b.id);
                        setLevel(1);
                      }}
                      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[0.875rem] font-medium ${
                        building === b.id
                          ? 'border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)]'
                          : 'hairline-border-strong bg-[rgb(var(--c-232325))] text-[rgb(var(--c-a1a1a6))]'
                      }`}
                    >
                      <Building2 className="h-4 w-4" aria-hidden="true" />
                      {b.label}
                      <span className="font-mono text-[0.75rem] text-[rgb(var(--c-85858b))]">
                        {t.done}/{t.total}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Floor">
                {buildingFloors.map((f) => (
                  <button
                    key={f.level}
                    type="button"
                    aria-pressed={effLevel === f.level}
                    onClick={() => setLevel(f.level)}
                    className={`min-h-11 min-w-11 rounded-full border px-3 text-[0.875rem] font-medium ${
                      effLevel === f.level
                        ? 'border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)]'
                        : 'hairline-border-strong bg-[rgb(var(--c-232325))] text-[rgb(var(--c-a1a1a6))]'
                    }`}
                  >
                    Floor {f.level}
                  </button>
                ))}
                <span className="self-center font-mono text-[0.75rem] text-[rgb(var(--c-85858b))]">
                  ~{floor.widthFt} × {floor.depthFt} ft
                </span>
              </div>

              <FloorMap floor={floor} selectedId={selected?.id ?? null} progress={progress.items} modelDone={modelDone} onSelect={(id) => select(id, true)} />
            </section>

            <section aria-labelledby="list-title" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="list-title" className="text-[1rem] font-semibold">
                  {building === 'sail' ? 'Sail' : 'Surf'} Floor {floor.level} — {items.length} spaces
                </h2>
                <div className="flex gap-2" aria-label="Check the next room">
                  <button type="button" onClick={() => stepRoom(-1)} className="min-h-11 rounded-full border hairline-border-strong bg-[rgb(var(--c-232325))] px-3 text-[0.8125rem]">Previous</button>
                  <button type="button" onClick={() => stepRoom(1)} className="min-h-11 rounded-full border border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)] px-3 text-[0.8125rem] font-medium">Next room</button>
                </div>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[rgb(var(--c-85858b))]" aria-hidden="true" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a room or space…"
                  aria-label="Find a room or space"
                  className="min-h-11 w-full rounded-[14px] border hairline-border-strong bg-[rgb(var(--c-19191b))] pl-9 pr-3 text-[0.875rem] text-[rgb(var(--c-ededed))] placeholder:text-[rgb(var(--c-85858b))]"
                />
              </div>
              {saveMsg && (
                <p role="status" className="text-[0.8125rem] text-[rgb(var(--c-e9b44c))]">
                  {saveMsg}
                </p>
              )}
              {groups.map((g) => {
                const doneCount = g.list.filter((i) => itemComplete(i, floor.level, progress.items[i.id], modelDone(i)) || progress.items[i.id]?.skip).length;
                return (
                  <div key={g.kind}>
                    <h3 className="mb-1.5 text-[0.8125rem] font-medium text-[rgb(var(--c-a1a1a6))]">
                      {KIND_LABEL[g.kind]} <span className="font-mono text-[0.75rem] text-[rgb(var(--c-85858b))]">{doneCount}/{g.list.length}</span>
                    </h3>
                    <ul className="divide-y divide-[rgb(var(--c-ededed)/0.07)] rounded-[14px] border hairline-border bg-[rgb(var(--c-19191b))]">
                      {g.list.map((item) => {
                        const p = progress.items[item.id];
                        const complete = itemComplete(item, floor.level, p, modelDone(item));
                        const isSel = selected?.id === item.id;
                        const splatScene = item.kind === 'unit' ? sceneForRoom(`${floor.building}-${item.id}`) : undefined;
                        const badge = sceneBadge(splatScene);
                        const hasGlb = item.kind === 'unit' && Boolean(PACKS[item.id]?.glbFile);
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              aria-pressed={isSel}
                              onClick={() => select(item.id, true)}
                              className={`flex min-h-11 w-full items-center gap-2.5 px-3.5 py-2 text-left text-[0.875rem] ${isSel ? 'bg-[rgb(var(--c-f59e0b)/0.14)] ring-1 ring-inset ring-[rgb(var(--c-f59e0b)/0.5)]' : 'hover:bg-[rgb(var(--c-232325))]'}`}
                            >
                              <span
                                data-on={complete || p?.skip ? '' : undefined}
                                className={`vv-tick flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${complete || p?.skip ? 'border-[rgb(var(--c-4cc38a))] bg-[rgb(var(--c-4cc38a)/0.18)] text-[rgb(var(--c-6ee7b7))]' : 'hairline-border-strong text-transparent'}`}
                                aria-hidden="true"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </span>
                              <span className="min-w-0 flex-1 truncate">
                                {itemTitle(item)}
                                {item.kind === 'unit' && item.planType ? <span className="text-[rgb(var(--c-85858b))]"> · {describePlanType(item.planType)}</span> : null}
                                {p?.skip ? <span className="text-[rgb(var(--c-85858b))]"> · skipped</span> : null}
                              </span>
                              {hasGlb ? (
                                isEstimate(item.id) && !checkedRooms.has(item.id)
                                  ? <span title="Estimated from the plan, not checked on site" className="shrink-0 font-mono text-[0.6875rem] text-[#c80014]">Estimate</span>
                                  : <span title="Blender 3D model" className="shrink-0 font-mono text-[0.6875rem] text-[rgb(var(--c-6ee7b7))]">3D</span>
                              ) : badge ? (
                                <span title={splatScene?.kind === 'demo' ? 'Demo splat — not a capture of this room' : 'Real scan of this room'} className="shrink-0 rounded-full border border-[rgb(var(--c-f59e0b)/0.45)] px-2 py-0.5 font-mono text-[0.6875rem] text-[rgb(var(--c-e9b44c))]">
                                  {badge}
                                </span>
                              ) : item.kind === 'unit' ? (
                                <span className="shrink-0 font-mono text-[0.6875rem] text-[rgb(var(--c-85858b))]">Coming</span>
                              ) : null}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
              {groups.length === 0 && <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">Nothing matches “{query}” on this floor.</p>}
            </section>
          </div>

          <aside className="min-w-0 max-w-full lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
            {selected ? (
              <section
                ref={detailRef}
                aria-labelledby="detail-title"
                className="scroll-mt-24 vv-card rounded-[22px] border hairline-border bg-[rgb(var(--c-19191b))] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 id="detail-title" tabIndex={-1} className="text-[1.25rem] font-semibold tracking-[-0.01em]">
                        {itemTitle(selected)}
                      </h2>
                      <span className="rounded-full border hairline-border-strong px-2 py-0.5 text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
                        {KIND_LABEL[selected.kind]}
                      </span>
                    </div>
                    {selected.kind === 'unit' && selected.planType && (
                      <p className="mt-0.5 text-[0.8125rem] text-[rgb(var(--c-85858b))]">{describePlanType(selected.planType)}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    aria-label="Close room panel"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border hairline-border-strong bg-[rgb(var(--c-232325))] text-[rgb(var(--c-a1a1a6))] hover:text-[rgb(var(--c-ededed))]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div
                  className="mt-4"
                  onPointerDown={(event) => {
                    if (event.pointerType === 'mouse' && event.button !== 0) return;
                    event.currentTarget.dataset.swipeX = String(event.clientX);
                    event.currentTarget.dataset.swipeY = String(event.clientY);
                  }}
                  onPointerUp={(event) => {
                    const startX = Number(event.currentTarget.dataset.swipeX);
                    const startY = Number(event.currentTarget.dataset.swipeY);
                    delete event.currentTarget.dataset.swipeX;
                    delete event.currentTarget.dataset.swipeY;
                    if (!Number.isFinite(startX) || !Number.isFinite(startY)) return;
                    const dx = event.clientX - startX;
                    const dy = event.clientY - startY;
                    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
                    stepRoom(dx < 0 ? 1 : -1);
                  }}
                >
                  <RoomVisual key={`${floor.building}-${floor.level}:${selected.id}`} item={selected} floor={floor} />
                </div>

                {showEditControls && (
                  <div className="mt-4 space-y-1.5 border-t hairline-border pt-3">
                    {selected.kind === 'unit' && (
                      <p className="flex min-h-11 items-center gap-2.5 text-[0.875rem] text-[rgb(var(--c-a1a1a6))]" aria-label={`${MODEL_CHECK.label}: ${modelDone(selected) ? 'done' : 'not done'}`}>
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${modelDone(selected) ? 'border-[rgb(var(--c-4cc38a))] bg-[rgb(var(--c-4cc38a)/0.18)] text-[rgb(var(--c-6ee7b7))]' : 'hairline-border-strong text-transparent'}`}
                          aria-hidden="true"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </span>
                        {MODEL_CHECK.label}
                        <span className="text-[0.75rem] text-[rgb(var(--c-85858b))]">({modelDone(selected) ? '3D model published' : 'pending'})</span>
                      </p>
                    )}
                    {checksFor(selected.kind, floor.level).map((c) => {
                      const on = progress.items[selected.id]?.checks[c.key] === true;
                      return (
                        <label key={c.key} className="flex min-h-11 items-center gap-2.5 text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">
                          <input
                            type="checkbox"
                            className="h-5 w-5 shrink-0 accent-[#248a3d]"
                            checked={on}
                            onChange={(e) => void save({ itemId: selected.id, checks: { [c.key]: e.target.checked } })}
                          />
                          {c.label}
                        </label>
                      );
                    })}
                    {canSkip(selected.id) && (
                      <label className="flex min-h-11 items-center gap-2.5 text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">
                        <input
                          type="checkbox"
                          className="h-5 w-5 shrink-0 accent-[#248a3d]"
                          checked={progress.items[selected.id]?.skip === true}
                          onChange={(e) => void save({ itemId: selected.id, skip: e.target.checked })}
                        />
                        {SKIP_LABEL}
                      </label>
                    )}
                    <div className="pt-2">
                      <p className="mb-1 text-[0.75rem] font-medium text-[rgb(var(--c-85858b))]">Floor progress</p>
                      {floorChecks.map((c) => {
                        const on = floorProgress?.checks[c.key] === true;
                        return (
                          <label key={c.key} className="flex min-h-11 items-center gap-2.5 text-[0.8125rem] text-[rgb(var(--c-a1a1a6))]">
                            <input
                              type="checkbox"
                              className="h-4 w-4 shrink-0 accent-[#248a3d]"
                              checked={on}
                              onChange={(e) => void save({ itemId: floorId(floor), checks: { [c.key]: e.target.checked } })}
                            />
                            {c.label}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            ) : (
              <div
                ref={detailRef}
                className="rounded-[22px] border border-dashed hairline-border-strong bg-[rgb(var(--c-19191b))] p-6 text-center"
              >
                <p className="text-[0.9375rem] font-medium text-[rgb(var(--c-ededed))]">Select a room or space</p>
                <p className="mt-1 text-[0.8125rem] leading-relaxed text-[rgb(var(--c-a1a1a6))]">
                  Tap any apartment on the floor map or directory to open its 3D model, floor-plan cutaway, or photoreal capture here.
                </p>
              </div>
            )}
          </aside>
        </div>
        )}

        {!EMBED && <footer className="pb-6 text-[0.75rem] leading-relaxed text-[rgb(var(--c-44403c))]">
          SCAD Victory Village · 3D Tour. Floor-plan positions and room dimensions are derived from architectural drawings for reference.
          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            <a className="underline underline-offset-2 hover:text-[rgb(var(--c-ededed))]" href="https://github.com/cornishlikeadam/victory-village-suite" target="_blank" rel="noreferrer">Victory Village Suite source on GitHub</a>
            <a className="underline underline-offset-2 hover:text-[rgb(var(--c-ededed))]" href="https://github.com/cornishlikeadam/victory-village-3d-tour" target="_blank" rel="noreferrer">3D Tour source on GitHub</a>
          </span>
        </footer>}
      </main>
      </div>
      )}
      {!EMBED && !tourScene && <ResidentOutreachPortal />}
      {!EMBED && !tourScene && pop.open && <Suspense fallback={null}><PopBox onPad={() => chooseView('pad')} /></Suspense>}
      {tourScene && (
        <Suspense fallback={<div className="fixed inset-0 z-[100] grid place-items-center bg-black text-white" role="status">Opening tour…</div>}>
          <TourViewer key={tourScene === null ? 'x' : 'tour'} initialSceneId={tourScene} initialStopId={window.location.hash.split('/')[3]} onClose={closeTour} closeLabel={studio ? "Back to Spatial Studio" : "Back to tower explorer"} />
        </Suspense>
      )}
    </div>
  );
}
