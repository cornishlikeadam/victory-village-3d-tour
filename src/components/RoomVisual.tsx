import React, { Component, Suspense, lazy, useState } from 'react';
import { Clapperboard, Box, Footprints, Maximize2, Move } from 'lucide-react';
import { ASSET_BASE } from '../config';
import { sceneForRoom } from '../data/tourRegistry';
import { resolveOptionalAssetUrl } from '../lib/splatUrl';
import renderPacks from '../data/renderPacks.json';
import type { TourFloor, TourItem } from '../data/tour3dPlan';
import { isEstimate, roomCheckUrl, useCheckedRooms } from '../lib/surfChecks';
import films from '../data/films.json';

const GlbViewer = lazy(() => import('./GlbViewer').then((m) => ({ default: m.GlbViewer })));
const RoomWalk = lazy(() => import('./RoomWalk').then((m) => ({ default: m.RoomWalk })));

type SlimPack = {
  dir: string;
  code: string;
  v: string;
  dollhouseFile: string;
  glbFile: string;
  glbPath?: string;
};
const PACKS = renderPacks as Record<string, SlimPack>;

class ViewerBoundary extends Component<{ children: React.ReactNode; fallback: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function ViewerFallback() {
  return (
    <div className="flex h-[320px] items-center justify-center rounded-[14px] border hairline-border bg-[rgb(var(--c-232325))]" role="status">
      <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">Opening 3D view…</p>
    </div>
  );
}

const KIND_HINT: Partial<Record<TourItem['kind'], string>> = {
  scan: 'Interactive 3D view for this common space is coming soon. Floor-plan location and details are listed below.',
  hallway: 'Corridor walkthrough preview is available in the Floor Walkthrough tab above.',
  staff: 'Staff-only space — interior tour is not publicly available.',
  stair: 'Stairwell location marked on the floor map for wayfinding.',
  elevator: 'Elevator lobby marked on the floor map for wayfinding.',
  plan: 'Building utility room — shown on the floor map for reference.',
};

/**
 * Room visual panel. Priority for apartments:
 * registered Gaussian splat -> interactive 3D GLB model -> 3D cutaway poster -> "Model coming" state.
 */
export function RoomVisual({ item, floor }: { item: TourItem; floor: TourFloor }) {
  const roomNumber = item.id;
  const roomKey = `${floor.building}-${roomNumber}`;
  const scene = item.kind === 'unit' ? sceneForRoom(roomKey) : undefined;
  const pack = item.kind === 'unit' ? PACKS[roomNumber] : undefined;

  const posterUrl = pack
    ? `${ASSET_BASE}${pack.dir}/${pack.dollhouseFile}?${pack.v}`
    : scene
      ? resolveOptionalAssetUrl(scene.poster, ASSET_BASE)
      : undefined;

  const glbRel = pack?.glbPath ? pack.glbPath : pack?.glbFile ? `${pack.dir}/${pack.glbFile}` : undefined;
  // A scanned room walks through its textured scan mesh; other rooms use the dollhouse GLB.
  const glbUrl = scene?.scanGlb ?? (glbRel && pack ? `${ASSET_BASE}${glbRel}?${pack.v}` : undefined);

  const defaultMode: 'model' | 'poster' = glbUrl ? 'model' : 'poster';
  const [mode, setMode] = useState<'model' | 'poster' | 'walk'>(defaultMode);
  const checkedRooms = useCheckedRooms();
  const [splatChoice, setSplatChoice] = useState<'raw' | 'smoothed'>('smoothed');

  if (item.kind !== 'unit') {
    return (
      <div className="space-y-3">
        <div className="flex min-h-[160px] flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed hairline-border-strong bg-[rgb(var(--c-19191b))] p-5 text-center">
          <Box className="h-6 w-6 text-[rgb(var(--c-85858b))]" aria-hidden="true" />
          <p className="max-w-[34rem] text-[0.875rem] leading-relaxed text-[rgb(var(--c-a1a1a6))]">{KIND_HINT[item.kind]}</p>
        </div>
        <FilmSlot item={item} floor={floor} />
      </div>
    );
  }

  const roomLabel = `Room ${roomNumber}`;
  const boundaryFallback = (
    <div className="space-y-2">
      <div className="flex h-[220px] items-center justify-center rounded-[14px] border hairline-border bg-[rgb(var(--c-232325))] p-4 text-center">
        <p className="text-[0.875rem] text-[rgb(var(--c-a1a1a6))]">Photoreal view isn’t available on this device.</p>
      </div>
      {posterUrl && (
        <img
          src={posterUrl}
          alt={`3D cutaway of ${roomLabel}`}
          loading="lazy"
          className="w-full rounded-[14px] border hairline-border object-contain"
        />
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {isEstimate(roomNumber) && (
        <p className={`rounded-[8px] border px-3 py-2 text-[0.8125rem] text-[rgb(var(--c-ededed))] ${checkedRooms.has(roomNumber) ? 'hairline-border' : 'border-[#ff3b30]/50 bg-[#ff3b30]/10'}`} data-testid="estimate-note">
          {roomNumber[0] === '2' ? 'Estimated from photos and the floor plan.' : 'Estimated from the floor plan.'} {checkedRooms.has(roomNumber) ? 'Matched in Room Check.' : 'Awaiting a field match.'}{' '}
          <a className="underline" href={roomCheckUrl(roomNumber)}>Open {roomNumber} in Room Check</a>
        </p>
      )}
      {glbUrl && mode === 'walk' ? (
        <ViewerBoundary fallback={boundaryFallback}>
          <Suspense fallback={<ViewerFallback />}>
            <RoomWalk url={glbUrl} roomLabel={roomLabel} />
          </Suspense>
        </ViewerBoundary>
      ) : glbUrl && mode === 'model' ? (
        <ViewerBoundary fallback={boundaryFallback}>
          <Suspense fallback={<ViewerFallback />}>
            <GlbViewer url={glbUrl} posterUrl={posterUrl} roomLabel={roomLabel} />
          </Suspense>
        </ViewerBoundary>
      ) : posterUrl ? (
        <div className="space-y-2">
          {!glbUrl && (
            <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[rgb(var(--c-f59e0b)/0.35)] bg-[rgb(var(--c-f59e0b)/0.08)] px-3 py-2">
              <span className="text-[0.8125rem] font-medium text-[rgb(var(--c-e9b44c))]">Model coming</span>
              <span className="text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">Showing 3D cutaway preview</span>
            </div>
          )}
          <img
            src={posterUrl}
            alt={`3D cutaway render of ${roomLabel}`}
            loading="lazy"
            className="w-full rounded-[14px] border hairline-border object-contain"
          />
        </div>
      ) : (
        <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed hairline-border-strong bg-[rgb(var(--c-19191b))] p-6 text-center" data-testid="model-coming">
          <Box className="h-6 w-6 text-[rgb(var(--c-e9b44c))]" aria-hidden="true" />
          <p className="text-[0.9375rem] font-semibold text-[rgb(var(--c-ededed))]">Model coming</p>
          <p className="max-w-[30rem] text-[0.8125rem] leading-relaxed text-[rgb(var(--c-a1a1a6))]">
            The interactive 3D model and floor-plan cutaway for {roomLabel} are in progress and will appear here once published.
          </p>
        </div>
      )}

      {(glbUrl || posterUrl) && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="View choice">
          {glbUrl && (
            <button
              type="button"
              aria-pressed={mode === 'model'}
              onClick={() => setMode('model')}
              className={`min-h-11 rounded-full border px-3.5 text-[0.8125rem] font-medium ${mode === 'model' ? 'border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)] text-[rgb(var(--c-ededed))]' : 'hairline-border-strong bg-[rgb(var(--c-232325))] text-[rgb(var(--c-a1a1a6))]'}`}
            >
              Blender 3D model
            </button>
          )}
          {glbUrl && (
            <button
              type="button"
              aria-pressed={mode === 'walk'}
              onClick={() => setMode('walk')}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-[0.8125rem] font-medium ${mode === 'walk' ? 'border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)] text-[rgb(var(--c-ededed))]' : 'hairline-border-strong bg-[rgb(var(--c-232325))] text-[rgb(var(--c-a1a1a6))]'}`}
            >
              <Footprints className="h-4 w-4" aria-hidden="true" />
              Walk inside
            </button>
          )}
          {posterUrl && (
            <button
              type="button"
              aria-pressed={mode === 'poster'}
              onClick={() => setMode('poster')}
              className={`min-h-11 rounded-full border px-3.5 text-[0.8125rem] font-medium ${mode === 'poster' ? 'border-[rgb(var(--c-f59e0b)/0.6)] bg-[rgb(var(--c-f59e0b)/0.14)] text-[rgb(var(--c-ededed))]' : 'hairline-border-strong bg-[rgb(var(--c-232325))] text-[rgb(var(--c-a1a1a6))]'}`}
            >
              Cutaway image
            </button>
          )}
          {pack?.glbFile && (
            <a
              href={`#/tower/${floor.building}/${floor.level}/${roomKey}?tool=arrange`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[rgb(var(--c-f59e0b)/0.55)] bg-[rgb(var(--c-f59e0b)/0.14)] px-3.5 text-[0.8125rem] font-medium text-[rgb(var(--c-ededed))] hover:bg-[rgb(var(--c-f59e0b)/0.24)]"
            >
              <Move className="h-4 w-4" aria-hidden="true" />
              Move furniture
            </a>
          )}
        </div>
      )}

      {scene && (
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`?splat=${scene.smoothedUrl ? splatChoice : 'raw'}#/tour/${scene.id}`}
            className="inline-flex min-h-11 items-center gap-1.5 text-[0.8125rem] font-medium text-[rgb(var(--c-e9b44c))] underline decoration-dotted underline-offset-4 hover:text-[rgb(var(--c-f5c86b))]"
            data-testid="open-tour"
          >
            <Maximize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {scene.splatKind === 'pointcloud' ? 'Point-cloud scan — open full-screen tour' : 'Photoreal scan — open full-screen tour'}
            {scene.kind === 'demo' && <span>({scene.label ?? 'Demo, not a capture of this room'})</span>}
          </a>
          {scene.smoothedUrl && (
            <span className="inline-flex rounded-full border hairline-border-strong p-0.5" role="group" aria-label="Scan version">
              {(['raw', 'smoothed'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={splatChoice === m} onClick={() => setSplatChoice(m)}
                  className={`min-h-11 rounded-full px-3 text-[0.75rem] font-medium capitalize ${splatChoice === m ? 'bg-[rgb(var(--c-f59e0b)/0.2)] text-[rgb(var(--c-e9b44c))]' : 'text-[rgb(var(--c-a1a1a6))]'}`}>
                  {m}
                </button>
              ))}
            </span>
          )}
        </div>
      )}

      <FilmSlot item={item} floor={floor} />
    </div>
  );
}

const FILM_ROOMS = new Set<string>(((films as { rooms?: unknown }).rooms as unknown[] | undefined)?.filter((k): k is string => typeof k === 'string') ?? []);

function FilmSlot({ item, floor }: { item: TourItem; floor: TourFloor }) {
  const label = item.kind === 'unit' ? `Room ${item.id}` : `${item.name ?? item.kind}${item.number ? ` ${item.number}` : ''}`;
  const filmKey = `${floor.building}-${item.id}`;
  const filmUrl = `${ASSET_BASE}/films/${filmKey}.mp4`;
  const [filmMissing, setFilmMissing] = useState(false);
  // Only rooms listed in films.json request a video, so unrecorded rooms make no failing request.
  if (FILM_ROOMS.has(filmKey) && !filmMissing) {
    return (
      <figure className="space-y-1.5">
        <video
          src={filmUrl}
          controls
          playsInline
          preload="metadata"
          className="w-full rounded-[14px] border hairline-border bg-black"
          onError={() => setFilmMissing(true)}
          aria-label={`Walkthrough film — ${label}`}
        />
        <figcaption className="text-[0.75rem] text-[rgb(var(--c-85858b))]">
          Walkthrough film — {label}, {floor.building === 'sail' ? 'Sail' : 'Surf'} Floor {floor.level}. Rendered from the room’s splat scan (splat-walkthrough pipeline).
        </figcaption>
      </figure>
    );
  }
  return (
    <div className="flex items-center gap-3 rounded-[14px] border border-dashed hairline-border-strong bg-[rgb(var(--c-19191b))] p-3.5">
      <Clapperboard className="h-5 w-5 shrink-0 text-[rgb(var(--c-85858b))]" aria-hidden="true" />
      <p className="text-[0.8125rem] leading-relaxed text-[rgb(var(--c-a1a1a6))]">
        <span className="font-medium text-[rgb(var(--c-ededed))]">Video walkthrough — {label}, {floor.building === 'sail' ? 'Sail' : 'Surf'} Floor {floor.level}.</span>{' '}
        Guided fly-through footage will appear here once recorded.
      </p>
    </div>
  );
}
