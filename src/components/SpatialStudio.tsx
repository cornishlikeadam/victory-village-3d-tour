import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AppWindow, ArrowUpDown, Bath, Box, ChevronLeft, ChevronRight, CookingPot, DoorOpen, Footprints, Frame, Info, Pause, Play, Sofa, X,
  type LucideIcon,
} from 'lucide-react';
import { SUITE_BASE } from '../config';
import { PLANS, planById } from '../data/floorplanRegistry';
import { TOUR } from '../data/tourRegistry';
import renderPacks from '../data/renderPacks.json';
import { POI_TYPE_LABEL, parseViewBox, type FloorPlan, type PlanPoi, type PoiType } from '../lib/floorplans';
import { resolveOptionalAssetUrl } from '../lib/splatUrl';
import { resolveView3d, type View3dTarget } from '../lib/view3d';
import { scanBadge } from '../lib/spatialData';

const TourViewer = lazy(() => import('./TourViewer').then((m) => ({ default: m.TourViewer })));
const GlbViewer = lazy(() => import('./GlbViewer').then((m) => ({ default: m.GlbViewer })));

type SlimPack = { dir: string; code: string; v: string; dollhouseFile: string; glbFile: string; glbPath?: string };
const PACKS = renderPacks as Record<string, SlimPack>;

export const POI_ICON: Record<PoiType, LucideIcon> = {
  entrance: DoorOpen,
  counter: CookingPot,
  art: Frame,
  window: AppWindow,
  bathroom: Bath,
  amenity: Sofa,
  stair: Footprints,
  elevator: ArrowUpDown,
  other: Info,
};

const AUTOPLAY_MS = 6000;
const MARKER_R = 14; // px
const HALO_R = 22; // px
const HIT_R = 22; // px: 44px touch target

function useReducedMotion() {
  const [reduce, setReduce] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduce(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduce;
}

export function view3dTarget(poi: PlanPoi): View3dTarget | null {
  return resolveView3d(poi, { scenes: TOUR.scenes, hotspots: TOUR.hotspots, packs: PACKS, suiteBase: SUITE_BASE });
}

/* ------------------------------------------------------------------ plan */

function PlanSvg({ plan, selected, onSelect, onStep, onClear, poiRefs }: {
  plan: FloorPlan;
  selected: PlanPoi | null;
  onSelect: (poi: PlanPoi) => void;
  onStep: (to: 'prev' | 'next' | 'first' | 'last') => void;
  onClear: () => void;
  poiRefs: React.MutableRefObject<Map<string, SVGGElement>>;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const vb = parseViewBox(plan.viewBox) ?? [0, 0, 1000, 620];
  const [minX, minY, vbW, vbH] = vb;
  // k = plan units per CSS pixel, so markers, labels and hit areas keep their pixel size at any width.
  const [k, setK] = useState(vbW / 800);
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => { const w = el.getBoundingClientRect().width; if (w > 0) setK(vbW / w); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [vbW]);

  // Room label anchors from the drawn geometry (top-left of each room).
  const roomRefs = useRef(new Map<string, SVGPathElement>());
  const [roomBoxes, setRoomBoxes] = useState<Record<string, { x: number; y: number; w: number; h: number }>>({});
  useLayoutEffect(() => {
    const boxes: Record<string, { x: number; y: number; w: number; h: number }> = {};
    roomRefs.current.forEach((el, id) => { try { const b = el.getBBox(); boxes[id] = { x: b.x, y: b.y, w: b.width, h: b.height }; } catch { /* not rendered */ } });
    setRoomBoxes(boxes);
  }, [plan]);

  // Room tinted for the selected POI: its roomId, else the room under the marker.
  const tintRoom = useMemo(() => {
    if (!selected) return null;
    if (selected.roomId) return selected.roomId;
    if (selected.x === null || selected.y === null) return null;
    for (const [id, el] of roomRefs.current) {
      try { if (el.isPointInFill(new DOMPoint(selected.x, selected.y))) return id; } catch { /* older engines */ }
    }
    return null;
  }, [selected, roomBoxes]);

  const total = plan.pois.length;
  const summary = `${plan.title}${plan.subtitle ? `, ${plan.subtitle}` : ''}. ${plan.note}. Rooms: ${plan.rooms.map((r) => r.label).join(', ')}. ${total} points of interest in tour order: ${plan.pois.map((p, i) => `${i + 1}, ${p.label}`).join('; ')}. Use Left and Right arrows to move between stops.`;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); onStep('next'); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); onStep('prev'); }
    else if (e.key === 'Home') { e.preventDefault(); onStep('first'); }
    else if (e.key === 'End') { e.preventDefault(); onStep('last'); }
    else if (e.key === 'Escape') { e.preventDefault(); onClear(); }
  };

  const labelW = (text: string) => text.length * 12 * 0.56 * k;
  // Narrow plans (phones) label only the selected stop so names don't collide.
  const compact = vbW / k < 640;
  return (
    <div ref={wrapRef} className="w-full" data-testid="studio-plan-wrap">
      <svg
        viewBox={plan.viewBox}
        role="group"
        aria-labelledby={`plan-title-${plan.id}`}
        aria-describedby={`plan-desc-${plan.id}`}
        className="block h-auto w-full select-none"
        onKeyDown={onKeyDown}
        data-testid="studio-plan"
      >
        <title id={`plan-title-${plan.id}`}>{`Floor plan: ${plan.title}`}</title>
        <desc id={`plan-desc-${plan.id}`}>{summary}</desc>

        <g aria-hidden="true">
          {plan.rooms.map((r) => (
            <path
              key={r.id}
              ref={(el) => { if (el) roomRefs.current.set(r.id, el); else roomRefs.current.delete(r.id); }}
              d={r.d}
              className="st-room-fill"
              fill={tintRoom === r.id ? 'var(--st-amber-soft)' : 'var(--st-room)'}
              stroke="var(--st-hair)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              data-room={r.id}
              data-tinted={tintRoom === r.id ? 'true' : undefined}
            />
          ))}
          {plan.fixtures.map((f, i) => (
            <path key={i} d={f.d} fill="none" stroke="var(--st-strong)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {plan.walls.map((w, i) => (
            <path key={i} d={w.d} fill="none" stroke="var(--st-wall)" strokeWidth={2.5} strokeLinecap="square" vectorEffect="non-scaling-stroke" />
          ))}
          {plan.windows.map((w) => (
            <g key={w.id}>
              <line x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="var(--st-surface)" strokeWidth={5} vectorEffect="non-scaling-stroke" />
              <line x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="var(--st-text-3)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          {!compact && plan.rooms.map((r) => {
            const b = roomBoxes[r.id];
            if (!b || b.w < labelW(r.label) + 20 * k || b.h < 30 * k) return null;
            return (
              <text
                key={r.id}
                x={b.x + 10 * k}
                y={b.y + 20 * k}
                fontSize={11 * k}
                fontWeight={500}
                letterSpacing={0.06 * 11 * k}
                fill="var(--st-text-2)"
                className="st-plan-label"
                strokeWidth={3 * k}
              >
                {r.label.toUpperCase()}
              </text>
            );
          })}
        </g>

        {plan.pois.map((p, i) => {
          if (p.x === null || p.y === null) return null; // unplaced stop: in the strip/panel, not drawn on the plan
          const on = selected?.id === p.id;
          const Icon = POI_ICON[p.type];
          const w = labelW(p.label);
          const half = Math.min(vbW / 2, w / 2 + 4 * k);
          const lx = Math.min(Math.max(p.x, minX + half), minX + vbW - half);
          const below = p.y + (MARKER_R + 16) * k;
          const ly = below > minY + vbH - 4 * k ? p.y - (MARKER_R + 8) * k : below;
          return (
            <g
              key={p.id}
              ref={(el) => { if (el) poiRefs.current.set(p.id, el); else poiRefs.current.delete(p.id); }}
              role="button"
              tabIndex={0}
              aria-label={`${p.label}, stop ${i + 1} of ${total}`}
              aria-pressed={on}
              className="st-poi cursor-pointer"
              data-poi={p.id}
              onClick={() => onSelect(p)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(p); } }}
            >
              <circle cx={p.x} cy={p.y} r={HIT_R * k} fill="transparent" data-hit="true" />
              {on && <circle cx={p.x} cy={p.y} r={HALO_R * k} fill="var(--st-halo)" className="st-halo" />}
              <circle cx={p.x} cy={p.y} r={(MARKER_R + 4) * k} fill="none" stroke="none" className="st-focus" vectorEffect="non-scaling-stroke" />
              <circle
                cx={p.x}
                cy={p.y}
                r={MARKER_R * k}
                fill={on ? 'var(--st-amber)' : '#FFFFFF'}
                stroke={on ? 'var(--st-amber)' : 'var(--st-slate-stroke)'}
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
                style={{ transition: 'fill 180ms ease-out, stroke 180ms ease-out' }}
              />
              <Icon x={p.x - 7 * k} y={p.y - 7 * k} width={14 * k} height={14 * k} color={on ? '#FFFFFF' : 'var(--st-text)'} strokeWidth={2} aria-hidden="true" />
              {on && <text
                x={lx}
                y={ly}
                textAnchor="middle"
                fontSize={12 * k}
                fontWeight={on ? 500 : 400}
                fill="var(--st-text)"
                className="st-plan-label"
                strokeWidth={3 * k}
              >
                {p.label}
              </text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ---------------------------------------------------------- GLB / image dialog */

class DialogBoundary extends React.Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function ModelDialog({ target, onClose }: { target: Extract<View3dTarget, { kind: 'glb' | 'image' }>; onClose: () => void }) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const box = boxRef.current;
    box?.querySelector<HTMLElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab' || !box) return;
      const f = Array.from(box.querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"], canvas'));
      if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      f[e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i === f.length - 1 ? 0 : i + 1)].focus();
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.documentElement.style.overflow = prev; };
  }, [onClose]);
  return (
    <>
      <div className="fixed inset-0 z-[99] hidden bg-[rgb(31_42_55/0.55)] lg:block" onClick={onClose} aria-hidden="true" />
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-label={`3D view: ${target.roomLabel}`}
        className="fixed inset-0 z-[100] flex h-[100dvh] w-screen flex-col gap-3 overflow-y-auto bg-[#141415] p-4 text-white lg:left-[8vw] lg:top-[6vh] lg:h-[88vh] lg:w-[84vw] lg:rounded-[20px]"
        data-testid="studio-model-dialog"
      >
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate text-[15px] font-medium">{target.roomLabel}</h2>
          <button type="button" onClick={onClose} aria-label="Close 3D view and return to the plan" className="grid h-11 w-11 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {target.kind === 'glb' ? (
          <DialogBoundary
            fallback={
              <div className="space-y-3" role="status">
                <p className="text-[13px] text-white/80">The 3D model isn’t available on this device right now.</p>
                {target.posterUrl && <img src={target.posterUrl} alt={`3D cutaway of ${target.roomLabel}`} className="w-full rounded-[12px] object-contain" />}
              </div>
            }
          >
            <Suspense fallback={<p className="text-[13px] text-white/70" role="status">Opening 3D model…</p>}>
              <GlbViewer url={target.url} posterUrl={target.posterUrl} roomLabel={target.roomLabel} />
            </Suspense>
          </DialogBoundary>
        ) : (
          <img src={target.url} alt={`3D cutaway of ${target.roomLabel}`} className="max-h-full w-full rounded-[12px] object-contain" />
        )}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- page */

export function SpatialStudio({ planId, poiId, go }: {
  planId: string | null;
  poiId: string | null;
  /** Navigate within the studio. replace=true does not add a history entry (autoplay, first visit). */
  go: (planId: string, poiId: string | null, replace?: boolean) => void;
}) {
  const plan = planById(planId) ?? PLANS[0];
  const reduce = useReducedMotion();
  const poiRefs = useRef(new Map<string, SVGGElement>());
  const rootRef = useRef<HTMLDivElement | null>(null);
  const view3dBtnRef = useRef<HTMLButtonElement | null>(null);
  const [touring, setTouring] = useState(false);
  const [viewer, setViewer] = useState<View3dTarget | null>(null);
  const [thumbBroken, setThumbBroken] = useState<Record<string, boolean>>({});

  const pois = plan?.pois ?? [];
  const idx = pois.findIndex((p) => p.id === poiId);
  const selected = idx >= 0 ? pois[idx] : null;

  // Canonical URL: unknown plan -> first plan; first visit with no stop -> stop 1.
  const firstVisit = useRef(true);
  useEffect(() => {
    if (!plan) return;
    if (planId !== plan.id || (poiId && idx < 0)) go(plan.id, pois[0]?.id ?? null, true);
    else if (!poiId && firstVisit.current) go(plan.id, pois[0]?.id ?? null, true);
    firstVisit.current = false;
  }, [go, idx, planId, plan, poiId, pois]);

  const select = useCallback((p: PlanPoi | null, opts: { replace?: boolean; focus?: boolean } = {}) => {
    if (!plan) return;
    go(plan.id, p?.id ?? null, opts.replace);
    if (p && opts.focus) requestAnimationFrame(() => poiRefs.current.get(p.id)?.focus());
  }, [go, plan]);

  const step = useCallback((to: 'prev' | 'next' | 'first' | 'last', focus = false) => {
    if (!pois.length) return;
    let n = idx;
    if (to === 'first') n = 0;
    else if (to === 'last') n = pois.length - 1;
    else if (to === 'next') n = idx < 0 ? 0 : Math.min(pois.length - 1, idx + 1);
    else n = idx < 0 ? 0 : Math.max(0, idx - 1);
    if (n !== idx) select(pois[n], { focus });
    else if (focus) poiRefs.current.get(pois[n].id)?.focus();
  }, [idx, pois, select]);

  // Autoplay: 6 s per stop, off by default, stops at the last stop, paused by any interaction.
  useEffect(() => { if (reduce) setTouring(false); }, [reduce]);
  useEffect(() => {
    if (!touring || viewer) return;
    const id = window.setTimeout(() => {
      if (idx >= pois.length - 1) { setTouring(false); return; }
      select(pois[idx + 1], { replace: true });
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(id);
  }, [idx, pois, select, touring, viewer]);
  useEffect(() => {
    if (!touring) return;
    // Any interaction anywhere on the page pauses it (except the Tour pill itself).
    const pause = (e: Event) => { if (!(e.target as HTMLElement)?.closest?.('[data-tour-toggle]')) setTouring(false); };
    document.addEventListener('pointerdown', pause, true);
    document.addEventListener('keydown', pause, true);
    document.addEventListener('wheel', pause, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', pause, true);
      document.removeEventListener('keydown', pause, true);
      document.removeEventListener('wheel', pause, true);
    };
  }, [touring]);

  // The page behind the 3D view is inert; focus returns to the "View in 3D" pill on close.
  // Layout effect: inert must be off in the same commit, before the rAF focus below runs.
  useLayoutEffect(() => {
    if (!viewer) return;
    const els = [document.querySelector('header'), document.querySelector('main')].filter(Boolean) as HTMLElement[];
    els.forEach((el) => el.setAttribute('inert', ''));
    return () => els.forEach((el) => el.removeAttribute('inert'));
  }, [viewer]);
  // Opening the 3D view adds a history entry, so browser Back (the usual way to dismiss a
  // full-screen sheet on a phone) closes it instead of changing the stop behind it.
  const openerRef = useRef<HTMLElement | null>(null);
  const viewerEntry = useRef(false);
  const viewerStop = useRef<string>();
  const syncedPoi = useRef<PlanPoi | null>(null);
  const returnPoi = useRef<PlanPoi | null>(null);
  const openViewer = (t: View3dTarget, opener: HTMLElement) => {
    setTouring(false);
    openerRef.current = opener;
    history.pushState({ studioViewer: true }, '', window.location.href);
    viewerEntry.current = true;
    viewerStop.current = selected?.view3d?.hotspotId ?? undefined;
    syncedPoi.current = null;
    setViewer(t);
  };
  const closeViewer = useCallback((fromBack?: unknown) => {
    setViewer(null);
    if (fromBack !== true && viewerEntry.current) {
      returnPoi.current = syncedPoi.current;
      history.back();
    }
    viewerEntry.current = false;
    requestAnimationFrame(() => {
      const el = openerRef.current;
      (el?.isConnected ? el : view3dBtnRef.current)?.focus();
    });
  }, []);
  useEffect(() => {
    if (!viewer && !returnPoi.current) return;
    const onPop = () => {
      const poi = returnPoi.current;
      returnPoi.current = null;
      if (poi) select(poi, { replace: true });
      viewerEntry.current = false;
      closeViewer(true);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [closeViewer, select, viewer]);

  if (!plan) {
    return <p className="p-6 text-[13px]" role="status">No floor plans are published yet. Add one to src/data/floorplans.studio.json.</p>;
  }

  const target = selected ? view3dTarget(selected) : null;
  const Icon = selected ? POI_ICON[selected.type] : Info;
  const selectedStop = TOUR.hotspots.find((h) => h.id === selected?.view3d?.hotspotId);
  const thumbPath = selectedStop?.thumbnail ?? selected?.thumbnail ?? undefined;
  const thumb = resolveOptionalAssetUrl(thumbPath, thumbPath?.startsWith('/tour-media/') ? '' : SUITE_BASE);
  const badge = target?.kind === 'splat' ? scanBadge(TOUR.scenes.find((s) => s.id === target.sceneId)?.kind) : undefined;
  const atStart = idx <= 0;
  const atEnd = idx >= pois.length - 1;

  // A pill that becomes disabled at either end would drop keyboard focus; hand it to the other pill.
  const stepFromPill = (dir: 'prev' | 'next', btn: HTMLElement) => {
    const lands = dir === 'next' ? Math.min(pois.length - 1, idx + 1) : Math.max(0, idx - 1);
    step(dir);
    const atEdge = dir === 'next' ? lands >= pois.length - 1 : lands <= 0;
    if (atEdge && document.activeElement === btn) {
      requestAnimationFrame(() => btn.parentElement?.querySelector<HTMLElement>(`[data-step=${dir === 'next' ? 'prev' : 'next'}]`)?.focus());
    }
  };
  const prevNext = (where: 'plan' | 'panel') => (
    <div className={`flex flex-wrap items-center gap-2 ${where === 'plan' ? 'lg:hidden' : 'hidden lg:flex'}`} role="group" aria-label="Tour stops">
      <button type="button" className="st-pill" onClick={(e) => stepFromPill('prev', e.currentTarget)} disabled={atStart} data-step="prev" data-testid={`studio-prev-${where}`}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
      </button>
      <button type="button" className="st-pill st-primary" onClick={(e) => stepFromPill('next', e.currentTarget)} disabled={atEnd} data-step="next" data-testid={`studio-next-${where}`}>
        Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="text-[12px] text-[var(--st-text-2)]">{selected ? `Stop ${idx + 1} of ${pois.length}` : `${pois.length} stops`}</span>
    </div>
  );

  return (
    <div ref={rootRef} className="mx-auto w-full max-w-[1200px] space-y-6 lg:space-y-8" data-testid="spatial-studio">
      <header className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1">
          <p className="st-micro hidden lg:block">Spatial Studio · {plan.note}</p>
          <h2 className="mt-1 text-[20px] font-medium leading-[1.3] text-[var(--st-text)]">{plan.title}</h2>
          {plan.subtitle && <p className="mt-0.5 text-[13px] leading-[1.55] text-[var(--st-text-2)]">{plan.subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Floor plans">
            {PLANS.map((p) => (
              <button key={p.id} type="button" className="st-pill" aria-pressed={p.id === plan.id} onClick={() => { setTouring(false); go(p.id, p.pois[0]?.id ?? null); }}>
                {p.title}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="st-pill"
            aria-pressed={touring}
            disabled={reduce}
            title={reduce ? 'Autoplay is off because your device asks for reduced motion' : undefined}
            data-tour-toggle=""
            data-testid="studio-tour-toggle"
            onClick={() => {
              if (!touring && (idx < 0 || atEnd)) select(pois[0], { replace: true });
              setTouring((t) => !t);
            }}
          >
            {touring ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            {touring ? 'Pause tour' : 'Tour'}
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,62%)_minmax(0,340px)] lg:justify-between lg:gap-8">
        <div className="min-w-0 space-y-3">
          <div className="rounded-[var(--st-radius-plan)] border border-[var(--st-hair)] bg-[var(--st-sheet)] p-3 sm:p-6">
            <PlanSvg
              plan={plan}
              selected={selected}
              onSelect={(p) => { select(p); }}
              onStep={(to) => step(to, true)}
              onClear={() => select(null)}
              poiRefs={poiRefs}
            />
          </div>
          <p className="text-[12px] text-[var(--st-text-2)]">
            {plan.note.replace(/\.$/, '')}. 1 plan unit = {plan.scale} {plan.unit}. Arrow keys move between stops when the plan has focus.
          </p>
          {prevNext('plan')}
        </div>

        <aside className="min-w-0">
          <section className="st-card p-4 lg:sticky lg:top-24 lg:p-6" aria-live="polite" aria-labelledby="studio-panel-title" data-testid="studio-panel">
            {selected ? (
              <>
              <div key={selected.id} className="st-fade space-y-4">
                <div className="space-y-2">
                  <p className="st-micro">Stop {idx + 1} of {pois.length}</p>
                  <h3 id="studio-panel-title" className="text-[15px] font-medium leading-[1.3] text-[var(--st-text)]" data-testid="studio-panel-title">{selected.label}</h3>
                  <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--st-amber-border)] bg-[var(--st-amber-soft)] px-3 text-[12px] font-medium text-[var(--st-amber-on-tint)]">
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {POI_TYPE_LABEL[selected.type]}
                  </span>
                </div>
                {selected.description && <p className="text-[13px] leading-[1.55] text-[var(--st-text-2)]">{selected.description}</p>}
                {thumb && !thumbBroken[selected.id] && (
                  <img
                    src={thumb}
                    alt={`${selected.label}: preview`}
                    loading="lazy"
                    onError={() => setThumbBroken((b) => ({ ...b, [selected.id]: true }))}
                    className="aspect-[4/3] w-full rounded-[12px] border border-[var(--st-hair)] bg-[var(--st-surface-2)] object-cover"
                  />
                )}
                {target && target.kind !== 'none' && (
                  <div className="space-y-1.5">
                    <button ref={view3dBtnRef} type="button" className="st-pill" onClick={(e) => openViewer(target, e.currentTarget)} data-testid="studio-view3d">
                      <Box className="h-4 w-4" aria-hidden="true" /> View in 3D
                    </button>
                    {badge && <p className="text-[12px] font-medium text-[var(--st-amber-text)]">{badge}{target.kind === 'splat' && target.demoLabel ? ` · ${target.demoLabel}` : ''}</p>}
                    {target.kind === 'splat' && (
                      <a href={`#/tour/${target.sceneId}${selectedStop ? `/${selectedStop.id}` : ''}`} className="st-pill" data-testid="studio-tour-link">Full-screen tour</a>
                    )}
                  </div>
                )}
                {target && target.kind === 'none' && (
                  <div className="rounded-[12px] border border-dashed border-[var(--st-strong)] bg-[var(--st-surface-2)] p-4" data-testid="studio-model-coming">
                    <p className="text-[13px] font-medium text-[var(--st-text)]">Model coming</p>
                    <p className="mt-1 text-[12px] leading-[1.55] text-[var(--st-text-2)]">{target.roomLabel} has no 3D capture or model yet. This stop will open one once it is published.</p>
                  </div>
                )}
              </div>
              {/* Outside the keyed (cross-faded) block so stepping doesn't remount it and drop focus. */}
              <div className="mt-4">{prevNext('panel')}</div>
              </>
            ) : (
              <div className="space-y-3">
                <h3 id="studio-panel-title" className="text-[15px] font-medium text-[var(--st-text)]" data-testid="studio-panel-title">Choose a stop</h3>
                <p className="text-[13px] leading-[1.55] text-[var(--st-text-2)]">Select a point on the plan, or start with the first stop.</p>
                <button type="button" className="st-pill st-primary" onClick={() => select(pois[0])}>Start at stop 1</button>
              </div>
            )}
          </section>
        </aside>
      </div>

      {viewer && viewer.kind === 'splat' &&
        createPortal(
          <Suspense fallback={<div className="fixed inset-0 z-[100] grid place-items-center bg-black text-white" role="status">Opening 3D view…</div>}>
            <TourViewer
              initialSceneId={viewer.sceneId}
              initialPose={viewer.pose}
              initialStopId={viewerStop.current}
              onStopChange={(stop) => {
                const poi = plan.pois.find((p) => p.view3d?.hotspotId === stop.id);
                if (poi) {
                  syncedPoi.current = poi;
                  select(poi, { replace: true });
                }
              }}
              hashSync={false}
              variant="modal"
              closeLabel="Close 3D view and return to the plan"
              onClose={closeViewer}
            />
          </Suspense>,
          document.body,
        )}
      {viewer && (viewer.kind === 'glb' || viewer.kind === 'image') && createPortal(<ModelDialog target={viewer} onClose={closeViewer} />, document.body)}
    </div>
  );
}
